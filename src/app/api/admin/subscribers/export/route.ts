import { NotAllowedError } from "@/lib/actor";
import { adminActor, getCurrentUser } from "@/lib/auth/session";
import { toCsv } from "@/lib/audience/rules";
import { exportSubscribers } from "@/lib/audience/service";
import { getEnv } from "@/lib/env";

/** Downloads the mailing list as a spreadsheet file (CSV). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  try {
    const rows = await exportSubscribers(adminActor(user));
    const site = getEnv().SITE_URL.replace(/\/$/, "");
    const csv = toCsv(
      ["Email address", "Name", "Signed up", "Signed up on page", "Unsubscribe link"],
      rows.map((row) => [
        row.email,
        row.name,
        row.createdAt.toISOString().slice(0, 10),
        row.source,
        `${site}/unsubscribe/${row.token}`,
      ]),
    );
    return new Response(`\uFEFF${csv}`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="mailing-list-${new Date().toISOString().slice(0, 10)}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof NotAllowedError) return new Response(error.message, { status: 403 });
    throw error;
  }
}
