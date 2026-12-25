import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { type Actor, NotAllowedError, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { buildSchema } from "@/lib/content/fields";
import { refreshPublicSite } from "@/lib/content/service";
import { ContentError } from "@/lib/content/types";
import { type Transaction, getDb, schema } from "@/lib/db";
import {
  SETTINGS,
  type SettingsKey,
  type SettingsValues,
  settingsFields,
  withDefaults,
} from "./definitions";

const table = schema.siteSettings;
const history = schema.siteSettingsVersions;

export async function getSettings<K extends SettingsKey>(key: K): Promise<SettingsValues[K]> {
  const [row] = await getDb().select().from(table).where(eq(table.key, key)).limit(1);
  return withDefaults(key, row?.value);
}

async function requireSettingsAccess(actor: Actor, key: SettingsKey) {
  const definition = SETTINGS[key];
  if (actor.channel === "chat" && !definition.chat) {
    throw new NotAllowedError(`${definition.label} can only be changed in the admin screen.`);
  }
  await requireCan(actor, definition.action);
}

async function store(tx: Transaction, actor: Actor, key: SettingsKey, value: unknown) {
  const [last] = await tx
    .select({ number: sql<number>`coalesce(max(${history.number}), 0)` })
    .from(history)
    .where(eq(history.key, key));
  const number = (last?.number ?? 0) + 1;
  await tx.insert(history).values({
    id: randomUUID(),
    key,
    number,
    value,
    createdByUserId: actor.id,
    createdByEmail: actor.email,
  });
  await tx
    .insert(table)
    .values({ key, value, updatedByUserId: actor.id })
    .onConflictDoUpdate({
      target: table.key,
      set: { value, updatedByUserId: actor.id, updatedAt: new Date() },
    });
  return number;
}

/** Saves a setting. It takes effect at once, and the old value is kept. */
export async function saveSettings<K extends SettingsKey>(
  actor: Actor,
  key: K,
  input: unknown,
): Promise<SettingsValues[K]> {
  await requireSettingsAccess(actor, key);
  const parsed = buildSchema(settingsFields(key), true).safeParse(input);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) =>
      issue.path.length > 0 ? `${issue.message} (at ${issue.path.join(".")})` : issue.message,
    );
    throw new ContentError(problems[0], problems);
  }
  const number = await getDb().transaction((tx) => store(tx, actor, key, parsed.data));
  await logActivity({
    actor,
    channel: actor.channel,
    action: "settings.saved",
    summary: `Changed the ${SETTINGS[key].label.toLowerCase()} (version ${number}).`,
    details: { key, version: number },
  });
  refreshPublicSite();
  return parsed.data as SettingsValues[K];
}

export async function listSettingsVersions(key: SettingsKey) {
  return getDb()
    .select()
    .from(history)
    .where(eq(history.key, key))
    .orderBy(desc(history.number))
    .limit(50);
}

/** Puts an earlier value back. Saved as a new version, so it can be undone. */
export async function rollbackSettings(actor: Actor, key: SettingsKey, versionNumber: number) {
  await requireSettingsAccess(actor, key);
  const number = await getDb().transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(history)
      .where(and(eq(history.key, key), eq(history.number, versionNumber)));
    if (!target) throw new ContentError(`There is no version ${versionNumber} of this setting.`);
    return store(tx, actor, key, withDefaults(key, target.value));
  });
  await logActivity({
    actor,
    channel: actor.channel,
    action: "settings.rolled_back",
    summary: `Rolled the ${SETTINGS[key].label.toLowerCase()} back to version ${versionNumber} (saved as version ${number}).`,
    details: { key, restored: versionNumber, version: number },
  });
  refreshPublicSite();
}
