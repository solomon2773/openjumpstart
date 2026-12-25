import { createHash } from "node:crypto";
import { createLimiter } from "@/lib/audience/rules";
import { ContentError } from "@/lib/content/types";
import { startDonation } from "@/lib/donations/service";
import { getEnv } from "@/lib/env";

// At most 12 donation attempts in 10 minutes from one network address.
const allow = createLimiter(12, 10 * 60_000);

function visitorKey(request: Request): string {
  const address =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(address).digest("base64url").slice(0, 16);
}

/**
 * Starts a donation and sends the donor to Stripe's or PayPal's own
 * payment page. The donation form calls this in the background and gets
 * the address back; without scripts, the browser is redirected instead.
 */
export async function POST(request: Request) {
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  const site = getEnv().SITE_URL.replace(/\/$/, "");
  const fail = (message: string, status: number) =>
    wantsJson
      ? Response.json({ error: message }, { status })
      : new Response(null, { status: 303, headers: { location: `${site}/donate?problem=1` } });

  if (!allow(visitorKey(request))) {
    return fail("Too many attempts from here just now. Please try again in a few minutes.", 429);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("The form could not be read.", 400);
  }
  const custom = String(form.get("custom") ?? "").trim();
  try {
    const url = await startDonation({
      amount: custom || form.get("amount"),
      monthly: form.get("frequency") === "monthly",
      provider: form.get("provider"),
      projectSlug: String(form.get("project") ?? "") || undefined,
    });
    return wantsJson ? Response.json({ url }) : new Response(null, { status: 303, headers: { location: url } });
  } catch (error) {
    if (error instanceof ContentError) return fail(error.message, 400);
    console.error("openjumpstart: a donation could not be started.", error);
    return fail("The payment service could not be reached. Please try again in a moment.", 502);
  }
}
