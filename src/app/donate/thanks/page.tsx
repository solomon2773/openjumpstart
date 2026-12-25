import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { SiteFrame } from "@/components/site/frame";
import { Band, ButtonLink, displayHeading } from "@/components/site/parts";
import { getPublicSettings } from "@/lib/content/public";

export const metadata: Metadata = {
  title: "Thank you",
  robots: { index: false, follow: false },
};

/** Shown after a donation. The payment service sends the receipt. */
export default function ThanksPage() {
  return (
    <Suspense fallback={null}>
      <Thanks />
    </Suspense>
  );
}

async function Thanks() {
  // Rendered for each visit, so building the app needs no database.
  await connection();
  const settings = await getPublicSettings("donations");
  return (
    <SiteFrame>
      <Band narrow>
        <h1 className={displayHeading}>Thank you</h1>
        <p className="text-lg whitespace-pre-line text-body">
          {settings.thanks ||
            "Your donation makes our work possible. A receipt is on its way to your email address from the payment service."}
        </p>
        <div>
          <ButtonLink href="/" label="Back to the home page" />
        </div>
      </Band>
    </SiteFrame>
  );
}
