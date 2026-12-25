import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AcceptInvitationForm } from "@/components/auth-forms";
import { AuthShell, FormPlaceholder, ProviderButtons } from "@/components/auth-shell";
import { Notice, buttonClass } from "@/components/ui";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth";
import { findPendingInvitationByToken } from "@/lib/auth/invitations";
import { enabledSocialProviders } from "@/lib/env";
import { LEVEL_LABELS, isLevel } from "@/lib/permissions";

export const metadata: Metadata = {
  title: "Accept your invitation",
  // Invitation links are private, so keep them out of search engines.
  robots: { index: false, follow: false },
};

type Params = Promise<{ token: string }>;

export default function InvitePage({ params }: { params: Params }) {
  return (
    <AuthShell title="Accept your invitation">
      <Suspense fallback={<FormPlaceholder />}>
        <InvitePanel params={params} />
      </Suspense>
    </AuthShell>
  );
}

async function InvitePanel({ params }: { params: Params }) {
  // Check the invitation when someone visits, never ahead of time.
  await connection();
  const { token } = await params;
  const invitation = await findPendingInvitationByToken(token);

  if (!invitation) {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="bad">
          This invitation is no longer valid. It may have expired, been used already, or
          been replaced by a newer one. Ask a site admin for a new invitation.
        </Notice>
        <Link href="/sign-in" className={buttonClass("outline")}>
          Go to sign in
        </Link>
      </div>
    );
  }

  const level = isLevel(invitation.role) ? LEVEL_LABELS[invitation.role] : invitation.role;
  const providers = enabledSocialProviders();

  return (
    <div className="flex flex-col gap-5">
      <p className="text-body">
        You are invited to help manage this website as <strong>{level}</strong>, using{" "}
        <strong>{invitation.email}</strong>.
      </p>
      {providers.length > 0 ? (
        <p className="text-sm text-muted">
          To use Google or GitHub, pick the account with that same email address.
        </p>
      ) : null}
      <ProviderButtons providers={providers} />
      <AcceptInvitationForm
        token={token}
        email={invitation.email}
        minPasswordLength={MIN_PASSWORD_LENGTH}
      />
    </div>
  );
}
