import { describe, expect, it } from "vitest";
import { type AdmissionDependencies, decideAdmission } from "@/lib/auth/admission";

function deps(overrides: Partial<AdmissionDependencies> = {}): AdmissionDependencies {
  return {
    approvedEmail: undefined,
    hasPendingInvitation: async () => false,
    ...overrides,
  };
}

const invited = (address: string) => async (email: string) => email === address;

describe("who may create an account", () => {
  it("refuses password sign-up sent straight to the sign-up address", async () => {
    const result = await decideAdmission(
      { action: "create-user", method: "email-password", email: "x@example.org", emailVerified: false },
      // Even with a pending invitation: knowing an invited address is not enough.
      deps({ hasPendingInvitation: invited("x@example.org") }),
    );
    expect(result).toMatchObject({ allowed: false, error: "invitation_required" });
  });

  it("allows password sign-up that our server approved for that address", async () => {
    const result = await decideAdmission(
      { action: "create-user", method: "email-password", email: "Dana@Example.org", emailVerified: false },
      deps({ approvedEmail: "dana@example.org" }),
    );
    expect(result).toEqual({ allowed: true });
  });

  it("refuses when the approval is for a different address", async () => {
    const result = await decideAdmission(
      { action: "create-user", method: "email-password", email: "eve@example.org", emailVerified: false },
      deps({ approvedEmail: "dana@example.org" }),
    );
    expect(result.allowed).toBe(false);
  });

  it("allows Google or GitHub sign-up for an invited, confirmed address", async () => {
    const result = await decideAdmission(
      { action: "create-user", method: "oauth", email: "Dana@Example.org", emailVerified: true },
      deps({ hasPendingInvitation: invited("dana@example.org") }),
    );
    expect(result).toEqual({ allowed: true });
  });

  it("refuses Google or GitHub sign-up without an invitation", async () => {
    const result = await decideAdmission(
      { action: "create-user", method: "oauth", email: "stranger@example.org", emailVerified: true },
      deps({ hasPendingInvitation: invited("dana@example.org") }),
    );
    expect(result).toMatchObject({ allowed: false, error: "invitation_required" });
  });

  it("refuses an outside account whose address is not confirmed", async () => {
    const result = await decideAdmission(
      { action: "create-user", method: "oauth", email: "dana@example.org", emailVerified: false },
      deps({ hasPendingInvitation: invited("dana@example.org") }),
    );
    expect(result).toMatchObject({ allowed: false, error: "email_not_verified" });
  });

  it("refuses sign-up methods it does not know", async () => {
    for (const method of ["anonymous", "magic-link", "phone-number", "something-new"]) {
      const result = await decideAdmission(
        { action: "create-user", method, email: "dana@example.org", emailVerified: true },
        deps({ approvedEmail: "dana@example.org", hasPendingInvitation: async () => true }),
      );
      expect(result.allowed).toBe(false);
    }
  });

  it("refuses when there is no email address", async () => {
    const result = await decideAdmission(
      { action: "create-user", method: "oauth", email: undefined, emailVerified: true },
      deps({ hasPendingInvitation: async () => true }),
    );
    expect(result.allowed).toBe(false);
  });

  it("does not re-check people who already have an account", async () => {
    for (const action of ["sign-in", "link-account"]) {
      const result = await decideAdmission(
        { action, method: "oauth", email: "dana@example.org", emailVerified: true },
        deps(),
      );
      expect(result).toEqual({ allowed: true });
    }
  });
});
