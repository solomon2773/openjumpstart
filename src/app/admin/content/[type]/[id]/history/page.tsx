import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/action-button";
import { NoAccess } from "@/components/no-access";
import { Badge, Card, PageHeading } from "@/components/ui";
import { rollback } from "@/app/admin/content/actions";
import { requireUser, userCan } from "@/lib/auth/session";
import { getItem, listVersions } from "@/lib/content/service";

export const metadata: Metadata = { title: "History" };

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function HistoryPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const user = await requireUser();
  const { type, id } = await params;
  if (!(await userCan(user, "content.draft"))) return <NoAccess />;
  const item = await getItem(id);
  if (!item || item.type !== type) notFound();
  const [versions, mayRollback] = await Promise.all([
    listVersions(id),
    userCan(user, "content.rollback"),
  ]);

  return (
    <>
      <p>
        <Link href={`/admin/content/${type}/${id}`} className="font-medium underline">
          Back to editing
        </Link>
      </p>
      <PageHeading
        title={`History: ${item.title}`}
        lead="Every publish is saved as a version. Restoring one makes it live again and saves that as a new version, so a restore can itself be undone. Times are in UTC."
      />
      {versions.length === 0 ? (
        <p className="text-muted">This has not been published yet, so there are no versions.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {versions.map((version) => {
            const live = version.id === item.publishedVersionId;
            return (
              <Card key={version.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="flex flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    Version {version.number}
                    {live ? <Badge tone="good">Live now</Badge> : null}
                    {version.kind === "rollback" ? <Badge>Restore</Badge> : null}
                  </p>
                  <p className="text-sm text-muted">
                    {dateFormat.format(version.createdAt)} by {version.createdByEmail ?? "the system"}
                    {version.note ? `. ${version.note}` : ""}
                  </p>
                  <p className="text-sm text-muted">Title: {version.data.title}</p>
                </div>
                {mayRollback && !live ? (
                  <ActionButton
                    action={rollback.bind(null, id, version.number)}
                    label={`Restore version ${version.number}`}
                    confirm="This replaces what is live now."
                  />
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
