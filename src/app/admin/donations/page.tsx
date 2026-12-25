import type { Metadata } from "next";
import Link from "next/link";
import { NoAccess } from "@/components/no-access";
import { Badge, Card, PageHeading, buttonClass } from "@/components/ui";
import { adminActor, requireUser, userCan } from "@/lib/auth/session";
import { formatMoney } from "@/lib/donations/rules";
import { listDonations } from "@/lib/donations/service";

export const metadata: Metadata = { title: "Donations" };

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const th = "border-b border-line bg-tint/60 px-4 py-3 text-left text-sm font-semibold text-muted";
const td = "border-b border-line-soft px-4 py-3.5 align-top";

const STATUS: Record<string, { label: string; tone: "good" | "warn" | "bad" | "neutral" }> = {
  paid: { label: "Received", tone: "good" },
  refunded: { label: "Refunded", tone: "warn" },
  failed: { label: "Not completed", tone: "neutral" },
};

export default async function DonationsPage() {
  const user = await requireUser();
  if (!(await userCan(user, "donations.view"))) return <NoAccess />;
  const [{ rows, totals }, canSetUp] = await Promise.all([
    listDonations(adminActor(user), { limit: 200 }),
    userCan(user, "settings.manage"),
  ]);
  return (
    <>
      <PageHeading
        title="Donations"
        lead="Donations made with the form on this site, newest first. Times are in UTC. Receipts are sent by Stripe or PayPal."
      />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-lg">
          {totals.length === 0
            ? "Nothing received yet."
            : totals
                .map((entry) => `${formatMoney(entry.total, entry.currency)} from ${entry.count} ${entry.count === 1 ? "donation" : "donations"}`)
                .join(", ")}
        </p>
        <div className="flex flex-wrap gap-3">
          {canSetUp ? (
            <Link href="/admin/settings/donations" className={buttonClass("outline")}>
              Donation settings
            </Link>
          ) : null}
          <a href="/api/admin/donations/export" download className={buttonClass("dark")}>
            Export as a spreadsheet
          </a>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="text-muted">
          Donations appear here once the donation form is turned on and a payment account is connected.
        </p>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-0">
            <thead>
              <tr>
                <th scope="col" className={th}>When</th>
                <th scope="col" className={th}>Amount</th>
                <th scope="col" className={th}>Donor</th>
                <th scope="col" className={th}>For</th>
                <th scope="col" className={th}>Paid with</th>
                <th scope="col" className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const status = STATUS[row.status] ?? { label: row.status, tone: "neutral" as const };
                return (
                  <tr key={row.id}>
                    <td className={td}>{dateFormat.format(row.paidAt ?? row.createdAt)}</td>
                    <th scope="row" className={`${td} text-left font-semibold`}>
                      {formatMoney(row.amount, row.currency)}
                      {row.monthly ? <span className="font-normal text-muted"> monthly</span> : null}
                    </th>
                    <td className={td}>
                      {row.donorName || "–"}
                      {row.donorEmail ? <span className="block text-sm text-muted">{row.donorEmail}</span> : null}
                    </td>
                    <td className={td}>{row.projectTitle || "General"}</td>
                    <td className={td}>{row.provider === "stripe" ? "Card (Stripe)" : "PayPal"}</td>
                    <td className={td}>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
