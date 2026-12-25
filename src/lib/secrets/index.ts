import "server-only";
import { eq } from "drizzle-orm";
import { type Actor, NotAllowedError, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { ContentError } from "@/lib/content/types";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { decryptText, encryptText } from "./crypto";

/**
 * Keys for outside services. Each can come from the server's environment
 * (for people who prefer to manage keys there) or be saved, encrypted, from
 * the admin screen. The environment wins when both are set.
 *
 * A key can be saved and replaced, but it is never shown again, and chat
 * assistants can neither read nor change one.
 */
export const SECRETS = {
  stripe_secret_key: { label: "Stripe secret key", env: "STRIPE_SECRET_KEY", starts: ["sk_", "rk_"] },
  stripe_webhook_secret: { label: "Stripe webhook signing secret", env: "STRIPE_WEBHOOK_SECRET", starts: ["whsec_"] },
  paypal_client_id: { label: "PayPal client ID", env: "PAYPAL_CLIENT_ID", starts: [] },
  paypal_client_secret: { label: "PayPal secret", env: "PAYPAL_CLIENT_SECRET", starts: [] },
  ai_api_key: { label: "AI provider key", env: "AI_API_KEY", starts: [] },
  ai_secret_access_key: { label: "Amazon secret access key", env: "AI_SECRET_ACCESS_KEY", starts: [] },
} as const satisfies Record<string, { label: string; env: string; starts: readonly string[] }>;

export type SecretName = keyof typeof SECRETS;

export function isSecretName(value: unknown): value is SecretName {
  return typeof value === "string" && value in SECRETS;
}

const table = schema.secrets;

/** The key itself, for use on the server only. Null when none is set. */
export async function readSecret(name: SecretName): Promise<string | null> {
  const fromEnv = process.env[SECRETS[name].env]?.trim();
  if (fromEnv) return fromEnv;
  const [row] = await getDb().select().from(table).where(eq(table.name, name)).limit(1);
  if (!row) return null;
  return decryptText(row.ciphertext, getEnv().AUTH_SECRET);
}

export type SecretStatus = {
  name: SecretName;
  label: string;
  /** Where the key in use comes from. */
  source: "environment" | "saved" | "unreadable" | "none";
  /** The last four characters of a saved key. */
  hint: string;
};

export async function secretStatuses(names: SecretName[]): Promise<SecretStatus[]> {
  const rows = await getDb().select().from(table);
  return names.map((name) => {
    const row = rows.find((entry) => entry.name === name);
    const fromEnv = Boolean(process.env[SECRETS[name].env]?.trim());
    const readable = row ? decryptText(row.ciphertext, getEnv().AUTH_SECRET) !== null : false;
    return {
      name,
      label: SECRETS[name].label,
      source: fromEnv ? "environment" : row ? (readable ? "saved" : "unreadable") : "none",
      hint: fromEnv ? "" : (row?.hint ?? ""),
    };
  });
}

async function requireKeyAccess(actor: Actor) {
  if (actor.channel !== "admin") {
    throw new NotAllowedError("Keys can only be changed in the admin screen.");
  }
  await requireCan(actor, "settings.manage");
}

export async function saveSecret(actor: Actor, name: SecretName, value: string): Promise<void> {
  await requireKeyAccess(actor);
  const key = value.trim();
  if (key.length < 8 || key.length > 4000 || /\s/.test(key)) {
    throw new ContentError(`That does not look like a ${SECRETS[name].label.toLowerCase()}.`);
  }
  const starts: readonly string[] = SECRETS[name].starts;
  if (starts.length > 0 && !starts.some((start) => key.startsWith(start))) {
    throw new ContentError(`A ${SECRETS[name].label.toLowerCase()} starts with ${starts.join(" or ")}.`);
  }
  const values = {
    ciphertext: encryptText(key, getEnv().AUTH_SECRET),
    hint: key.slice(-4),
    updatedByEmail: actor.email,
    updatedAt: new Date(),
  };
  await getDb().insert(table).values({ name, ...values }).onConflictDoUpdate({ target: table.name, set: values });
  await logActivity({
    actor,
    channel: actor.channel,
    action: "secret.saved",
    summary: `Saved a new ${SECRETS[name].label}.`,
    details: { name },
  });
}

export async function clearSecret(actor: Actor, name: SecretName): Promise<void> {
  await requireKeyAccess(actor);
  await getDb().delete(table).where(eq(table.name, name));
  await logActivity({
    actor,
    channel: actor.channel,
    action: "secret.removed",
    summary: `Removed the saved ${SECRETS[name].label}.`,
    details: { name },
  });
}
