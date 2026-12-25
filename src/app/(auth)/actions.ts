"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { z } from "zod";
import { MIN_PASSWORD_LENGTH, getAuth } from "@/lib/auth";
import {
  createInvitation,
  findPendingInvitationByToken,
} from "@/lib/auth/invitations";
import { runWithApprovedInvitation } from "@/lib/auth/invite-scope";
import { secretsMatch } from "@/lib/auth/tokens";
import { enabledSocialProviders, getEnv } from "@/lib/env";
import { logActivity } from "@/lib/activity";
import { countUsers } from "@/lib/users";

/**
 * What a form shows after it was sent and something was wrong. `values`
 * carries back what the person typed (never passwords or codes), so they
 * do not have to type it again.
 */
export type FormState =
  | { error: string; values?: { name?: string; email?: string } }
  | undefined;

function typed(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`)
  .max(128, "That password is too long.");

const nameSchema = z.string().trim().min(1, "Enter your name.").max(100);

function firstProblem(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the form and try again.";
}

function describeAuthError(error: unknown): string {
  if (error instanceof APIError) {
    if (error.status === "TOO_MANY_REQUESTS" || error.statusCode === 429) {
      return "Too many attempts. Wait a minute and try again.";
    }
    const code = (error.body as { code?: string } | undefined)?.code;
    if (code === "PASSWORD_TOO_SHORT") {
      return `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`;
    }
    if (code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" || code === "USER_ALREADY_EXISTS") {
      return "An account with that email address already exists. Sign in instead.";
    }
  }
  return "Something went wrong. Try again.";
}

export async function signInWithPassword(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = z
    .object({ email: z.email("Enter your email address."), password: z.string().min(1, "Enter your password.") })
    .safeParse({ email: formData.get("email"), password: formData.get("password") });
  const values = { email: typed(formData, "email") };
  if (!parsed.success) return { error: firstProblem(parsed.error), values };

  // Set when an AI assistant sent the person here to sign in. It is signed
  // by this site, and the sign-in library checks that signature.
  const oauthQuery = typed(formData, "oauth_query");
  let next = "/admin";
  try {
    const result = await getAuth().api.signInEmail({
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
        ...(oauthQuery ? { oauth_query: oauthQuery } : {}),
      },
      headers: await headers(),
    });
    next = continueTo(result) ?? next;
  } catch (error) {
    const location = redirectTarget(error);
    if (location) redirect(location);
    if (error instanceof APIError && error.statusCode === 429) {
      return { error: describeAuthError(error), values };
    }
    if (oauthQuery && error instanceof APIError && error.statusCode === 400) {
      return {
        error: "This sign-in request from your assistant has expired. Go back to the assistant and connect again.",
        values,
      };
    }
    // One message for every other failure, so it does not reveal whether
    // the email address has an account.
    return { error: "The email address or password is not correct.", values };
  }
  redirect(next);
}

/** Where the sign-in library wants the browser to go next, if anywhere. */
function continueTo(result: unknown): string | undefined {
  const url = (result as { url?: unknown } | null)?.url;
  return typeof url === "string" && url ? url : undefined;
}

function redirectTarget(error: unknown): string | undefined {
  if (!(error instanceof APIError) || error.statusCode !== 302) return undefined;
  const headersOf = error.headers as Headers | Record<string, string> | undefined;
  const location =
    headersOf instanceof Headers ? headersOf.get("location") : headersOf?.location ?? headersOf?.Location;
  return location || undefined;
}

/** The person's answer on the consent page shown before an assistant connects. */
export async function answerConsent(formData: FormData): Promise<void> {
  const accept = formData.get("answer") === "allow";
  let next: string | undefined;
  try {
    const result = await getAuth().api.oauth2Consent({
      body: { accept, oauth_query: typed(formData, "oauth_query") },
      headers: await headers(),
    });
    next = continueTo(result);
  } catch (error) {
    next = redirectTarget(error);
    if (!next) redirect("/consent?error=expired");
  }
  redirect(next ?? "/admin");
}

export async function signInWithProvider(formData: FormData): Promise<void> {
  const provider = String(formData.get("provider") ?? "");
  const enabled = enabledSocialProviders();
  if (provider !== "google" && provider !== "github") redirect("/sign-in?error=provider");
  if (!enabled.includes(provider)) redirect("/sign-in?error=provider");

  const result = await getAuth().api.signInSocial({
    body: {
      provider,
      ...(typed(formData, "oauth_query") ? { oauth_query: typed(formData, "oauth_query") } : {}),
      callbackURL: "/admin",
      errorCallbackURL: "/sign-in",
    },
    headers: await headers(),
  });
  if (!result.url) redirect("/sign-in?error=provider");
  redirect(result.url);
}

/**
 * Ends the session. The sign-out button then reloads the browser, so
 * nothing from the signed-in screens stays in memory.
 */
export async function signOut(): Promise<void> {
  await getAuth().api.signOut({ headers: await headers() });
}

/** First run only: creates the first super admin, using the setup code. */
export async function createFirstAdmin(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = z
    .object({
      setupToken: z.string().min(1, "Enter the setup code."),
      name: nameSchema,
      email: z.email("Enter your email address."),
      password: passwordSchema,
    })
    .safeParse({
      setupToken: formData.get("setupToken"),
      name: formData.get("name"),
      email: formData.get("email"),
      password: formData.get("password"),
    });
  const values = { name: typed(formData, "name"), email: typed(formData, "email") };
  if (!parsed.success) return { error: firstProblem(parsed.error), values };

  const expected = getEnv().SETUP_TOKEN;
  if (!expected) {
    return { error: "Setup is turned off. Set SETUP_TOKEN in the site settings first.", values };
  }
  if (!secretsMatch(parsed.data.setupToken, expected)) {
    return { error: "That setup code is not correct.", values };
  }
  if ((await countUsers()) > 0) {
    return { error: "This site is already set up. Sign in instead.", values };
  }

  const invitation = await createInvitation({
    email: parsed.data.email,
    role: "super_admin",
    invitedByUserId: null,
  });

  try {
    await runWithApprovedInvitation(
      { email: parsed.data.email.toLowerCase(), invitationId: invitation.id },
      async () =>
        getAuth().api.signUpEmail({
          body: {
            name: parsed.data.name,
            email: parsed.data.email,
            password: parsed.data.password,
          },
          headers: await headers(),
        }),
    );
  } catch (error) {
    return { error: describeAuthError(error), values };
  }

  await logActivity({
    channel: "system",
    action: "site.setup",
    summary: `The site was set up. ${parsed.data.email.toLowerCase()} is the first super admin.`,
  });
  redirect("/admin");
}

/** Creates an account from an invitation link, with a password. */
export async function acceptInvitation(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = z
    .object({
      token: z.string().min(1),
      name: nameSchema,
      password: passwordSchema,
    })
    .safeParse({
      token: formData.get("token"),
      name: formData.get("name"),
      password: formData.get("password"),
    });
  const values = { name: typed(formData, "name") };
  if (!parsed.success) return { error: firstProblem(parsed.error), values };

  const invitation = await findPendingInvitationByToken(parsed.data.token);
  if (!invitation) {
    return { error: "This invitation is no longer valid. Ask for a new one.", values };
  }

  try {
    await runWithApprovedInvitation(
      { email: invitation.email, invitationId: invitation.id },
      async () =>
        getAuth().api.signUpEmail({
          body: {
            name: parsed.data.name,
            email: invitation.email,
            password: parsed.data.password,
          },
          headers: await headers(),
        }),
    );
  } catch (error) {
    return { error: describeAuthError(error), values };
  }
  redirect("/admin");
}
