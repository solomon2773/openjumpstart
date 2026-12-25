import type { Metadata } from "next";
import { NoAccess } from "@/components/no-access";
import { Card, PageHeading } from "@/components/ui";
import { listActivity } from "@/lib/activity";
import { requireUser, userCan } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Activity" };

const dateTimeFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const CHANNEL_LABELS: Record<string, string> = {
  admin: "Admin screen",
  chat: "Chat",
  system: "System",
};

const th = "border-b border-line bg-tint/60 px-4 py-3 text-left text-sm font-semibold text-muted";
const td = "border-b border-line-soft px-4 py-3.5 align-top";

export default async function ActivityPage() {
  const user = await requireUser();
  if (!(await userCan(user, "activity.view"))) return <NoAccess />;

  const entries = await listActivity(100);

  return (
    <>
      <PageHeading
        title="Activity"
        lead="The latest 100 changes: who did what, and whether it was done in the admin screen or by chat. Times are in UTC."
      />
      {entries.length === 0 ? (
        <p className="text-muted">Nothing has been recorded yet.</p>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-0">
            <thead>
              <tr>
                <th scope="col" className={th}>When</th>
                <th scope="col" className={th}>What happened</th>
                <th scope="col" className={th}>Who</th>
                <th scope="col" className={th}>Where</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className={`${td} whitespace-nowrap`}>
                    {dateTimeFormat.format(entry.createdAt)}
                  </td>
                  <td className={td}>{entry.summary}</td>
                  <td className={`${td} break-all`}>{entry.actorEmail ?? "System"}</td>
                  <td className={td}>{CHANNEL_LABELS[entry.channel] ?? entry.channel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
