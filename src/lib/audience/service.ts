import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { type Actor, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { ContentError } from "@/lib/content/types";
import { getDb, schema } from "@/lib/db";
import { cleanEmail } from "./rules";

const table = schema.subscribers;

export type Subscriber = typeof table.$inferSelect;

/**
 * Adds a visitor to the mailing list. Signing up again, or after having
 * unsubscribed, simply puts the person back on the list.
 */
export async function subscribe(input: { email: unknown; name?: unknown; source?: string }): Promise<void> {
  const email = cleanEmail(input.email);
  if (!email) throw new ContentError("That does not look like an email address.");
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 120) : "";
  await getDb()
    .insert(table)
    .values({
      id: randomUUID(),
      email,
      name,
      token: randomBytes(24).toString("base64url"),
      source: (input.source ?? "").slice(0, 200),
    })
    .onConflictDoUpdate({
      target: table.email,
      set: { status: "subscribed", unsubscribedAt: null, ...(name ? { name } : {}) },
    });
}

/** Looks up an unsubscribe link. Returns only what the page needs to show. */
export async function findByToken(token: string): Promise<{ email: string; status: string } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [row] = await getDb()
    .select({ email: table.email, status: table.status })
    .from(table)
    .where(eq(table.token, token))
    .limit(1);
  return row ?? null;
}

export async function unsubscribeByToken(token: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return false;
  const rows = await getDb()
    .update(table)
    .set({ status: "unsubscribed", unsubscribedAt: new Date() })
    .where(eq(table.token, token))
    .returning({ id: table.id });
  return rows.length > 0;
}

export async function listSubscribers(
  actor: Actor,
  options: { search?: string; limit?: number; offset?: number } = {},
): Promise<{ rows: Subscriber[]; subscribed: number; unsubscribed: number }> {
  await requireCan(actor, "mailing_list.view");
  const search = options.search?.trim();
  const pattern = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : null;
  const rows = await getDb()
    .select()
    .from(table)
    .where(pattern ? or(ilike(table.email, pattern), ilike(table.name, pattern)) : undefined)
    .orderBy(desc(table.createdAt))
    .limit(Math.min(options.limit ?? 200, 50_000))
    .offset(options.offset ?? 0);
  const totals = await getDb().select({ status: table.status, total: count() }).from(table).groupBy(table.status);
  const totalOf = (status: string) => totals.find((entry) => entry.status === status)?.total ?? 0;
  return { rows, subscribed: totalOf("subscribed"), unsubscribed: totalOf("unsubscribed") };
}

/** Removes a person and their details from the list completely. */
export async function removeSubscriber(actor: Actor, id: string): Promise<void> {
  await requireCan(actor, "mailing_list.view");
  const rows = await getDb().delete(table).where(eq(table.id, id)).returning({ id: table.id });
  if (rows.length === 0) throw new ContentError("That person is not on the list.");
  // The address itself is left out of the log on purpose.
  await logActivity({
    actor,
    channel: actor.channel,
    action: "mailing_list.removed",
    summary: "Removed one person from the mailing list.",
  });
}

/** Everyone still subscribed, for a spreadsheet export. */
export async function exportSubscribers(actor: Actor): Promise<Subscriber[]> {
  await requireCan(actor, "mailing_list.view");
  const rows = await getDb()
    .select()
    .from(table)
    .where(and(eq(table.status, "subscribed")))
    .orderBy(desc(table.createdAt))
    .limit(200_000);
  await logActivity({
    actor,
    channel: actor.channel,
    action: "mailing_list.exported",
    summary: `Exported the mailing list (${rows.length} people).`,
  });
  return rows;
}
