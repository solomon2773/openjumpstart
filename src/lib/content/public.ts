import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { type SettingsKey, type SettingsValues, settingsStorageKey, withDefaults } from "@/lib/settings/definitions";
import { type LanguagePlan, languagePlan } from "@/lib/site/languages";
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
  /** The language it is written in. */
  locale: string;
  translationKey: string | null;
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
    locale: row.locale,
    translationKey: row.translationKey,
    data: row.published as ContentData,
    publishedAt: (row.publishedAt ?? row.updatedAt).toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

/** The site's languages, which is the main one, and whether addresses carry the code. */
export async function getPublicLanguages(): Promise<LanguagePlan> {
  return languagePlan(await getPublicSettings("languages"));
}

/**
 * Content in one language, or in any language of the site. What was
 * written in a language the site no longer lists is not shown to
 * visitors. It stays in the admin screen for when the language returns.
 */
function inLanguage(plan: LanguagePlan, locale?: string) {
  return locale ? eq(items.locale, locale) : inArray(items.locale, plan.list.map((language) => language.code));
}

/** One published item by its address. Without a language, the main language is meant. */
export async function getPublished(type: ContentType, slug: string, locale?: string): Promise<PublicItem | null> {
  "use cache";
  cached();
  const plan = await getPublicLanguages();
  const rows = await getDb()
    .select()
    .from(items)
    .where(
      and(
        eq(items.type, type),
        eq(items.slug, slug),
        inLanguage(plan, locale ?? plan.main),
        isNull(items.deletedAt),
        isNotNull(items.published),
      ),
    )
    .limit(1);
  return rows[0] ? toPublic(rows[0]) : null;
}

/** Published items of one kind. Without a language, every language of the site is listed. */
export async function listPublished(type: ContentType, locale?: string): Promise<PublicItem[]> {
  "use cache";
  cached();
  const plan = await getPublicLanguages();
  const rows = await getDb()
    .select()
    .from(items)
    .where(and(eq(items.type, type), inLanguage(plan, locale), isNull(items.deletedAt), isNotNull(items.published)))
    // Always the same order, newest first, so a list that shows only a few shows the same few every time.
    .orderBy(desc(items.publishedAt), desc(items.createdAt), items.id);
  return rows.map((row) => toPublic(row));
}

/** The published translations of an item, itself included, by language. */
export async function listTranslations(item: Pick<PublicItem, "id" | "translationKey">): Promise<PublicItem[]> {
  "use cache";
  cached();
  if (!item.translationKey) return [];
  const plan = await getPublicLanguages();
  const rows = await getDb()
    .select()
    .from(items)
    .where(and(eq(items.translationKey, item.translationKey), inLanguage(plan), isNull(items.deletedAt), isNotNull(items.published)));
  return rows.map((row) => toPublic(row));
}

/** A setting as visitors see it. Site details and menus can have their own version for a language. */
export async function getPublicSettings<K extends SettingsKey>(key: K, locale?: string): Promise<SettingsValues[K]> {
  "use cache";
  cached();
  const own = settingsStorageKey(key, locale);
  if (own !== key) {
    const [translated] = await getDb().select().from(schema.siteSettings).where(eq(schema.siteSettings.key, own)).limit(1);
    if (translated) return withDefaults(key, translated.value);
  }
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
export async function listPosts(category?: string, locale?: string): Promise<PublicItem[]> {
  const posts = await listPublished("post", locale);
  const dateOf = (post: PublicItem) =>
    Date.parse(String(post.data.date || "")) || Date.parse(post.publishedAt);
  return posts
    .filter((post) => !category || (post.data.categories as string[] | undefined)?.includes(category))
    .sort((a, b) => dateOf(b) - dateOf(a));
}

const startOf = (event: PublicItem) => Date.parse(String(event.data.startsAt || "")) || 0;
const endOf = (event: PublicItem) => Date.parse(String(event.data.endsAt || "")) || startOf(event);

/** Events that have not ended yet, soonest first. */
export async function listUpcomingEvents(locale?: string): Promise<PublicItem[]> {
  "use cache";
  cached();
  const now = Date.now();
  const events = await listPublished("event", locale);
  return events.filter((event) => endOf(event) >= now).sort((a, b) => startOf(a) - startOf(b));
}

/** Events that are over, most recent first. */
export async function listPastEvents(locale?: string): Promise<PublicItem[]> {
  "use cache";
  cached();
  const now = Date.now();
  const events = await listPublished("event", locale);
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
