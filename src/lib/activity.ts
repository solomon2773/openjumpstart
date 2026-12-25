import "server-only";
import { randomUUID } from "node:crypto";
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

export type ActivityEntry = {
  actor?: { id: string; email: string } | null;
  channel?: "admin" | "chat" | "system";
  /** Machine-readable name, for example "user.invited". */
  action: string;
  /** One plain sentence describing what happened. */
  summary: string;
  details?: Record<string, unknown>;
};

/** Adds a line to the activity log. Never include passwords or secrets. */
export async function logActivity(entry: ActivityEntry): Promise<void> {
  await getDb()
    .insert(schema.activityLog)
    .values({
      id: randomUUID(),
      actorUserId: entry.actor?.id ?? null,
      actorEmail: entry.actor?.email ?? null,
      channel: entry.channel ?? "admin",
      action: entry.action,
      summary: entry.summary,
      details: entry.details ?? null,
    });
}

export async function listActivity(limit = 100) {
  return getDb()
    .select()
    .from(schema.activityLog)
    .orderBy(desc(schema.activityLog.createdAt))
    .limit(limit);
}
