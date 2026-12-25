import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { Level } from "@/lib/permissions";
import {
  createInvitationToken,
  hashInvitationToken,
  invitationExpiry,
  normalizeEmail,
} from "./tokens";

const { invitations } = schema;

function pendingCondition(now: Date) {
  return and(
    isNull(invitations.acceptedAt),
    isNull(invitations.revokedAt),
    gt(invitations.expiresAt, now),
  );
}

/**
 * Creates an invitation and returns its one-time code. Any earlier pending
 * invitation for the same address is cancelled, so each address has at most
 * one working link.
 */
export async function createInvitation(input: {
  email: string;
  role: Level;
  invitedByUserId: string | null;
}): Promise<{ id: string; token: string; expiresAt: Date }> {
  const email = normalizeEmail(input.email);
  const token = createInvitationToken();
  const now = new Date();
  const expiresAt = invitationExpiry(now);
  const id = randomUUID();

  await getDb().transaction(async (tx) => {
    await tx
      .update(invitations)
      .set({ revokedAt: now })
      .where(and(eq(invitations.email, email), pendingCondition(now)));
    await tx.insert(invitations).values({
      id,
      email,
      role: input.role,
      tokenHash: hashInvitationToken(token),
      invitedByUserId: input.invitedByUserId,
      expiresAt,
    });
  });

  return { id, token, expiresAt };
}

/** Looks up a pending invitation by the code in its link. */
export async function findPendingInvitationByToken(token: string) {
  if (!token) return null;
  const [row] = await getDb()
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.tokenHash, hashInvitationToken(token)),
        pendingCondition(new Date()),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function findPendingInvitationByEmail(emailInput: string) {
  const email = normalizeEmail(emailInput);
  const [row] = await getDb()
    .select()
    .from(invitations)
    .where(and(eq(invitations.email, email), pendingCondition(new Date())))
    .orderBy(desc(invitations.createdAt))
    .limit(1);
  return row ?? null;
}

export async function findPendingInvitationById(id: string) {
  const [row] = await getDb()
    .select()
    .from(invitations)
    .where(and(eq(invitations.id, id), pendingCondition(new Date())))
    .limit(1);
  return row ?? null;
}

/** Marks every pending invitation for this address as used. */
export async function markInvitationsAccepted(emailInput: string, userId: string) {
  const email = normalizeEmail(emailInput);
  const now = new Date();
  await getDb()
    .update(invitations)
    .set({ acceptedAt: now, acceptedUserId: userId })
    .where(and(eq(invitations.email, email), pendingCondition(now)));
}

export async function revokeInvitation(id: string): Promise<boolean> {
  const now = new Date();
  const rows = await getDb()
    .update(invitations)
    .set({ revokedAt: now })
    .where(and(eq(invitations.id, id), pendingCondition(now)))
    .returning({ id: invitations.id });
  return rows.length > 0;
}

export async function listInvitations(limit = 50) {
  return getDb()
    .select()
    .from(invitations)
    .orderBy(desc(invitations.createdAt))
    .limit(limit);
}
