import { describe, expect, it } from "vitest";
import {
  INVITATION_LIFETIME_DAYS,
  createInvitationToken,
  hashInvitationToken,
  invitationExpiry,
  invitationStatus,
  normalizeEmail,
  secretsMatch,
} from "@/lib/auth/tokens";

describe("invitation codes", () => {
  it("are long, random and safe to put in a link", () => {
    const a = createInvitationToken();
    const b = createInvitationToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("are stored only as a hash", () => {
    const token = createInvitationToken();
    const hash = hashInvitationToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashInvitationToken(token)).toBe(hash);
  });

  it("expire after the invitation lifetime", () => {
    const from = new Date("2026-01-01T00:00:00Z");
    const days = (invitationExpiry(from).getTime() - from.getTime()) / 86_400_000;
    expect(days).toBe(INVITATION_LIFETIME_DAYS);
  });
});

describe("invitation status", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const later = new Date("2026-06-02T12:00:00Z");
  const earlier = new Date("2026-05-31T12:00:00Z");

  it("is pending while unused, not cancelled and not expired", () => {
    expect(invitationStatus({ expiresAt: later, acceptedAt: null, revokedAt: null }, now)).toBe("pending");
  });

  it("is expired once the time has passed", () => {
    expect(invitationStatus({ expiresAt: earlier, acceptedAt: null, revokedAt: null }, now)).toBe("expired");
    expect(invitationStatus({ expiresAt: now, acceptedAt: null, revokedAt: null }, now)).toBe("expired");
  });

  it("reports accepted and cancelled invitations", () => {
    expect(invitationStatus({ expiresAt: later, acceptedAt: earlier, revokedAt: null }, now)).toBe("accepted");
    expect(invitationStatus({ expiresAt: later, acceptedAt: null, revokedAt: earlier }, now)).toBe("revoked");
  });
});

describe("helpers", () => {
  it("normalizes email addresses", () => {
    expect(normalizeEmail("  Dana@Example.ORG ")).toBe("dana@example.org");
  });

  it("compares secrets exactly", () => {
    expect(secretsMatch("abc123", "abc123")).toBe(true);
    expect(secretsMatch("abc123", "abc124")).toBe(false);
    expect(secretsMatch("abc", "abc123")).toBe(false);
    expect(secretsMatch("", "abc123")).toBe(false);
  });
});
