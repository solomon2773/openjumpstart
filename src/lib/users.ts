import "server-only";
import { asc, count, eq } from "drizzle-orm";
import { type Transaction, getDb, schema } from "@/lib/db";
import { type Level, isLevel } from "@/lib/permissions";
import { type Person, UserRuleError, assertMayManage } from "@/lib/user-rules";

const { users } = schema;

export { UserRuleError };

export async function countUsers(): Promise<number> {
  const [row] = await getDb().select({ value: count() }).from(users);
  return row?.value ?? 0;
}

export async function listUsers() {
  const rows = await getDb()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(asc(users.createdAt));
  return rows.map((row) => ({
    ...row,
    role: (isLevel(row.role) ? row.role : "contributor") as Level,
  }));
}

export async function findUserByEmail(email: string) {
  const [row] = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  return row ?? null;
}

type Actor = Person;

async function loadTarget(tx: Transaction, id: string) {
  const [row] = await tx
    .select({ id: users.id, email: users.email, role: users.role })
    .from(users)
    .where(eq(users.id, id))
    .for("update")
    .limit(1);
  if (!row) throw new UserRuleError("That person no longer has an account.");
  const [admins] = await tx
    .select({ value: count() })
    .from(users)
    .where(eq(users.role, "super_admin"));
  return {
    target: { ...row, role: (isLevel(row.role) ? row.role : "contributor") as Level },
    superAdminCount: admins?.value ?? 0,
  };
}

export async function changeUserLevel(actor: Actor, targetId: string, newLevel: Level) {
  return getDb().transaction(async (tx) => {
    const { target, superAdminCount } = await loadTarget(tx, targetId);
    assertMayManage({ actor, target, superAdminCount, newLevel });
    await tx
      .update(users)
      .set({ role: newLevel, updatedAt: new Date() })
      .where(eq(users.id, targetId));
    return { email: target.email, from: target.role, to: newLevel };
  });
}

/** Deletes the account. Their sessions end at once, so chat access ends too. */
export async function removeUser(actor: Actor, targetId: string) {
  return getDb().transaction(async (tx) => {
    const { target, superAdminCount } = await loadTarget(tx, targetId);
    assertMayManage({ actor, target, superAdminCount, newLevel: null });
    await tx.delete(users).where(eq(users.id, targetId));
    return { email: target.email, role: target.role };
  });
}
