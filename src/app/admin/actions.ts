"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { createInvitation, revokeInvitation } from "@/lib/auth/invitations";
import { NotAllowedError, authorize } from "@/lib/auth/session";
import { INVITATION_LIFETIME_DAYS } from "@/lib/auth/tokens";
import { getEnv } from "@/lib/env";
import { PermissionSettingError, saveMinimumLevel } from "@/lib/permission-settings";
import {
  ACTIONS,
  LEVEL_LABELS,
  canAssignLevel,
  isAction,
  isLevel,
} from "@/lib/permissions";
import { UserRuleError, changeUserLevel, findUserByEmail, removeUser } from "@/lib/users";

export type AdminFormState =
  | { ok: true; message: string; inviteLink?: string }
  | { ok: false; message: string; values?: { email?: string; role?: string } }
  | undefined;

/** Turns expected problems into a message, and lets real bugs surface. */
function failure(error: unknown): AdminFormState {
  if (
    error instanceof NotAllowedError ||
    error instanceof UserRuleError ||
    error instanceof PermissionSettingError
  ) {
    return { ok: false, message: error.message };
  }
  throw error;
}

export async function inviteUser(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const typedEmail = formData.get("email");
  const typedRole = formData.get("role");
  const values = {
    email: typeof typedEmail === "string" ? typedEmail : "",
    role: typeof typedRole === "string" ? typedRole : "",
  };
  try {
    const actor = await authorize("users.manage");
    const parsed = z
      .object({ email: z.email(), role: z.string() })
      .safeParse({ email: formData.get("email"), role: formData.get("role") });
    if (!parsed.success || !isLevel(parsed.data.role)) {
      return { ok: false, message: "Enter an email address and choose a level.", values };
    }
    const email = parsed.data.email.trim().toLowerCase();
    const role = parsed.data.role;

    if (!canAssignLevel(actor.role, role)) {
      return { ok: false, message: "You can only invite people at levels below your own.", values };
    }
    if (await findUserByEmail(email)) {
      return { ok: false, message: "That person already has an account.", values };
    }

    const invitation = await createInvitation({ email, role, invitedByUserId: actor.id });
    await logActivity({
      actor,
      action: "user.invited",
      summary: `Invited ${email} as ${LEVEL_LABELS[role]}.`,
      details: { email, role },
    });
    revalidatePath("/admin/users");
    return {
      ok: true,
      message: `Invitation created for ${email}. Send them this link. It works once and expires in ${INVITATION_LIFETIME_DAYS} days.`,
      inviteLink: `${getEnv().SITE_URL}/invite/${invitation.token}`,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function cancelInvitation(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  try {
    const actor = await authorize("users.manage");
    const id = String(formData.get("invitationId") ?? "");
    const email = String(formData.get("email") ?? "");
    if (!(await revokeInvitation(id))) {
      return { ok: false, message: "That invitation was already used or cancelled." };
    }
    await logActivity({
      actor,
      action: "user.invitation_cancelled",
      summary: `Cancelled the invitation for ${email}.`,
      details: { invitationId: id },
    });
    revalidatePath("/admin/users");
    return { ok: true, message: "Invitation cancelled." };
  } catch (error) {
    return failure(error);
  }
}

export async function changeLevel(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  try {
    const actor = await authorize("users.manage");
    const userId = String(formData.get("userId") ?? "");
    const role = String(formData.get("role") ?? "");
    if (!userId || !isLevel(role)) return { ok: false, message: "Choose a level." };

    const result = await changeUserLevel(actor, userId, role);
    if (result.from !== result.to) {
      await logActivity({
        actor,
        action: "user.level_changed",
        summary: `Changed ${result.email} from ${LEVEL_LABELS[result.from]} to ${LEVEL_LABELS[result.to]}.`,
        details: { userId, from: result.from, to: result.to },
      });
    }
    revalidatePath("/admin/users");
    return { ok: true, message: `${result.email} is now ${LEVEL_LABELS[result.to]}.` };
  } catch (error) {
    return failure(error);
  }
}

export async function removePerson(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  try {
    const actor = await authorize("users.manage");
    const userId = String(formData.get("userId") ?? "");
    const result = await removeUser(actor, userId);
    await logActivity({
      actor,
      action: "user.removed",
      summary: `Removed ${result.email} (${LEVEL_LABELS[result.role]}).`,
      details: { userId },
    });
    revalidatePath("/admin/users");
    return { ok: true, message: `${result.email} was removed and signed out everywhere.` };
  } catch (error) {
    return failure(error);
  }
}

export async function setMinimumLevel(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  try {
    const actor = await authorize("permissions.manage");
    const action = String(formData.get("action") ?? "");
    const minimum = String(formData.get("minimum") ?? "");
    if (!isAction(action) || !isLevel(minimum)) {
      return { ok: false, message: "Choose a level." };
    }
    await saveMinimumLevel(action, minimum, actor.id);
    await logActivity({
      actor,
      action: "permissions.changed",
      summary: `Set "${ACTIONS[action].label}" to ${LEVEL_LABELS[minimum]} and above.`,
      details: { action, minimum },
    });
    revalidatePath("/admin/permissions");
    return { ok: true, message: "Saved." };
  } catch (error) {
    return failure(error);
  }
}
