import { describe, expect, it } from "vitest";
import { UserRuleError, assertMayManage } from "@/lib/user-rules";

const superAdmin = { id: "s1", role: "super_admin" } as const;
const admin = { id: "a1", role: "admin" } as const;
const editor = { id: "e1", role: "editor" } as const;

describe("changing or removing an account", () => {
  it("allows an admin to change and remove an editor", () => {
    expect(() =>
      assertMayManage({ actor: admin, target: editor, superAdminCount: 1, newLevel: "publisher" }),
    ).not.toThrow();
    expect(() =>
      assertMayManage({ actor: admin, target: editor, superAdminCount: 1, newLevel: null }),
    ).not.toThrow();
  });

  it("stops people from changing their own account", () => {
    expect(() =>
      assertMayManage({ actor: superAdmin, target: superAdmin, superAdminCount: 2, newLevel: "admin" }),
    ).toThrow(UserRuleError);
  });

  it("stops an admin from touching another admin or a super admin", () => {
    const otherAdmin = { id: "a2", role: "admin" } as const;
    expect(() =>
      assertMayManage({ actor: admin, target: otherAdmin, superAdminCount: 1, newLevel: null }),
    ).toThrow(UserRuleError);
    expect(() =>
      assertMayManage({ actor: admin, target: superAdmin, superAdminCount: 1, newLevel: "editor" }),
    ).toThrow(UserRuleError);
  });

  it("stops an admin from promoting someone to admin or higher", () => {
    expect(() =>
      assertMayManage({ actor: admin, target: editor, superAdminCount: 1, newLevel: "admin" }),
    ).toThrow(UserRuleError);
    expect(() =>
      assertMayManage({ actor: admin, target: editor, superAdminCount: 1, newLevel: "super_admin" }),
    ).toThrow(UserRuleError);
  });

  it("keeps at least one super admin", () => {
    const other = { id: "s2", role: "super_admin" } as const;
    expect(() =>
      assertMayManage({ actor: superAdmin, target: other, superAdminCount: 2, newLevel: null }),
    ).not.toThrow();
    // Cannot happen through the screens (you cannot act on yourself), but
    // the rule must hold even if the numbers are ever out of step.
    expect(() =>
      assertMayManage({ actor: superAdmin, target: other, superAdminCount: 1, newLevel: "admin" }),
    ).toThrow(UserRuleError);
    expect(() =>
      assertMayManage({ actor: superAdmin, target: other, superAdminCount: 1, newLevel: null }),
    ).toThrow(UserRuleError);
  });
});
