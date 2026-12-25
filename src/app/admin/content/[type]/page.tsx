import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/action-button";
import { NewContentForm } from "@/components/admin/simple-forms";
import { NoAccess } from "@/components/no-access";
import { Badge, Card, PageHeading } from "@/components/ui";
import { removeForever, restoreFromTrash } from "@/app/admin/content/actions";
import { requireUser, userCan } from "@/lib/auth/session";
import { publicPath } from "@/lib/content/paths";
import { searchCheck } from "@/lib/content/search-check";
import { STATUS_LABELS, listItems, statusOf } from "@/lib/content/service";
import { CONTENT_DEFINITIONS, isContentType } from "@/lib/content/types";

export const metadata: Metadata = { title: "Content" };

const th = "border-b border-line bg-tint/60 px-4 py-3 text-left text-sm font-semibold text-muted";
const td = "border-b border-line-soft px-4 py-3.5 align-top";
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

const STATUS_TONES = {
  draft: "neutral",
  published: "good",
  changed: "warn",
  scheduled: "warn",
  trashed: "bad",
} as const;

export default async function ContentListPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ trash?: string }>;
}) {
  const user = await requireUser();
  const { type } = await params;
  if (!isContentType(type)) notFound();
  if (!(await userCan(user, "content.draft"))) return <NoAccess />;
  const definition = CONTENT_DEFINITIONS[type];
  const trash = (await searchParams).trash === "1";
  const items = await listItems(type, { trashed: trash });
  const mayTrash = await userCan(user, "content.delete");
  const mayDelete = await userCan(user, "settings.manage");

  return (
    <>
      <PageHeading
        title={trash ? `${definition.plural}: trash` : definition.plural}
        lead={
          trash
            ? "Items in the trash are off the live site. They can be taken back out."
            : "Everything here can be edited as a draft, previewed and then published. Every publish is kept in the history."
        }
      />
      {trash ? null : (
        <Card className="p-6">
          <NewContentForm type={type} label={definition.label} />
        </Card>
      )}
      {items.length === 0 ? (
        <p className="text-muted">{trash ? "The trash is empty." : "Nothing here yet."}</p>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-0">
            <thead>
              <tr>
                <th scope="col" className={th}>Title</th>
                {definition.basePath !== null ? <th scope="col" className={th}>Address</th> : null}
                <th scope="col" className={th}>Status</th>
                {definition.basePath !== null ? <th scope="col" className={th}>Search check</th> : null}
                <th scope="col" className={th}>Last changed</th>
                {trash ? <th scope="col" className={th}>Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const status = statusOf(item);
                const check = searchCheck(type, item.draft);
                return (
                  <tr key={item.id}>
                    <th scope="row" className={`${td} text-left font-semibold`}>
                      {trash ? (
                        item.title
                      ) : (
                        <Link href={`/admin/content/${type}/${item.id}`} className="underline">
                          {item.title}
                        </Link>
                      )}
                    </th>
                    {definition.basePath !== null ? (
                      <td className={`${td} break-all text-muted`}>{publicPath(type, item.slug)}</td>
                    ) : null}
                    <td className={td}>
                      <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>
                    </td>
                    {definition.basePath !== null ? (
                      <td className={td} title={check.problems.join(" ")}>
                        <Badge tone={check.ready ? "good" : "warn"}>{check.label}</Badge>
                      </td>
                    ) : null}
                    <td className={`${td} whitespace-nowrap text-muted`}>
                      {dateFormat.format(item.updatedAt)}
                    </td>
                    {trash ? (
                      <td className={td}>
                        <div className="flex flex-wrap gap-2">
                          {mayTrash ? (
                            <ActionButton
                              action={restoreFromTrash.bind(null, item.id)}
                              label="Take out of the trash"
                            />
                          ) : null}
                          {mayDelete ? (
                            <ActionButton
                              action={removeForever.bind(null, item.id)}
                              label="Delete for good"
                              variant="danger"
                              confirm="This cannot be undone."
                            />
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      <p>
        {trash ? (
          <Link href={`/admin/content/${type}`} className="font-medium underline">
            Back to {definition.plural.toLowerCase()}
          </Link>
        ) : (
          <Link href={`/admin/content/${type}?trash=1`} className="font-medium underline">
            Open the trash
          </Link>
        )}
      </p>
    </>
  );
}
