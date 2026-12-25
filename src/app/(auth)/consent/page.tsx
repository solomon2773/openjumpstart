import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { answerConsent } from "@/app/(auth)/actions";
import { AuthShell, FormPlaceholder } from "@/components/auth-shell";
import { OAuthQueryField } from "@/components/oauth-query-field";
import { Button, Notice } from "@/components/ui";
import { getAuth } from "@/lib/auth";
import { requireUser } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { LEVEL_DESCRIPTIONS, LEVEL_LABELS } from "@/lib/permissions";

export const metadata: Metadata = {
  title: "Connect an assistant",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Shown when an AI assistant asks to connect to the site for the signed-in
 * person. Nothing is shared until the person presses Allow.
 */
export default function ConsentPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AuthShell title="Connect an assistant">
      <Suspense fallback={<FormPlaceholder />}>
        <ConsentPanel searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function ConsentPanel({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await requireUser();
  const clientId = typeof params.client_id === "string" ? params.client_id : "";
  if (params.error || !clientId || typeof params.sig !== "string") {
    return (
      <Notice tone="bad">
        This request from your assistant has expired or is not complete. Go back to the assistant
        and connect again.
      </Notice>
    );
  }

  // What the assistant says about itself. It is a claim, not proof, so it
  // is shown as plain text and its address is shown beside it.
  let name = "An assistant";
  let address = "";
  try {
    const client = (await getAuth().api.getOAuthClientPublic({
      query: { client_id: clientId },
      headers: await headers(),
    })) as { client_name?: string; client_uri?: string; redirect_uris?: string[] };
    name = client.client_name?.slice(0, 80) || name;
    const target = client.redirect_uris?.[0] ?? client.client_uri;
    address = target ? new URL(target).host : "";
  } catch {
    return (
      <Notice tone="bad">This assistant is not known to the site. Connect again from it.</Notice>
    );
  }

  const site = new URL(getEnv().SITE_URL).host;
  return (
    <div className="flex flex-col gap-5">
      <p>
        <strong>{name}</strong>
        {address ? <span className="text-muted"> ({address})</span> : null} is asking to manage{" "}
        <strong>{site}</strong> for you.
      </p>
      <div className="rounded-control bg-tint p-4 text-[15px]">
        <p>
          You are signed in as <strong>{user.email}</strong>, level{" "}
          <strong>{LEVEL_LABELS[user.role]}</strong>.
        </p>
        <p className="mt-2 text-body">
          The assistant will be able to do what your level allows, and nothing more:{" "}
          {LEVEL_DESCRIPTIONS[user.role].toLowerCase()} It can never see passwords, change people or
          permissions, touch payment accounts or delete anything for good. Everything it does is
          recorded in the activity log under your name.
        </p>
      </div>
      <p className="text-sm text-muted">
        Only allow this if you started connecting an assistant yourself just now.
      </p>
      <form action={answerConsent} className="flex flex-wrap gap-3">
        <OAuthQueryField />
        <Button type="submit" name="answer" value="allow" variant="dark">
          Allow
        </Button>
        <Button type="submit" name="answer" value="deny" variant="outline">
          Do not allow
        </Button>
      </form>
    </div>
  );
}
