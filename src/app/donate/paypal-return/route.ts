import { finishPayPalDonation } from "@/lib/donations/service";
import { getEnv } from "@/lib/env";

/** Where PayPal sends a donor back after they approve a donation. */
export async function GET(request: Request) {
  // The request is read first, so building the app needs no settings.
  const orderId = new URL(request.url).searchParams.get("token") ?? "";
  const site = getEnv().SITE_URL.replace(/\/$/, "");
  let done = false;
  try {
    done = await finishPayPalDonation(orderId);
  } catch (error) {
    console.error("openjumpstart: a PayPal donation could not be completed.", error);
  }
  return new Response(null, {
    status: 303,
    headers: { location: done ? `${site}/donate/thanks` : `${site}/donate?problem=2` },
  });
}
