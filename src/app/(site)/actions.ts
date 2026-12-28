"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createLimiter } from "@/lib/audience/rules";
import { subscribe, unsubscribeByToken } from "@/lib/audience/service";
import { ContentError } from "@/lib/content/types";
import { wordsFor } from "@/lib/site/words";

/** Actions a visitor can take on the public site, without signing in. */

export type VisitorResult = { ok: boolean; message: string } | undefined;

// At most 5 sign-ups in 10 minutes from one network address.
const allowSignUp = createLimiter(5, 10 * 60_000);

/** A short fingerprint of the visitor's address. The address itself is not kept. */
async function visitorKey(): Promise<string> {
  const list = await headers();
  const address = list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip") || "unknown";
  return createHash("sha256").update(address).digest("base64url").slice(0, 16);
}

export async function joinMailingList(_previous: VisitorResult, formData: FormData): Promise<VisitorResult> {
  // The form says which language its page is in. Anything else typed there just gives English.
  const words = wordsFor(String(formData.get("language") ?? "").slice(0, 12));
  const thanks = { ok: true, message: words.onTheList };
  // A field people never see. Only automated form-fillers complete it.
  if (String(formData.get("website") ?? "") !== "") return thanks;
  if (!allowSignUp(await visitorKey())) {
    return { ok: false, message: words.tooManySignUps };
  }
  try {
    await subscribe({
      email: formData.get("email"),
      name: formData.get("name"),
      source: String(formData.get("source") ?? ""),
    });
  } catch (error) {
    if (error instanceof ContentError) return { ok: false, message: error.message };
    throw error;
  }
  // The same answer whether or not the address was already on the list.
  return thanks;
}

export async function leaveMailingList(_previous: VisitorResult, formData: FormData): Promise<VisitorResult> {
  const done = await unsubscribeByToken(String(formData.get("token") ?? ""));
  return done
    ? { ok: true, message: "You have been taken off the mailing list. You will not hear from us again." }
    : { ok: false, message: "This link is not valid any more." };
}
