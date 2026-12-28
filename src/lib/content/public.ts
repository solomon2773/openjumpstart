import "server-only";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { type SettingsKey, type SettingsValues, withDefaults } from "@/lib/settings/definitions";
import type { ContentData, ContentType } from "./types";

/**
 * What visitors see: published content only.
 *
 * Results are kept in memory and reused, so a visit does not need the
 * database. A publish clears them at once (the "site" tag). They also
 * refresh by themselves every minute, which keeps several copies of the
 * app in step when a site runs on more than one server.
 */
function cached() {
  cacheTag("site");
  cacheLife({ stale: 60, revalidate: 60, expire: 86_400 });
}

export type PublicItem = {
  id: string;
  type: ContentType;
  slug: string;
  data: ContentData;
  /** ISO dates. */
  publishedAt: string;
  createdAt: string;
};

const items = schema.contentItems;

function toPublic(row: typeof items.$inferSelect): PublicItem {
  return {
    id: row.id,
    type: row.type as ContentType,
    slug: row.slug,
    data: row.published as ContentData,
    publishedAt: (row.publishedAt ?? row.updatedAt).toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getPublished(type: ContentType, slug: string): Promise<PublicItem | null> {
  "use cache";
  cached();
  const [row] = await getDb()
    .select()
    .from(items)
    .where(
      and(
        eq(items.type, type),
        eq(items.slug, slug),
        isNull(items.deletedAt),
        isNotNull(items.published),
      ),
    )
    .limit(1);
  return row ? toPublic(row) : null;
}

export async function listPublished(type: ContentType): Promise<PublicItem[]> {
  "use cache";
  cached();
  const rows = await getDb()
    .select()
    .from(items)
    .where(and(eq(items.type, type), isNull(items.deletedAt), isNotNull(items.published)))
    // Always the same order, newest first, so a list that shows only a few shows the same few every time.
    .orderBy(desc(items.publishedAt), desc(items.createdAt), items.id);
  return rows.map(toPublic);
}

export async function getPublicSettings<K extends SettingsKey>(key: K): Promise<SettingsValues[K]> {
  "use cache";
  cached();
  const [row] = await getDb()
    .select()
    .from(schema.siteSettings)
    .where(eq(schema.siteSettings.key, key))
    .limit(1);
  return withDefaults(key, row?.value);
}

export async function listCategories(): Promise<{ slug: string; name: string; description: string }[]> {
  "use cache";
  cached();
  const rows = await getDb().select().from(schema.categories);
  return rows
    .map(({ slug, name, description }) => ({ slug, name, description }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function findRedirect(path: string): Promise<string | null> {
  "use cache";
  cached();
  const [row] = await getDb()
    .select()
    .from(schema.redirects)
    .where(eq(schema.redirects.fromPath, path))
    .limit(1);
  return row?.toPath ?? null;
}

/** Blog posts, newest first by the date shown on the post. */
export async function listPosts(category?: string): Promise<PublicItem[]> {
  const posts = await listPublished("post");
  const dateOf = (post: PublicItem) =>
    Date.parse(String(post.data.date || "")) || Date.parse(post.publishedAt);
  return posts
    .filter((post) => !category || (post.data.categories as string[] | undefined)?.includes(category))
    .sort((a, b) => dateOf(b) - dateOf(a));
}

const startOf = (event: PublicItem) => Date.parse(String(event.data.startsAt || "")) || 0;
const endOf = (event: PublicItem) => Date.parse(String(event.data.endsAt || "")) || startOf(event);

/** Events that have not ended yet, soonest first. */
export async function listUpcomingEvents(): Promise<PublicItem[]> {
  "use cache";
  cached();
  const now = Date.now();
  const events = await listPublished("event");
  return events.filter((event) => endOf(event) >= now).sort((a, b) => startOf(a) - startOf(b));
}

/** Events that are over, most recent first. */
export async function listPastEvents(): Promise<PublicItem[]> {
  "use cache";
  cached();
  const now = Date.now();
  const events = await listPublished("event");
  return events.filter((event) => endOf(event) < now).sort((a, b) => startOf(b) - startOf(a));
}

/** What the donation pages need: the settings, which payment services are ready, and progress. */
export async function getDonationInfo(): Promise<{
  settings: SettingsValues["donations"];
  stripe: boolean;
  paypal: boolean;
  /** Received through the site per project slug, in cents. */
  raised: Record<string, number>;
}> {
  "use cache";
  cached();
  const { raisedByProject, readyProviders } = await import("@/lib/donations/service");
  const [settings, providers, raisedById, projects] = await Promise.all([
    getPublicSettings("donations"),
    readyProviders(),
    raisedByProject(),
    getDb().select({ id: items.id, slug: items.slug }).from(items).where(eq(items.type, "project")),
  ]);
  const raised: Record<string, number> = {};
  for (const project of projects) raised[project.slug] = raisedById[project.id] ?? 0;
  return { settings, ...providers, raised };
}
