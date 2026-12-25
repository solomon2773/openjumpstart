import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { SiteFrame } from "@/components/site/frame";
import { Band, displayHeading } from "@/components/site/parts";
import { UnsubscribeForm } from "@/components/site/visitor-forms";
import { findByToken } from "@/lib/audience/service";

export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
};

type Params = Promise<{ token: string }>;

/** The page a mailing list member reaches from their unsubscribe link. */
export default function UnsubscribePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={null}>
      <Page params={params} />
    </Suspense>
  );
}

async function Page({ params }: { params: Params }) {
  // Rendered for each visit, so building the app needs no database.
  await connection();
  const { token } = await params;
  const person = await findByToken(token);
  return (
    <SiteFrame>
      <Band narrow>
        <h1 className={displayHeading}>Mailing list</h1>
        <Panel token={token} person={person} />
      </Band>
    </SiteFrame>
  );
}

function Panel({ token, person }: { token: string; person: { email: string; status: string } | null }) {
  if (!person) return <p className="text-lg text-body">This link is not valid any more.</p>;
  if (person.status !== "subscribed") {
    return <p className="text-lg text-body">This address is already off the mailing list.</p>;
  }
  // Part of the address is hidden, in case the link was forwarded.
  const [name, domain] = person.email.split("@");
  const masked = `${name.slice(0, 2)}${"•".repeat(Math.max(name.length - 2, 1))}@${domain}`;
  return <UnsubscribeForm token={token} email={masked} />;
}
