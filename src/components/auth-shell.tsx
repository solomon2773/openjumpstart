import Link from "next/link";
import type { ReactNode } from "react";
import { signInWithProvider } from "@/app/(auth)/actions";
import type { SocialProvider } from "@/lib/env";
import { OAuthQueryField } from "@/components/oauth-query-field";
import { Button, Card } from "@/components/ui";

/** The centered card used by the sign-in, setup and invitation pages. */
export function AuthShell({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex flex-1 items-center justify-center bg-tint px-4 py-12">
      <div className="flex w-full max-w-md flex-col gap-6">
        <Link href="/" className="font-display text-xl font-extrabold tracking-tight">
          openjumpstart
        </Link>
        <Card className="flex flex-col gap-6 p-6 sm:p-8">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-[28px] leading-tight font-extrabold">{title}</h1>
            {lead ? <p className="text-muted">{lead}</p> : null}
          </div>
          {children}
        </Card>
      </div>
    </main>
  );
}

const PROVIDER_NAMES: Record<SocialProvider, string> = {
  google: "Google",
  github: "GitHub",
};

/** "Continue with Google / GitHub" buttons for the services that are set up. */
export function ProviderButtons({ providers }: { providers: SocialProvider[] }) {
  if (providers.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {providers.map((provider) => (
        <form key={provider} action={signInWithProvider}>
          <input type="hidden" name="provider" value={provider} />
          <OAuthQueryField />
          <Button type="submit" variant="outline" className="w-full">
            Continue with {PROVIDER_NAMES[provider]}
          </Button>
        </form>
      ))}
      <p className="flex items-center gap-3 text-sm text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </p>
    </div>
  );
}

export function FormPlaceholder() {
  return (
    <p className="text-muted" role="status">
      Loading…
    </p>
  );
}
