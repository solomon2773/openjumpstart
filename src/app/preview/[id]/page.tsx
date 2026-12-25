import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteFrame } from "@/components/site/frame";
import { ItemView } from "@/components/site/views";
import { requireUser, userCan } from "@/lib/auth/session";
import { STATUS_LABELS, getItem, statusOf } from "@/lib/content/service";
import { CONTENT_DEFINITIONS } from "@/lib/content/types";

export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false },
};

/** Shows a draft exactly as visitors would see it. Signed-in people only. */
export default function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="p-8 text-muted">Loading the preview…</p>}>
      <Preview params={params} />
    </Suspense>
  );
}

async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!(await userCan(user, "content.draft"))) notFound();
  const item = await getItem((await params).id);
  if (!item) notFound();
  return (
    <>
      <p className="bg-warn-tint px-6 py-2.5 text-center text-sm font-semibold text-warn">
        Preview of the draft {CONTENT_DEFINITIONS[item.type].label.toLowerCase()} “{item.title}”.{" "}
        {STATUS_LABELS[statusOf(item)]}. Visitors cannot see this.{" "}
        <a href={`/admin/content/${item.type}/${item.id}`} className="underline">
          Back to editing
        </a>
      </p>
      <SiteFrame>
        <ItemView
          type={item.type}
          slug={item.slug}
          data={item.draft}
          publishedAt={(item.publishedAt ?? item.updatedAt).toISOString()}
        />
      </SiteFrame>
    </>
  );
}
