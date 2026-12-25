import "server-only";
import { cache } from "react";
import { getDb, schema } from "@/lib/db";
import {
  ACTIONS,
  type Action,
  type Level,
  type MinimumOverrides,
  atLeast,
  isAction,
  isLevel,
} from "@/lib/permissions";

/** Minimum levels a super admin has saved. Read once per request. */
export const getMinimumOverrides = cache(async (): Promise<MinimumOverrides> => {
  const rows = await getDb().select().from(schema.permissionSettings);
  const overrides: MinimumOverrides = {};
  for (const row of rows) {
    if (isAction(row.action) && isLevel(row.minimumLevel)) {
      overrides[row.action] = row.minimumLevel;
    }
  }
  return overrides;
});

export class PermissionSettingError extends Error {}

export async function saveMinimumLevel(
  action: Action,
  minimum: Level,
  updatedByUserId: string,
): Promise<void> {
  if (!atLeast(minimum, ACTIONS[action].floor)) {
    throw new PermissionSettingError(
      "That action cannot be given to a level this low.",
    );
  }
  const now = new Date();
  await getDb()
    .insert(schema.permissionSettings)
    .values({ action, minimumLevel: minimum, updatedByUserId, updatedAt: now })
    .onConflictDoUpdate({
      target: schema.permissionSettings.action,
      set: { minimumLevel: minimum, updatedByUserId, updatedAt: now },
    });
}
