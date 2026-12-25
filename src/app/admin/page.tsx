import Link from "next/link";
import { Card, PageHeading, buttonClass } from "@/components/ui";
import { requireUser, userCan } from "@/lib/auth/session";
import { LEVEL_DESCRIPTIONS, LEVEL_LABELS } from "@/lib/permissions";

export default async function AdminDashboardPage() {
  const user = await requireUser();
  const canManagePeople = await userCan(user, "users.manage");

  return (
    <>
      <PageHeading title={`Welcome, ${user.name}`} />
      <Card className="flex flex-col gap-2 p-6">
        <h2 className="font-display text-xl font-bold">Your level: {LEVEL_LABELS[user.role]}</h2>
        <p className="text-body">{LEVEL_DESCRIPTIONS[user.role]}</p>
        <p>
          <Link href="/admin/permissions" className="font-semibold underline">
            See what each level may do
          </Link>
        </p>
      </Card>
      <Card className="flex flex-col gap-3 p-6">
        <h2 className="font-display text-xl font-bold">What works so far</h2>
        <p className="text-body">
          This is the foundation of the site: signing in, invitations and permission
          levels. Pages, the blog, donations and editing by chat are added in the next
          steps.
        </p>
        {canManagePeople ? (
          <p>
            <Link href="/admin/users" className={buttonClass("dark")}>
              Invite a coworker
            </Link>
          </p>
        ) : null}
      </Card>
    </>
  );
}
