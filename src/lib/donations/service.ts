import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { type Actor, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { refreshPublicSite } from "@/lib/content/service";
import { ContentError } from "@/lib/content/types";
import { getDb, schema } from "@/lib/db";
import { readSecret } from "@/lib/secrets";
import { getSettings } from "@/lib/settings/service";
import { capturePayPalOrder, createPayPalOrder, paypalReady } from "./paypal";
import { formatMoney, isCurrency, parseAmount } from "./rules";
import { type StripeOutcome, createStripeCheckout } from "./stripe";

const table = schema.donations;
export type Donation = typeof table.$inferSelect;

/** Which payment services have their keys in place. */
export async function readyProviders(): Promise<{ stripe: boolean; paypal: boolean }> {
  const [stripe, paypal] = await Promise.all([readSecret("stripe_secret_key"), paypalReady()]);
  return { stripe: Boolean(stripe), paypal };
}

/**
 * Starts a donation: checks the amount, creates the payment page at
 * Stripe or PayPal, records it as started and returns where to send the
 * donor. Nothing is counted as received until the payment service
 * confirms it.
 */
export async function startDonation(input: {
  amount: unknown;
  monthly: boolean;
  provider: unknown;
  projectSlug?: string;
}): Promise<string> {
  const [settings, site] = await Promise.all([getSettings("donations"), getSettings("site")]);
  if (settings.mode !== "form") throw new ContentError("Online donations are not open right now.");
  const currency = isCurrency(settings.currency) ? settings.currency : "usd";
  const amount = parseAmount(input.amount);
  if ("problem" in amount) throw new ContentError(amount.problem);
  const suggested = settings.amounts.some((entry) => Math.round(entry.amount * 100) === amount.cents);
  if (!settings.allowCustom && !suggested) throw new ContentError("Choose one of the amounts shown.");
  if (input.provider !== "stripe" && input.provider !== "paypal") {
    throw new ContentError("Choose how you would like to pay.");
  }
  if (input.monthly && (!settings.allowMonthly || input.provider !== "stripe")) {
    throw new ContentError("Monthly donations are made by card. Choose the card option.");
  }

  let project: { id: string; title: string } | null = null;
  if (input.projectSlug) {
    const items = schema.contentItems;
    const [row] = await getDb()
      .select({ id: items.id, published: items.published })
      .from(items)
      .where(and(eq(items.type, "project"), eq(items.slug, input.projectSlug)))
      .limit(1);
    const title = (row?.published as { title?: string } | null)?.title;
    if (!row || !title) throw new ContentError("That donation project is not open.");
    project = { id: row.id, title };
  }

  const id = randomUUID();
  const name = project ? `${project.title} (${site.name})` : `Donation to ${site.name}`;
  const started =
    input.provider === "stripe"
      ? await createStripeCheckout({ donationId: id, cents: amount.cents, currency, monthly: input.monthly, name, projectId: project?.id ?? null })
      : await createPayPalOrder({ donationId: id, cents: amount.cents, currency, name, brand: site.name, mode: settings.paypalMode });
  if (!started) throw new ContentError("That way of paying is not available right now. Please try the other one.");

  await getDb().insert(table).values({
    id,
    provider: input.provider,
    providerRef: started.ref,
    amount: amount.cents,
    currency,
    monthly: input.monthly,
    projectId: project?.id ?? null,
    projectTitle: project?.title ?? "",
  });
  return started.url;
}

async function markPaid(
  provider: "stripe" | "paypal",
  ref: string,
  paid: { cents: number; currency: string; name: string; email: string },
): Promise<void> {
  const rows = await getDb()
    .update(table)
    .set({
      status: "paid",
      paidAt: new Date(),
      // What the payment service says was paid is what counts.
      ...(paid.cents > 0 ? { amount: paid.cents } : {}),
      ...(paid.currency ? { currency: paid.currency } : {}),
      donorName: paid.name.slice(0, 200),
      donorEmail: paid.email.slice(0, 254),
    })
    .where(and(eq(table.provider, provider), eq(table.providerRef, ref), eq(table.status, "started")))
    .returning();
  const donation = rows[0];
  if (!donation) return; // Unknown, or already recorded: messages can arrive twice.
  await logActivity({
    channel: "system",
    action: "donation.received",
    summary: `Received a ${donation.monthly ? "monthly " : ""}donation of ${formatMoney(donation.amount, donation.currency)}${donation.projectTitle ? ` for "${donation.projectTitle}"` : ""}.`,
    details: { id: donation.id, provider },
  });
  refreshPublicSite();
}

/** Applies a verified message from Stripe to the donation records. */
export async function applyStripeOutcome(outcome: StripeOutcome): Promise<void> {
  switch (outcome.kind) {
    case "paid":
      return markPaid("stripe", outcome.ref, outcome);
    case "failed":
      await getDb()
        .update(table)
        .set({ status: "failed" })
        .where(and(eq(table.provider, "stripe"), eq(table.providerRef, outcome.ref), eq(table.status, "started")));
      return;
    case "renewal": {
      const [first] = await getDb().select().from(table).where(eq(table.id, outcome.donationId)).limit(1);
      if (!first) return;
      const inserted = await getDb()
        .insert(table)
        .values({
          id: randomUUID(),
          provider: "stripe",
          providerRef: outcome.ref,
          status: "paid",
          amount: outcome.cents,
          currency: outcome.currency || first.currency,
          monthly: true,
          projectId: first.projectId,
          projectTitle: first.projectTitle,
          donorName: (outcome.name || first.donorName).slice(0, 200),
          donorEmail: (outcome.email || first.donorEmail).slice(0, 254),
          paidAt: new Date(),
        })
        .onConflictDoNothing()
        .returning({ id: table.id });
      if (inserted.length > 0) refreshPublicSite();
      return;
    }
    case "refunded": {
      const rows = await getDb()
        .update(table)
        .set({ status: "refunded" })
        .where(and(eq(table.id, outcome.donationId), eq(table.status, "paid")))
        .returning({ id: table.id });
      if (rows.length > 0) refreshPublicSite();
      return;
    }
    case "ignored":
      return;
  }
}

/** Called when a donor comes back from PayPal. Collects the money once. */
export async function finishPayPalDonation(orderId: string): Promise<boolean> {
  const [row] = await getDb()
    .select()
    .from(table)
    .where(and(eq(table.provider, "paypal"), eq(table.providerRef, orderId)))
    .limit(1);
  if (!row) return false;
  if (row.status === "paid") return true;
  if (row.status !== "started") return false;
  const settings = await getSettings("donations");
  const captured = await capturePayPalOrder(orderId, settings.paypalMode);
  if (!captured) return false;
  await markPaid("paypal", orderId, captured);
  return true;
}

/** What each project has received through the site, in cents. */
export async function raisedByProject(): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({ projectId: table.projectId, total: sql<string>`coalesce(sum(${table.amount}), 0)` })
    .from(table)
    .where(eq(table.status, "paid"))
    .groupBy(table.projectId);
  return Object.fromEntries(rows.flatMap((row) => (row.projectId ? [[row.projectId, Number(row.total)]] : [])));
}

export async function listDonations(
  actor: Actor,
  options: { limit?: number } = {},
): Promise<{ rows: Donation[]; totals: { currency: string; total: number; count: number }[] }> {
  await requireCan(actor, "donations.view");
  const rows = await getDb()
    .select()
    .from(table)
    .where(sql`${table.status} <> 'started'`)
    .orderBy(desc(table.createdAt))
    .limit(Math.min(options.limit ?? 200, 100_000));
  const totals = await getDb()
    .select({
      currency: table.currency,
      total: sql<string>`coalesce(sum(${table.amount}), 0)`,
      count: sql<string>`count(*)`,
    })
    .from(table)
    .where(eq(table.status, "paid"))
    .groupBy(table.currency);
  return {
    rows,
    totals: totals.map((entry) => ({ currency: entry.currency, total: Number(entry.total), count: Number(entry.count) })),
  };
}

export async function exportDonations(actor: Actor): Promise<Donation[]> {
  const { rows } = await listDonations(actor, { limit: 100_000 });
  await logActivity({
    actor,
    channel: actor.channel,
    action: "donations.exported",
    summary: `Exported the donation records (${rows.length}).`,
  });
  return rows;
}
