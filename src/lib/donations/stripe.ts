import "server-only";
import Stripe from "stripe";
import { getEnv } from "@/lib/env";
import { readSecret } from "@/lib/secrets";

/**
 * Card donations through Stripe's own hosted payment page. Card details
 * never touch this site.
 */
async function client(): Promise<Stripe | null> {
  const key = await readSecret("stripe_secret_key");
  if (!key) return null;
  // STRIPE_API_BASE points the app at a stand-in for Stripe. It exists for
  // automated tests (for example Stripe's own "stripe-mock") and is never
  // set on a real site.
  const base = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
  return new Stripe(key, {
    maxNetworkRetries: 2,
    timeout: 20_000,
    appInfo: { name: "openjumpstart", url: "https://github.com/solomon2773/openjumpstart" },
    ...(base
      ? { host: base.hostname, port: base.port, protocol: base.protocol === "http:" ? "http" : "https" }
      : {}),
  });
}

export type CheckoutRequest = {
  donationId: string;
  cents: number;
  currency: string;
  monthly: boolean;
  /** What the donor sees on the payment page, for example "Donation to Our Org". */
  name: string;
  projectId: string | null;
};

/** Creates the hosted payment page and returns its address and Stripe's id for it. */
export async function createStripeCheckout(request: CheckoutRequest): Promise<{ url: string; ref: string } | null> {
  const stripe = await client();
  if (!stripe) return null;
  const site = getEnv().SITE_URL.replace(/\/$/, "");
  const metadata = { donation_id: request.donationId, project_id: request.projectId ?? "" };
  const session = await stripe.checkout.sessions.create(
    {
      mode: request.monthly ? "subscription" : "payment",
      ...(request.monthly ? {} : { submit_type: "donate" as const }),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: request.currency,
            unit_amount: request.cents,
            product_data: { name: request.name.slice(0, 250) },
            ...(request.monthly ? { recurring: { interval: "month" as const } } : {}),
          },
        },
      ],
      success_url: `${site}/donate/thanks`,
      cancel_url: `${site}/donate`,
      client_reference_id: request.donationId,
      metadata,
      ...(request.monthly ? { subscription_data: { metadata } } : { payment_intent_data: { metadata } }),
    },
    { idempotencyKey: `donation-${request.donationId}` },
  );
  return session.url ? { url: session.url, ref: session.id } : null;
}

export type StripeOutcome =
  | { kind: "paid"; ref: string; cents: number; currency: string; name: string; email: string }
  | { kind: "failed"; ref: string }
  | { kind: "renewal"; ref: string; donationId: string; cents: number; currency: string; name: string; email: string }
  | { kind: "refunded"; donationId: string }
  | { kind: "ignored" };

type Loose = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const record = (value: unknown): Loose => (typeof value === "object" && value !== null ? (value as Loose) : {});

/**
 * Checks that a message really came from Stripe (it is signed with the
 * webhook secret) and says what it means for the donation records.
 * Throws when the signature is wrong.
 */
export async function readStripeEvent(rawBody: string, signature: string): Promise<StripeOutcome | "not_set_up"> {
  const secret = await readSecret("stripe_webhook_secret");
  const stripe = await client();
  if (!secret || !stripe) return "not_set_up";
  const event = await stripe.webhooks.constructEventAsync(rawBody, signature, secret);
  const object = record(event.data.object);

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      // Bank payments complete later; they report "unpaid" here first.
      if (object.payment_status !== "paid" && object.payment_status !== "no_payment_required") {
        return { kind: "ignored" };
      }
      const customer = record(object.customer_details);
      return {
        kind: "paid",
        ref: text(object.id),
        cents: Number(object.amount_total ?? 0),
        currency: text(object.currency),
        name: text(customer.name),
        email: text(customer.email),
      };
    }
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired":
      return { kind: "failed", ref: text(object.id) };
    case "invoice.paid": {
      // The first month is recorded by the checkout message above.
      if (object.billing_reason !== "subscription_cycle") return { kind: "ignored" };
      const parent = record(record(object.parent).subscription_details);
      const metadata = record(parent.metadata ?? record(object.subscription_details).metadata);
      const donationId = text(metadata.donation_id);
      if (!donationId) return { kind: "ignored" };
      return {
        kind: "renewal",
        ref: text(object.id),
        donationId,
        cents: Number(object.amount_paid ?? 0),
        currency: text(object.currency),
        name: text(object.customer_name),
        email: text(object.customer_email),
      };
    }
    case "charge.refunded": {
      const donationId = text(record(object.metadata).donation_id);
      return object.refunded === true && donationId ? { kind: "refunded", donationId } : { kind: "ignored" };
    }
    default:
      return { kind: "ignored" };
  }
}
