import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentEditor } from "@/components/admin/content-editor";
import { NoAccess } from "@/components/no-access";
import { PageHeading } from "@/components/ui";
import { requireUser, userCan } from "@/lib/auth/session";
import { listAllCategories } from "@/lib/content/categories";
import { ActionButton } from "@/components/admin/action-button";
import { translate } from "@/app/admin/content/actions";
import { Badge, Card } from "@/components/ui";
import { STATUS_LABELS, addressOf, currentLanguages, getItem, listTranslationsOf, statusOf } from "@/lib/content/service";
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
  const [editAny, publish, trash, categories, plan, translations] = await Promise.all([
    userCan(user, "content.edit_any"),
    userCan(user, "content.publish"),
    userCan(user, "content.delete"),
    item.type === "post" ? listAllCategories() : Promise.resolve([]),
    currentLanguages(),
    listTranslationsOf(item),
  ]);
  const nameOf = (code: string) => plan.list.find((option) => option.code === code)?.name ?? code;
  const missing = plan.list.filter(
    (option) => option.code !== item.locale && !translations.some((other) => other.locale === option.code),
  );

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
          publicPath: addressOf(item, plan),
          stamp: item.updatedAt.toISOString(),
        }}
        categories={categories}
        can={{ edit: editAny || item.createdByUserId === user.id, publish, trash }}
      />
      {plan.list.length > 1 ? (
        <Card className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-xl font-bold">Languages</h2>
            <p className="text-body">
              This {definition.label.toLowerCase()} is written in {nameOf(item.locale)}. A translation starts as a
              copy of the saved draft, to be rewritten in the other language. Visitors can switch between the
              versions that are published.
            </p>
          </div>
          {translations.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {translations.map((other) => (
                <li key={other.id} className="flex flex-wrap items-center gap-3">
                  <Link href={`/admin/content/${other.type}/${other.id}`} className="font-semibold underline">
                    {nameOf(other.locale)}: {other.title}
                  </Link>
                  <Badge tone={statusOf(other) === "published" ? "good" : "neutral"}>{STATUS_LABELS[statusOf(other)]}</Badge>
                </li>
              ))}
            </ul>
          ) : null}
          {missing.length > 0 ? (
            <div className="flex flex-wrap gap-3">
              {missing.map((option) => (
                <ActionButton
                  key={option.code}
                  action={translate.bind(null, item.id, option.code)}
                  label={`Translate into ${option.name}`}
                />
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
