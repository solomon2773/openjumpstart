import { NotAllowedError } from "@/lib/actor";
import { adminActor, getCurrentUser } from "@/lib/auth/session";
import { toCsv } from "@/lib/audience/rules";
import { exportDonations } from "@/lib/donations/service";

/** Downloads the donation records as a spreadsheet file (CSV). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  try {
    const rows = await exportDonations(adminActor(user));
    const csv = toCsv(
      ["Date (UTC)", "Amount", "Currency", "Monthly", "Status", "Donor name", "Donor email", "Project", "Paid with", "Payment reference"],
      rows.map((row) => [
        (row.paidAt ?? row.createdAt).toISOString().replace("T", " ").slice(0, 16),
        (row.amount / 100).toFixed(2),
        row.currency.toUpperCase(),
        row.monthly ? "yes" : "no",
        row.status,
        row.donorName,
        row.donorEmail,
        row.projectTitle,
        row.provider,
        row.providerRef,
      ]),
    );
    return new Response(`\uFEFF${csv}`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="donations-${new Date().toISOString().slice(0, 10)}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof NotAllowedError) return new Response(error.message, { status: 403 });
    throw error;
  }
}
