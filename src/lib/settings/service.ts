import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { type Actor, NotAllowedError, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { buildSchema } from "@/lib/content/fields";
import { refreshPublicSite } from "@/lib/content/service";
import { ContentError } from "@/lib/content/types";
import { type Transaction, getDb, schema } from "@/lib/db";
import { LANGUAGE_CODE, type LanguageSettings, languagePlan } from "@/lib/site/languages";
import {
  SETTINGS,
  type SettingsKey,
  type SettingsValues,
  isTranslatedSetting,
  settingsFields,
  settingsStorageKey,
  withDefaults,
} from "./definitions";

const table = schema.siteSettings;
const history = schema.siteSettingsVersions;

/**
 * Reads a setting. Site details and menus can have their own version for
 * a language; where there is none, the main version is used.
 */
export async function getSettings<K extends SettingsKey>(key: K, locale?: string): Promise<SettingsValues[K]> {
  const own = settingsStorageKey(key, locale);
  if (own !== key) {
    const [translated] = await getDb().select().from(table).where(eq(table.key, own)).limit(1);
    if (translated) return withDefaults(key, translated.value);
  }
  const [row] = await getDb().select().from(table).where(eq(table.key, key)).limit(1);
  return withDefaults(key, row?.value);
}

/** Whether a setting has its own saved version for a language. */
export async function hasOwnSettings(key: SettingsKey, locale: string): Promise<boolean> {
  const own = settingsStorageKey(key, locale);
  if (own === key) return true;
  const [row] = await getDb().select({ key: table.key }).from(table).where(eq(table.key, own)).limit(1);
  return Boolean(row);
}

/** The site's languages, which is the main one, and whether addresses carry the code. */
export async function getLanguagePlan() {
  return languagePlan(await getSettings("languages"));
}

/** Language codes are checked more strictly than the form can say. */
function checkLanguages(value: LanguageSettings) {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const language of value.languages) {
    const code = language.code.trim().toLowerCase();
    if (!LANGUAGE_CODE.test(code)) problems.push(`"${language.code}" is not a language code. Use a code such as en, es, zh or pt-br.`);
    else if (seen.has(code)) problems.push(`The code "${code}" is listed twice.`);
    seen.add(code);
  }
  if (value.languages.length === 0) problems.push("A site needs at least one language.");
  if (problems.length > 0) throw new ContentError(problems[0], problems);
  return { ...value, languages: value.languages.map((language) => ({ code: language.code.trim().toLowerCase(), name: language.name.trim() })) };
}

/**
 * When a language's code is changed in place, as from "en" to "en-us",
 * what was written in it follows to the new code. Taking a language off
 * the list changes nothing: its content waits, hidden from visitors.
 */
async function followNewCodes(tx: Transaction, next: LanguageSettings) {
  const [row] = await tx.select().from(table).where(eq(table.key, "languages")).limit(1);
  const before = languagePlan(withDefaults("languages", row?.value)).list.map((language) => language.code);
  const after = next.languages.map((language) => language.code);
  const items = schema.contentItems;
  for (let index = 0; index < Math.min(before.length, after.length); index += 1) {
    const [from, to] = [before[index], after[index]];
    if (from === to || after.includes(from) || before.includes(to)) continue;
    // If something is already written under the new code, the language is coming back, not being renamed.
    const [taken] = await tx.select({ id: items.id }).from(items).where(eq(items.locale, to)).limit(1);
    if (taken) continue;
    await tx.update(items).set({ locale: to }).where(eq(items.locale, from));
    for (const key of ["site", "menus"] as const) {
      const [old, fresh] = [settingsStorageKey(key, from), settingsStorageKey(key, to)];
      await tx.delete(history).where(eq(history.key, fresh));
      await tx.delete(table).where(eq(table.key, fresh));
      await tx.update(history).set({ key: fresh }).where(eq(history.key, old));
      await tx.update(table).set({ key: fresh }).where(eq(table.key, old));
    }
  }
}

/** A language code cannot be added while a page lives at that address. */
async function requireFreeAddresses(codes: string[]) {
  const pages = await getDb()
    .select({ slug: schema.contentItems.slug, title: schema.contentItems.title })
    .from(schema.contentItems)
    .where(and(eq(schema.contentItems.type, "page"), isNull(schema.contentItems.deletedAt)));
  const clash = pages.find((page) => codes.includes(page.slug.split("/")[0]));
  if (clash) {
    throw new ContentError(
      `The page "${clash.title}" lives at /${clash.slug}, which would become the language "${clash.slug.split("/")[0]}". Change that page's address first.`,
    );
  }
}

async function requireSettingsAccess(actor: Actor, key: SettingsKey) {
  const definition = SETTINGS[key];
  if (actor.channel === "chat" && !definition.chat) {
    throw new NotAllowedError(`${definition.label} can only be changed in the admin screen.`);
  }
  await requireCan(actor, definition.action);
}

async function store(tx: Transaction, actor: Actor, key: string, value: unknown) {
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
  /** Saves the version for this language. Only site details and menus have one. */
  locale?: string,
): Promise<SettingsValues[K]> {
  await requireSettingsAccess(actor, key);
  const storage = await storageFor(key, locale);
  const parsed = buildSchema(settingsFields(key), true).safeParse(input);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) =>
      issue.path.length > 0 ? `${issue.message} (at ${issue.path.join(".")})` : issue.message,
    );
    throw new ContentError(problems[0], problems);
  }
  const value = key === "languages" ? checkLanguages(parsed.data as LanguageSettings) : parsed.data;
  if (key === "languages") await requireFreeAddresses((value as LanguageSettings).languages.map((language) => language.code));
  const number = await getDb().transaction(async (tx) => {
    if (key === "languages") await followNewCodes(tx, value as LanguageSettings);
    return store(tx, actor, storage.key, value);
  });
  await logActivity({
    actor,
    channel: actor.channel,
    action: "settings.saved",
    summary: `Changed the ${SETTINGS[key].label.toLowerCase()}${storage.note} (version ${number}).`,
    details: { key: storage.key, version: number },
  });
  refreshPublicSite();
  return value as SettingsValues[K];
}

/** Where a setting is stored: its own name, or its name with a language for a translated version. */
async function storageFor(key: SettingsKey, locale?: string): Promise<{ key: string; note: string }> {
  if (!isTranslatedSetting(key)) return { key, note: "" };
  const plan = await getLanguagePlan();
  const code = locale ?? plan.main;
  const language = plan.list.find((entry) => entry.code === code);
  if (!language) throw new ContentError(`This site has no language "${code}". Its languages are: ${plan.list.map((entry) => entry.code).join(", ")}.`);
  const own = settingsStorageKey(key, code);
  if (code === plan.main) {
    // The main language uses the plain version, unless it was once another
    // language's version (the main language can change) and so has its own.
    const [row] = await getDb().select({ key: table.key }).from(table).where(eq(table.key, own)).limit(1);
    return { key: row ? own : key, note: "" };
  }
  return { key: own, note: ` in ${language.name}` };
}

/** Reads a setting as the admin screen and chat show it: for one language, or else for the main one. */
export async function getSettingsFor<K extends SettingsKey>(key: K, locale?: string): Promise<SettingsValues[K]> {
  if (!isTranslatedSetting(key)) return getSettings(key);
  return getSettings(key, locale ?? (await getLanguagePlan()).main);
}

export async function listSettingsVersions(key: SettingsKey, locale?: string) {
  const storage = await storageFor(key, locale);
  return getDb()
    .select()
    .from(history)
    .where(eq(history.key, storage.key))
    .orderBy(desc(history.number))
    .limit(50);
}

/** Puts an earlier value back. Saved as a new version, so it can be undone. */
export async function rollbackSettings(actor: Actor, key: SettingsKey, versionNumber: number, locale?: string) {
  await requireSettingsAccess(actor, key);
  const storage = await storageFor(key, locale);
  const number = await getDb().transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(history)
      .where(and(eq(history.key, storage.key), eq(history.number, versionNumber)));
    if (!target) throw new ContentError(`There is no version ${versionNumber} of this setting.`);
    const value = withDefaults(key, target.value);
    if (key === "languages") await followNewCodes(tx, value as LanguageSettings);
    return store(tx, actor, storage.key, value);
  });
  await logActivity({
    actor,
    channel: actor.channel,
    action: "settings.rolled_back",
    summary: `Rolled the ${SETTINGS[key].label.toLowerCase()}${storage.note} back to version ${versionNumber} (saved as version ${number}).`,
    details: { key: storage.key, restored: versionNumber, version: number },
  });
  refreshPublicSite();
}
