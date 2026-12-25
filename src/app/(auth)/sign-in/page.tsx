import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PasswordSignInForm } from "@/components/auth-forms";
import { AuthShell, FormPlaceholder, ProviderButtons } from "@/components/auth-shell";
import { Notice } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/session";
import { enabledSocialProviders } from "@/lib/env";

export const metadata: Metadata = { title: "Sign in" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ERROR_MESSAGES: Record<string, string> = {
  invitation_required:
    "That account has no invitation. Use the email address your invitation was sent to, or ask a site admin to invite you.",
  email_not_verified:
    "That account's email address is not confirmed, so it cannot be used to sign in here.",
  account_not_linked:
    "An account with that email address already exists. Sign in with your password instead.",
  provider: "That sign-in service is not turned on for this site.",
};

function messageFor(code: string): string {
  return (
    ERROR_MESSAGES[code] ??
    ERROR_MESSAGES[code.replaceAll(" ", "_")] ??
    "Sign-in did not work. Try again."
  );
}

export default function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AuthShell title="Sign in" lead="Sign in to manage this website.">
      <Suspense fallback={<FormPlaceholder />}>
        <SignInPanel searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function SignInPanel({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (await getCurrentUser()) redirect("/admin");

  const error = typeof params.error === "string" ? params.error : undefined;
  return (
    <div className="flex flex-col gap-5">
      {error ? <Notice tone="bad">{messageFor(error)}</Notice> : null}
      <ProviderButtons providers={enabledSocialProviders()} />
      <PasswordSignInForm />
      <p className="text-sm text-muted">
        Accounts are by invitation only. If you have not been invited, ask a site admin.
      </p>
    </div>
  );
}
