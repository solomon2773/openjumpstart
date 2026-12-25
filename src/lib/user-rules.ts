import { type Level, LEVEL_LABELS, canAssignLevel, canManagePerson } from "@/lib/permissions";

/** Thrown when a change to someone's account breaks one of the rules below. */
export class UserRuleError extends Error {}

export type Person = { id: string; role: Level };

/**
 * The rules for changing or removing an account:
 *
 * - nobody changes their own account here,
 * - people only manage those below their own level,
 * - the site always keeps at least one super admin.
 *
 * `newLevel` is the level being given, or null when the person is removed.
 */
export function assertMayManage(input: {
  actor: Person;
  target: Person;
  superAdminCount: number;
  newLevel: Level | null;
}): void {
  const { actor, target, superAdminCount, newLevel } = input;

  if (actor.id === target.id) {
    throw new UserRuleError("You cannot change your own account here.");
  }
  if (!canManagePerson(actor.role, target.role)) {
    throw new UserRuleError(`Only a higher level can manage a ${LEVEL_LABELS[target.role]}.`);
  }
  if (newLevel && !canAssignLevel(actor.role, newLevel)) {
    throw new UserRuleError("You can only give out levels below your own.");
  }
  const stopsBeingSuperAdmin = target.role === "super_admin" && newLevel !== "super_admin";
  if (stopsBeingSuperAdmin && superAdminCount <= 1) {
    throw new UserRuleError("The site must keep at least one super admin.");
  }
}
