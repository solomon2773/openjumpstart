import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentEditor } from "@/components/admin/content-editor";
import { NoAccess } from "@/components/no-access";
import { PageHeading } from "@/components/ui";
import { requireUser, userCan } from "@/lib/auth/session";
import { listAllCategories } from "@/lib/content/categories";
import { publicPath } from "@/lib/content/paths";
import { getItem } from "@/lib/content/service";
import { CONTENT_DEFINITIONS } from "@/lib/content/types";

export const metadata: Metadata = { title: "Edit" };

export default async function EditContentPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const user = await requireUser();
  const { type, id } = await params;
  if (!(await userCan(user, "content.draft"))) return <NoAccess />;
  const item = await getItem(id);
  if (!item || item.type !== type || item.deletedAt) notFound();
  const definition = CONTENT_DEFINITIONS[item.type];
  const [editAny, publish, trash, categories] = await Promise.all([
    userCan(user, "content.edit_any"),
    userCan(user, "content.publish"),
    userCan(user, "content.delete"),
    item.type === "post" ? listAllCategories() : Promise.resolve([]),
  ]);

  return (
    <>
      <p>
        <Link href={`/admin/content/${item.type}`} className="font-medium underline">
          {definition.plural}
        </Link>
      </p>
      <PageHeading title={`Edit ${definition.label.toLowerCase()}: ${item.title}`} />
      <ContentEditor
        item={{
          id: item.id,
          type: item.type,
          slug: item.slug,
          draft: item.draft,
          live: item.published !== null,
          changed: item.hasUnpublishedChanges,
          publishAt: item.publishAt?.toISOString() ?? null,
          publicPath: publicPath(item.type, item.slug),
          stamp: item.updatedAt.toISOString(),
        }}
        categories={categories}
        can={{ edit: editAny || item.createdByUserId === user.id, publish, trash }}
      />
    </>
  );
}
