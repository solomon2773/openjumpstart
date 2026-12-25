import { applyStripeOutcome } from "@/lib/donations/service";
import { readStripeEvent } from "@/lib/donations/stripe";

/**
 * Stripe calls this address when a payment succeeds, fails or is
 * refunded. Every message is signed; unsigned or wrongly signed messages
 * are refused, so nobody can fake a donation.
 */
export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature.", { status: 400 });
  const body = await request.text();
  let outcome: Awaited<ReturnType<typeof readStripeEvent>>;
  try {
    outcome = await readStripeEvent(body, signature);
  } catch {
    return new Response("The signature is not valid.", { status: 400 });
  }
  if (outcome === "not_set_up") return new Response("Stripe is not set up on this site.", { status: 503 });
  await applyStripeOutcome(outcome);
  return Response.json({ received: true });
}
