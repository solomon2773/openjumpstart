import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteFrame } from "@/components/site/frame";
import { PreviewBridge } from "@/components/site/preview-bridge";
import { ItemView } from "@/components/site/views";
import { requireUser, userCan } from "@/lib/auth/session";
import { STATUS_LABELS, currentLanguages, getItem, readPreview, statusOf } from "@/lib/content/service";
import { shownUnder } from "@/lib/site/languages";
import { setSiteLanguage } from "@/lib/site/locale";
import { CONTENT_DEFINITIONS } from "@/lib/content/types";

export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false },
};

type Search = Promise<{ unsaved?: string; frame?: string }>;

/**
 * Shows a draft exactly as visitors would see it. Signed-in people only.
 *
 * With "?unsaved=1" it shows what the person has typed but not saved yet,
 * and with "?frame=1" it is the preview inside the design view.
 */
export default function PreviewPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  return (
    <Suspense fallback={<p className="p-8 text-muted">Loading the preview…</p>}>
      <Preview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Preview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const user = await requireUser();
  if (!(await userCan(user, "content.draft"))) notFound();
  const item = await getItem((await params).id);
  if (!item) notFound();
  const search = await searchParams;
  const unsaved = search.unsaved ? await readPreview(user.id, item.id) : null;
  const framed = Boolean(search.frame);
  // The menus, links and dates around the draft are those of its language.
  const plan = await currentLanguages();
  setSiteLanguage(plan, shownUnder(plan, item.locale), []);
  return (
    <>
      {framed ? (
        <PreviewBridge />
      ) : (
        <p className="bg-warn-tint px-6 py-2.5 text-center text-sm font-semibold text-warn">
          Preview of the draft {CONTENT_DEFINITIONS[item.type].label.toLowerCase()} “{item.title}”.{" "}
          {STATUS_LABELS[statusOf(item)]}. Visitors cannot see this.{" "}
          <a href={`/admin/content/${item.type}/${item.id}`} className="underline">
            Back to editing
          </a>
        </p>
      )}
      <SiteFrame>
        <ItemView
          type={item.type}
          slug={item.slug}
          data={unsaved ?? item.draft}
          publishedAt={(item.publishedAt ?? item.updatedAt).toISOString()}
        />
      </SiteFrame>
    </>
  );
}
