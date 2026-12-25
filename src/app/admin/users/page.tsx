import type { Metadata } from "next";
import {
  CancelInvitationForm,
  ChangeLevelForm,
  InviteForm,
  RemovePersonForm,
} from "@/components/admin-forms";
import { NoAccess } from "@/components/no-access";
import { Badge, Card, PageHeading } from "@/components/ui";
import { listInvitations } from "@/lib/auth/invitations";
import { requireUser, userCan } from "@/lib/auth/session";
import { invitationStatus } from "@/lib/auth/tokens";
import {
  LEVELS,
  LEVEL_LABELS,
  canAssignLevel,
  canManagePerson,
  isLevel,
} from "@/lib/permissions";
import { listUsers } from "@/lib/users";

export const metadata: Metadata = { title: "People" };

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

const th = "border-b border-line bg-tint/60 px-4 py-3 text-left text-sm font-semibold text-muted";
const td = "border-b border-line-soft px-4 py-3.5 align-top";

export default async function UsersPage() {
  const user = await requireUser();
  if (!(await userCan(user, "users.manage"))) return <NoAccess />;

  const [people, invitations] = await Promise.all([listUsers(), listInvitations()]);
  const assignable = LEVELS.filter((level) => canAssignLevel(user.role, level)).map(
    (level) => ({ value: level, label: LEVEL_LABELS[level] }),
  );
  const pending = invitations.filter((row) => invitationStatus(row) === "pending");

  return (
    <>
      <PageHeading
        title="People"
        lead="Everyone who can sign in to manage this site. Accounts are by invitation only."
      />

      <Card className="flex flex-col gap-4 p-6">
        <h2 className="font-display text-xl font-bold">Invite someone</h2>
        <p className="text-body">
          They can accept with a password, or with Google or GitHub if those are turned
          on, as long as the account uses the invited email address.
        </p>
        <InviteForm levels={assignable} />
      </Card>

      <section aria-labelledby="pending-heading" className="flex flex-col gap-3">
        <h2 id="pending-heading" className="font-display text-xl font-bold">
          Waiting to accept
        </h2>
        {pending.length === 0 ? (
          <p className="text-muted">No invitations are waiting.</p>
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-separate border-spacing-0">
              <thead>
                <tr>
                  <th scope="col" className={th}>Email address</th>
                  <th scope="col" className={th}>Level</th>
                  <th scope="col" className={th}>Expires</th>
                  <th scope="col" className={th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((row) => (
                  <tr key={row.id}>
                    <th scope="row" className={`${td} text-left font-semibold break-all`}>
                      {row.email}
                    </th>
                    <td className={td}>
                      {isLevel(row.role) ? LEVEL_LABELS[row.role] : row.role}
                    </td>
                    <td className={td}>{dateFormat.format(row.expiresAt)}</td>
                    <td className={td}>
                      <CancelInvitationForm invitationId={row.id} email={row.email} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <section aria-labelledby="people-heading" className="flex flex-col gap-3">
        <h2 id="people-heading" className="font-display text-xl font-bold">
          Accounts
        </h2>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-0">
            <thead>
              <tr>
                <th scope="col" className={th}>Person</th>
                <th scope="col" className={th}>Level</th>
                <th scope="col" className={th}>Joined</th>
                <th scope="col" className={th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) => {
                const isSelf = person.id === user.id;
                const manageable = !isSelf && canManagePerson(user.role, person.role);
                return (
                  <tr key={person.id}>
                    <th scope="row" className={`${td} text-left`}>
                      <span className="block font-semibold break-words">
                        {person.name} {isSelf ? <Badge>You</Badge> : null}
                      </span>
                      <span className="block font-normal break-all text-muted">
                        {person.email}
                      </span>
                    </th>
                    <td className={td}>
                      {manageable ? (
                        <ChangeLevelForm
                          userId={person.id}
                          email={person.email}
                          current={person.role}
                          levels={assignable}
                        />
                      ) : (
                        LEVEL_LABELS[person.role]
                      )}
                    </td>
                    <td className={td}>{dateFormat.format(person.createdAt)}</td>
                    <td className={td}>
                      {manageable ? (
                        <RemovePersonForm userId={person.id} email={person.email} />
                      ) : (
                        <span className="text-muted">None</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </section>
    </>
  );
}
