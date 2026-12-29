import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Sign-in tables. Their shape is set by the Better Auth library.
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  /** Permission level. See src/lib/permissions.ts. */
  role: text("role").notNull().default("contributor"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    /** Scrambled (hashed) password, for people who sign in with a password. */
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("accounts_user_id_idx").on(table.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

/** Counts sign-in attempts so repeated wrong guesses can be slowed down. */
export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// ---------------------------------------------------------------------------
// openjumpstart tables.
// ---------------------------------------------------------------------------

/**
 * An invitation lets one email address create an account at a given level.
 * Only a hash of the invitation code is stored, so reading the database
 * does not reveal usable invitation links.
 */
export const invitations = pgTable(
  "invitations",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    role: text("role").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    invitedByUserId: text("invited_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedUserId: text("accepted_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [index("invitations_email_idx").on(table.email)],
);

/** Minimum level per action, when a super admin changed the default. */
export const permissionSettings = pgTable("permission_settings", {
  action: text("action").primaryKey(),
  minimumLevel: text("minimum_level").notNull(),
  updatedByUserId: text("updated_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: updatedAt(),
});

/** A record of who did what, kept even after the person is removed. */
export const activityLog = pgTable(
  "activity_log",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorEmail: text("actor_email"),
    /** How the change was made: "admin" screen, "chat" (MCP) or "system". */
    channel: text("channel").notNull().default("admin"),
    action: text("action").notNull(),
    summary: text("summary").notNull(),
    details: jsonb("details"),
    createdAt: createdAt(),
  },
  (table) => [index("activity_log_created_at_idx").on(table.createdAt)],
);

// ---------------------------------------------------------------------------
// Content: pages, blog posts, events and the rest. One table for all kinds,
// because they share drafts, publishing, version history and rollback.
// ---------------------------------------------------------------------------

export const contentItems = pgTable(
  "content_items",
  {
    id: text("id").primaryKey(),
    /** "page", "post", "event"... See src/lib/content/types.ts. */
    type: text("type").notNull(),
    /** Its address. For a page the whole path; the home page is "". */
    slug: text("slug").notNull(),
    /** The language it is written in, as a code such as "en". See src/lib/site/languages.ts. */
    locale: text("locale").notNull().default("en"),
    /** Shared by an item and its translations. Null while it has none. */
    translationKey: text("translation_key"),
    /** Copy of the draft title, for lists. */
    title: text("title").notNull(),
    /** The working copy that editors change. */
    draft: jsonb("draft").notNull(),
    /** What visitors see. Null while the item has never been published. */
    published: jsonb("published"),
    publishedVersionId: text("published_version_id"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** When set, the draft is published automatically at this time. */
    publishAt: timestamp("publish_at", { withTimezone: true }),
    /** True when the draft differs from what is live. */
    hasUnpublishedChanges: boolean("has_unpublished_changes").notNull().default(true),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: text("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Set when the item is in the trash. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    /** Set when the item was copied from another website. See `imports`. */
    importId: text("import_id"),
  },
  (table) => [
    // One live item per address and language. Items in the trash do not hold an address.
    uniqueIndex("content_items_type_slug_locale_idx")
      .on(table.type, table.slug, table.locale)
      .where(sql`${table.deletedAt} is null`),
    index("content_items_translation_idx").on(table.translationKey),
    index("content_items_type_idx").on(table.type),
  ],
);

/** Every publish and every rollback saves a version here. */
export const contentVersions = pgTable(
  "content_versions",
  {
    id: text("id").primaryKey(),
    itemId: text("item_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    data: jsonb("data").notNull(),
    /** "publish" or "rollback". */
    kind: text("kind").notNull().default("publish"),
    note: text("note"),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdByEmail: text("created_by_email"),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("content_versions_item_number_idx").on(table.itemId, table.number)],
);

/** Blog categories. */
export const categories = pgTable("categories", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  createdAt: createdAt(),
});

/** When an address changes, the old one sends visitors to the new one. */
export const redirects = pgTable("redirects", {
  fromPath: text("from_path").primaryKey(),
  toPath: text("to_path").notNull(),
  createdAt: createdAt(),
});

/**
 * What a person is typing in the editor right now, before they save it.
 * The design view shows this beside the form. It is one row per person
 * and item, replaced on every change, and it is never what visitors see.
 */
export const previewDrafts = pgTable(
  "preview_drafts",
  {
    itemId: text("item_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    data: jsonb("data").notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [primaryKey({ columns: [table.itemId, table.userId] })],
);

/** Site-wide settings: name and contact details, menus, design. */
export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedByUserId: text("updated_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: updatedAt(),
});

/** Earlier values of each setting, so a change can be rolled back. */
export const siteSettingsVersions = pgTable(
  "site_settings_versions",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull(),
    number: integer("number").notNull(),
    value: jsonb("value").notNull(),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdByEmail: text("created_by_email"),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("site_settings_versions_key_number_idx").on(table.key, table.number)],
);
/**
 * The image library. The files themselves live in file storage (a folder
 * or a bucket); this table remembers what each one is.
 */
export const media = pgTable(
  "media",
  {
    id: text("id").primaryKey(),
    filename: text("filename").notNull(),
    extension: text("extension").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    alt: text("alt").notNull().default(""),
    createdByUserId: text("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdByEmail: text("created_by_email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("media_created_idx").on(table.createdAt)],
);

/** People who joined the mailing list on the public site. */
export const subscribers = pgTable(
  "subscribers",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull().default(""),
    /** "subscribed" or "unsubscribed". */
    status: text("status").notNull().default("subscribed"),
    /** The secret part of this person's unsubscribe link. */
    token: text("token").notNull(),
    /** The page the person signed up on. */
    source: text("source").notNull().default(""),
    createdAt: createdAt(),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("subscribers_email_idx").on(table.email),
    uniqueIndex("subscribers_token_idx").on(table.token),
  ],
);

/**
 * Keys for outside services (payment accounts, AI providers), stored
 * encrypted. The app can use them, but never shows them again.
 */
export const secrets = pgTable("secrets", {
  name: text("name").primaryKey(),
  ciphertext: text("ciphertext").notNull(),
  /** The last few characters, so an admin can tell which key is saved. */
  hint: text("hint").notNull().default(""),
  updatedByEmail: text("updated_by_email"),
  updatedAt: updatedAt(),
});

/** A record of each donation started or received through the site. */
export const donations = pgTable(
  "donations",
  {
    id: text("id").primaryKey(),
    /** "stripe" or "paypal". */
    provider: text("provider").notNull(),
    /** The payment service's own id for this donation. */
    providerRef: text("provider_ref").notNull(),
    /** "started", "paid", "refunded" or "failed". */
    status: text("status").notNull().default("started"),
    /** In the smallest unit of the currency, for example cents. */
    amount: integer("amount").notNull(),
    currency: text("currency").notNull(),
    monthly: boolean("monthly").notNull().default(false),
    projectId: text("project_id"),
    projectTitle: text("project_title").notNull().default(""),
    donorName: text("donor_name").notNull().default(""),
    donorEmail: text("donor_email").notNull().default(""),
    createdAt: createdAt(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("donations_provider_ref_idx").on(table.provider, table.providerRef),
    index("donations_created_idx").on(table.createdAt),
    index("donations_project_idx").on(table.projectId),
  ],
);

/**
 * One run of "copy a site from its address". What was copied arrives as
 * drafts, and cannot be published until the person proves the copied site
 * is theirs.
 */
export const imports = pgTable(
  "imports",
  {
    id: text("id").primaryKey(),
    sourceUrl: text("source_url").notNull(),
    /** "running", "done" or "failed". */
    status: text("status").notNull().default("running"),
    /** A short line on what is happening now. */
    progress: text("progress").notNull().default(""),
    pageLimit: integer("page_limit").notNull(),
    /** What was found, copied and skipped. */
    report: jsonb("report"),
    /** The code the owner places on the copied site to prove it is theirs. */
    verifyToken: text("verify_token").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdByUserId: text("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdByEmail: text("created_by_email"),
    createdAt: createdAt(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [index("imports_created_idx").on(table.createdAt)],
);

export * from "./schema-oauth";
