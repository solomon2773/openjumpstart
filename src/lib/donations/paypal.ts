import "server-only";
import { getEnv } from "@/lib/env";
import { readSecret } from "@/lib/secrets";

/**
 * One-time donations through PayPal's own hosted page, using PayPal's
 * Orders API. The donor approves on paypal.com and comes back, and only
 * then is the money collected.
 */
function apiBase(mode: "live" | "sandbox"): string {
  // PAYPAL_API_BASE points the app at a stand-in for PayPal in automated
  // tests. It is never set on a real site.
  if (process.env.PAYPAL_API_BASE) return process.env.PAYPAL_API_BASE.replace(/\/$/, "");
  return mode === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
}

async function accessToken(base: string): Promise<string | null> {
  const [id, secret] = await Promise.all([readSecret("paypal_client_id"), readSecret("paypal_client_secret")]);
  if (!id || !secret) return null;
  const response = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`PayPal refused the account keys (status ${response.status}).`);
  const token = ((await response.json()) as { access_token?: string }).access_token;
  return token ?? null;
}

export async function paypalReady(): Promise<boolean> {
  const [id, secret] = await Promise.all([readSecret("paypal_client_id"), readSecret("paypal_client_secret")]);
  return Boolean(id && secret);
}

export type PayPalRequest = {
  donationId: string;
  cents: number;
  currency: string;
  name: string;
  brand: string;
  mode: "live" | "sandbox";
};

export async function createPayPalOrder(request: PayPalRequest): Promise<{ url: string; ref: string } | null> {
  const base = apiBase(request.mode);
  const token = await accessToken(base);
  if (!token) return null;
  const site = getEnv().SITE_URL.replace(/\/$/, "");
  const response = await fetch(`${base}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      // Makes a repeated request create one order, not two.
      "paypal-request-id": `donation-${request.donationId}`,
    },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: request.donationId,
          custom_id: request.donationId,
          description: request.name.slice(0, 127),
          amount: { currency_code: request.currency.toUpperCase(), value: (request.cents / 100).toFixed(2) },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: request.brand.slice(0, 127),
            shipping_preference: "NO_SHIPPING",
            user_action: "PAY_NOW",
            return_url: `${site}/donate/paypal-return`,
            cancel_url: `${site}/donate`,
          },
        },
      },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`PayPal could not start the donation (status ${response.status}).`);
  const order = (await response.json()) as { id?: string; links?: { rel: string; href: string }[] };
  const link = order.links?.find((entry) => entry.rel === "payer-action" || entry.rel === "approve");
  if (!order.id || !link || !/^https:\/\/|^http:\/\/127\.0\.0\.1/.test(link.href)) return null;
  return { url: link.href, ref: order.id };
}

/** Collects the money for an order the donor approved. */
export async function capturePayPalOrder(
  orderId: string,
  mode: "live" | "sandbox",
): Promise<{ cents: number; currency: string; name: string; email: string } | null> {
  if (!/^[A-Za-z0-9-]{6,40}$/.test(orderId)) return null;
  const base = apiBase(mode);
  const token = await accessToken(base);
  if (!token) return null;
  const response = await fetch(`${base}/v2/checkout/orders/${orderId}/capture`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "paypal-request-id": `capture-${orderId}`,
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) return null;
  const order = (await response.json()) as {
    status?: string;
    payer?: { email_address?: string; name?: { given_name?: string; surname?: string } };
    purchase_units?: { payments?: { captures?: { status?: string; amount?: { value?: string; currency_code?: string } }[] } }[];
  };
  const capture = order.purchase_units?.[0]?.payments?.captures?.[0];
  if (order.status !== "COMPLETED" || capture?.status !== "COMPLETED" || !capture.amount?.value) return null;
  return {
    cents: Math.round(Number(capture.amount.value) * 100),
    currency: (capture.amount.currency_code ?? "").toLowerCase(),
    name: [order.payer?.name?.given_name, order.payer?.name?.surname].filter(Boolean).join(" "),
    email: order.payer?.email_address ?? "",
  };
}
