import type { Metadata } from "next";
import { MinimumLevelForm } from "@/components/admin-forms";
import { Card, PageHeading } from "@/components/ui";
import { requireUser, userCan } from "@/lib/auth/session";
import { getMinimumOverrides } from "@/lib/permission-settings";
import {
  ACTIONS,
  ACTION_KEYS,
  LEVELS,
  LEVEL_DESCRIPTIONS,
  LEVEL_LABELS,
  allowedMinimums,
  minimumFor,
} from "@/lib/permissions";

export const metadata: Metadata = { title: "Permission levels" };

const AREAS = ["Content", "Site", "People"] as const;

const th = "border-b border-line bg-tint/60 px-4 py-3 text-left text-sm font-semibold text-muted";
const td = "border-b border-line-soft px-4 py-3.5 align-top";

export default async function PermissionsPage() {
  const user = await requireUser();
  const canEdit = await userCan(user, "permissions.manage");
  const overrides = await getMinimumOverrides();

  return (
    <>
      <PageHeading
        title="Permission levels"
        lead="Levels form a ladder: each level can do everything the levels below it can. The same rules apply in the admin screen and in chat."
      />

      <Card className="p-6">
        <ol className="flex flex-col gap-3">
          {[...LEVELS].reverse().map((level) => (
            <li key={level} className="flex flex-col sm:flex-row sm:gap-3">
              <span className="w-36 shrink-0 font-semibold">{LEVEL_LABELS[level]}</span>
              <span className="text-body">{LEVEL_DESCRIPTIONS[level]}</span>
            </li>
          ))}
        </ol>
      </Card>

      {!canEdit ? (
        <p className="text-muted">Only a super admin can change these settings.</p>
      ) : null}

      {AREAS.map((area) => (
        <section key={area} aria-labelledby={`area-${area}`} className="flex flex-col gap-3">
          <h2 id={`area-${area}`} className="font-display text-xl font-bold">
            {area}
          </h2>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-separate border-spacing-0">
              <thead>
                <tr>
                  <th scope="col" className={`${th} w-1/2`}>Action</th>
                  <th scope="col" className={th}>Who may do it</th>
                </tr>
              </thead>
              <tbody>
                {ACTION_KEYS.filter((key) => ACTIONS[key].area === area).map((key) => {
                  const current = minimumFor(key, overrides);
                  const choices = allowedMinimums(key);
                  return (
                    <tr key={key}>
                      <th scope="row" className={`${td} text-left font-semibold`}>
                        {ACTIONS[key].label}
                      </th>
                      <td className={td}>
                        {canEdit && choices.length > 1 ? (
                          <MinimumLevelForm
                            action={key}
                            label={ACTIONS[key].label}
                            current={current}
                            levels={choices.map((level) => ({
                              value: level,
                              label: LEVEL_LABELS[level],
                            }))}
                          />
                        ) : (
                          <span>
                            {current === "super_admin"
                              ? "Super admin only"
                              : `${LEVEL_LABELS[current]} and above`}
                            {canEdit ? (
                              <span className="block text-sm text-muted">
                                Fixed for safety.
                              </span>
                            ) : null}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </section>
      ))}
    </>
  );
}
