import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { SetupForm } from "@/components/auth-forms";
import { AuthShell, FormPlaceholder } from "@/components/auth-shell";
import { Notice, buttonClass } from "@/components/ui";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { countUsers } from "@/lib/users";

export const metadata: Metadata = { title: "Set up" };

export default function SetupPage() {
  return (
    <AuthShell
      title="Set up this site"
      lead="Create the first account. It becomes the super admin, who can invite everyone else."
    >
      <Suspense fallback={<FormPlaceholder />}>
        <SetupPanel />
      </Suspense>
    </AuthShell>
  );
}

async function SetupPanel() {
  // Read settings and the database when someone visits, never at build time.
  await connection();

  if ((await countUsers()) > 0) {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="good">This site is already set up.</Notice>
        <Link href="/sign-in" className={buttonClass("dark")}>
          Go to sign in
        </Link>
      </div>
    );
  }

  if (!getEnv().SETUP_TOKEN) {
    return (
      <Notice tone="bad">
        Setup is turned off. Add a SETUP_TOKEN value to this site&apos;s settings, restart
        it, then open this page again.
      </Notice>
    );
  }

  return <SetupForm minPasswordLength={MIN_PASSWORD_LENGTH} />;
}
