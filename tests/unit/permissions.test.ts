import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  ACTION_KEYS,
  LEVELS,
  allowedMinimums,
  atLeast,
  can,
  canAssignLevel,
  canManagePerson,
  isLevel,
  minimumFor,
} from "@/lib/permissions";

describe("levels", () => {
  it("form a ladder from contributor up to super admin", () => {
    expect(LEVELS).toEqual(["contributor", "editor", "publisher", "admin", "super_admin"]);
    expect(atLeast("admin", "editor")).toBe(true);
    expect(atLeast("editor", "editor")).toBe(true);
    expect(atLeast("editor", "admin")).toBe(false);
  });

  it("rejects values that are not levels", () => {
    expect(isLevel("admin")).toBe(true);
    expect(isLevel("owner")).toBe(false);
    expect(isLevel(undefined)).toBe(false);
  });
});

describe("default permissions", () => {
  it("lets a super admin do everything", () => {
    for (const action of ACTION_KEYS) expect(can("super_admin", action)).toBe(true);
  });

  it("keeps publishing away from contributors and editors", () => {
    expect(can("contributor", "content.publish")).toBe(false);
    expect(can("editor", "content.publish")).toBe(false);
    expect(can("publisher", "content.publish")).toBe(true);
  });

  it("keeps people management with admins", () => {
    expect(can("publisher", "users.manage")).toBe(false);
    expect(can("admin", "users.manage")).toBe(true);
  });

  it("keeps copying a site with admins, and never lets it be opened to lower levels", () => {
    expect(can("publisher", "site.import")).toBe(false);
    expect(can("admin", "site.import")).toBe(true);
    expect(can("publisher", "site.import", { "site.import": "contributor" })).toBe(false);
  });

  it("keeps permission settings with the super admin", () => {
    expect(can("admin", "permissions.manage")).toBe(false);
  });

  it("gives higher levels everything lower levels have", () => {
    for (const action of ACTION_KEYS) {
      let allowedBelow = false;
      for (const level of LEVELS) {
        const allowed = can(level, action);
        if (allowedBelow) expect(allowed).toBe(true);
        allowedBelow = allowed;
      }
    }
  });

  it("never sets a default below the action's floor", () => {
    for (const action of ACTION_KEYS) {
      expect(atLeast(ACTIONS[action].defaultMinimum, ACTIONS[action].floor)).toBe(true);
    }
  });
});

describe("saved changes", () => {
  it("can open an action to a lower level", () => {
    const overrides = { "content.publish": "editor" } as const;
    expect(can("editor", "content.publish", overrides)).toBe(true);
    expect(can("contributor", "content.publish", overrides)).toBe(false);
  });

  it("can restrict an action to a higher level", () => {
    const overrides = { "content.publish": "admin" } as const;
    expect(can("publisher", "content.publish", overrides)).toBe(false);
    expect(can("admin", "content.publish", overrides)).toBe(true);
  });

  it("ignores a saved value below the floor", () => {
    const overrides = { "users.manage": "contributor", "permissions.manage": "editor" } as const;
    expect(minimumFor("users.manage", overrides)).toBe("admin");
    expect(can("publisher", "users.manage", overrides)).toBe(false);
    expect(minimumFor("permissions.manage", overrides)).toBe("super_admin");
    expect(can("admin", "permissions.manage", overrides)).toBe(false);
  });

  it("offers only levels at or above the floor as choices", () => {
    expect(allowedMinimums("permissions.manage")).toEqual(["super_admin"]);
    expect(allowedMinimums("users.manage")).toEqual(["admin", "super_admin"]);
    expect(allowedMinimums("content.publish")).toEqual([...LEVELS]);
  });
});

describe("who may manage whom", () => {
  it("lets people hand out only levels below their own", () => {
    expect(canAssignLevel("admin", "publisher")).toBe(true);
    expect(canAssignLevel("admin", "admin")).toBe(false);
    expect(canAssignLevel("admin", "super_admin")).toBe(false);
  });

  it("lets a super admin create other super admins", () => {
    expect(canAssignLevel("super_admin", "super_admin")).toBe(true);
  });

  it("lets people manage only those below them", () => {
    expect(canManagePerson("admin", "editor")).toBe(true);
    expect(canManagePerson("admin", "admin")).toBe(false);
    expect(canManagePerson("admin", "super_admin")).toBe(false);
    expect(canManagePerson("super_admin", "super_admin")).toBe(true);
  });
});
