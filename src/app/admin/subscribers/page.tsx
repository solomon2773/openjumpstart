import type { Metadata } from "next";
import { ActionButton } from "@/components/admin/action-button";
import { NoAccess } from "@/components/no-access";
import { Badge, Card, PageHeading, buttonClass } from "@/components/ui";
import { removeFromMailingList } from "@/app/admin/content/actions";
import { adminActor, requireUser, userCan } from "@/lib/auth/session";
import { listSubscribers } from "@/lib/audience/service";

export const metadata: Metadata = { title: "Mailing list" };

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const th = "border-b border-line bg-tint/60 px-4 py-3 text-left text-sm font-semibold text-muted";
const td = "border-b border-line-soft px-4 py-3.5 align-top";

type SearchParams = Promise<{ search?: string }>;

export default async function SubscribersPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  if (!(await userCan(user, "mailing_list.view"))) return <NoAccess />;
  const { search } = await searchParams;
  const { rows, subscribed, unsubscribed } = await listSubscribers(adminActor(user), { search, limit: 200 });

  return (
    <>
      <PageHeading
        title="Mailing list"
        lead="People who signed up on the site. Export the list to send news with your email service. Sending from here comes in a later release."
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="text-lg">
          <strong>{subscribed}</strong> subscribed
          {unsubscribed > 0 ? <span className="text-muted">, {unsubscribed} unsubscribed</span> : null}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <form className="flex items-end gap-2" role="search">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="subscriber-search" className="text-sm font-semibold">
                Search
              </label>
              <input
                id="subscriber-search"
                type="search"
                name="search"
                defaultValue={search ?? ""}
                className="min-h-12 rounded-control border-[1.5px] border-control-line bg-surface px-3.5"
              />
            </div>
            <button type="submit" className={buttonClass("outline")}>
              Search
            </button>
          </form>
          <a href="/api/admin/subscribers/export" download className={buttonClass("dark")}>
            Export as a spreadsheet
          </a>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="text-muted">
          {search
            ? "Nobody matches that search."
            : "Nobody has signed up yet. Add a “Mailing list sign-up” section to a page to start collecting addresses."}
        </p>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-0">
            <thead>
              <tr>
                <th scope="col" className={th}>Email address</th>
                <th scope="col" className={th}>Signed up</th>
                <th scope="col" className={th}>On page</th>
                <th scope="col" className={th}>Status</th>
                <th scope="col" className={th}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className={`${td} text-left font-semibold`}>{row.email}</th>
                  <td className={td}>{dateFormat.format(row.createdAt)}</td>
                  <td className={`${td} text-muted`}>{row.source || "–"}</td>
                  <td className={td}>
                    {row.status === "subscribed" ? <Badge tone="good">Subscribed</Badge> : <Badge>Unsubscribed</Badge>}
                  </td>
                  <td className={td}>
                    <ActionButton
                      action={removeFromMailingList.bind(null, row.id)}
                      label="Remove"
                      variant="danger"
                      confirm="This deletes the address for good."
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
