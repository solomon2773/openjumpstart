/**
 * Permission levels and what each level may do.
 *
 * Levels form a ladder: every level can do everything the levels below it
 * can. Each action has a minimum level. A super admin can raise or lower
 * that minimum in the admin screen, within the limits set by `floor`.
 *
 * This file has no database or framework code, so the rules are easy to
 * test and to reuse from the admin screen and from chat (MCP) alike.
 */

export const LEVELS = [
  "contributor",
  "editor",
  "publisher",
  "admin",
  "super_admin",
] as const;

export type Level = (typeof LEVELS)[number];

export const LEVEL_LABELS: Record<Level, string> = {
  contributor: "Contributor",
  editor: "Editor",
  publisher: "Publisher",
  admin: "Admin",
  super_admin: "Super admin",
};

export const LEVEL_DESCRIPTIONS: Record<Level, string> = {
  contributor: "Writes drafts. Cannot change what is live.",
  editor: "Edits any draft, including other people's.",
  publisher: "Publishes changes and rolls them back.",
  admin: "Manages people, design and site settings.",
  super_admin: "Full control, including who may do what.",
};

export function isLevel(value: unknown): value is Level {
  return typeof value === "string" && (LEVELS as readonly string[]).includes(value);
}

export function levelRank(level: Level): number {
  return LEVELS.indexOf(level);
}

/** True when `level` is the same as or higher than `minimum`. */
export function atLeast(level: Level, minimum: Level): boolean {
  return levelRank(level) >= levelRank(minimum);
}

export type ActionDefinition = {
  /** Short explanation shown in the admin screen. */
  label: string;
  area: "Content" | "Site" | "People";
  /** Minimum level when the super admin has not changed it. */
  defaultMinimum: Level;
  /**
   * The lowest level this action may ever be given to. Sensitive actions
   * have a floor so that a mistake in the settings cannot hand them to
   * everyone.
   */
  floor: Level;
};

export const ACTIONS = {
  "content.draft": {
    label: "Create and edit their own drafts",
    area: "Content",
    defaultMinimum: "contributor",
    floor: "contributor",
  },
  "content.edit_any": {
    label: "Edit drafts written by other people",
    area: "Content",
    defaultMinimum: "editor",
    floor: "contributor",
  },
  "content.publish": {
    label: "Publish changes to the live site",
    area: "Content",
    defaultMinimum: "publisher",
    floor: "contributor",
  },
  "content.rollback": {
    label: "Roll the live site back to an earlier version",
    area: "Content",
    defaultMinimum: "publisher",
    floor: "contributor",
  },
  "content.delete": {
    label: "Move content to the trash, and take it back out",
    area: "Content",
    defaultMinimum: "publisher",
    floor: "editor",
  },
  "media.upload": {
    label: "Upload images and files",
    area: "Content",
    defaultMinimum: "contributor",
    floor: "contributor",
  },
  "assistant.use": {
    label: "Use the built-in chat assistant",
    area: "Content",
    defaultMinimum: "contributor",
    floor: "contributor",
  },
  "design.edit": {
    label: "Change the design, menus and site details",
    area: "Site",
    defaultMinimum: "admin",
    floor: "publisher",
  },
  "donations.view": {
    label: "See donation records",
    area: "Site",
    defaultMinimum: "admin",
    floor: "publisher",
  },
  "mailing_list.view": {
    label: "See and export the mailing list",
    area: "Site",
    defaultMinimum: "admin",
    floor: "publisher",
  },
  "settings.manage": {
    label: "Change site settings, payment accounts and AI keys",
    area: "Site",
    defaultMinimum: "admin",
    floor: "admin",
  },
  "site.import": {
    label: "Copy a website from its address",
    area: "Site",
    defaultMinimum: "admin",
    floor: "admin",
  },
  "activity.view": {
    label: "See the activity log",
    area: "People",
    defaultMinimum: "admin",
    floor: "publisher",
  },
  "users.manage": {
    label: "Invite people, change their level and remove them",
    area: "People",
    defaultMinimum: "admin",
    floor: "admin",
  },
  "permissions.manage": {
    label: "Change what each level may do",
    area: "People",
    defaultMinimum: "super_admin",
    floor: "super_admin",
  },
} as const satisfies Record<string, ActionDefinition>;

export type Action = keyof typeof ACTIONS;

export const ACTION_KEYS = Object.keys(ACTIONS) as Action[];

export function isAction(value: unknown): value is Action {
  return typeof value === "string" && value in ACTIONS;
}

/** Minimum levels the super admin has saved, keyed by action. */
export type MinimumOverrides = Partial<Record<Action, Level>>;

/**
 * The minimum level for an action after applying saved changes.
 * A saved value below the action's floor is ignored in favor of the floor.
 */
export function minimumFor(action: Action, overrides: MinimumOverrides = {}): Level {
  const definition = ACTIONS[action];
  const saved = overrides[action];
  if (!saved) return definition.defaultMinimum;
  return atLeast(saved, definition.floor) ? saved : definition.floor;
}

export function can(
  level: Level,
  action: Action,
  overrides: MinimumOverrides = {},
): boolean {
  return atLeast(level, minimumFor(action, overrides));
}

/** The levels a super admin may choose as the minimum for an action. */
export function allowedMinimums(action: Action): Level[] {
  return LEVELS.filter((level) => atLeast(level, ACTIONS[action].floor));
}

/**
 * Whether `actor` may invite someone at `target` level, or give that level
 * to an existing person. People can only hand out levels below their own.
 * Super admins can also create other super admins.
 */
export function canAssignLevel(actor: Level, target: Level): boolean {
  if (actor === "super_admin") return true;
  return levelRank(target) < levelRank(actor);
}

/**
 * Whether `actor` may change or remove a person who currently holds
 * `target` level. People can only manage those below them. Super admins can
 * manage everyone, including each other.
 */
export function canManagePerson(actor: Level, target: Level): boolean {
  if (actor === "super_admin") return true;
  return levelRank(target) < levelRank(actor);
}
