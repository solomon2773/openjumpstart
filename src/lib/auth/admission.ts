import { normalizeEmail } from "./tokens";

/**
 * The rule that decides who may create an account.
 *
 * openjumpstart is invitation only. A new account is allowed in exactly two
 * cases:
 *
 * 1. Password sign-up that our own server code approved a moment ago,
 *    because the person opened a valid invitation link (or the one-time
 *    setup page). The public sign-up address is never enough by itself.
 * 2. Sign-up through Google or GitHub, when that service confirms the email
 *    address and there is a pending invitation for exactly that address.
 *
 * Everything else is refused. This file has no database or framework code
 * so the rule can be tested directly.
 */

export type AdmissionRequest = {
  /** What the sign-in library is about to do. */
  action: "create-user" | "link-account" | "sign-in" | (string & {});
  /** How the person is signing in. */
  method: string;
  email: string | null | undefined;
  /** Whether the outside sign-in service says the address is confirmed. */
  emailVerified: boolean;
};

export type AdmissionDependencies = {
  /** The email our server code approved for password sign-up, if any. */
  approvedEmail: string | undefined;
  hasPendingInvitation: (email: string) => Promise<boolean>;
};

export type AdmissionResult =
  | { allowed: true }
  | { allowed: false; error: string; description: string };

const REFUSED: AdmissionResult = {
  allowed: false,
  error: "invitation_required",
  description:
    "You need an invitation to create an account. Ask a site admin to invite you.",
};

export async function decideAdmission(
  request: AdmissionRequest,
  deps: AdmissionDependencies,
): Promise<AdmissionResult> {
  // People who already have an account are not re-checked here.
  if (request.action !== "create-user") return { allowed: true };

  if (!request.email) return REFUSED;
  const email = normalizeEmail(request.email);

  if (request.method === "email-password") {
    const approved = deps.approvedEmail
      ? normalizeEmail(deps.approvedEmail)
      : undefined;
    return approved === email ? { allowed: true } : REFUSED;
  }

  if (request.method === "oauth") {
    if (!request.emailVerified) {
      return {
        allowed: false,
        error: "email_not_verified",
        description:
          "That account's email address is not confirmed, so it cannot be used to sign in here.",
      };
    }
    return (await deps.hasPendingInvitation(email)) ? { allowed: true } : REFUSED;
  }

  return REFUSED;
}
