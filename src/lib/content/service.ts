import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { type Actor, NotAllowedError, actorCan, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { type Database, type Transaction, getDb, schema } from "@/lib/db";
import { withDefaults } from "@/lib/settings/definitions";
import { LANGUAGE_CODE, type LanguagePlan, hasLanguage, languageClash, languagePlan, localHref, prefixOf } from "@/lib/site/languages";
import { publicPath, slugProblem, slugify, tidySlug } from "./paths";
import {
  CONTENT_DEFINITIONS,
  type ContentData,
  ContentError,
  type ContentType,
  checkContent,
  isContentType,
} from "./types";

/**
 * Everything that creates or changes content goes through this file, from
 * the admin screen and from chat alike. Each function checks the actor's
 * permission level before it does anything.
 */

const items = schema.contentItems;
const versions = schema.contentVersions;

export type ContentItem = typeof items.$inferSelect & {
  type: ContentType;
  draft: ContentData;
  published: ContentData | null;
};
export type ContentVersion = typeof versions.$inferSelect & { data: ContentData };

export type ItemStatus = "draft" | "published" | "changed" | "scheduled" | "trashed";

export function statusOf(item: ContentItem): ItemStatus {
  if (item.deletedAt) return "trashed";
  if (item.publishAt) return "scheduled";
  if (!item.published) return "draft";
  return item.hasUnpublishedChanges ? "changed" : "published";
}

export const STATUS_LABELS: Record<ItemStatus, string> = {
  draft: "Draft",
  published: "Published",
  changed: "Published, with unpublished changes",
  scheduled: "Scheduled",
  trashed: "In the trash",
};

/** Tells the site that what visitors see has changed. */
export function refreshPublicSite(): void {
  try {
    revalidateTag("site", { expire: 0 });
  } catch {
    // Outside a request (for example a script) there is no cache to clear.
  }
}

/** The site's languages as they are set right now. */
export async function currentLanguages(db: Database | Transaction = getDb()): Promise<LanguagePlan> {
  const [row] = await db.select().from(schema.siteSettings).where(eq(schema.siteSettings.key, "languages")).limit(1);
  return languagePlan(withDefaults("languages", row?.value));
}

/** The address visitors use for an item, starting with its language when addresses carry one. Null if it has no page. */
export function addressOf(item: { type: ContentType; slug: string; locale: string }, plan: LanguagePlan): string | null {
  const path = publicPath(item.type, item.slug);
  return path === null ? null : localHref(path, prefixOf(plan, item.locale), plan);
}

/** Tells search engines that an item's page changed, when the site has that turned on. */
function announce(item: { type: ContentType; slug: string; locale: string }, ...also: string[]): void {
  void currentLanguages()
    .then(async (plan) => {
      const path = addressOf(item, plan);
      const paths = [...(path === null ? [] : [path]), ...also];
      if (paths.length === 0) return;
      const { announceChanges } = await import("@/lib/seo/indexnow");
      await announceChanges(paths);
    })
    .catch(() => undefined);
}

const newSectionId = () => randomUUID().slice(0, 8);

function asItem(row: typeof items.$inferSelect): ContentItem {
  if (!isContentType(row.type)) throw new Error(`Unknown content type in database: ${row.type}`);
  return row as ContentItem;
}

async function loadItem(id: string, db: Database | Transaction = getDb()): Promise<ContentItem> {
  const [row] = await db.select().from(items).where(eq(items.id, id)).limit(1);
  if (!row) throw new ContentError("That item does not exist.");
  return asItem(row);
}

async function mayEdit(actor: Actor, item: ContentItem): Promise<boolean> {
  if (await actorCan(actor, "content.edit_any")) return true;
  return item.createdByUserId === actor.id && (await actorCan(actor, "content.draft"));
}

async function requireEdit(actor: Actor, item: ContentItem): Promise<void> {
  if (!(await mayEdit(actor, item))) {
    throw new NotAllowedError("You can only edit drafts that you created.");
  }
}

function label(item: Pick<ContentItem, "type" | "title">): string {
  return `${CONTENT_DEFINITIONS[item.type].label.toLowerCase()} "${item.title}"`;
}

/** An address is taken within one language. The same address can exist once in each. */
async function slugTaken(
  db: Database | Transaction,
  type: ContentType,
  slug: string,
  locale: string,
  exceptId?: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.type, type), eq(items.slug, slug), eq(items.locale, locale), isNull(items.deletedAt)));
  return rows.some((row) => row.id !== exceptId);
}

async function freeSlug(db: Database | Transaction, type: ContentType, wanted: string, locale: string) {
  let slug = wanted || "untitled";
  for (let n = 2; await slugTaken(db, type, slug, locale); n += 1) slug = `${wanted || "untitled"}-${n}`;
  return slug;
}

/** The language new content is written in: the one asked for, which the site must have, or else the main one. */
async function languageFor(asked: string | undefined, db: Database | Transaction = getDb()): Promise<string> {
  const plan = await currentLanguages(db);
  if (!asked) return plan.main;
  const code = asked.trim().toLowerCase();
  if (!hasLanguage(plan, code)) {
    throw new ContentError(`This site has no language "${asked}". Its languages are: ${plan.list.map((language) => `${language.code} (${language.name})`).join(", ")}.`);
  }
  return code;
}

// ---------------------------------------------------------------------------
// Reading (for signed-in people; visitors use src/lib/content/public.ts)
// ---------------------------------------------------------------------------

export async function listItems(
  type: ContentType,
  options: { trashed?: boolean; locale?: string } = {},
): Promise<ContentItem[]> {
  const rows = await getDb()
    .select()
    .from(items)
    .where(
      and(
        eq(items.type, type),
        options.locale ? eq(items.locale, options.locale) : undefined,
        options.trashed ? isNotNull(items.deletedAt) : isNull(items.deletedAt),
      ),
    )
    .orderBy(type === "page" ? asc(items.slug) : desc(items.updatedAt));
  return rows.map(asItem);
}

export async function getItem(id: string): Promise<ContentItem | null> {
  const [row] = await getDb().select().from(items).where(eq(items.id, id)).limit(1);
  return row ? asItem(row) : null;
}

/** Finds an item by its address. Without a language, the main language is tried first. */
export async function findItem(type: ContentType, slug: string, locale?: string): Promise<ContentItem | null> {
  const rows = await getDb()
    .select()
    .from(items)
    .where(and(eq(items.type, type), eq(items.slug, slug), locale ? eq(items.locale, locale) : undefined, isNull(items.deletedAt)))
    .limit(30);
  if (rows.length < 2) return rows[0] ? asItem(rows[0]) : null;
  const { main } = await currentLanguages();
  return asItem(rows.find((row) => row.locale === main) ?? rows[0]);
}

/** An item's translations, drafts included, without the item itself. */
export async function listTranslationsOf(item: Pick<ContentItem, "id" | "translationKey">): Promise<ContentItem[]> {
  if (!item.translationKey) return [];
  const rows = await getDb()
    .select()
    .from(items)
    .where(and(eq(items.translationKey, item.translationKey), isNull(items.deletedAt)));
  return rows.filter((row) => row.id !== item.id).map(asItem);
}

export async function listVersions(itemId: string): Promise<ContentVersion[]> {
  const rows = await getDb()
    .select()
    .from(versions)
    .where(eq(versions.itemId, itemId))
    .orderBy(desc(versions.number));
  return rows as ContentVersion[];
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

export async function createItem(
  actor: Actor,
  input: {
    type: ContentType;
    slug?: string;
    data: unknown;
    /** The language it is written in. Left out, the site's main language. */
    locale?: string;
    /** Set when it is the translation of other items. */
    translationKey?: string;
    /** Lets a copied site keep a language this site does not list yet. It is added when the copy goes live. */
    unlistedLanguage?: boolean;
  },
): Promise<ContentItem> {
  await requireCan(actor, "content.draft");
  const data = checkContent(input.type, input.data, { newId: newSectionId });
  if (data.title.trim() === "") throw new ContentError("Give it a title first.");

  const wanted =
    input.slug !== undefined ? tidySlug(input.type, input.slug) : slugify(data.title);
  const problem = slugProblem(input.type, wanted);
  if (problem) throw new ContentError(problem);

  const item = await getDb().transaction(async (tx) => {
    const locale =
      input.unlistedLanguage && input.locale && LANGUAGE_CODE.test(input.locale)
        ? input.locale
        : await languageFor(input.locale, tx);
    if (input.slug !== undefined && (await slugTaken(tx, input.type, wanted, locale))) {
      throw new ContentError(`The address "${wanted || "/"}" is already in use.`);
    }
    let slug = input.slug !== undefined ? wanted : await freeSlug(tx, input.type, wanted, locale);
    if (input.type === "page") {
      const clash = languageClash(slug, await currentLanguages(tx));
      if (clash && input.slug !== undefined) throw new ContentError(clash);
      // A title such as "Es" would make the address "/es". It gets another one.
      if (clash) slug = await freeSlug(tx, input.type, `${slug}-page`, locale);
    }
    const [row] = await tx
      .insert(items)
      .values({
        id: randomUUID(),
        type: input.type,
        slug,
        locale,
        translationKey: input.translationKey ?? null,
        title: data.title,
        draft: data,
        createdByUserId: actor.id,
        updatedByUserId: actor.id,
      })
      .returning();
    return asItem(row);
  });

  await logActivity({
    actor,
    channel: actor.channel,
    action: "content.created",
    summary: `Created the ${label(item)} as a draft.`,
    details: { id: item.id, type: item.type, slug: item.slug, language: item.locale },
  });
  return item;
}

/**
 * Starts the translation of an item: a draft in another language that
 * begins as a copy, at the same address, and stays linked to the original
 * so visitors can switch between the two.
 */
export async function translateItem(actor: Actor, id: string, toLocale: string): Promise<ContentItem> {
  await requireCan(actor, "content.draft");
  const source = await loadItem(id);
  if (source.deletedAt) throw new ContentError("Take this item out of the trash first.");
  const locale = await languageFor(toLocale);
  if (locale === source.locale) throw new ContentError("It is already written in that language.");
  const existing = (await listTranslationsOf(source)).find((item) => item.locale === locale);
  if (existing) throw new ContentError(`It already has a translation in that language: "${existing.title}".`);

  const translationKey = source.translationKey ?? source.id;
  if (!source.translationKey) await getDb().update(items).set({ translationKey }).where(eq(items.id, source.id));
  const taken = await slugTaken(getDb(), source.type, source.slug, locale);
  const item = await createItem(actor, {
    type: source.type,
    // The same address in the other language when it is free there.
    ...(taken ? {} : { slug: source.slug }),
    data: source.draft,
    locale,
    translationKey,
  });
  if (source.published) refreshPublicSite();
  return item;
}

export async function updateDraft(
  actor: Actor,
  id: string,
  input: { data: unknown },
): Promise<ContentItem> {
  const current = await loadItem(id);
  if (current.deletedAt) throw new ContentError("Take this item out of the trash first.");
  await requireEdit(actor, current);
  const data = checkContent(current.type, input.data, { newId: newSectionId });
  if (data.title.trim() === "") throw new ContentError("The title cannot be empty.");

  const [row] = await getDb()
    .update(items)
    .set({
      draft: data,
      title: data.title,
      hasUnpublishedChanges: true,
      updatedByUserId: actor.id,
      updatedAt: new Date(),
    })
    .where(eq(items.id, id))
    .returning();
  const item = asItem(row);
  await logActivity({
    actor,
    channel: actor.channel,
    action: "content.draft_saved",
    summary: `Saved a draft of the ${label(item)}.`,
    details: { id },
  });
  return item;
}

/**
 * Keeps what a person is typing, unsaved, so the design view can show it
 * beside the form. Nothing else reads it: the draft, the history and the
 * live page stay as they are until the person saves.
 */
export async function stashPreview(actor: Actor, id: string, input: { data: unknown }): Promise<void> {
  const current = await loadItem(id);
  if (current.deletedAt) throw new ContentError("Take this item out of the trash first.");
  await requireEdit(actor, current);
  const data = checkContent(current.type, input.data, { newId: newSectionId });
  await getDb()
    .insert(schema.previewDrafts)
    .values({ itemId: id, userId: actor.id, data })
    .onConflictDoUpdate({
      target: [schema.previewDrafts.itemId, schema.previewDrafts.userId],
      set: { data, updatedAt: new Date() },
    });
}

/** The unsaved text one person is working on, if they have any for this item. */
export async function readPreview(userId: string, id: string): Promise<ContentData | null> {
  const [row] = await getDb()
    .select({ data: schema.previewDrafts.data })
    .from(schema.previewDrafts)
    .where(and(eq(schema.previewDrafts.itemId, id), eq(schema.previewDrafts.userId, userId)))
    .limit(1);
  return (row?.data as ContentData | undefined) ?? null;
}

/**
 * Changes an item's address. If the item is live, the change shows at once
 * and the old address starts redirecting to the new one, so this needs
 * permission to publish.
 */
export async function changeSlug(actor: Actor, id: string, typed: string): Promise<ContentItem> {
  const current = await loadItem(id);
  await requireEdit(actor, current);
  if (current.published) await requireCan(actor, "content.publish");
  const slug = tidySlug(current.type, typed);
  if (slug === current.slug) return current;
  const problem = slugProblem(current.type, slug);
  if (problem) throw new ContentError(problem);

  const item = await getDb().transaction(async (tx) => {
    if (await slugTaken(tx, current.type, slug, current.locale, id)) {
      throw new ContentError(`The address "${slug || "/"}" is already in use.`);
    }
    const plan = await currentLanguages(tx);
    const clash = current.type === "page" ? languageClash(slug, plan) : null;
    if (clash) throw new ContentError(clash);
    const from = addressOf(current, plan);
    const to = addressOf({ ...current, slug }, plan);
    if (current.published && from && to) {
      // Nothing should redirect away from the new address.
      await tx.delete(schema.redirects).where(eq(schema.redirects.fromPath, to));
      await tx
        .insert(schema.redirects)
        .values({ fromPath: from, toPath: to })
        .onConflictDoUpdate({ target: schema.redirects.fromPath, set: { toPath: to } });
      // Older redirects that pointed at the old address now point at the new one.
      await tx.update(schema.redirects).set({ toPath: to }).where(eq(schema.redirects.toPath, from));
    }
    const [row] = await tx
      .update(items)
      .set({ slug, updatedByUserId: actor.id, updatedAt: new Date() })
      .where(eq(items.id, id))
      .returning();
    return asItem(row);
  });

  await logActivity({
    actor,
    channel: actor.channel,
    action: "content.address_changed",
    summary: `Changed the address of the ${label(item)} from "/${current.slug}" to "/${slug}".`,
    details: { id, from: current.slug, to: slug },
  });
  if (current.published) {
    refreshPublicSite();
    announce(item);
  }
  return item;
}

export async function duplicateItem(actor: Actor, id: string): Promise<ContentItem> {
  const source = await loadItem(id);
  const data = { ...source.draft, title: `${source.draft.title} (copy)` };
  return createItem(actor, { type: source.type, data, locale: (await currentLanguages()).list.some((language) => language.code === source.locale) ? source.locale : undefined });
}

// ---------------------------------------------------------------------------
// Publishing and rollback
// ---------------------------------------------------------------------------

async function saveVersion(
  tx: Transaction,
  item: ContentItem,
  data: ContentData,
  by: { id: string | null; email: string | null },
  kind: "publish" | "rollback",
  note?: string,
) {
  const [last] = await tx
    .select({ number: sql<number>`coalesce(max(${versions.number}), 0)` })
    .from(versions)
    .where(eq(versions.itemId, item.id));
  const [version] = await tx
    .insert(versions)
    .values({
      id: randomUUID(),
      itemId: item.id,
      number: (last?.number ?? 0) + 1,
      data,
      kind,
      note: note?.slice(0, 300) || null,
      createdByUserId: by.id,
      createdByEmail: by.email,
    })
    .returning();
  return version;
}

/**
 * Content copied from another website stays a draft until someone has
 * proved that the copied site is theirs. See src/lib/import.
 */
async function requireProofForCopies(db: Database | Transaction, item: ContentItem): Promise<void> {
  if (!item.importId) return;
  const [copy] = await db
    .select({ sourceUrl: schema.imports.sourceUrl, verifiedAt: schema.imports.verifiedAt })
    .from(schema.imports)
    .where(eq(schema.imports.id, item.importId))
    .limit(1);
  if (copy && !copy.verifiedAt) {
    let host = copy.sourceUrl;
    try {
      host = new URL(copy.sourceUrl).host;
    } catch {
      // Keep the address as it was stored.
    }
    throw new ContentError(
      `This was copied from ${host}. Before it can be published, show that ${host} is yours: open "Copy a site" in the admin screen and follow the steps there.`,
    );
  }
}

async function publishInside(
  tx: Transaction,
  id: string,
  by: { id: string | null; email: string | null },
  note?: string,
) {
  const [locked] = await tx.select().from(items).where(eq(items.id, id)).for("update");
  if (!locked) throw new ContentError("That item does not exist.");
  const current = asItem(locked);
  if (current.deletedAt) throw new ContentError("Take this item out of the trash first.");
  await requireProofForCopies(tx, current);
  // Publishing insists on the fields a finished item needs.
  const data = checkContent(current.type, current.draft, { strict: true, newId: newSectionId });
  const version = await saveVersion(tx, current, data, by, "publish", note);
  const now = new Date();
  const [row] = await tx
    .update(items)
    .set({
      draft: data,
      published: data,
      publishedVersionId: version.id,
      publishedAt: now,
      publishAt: null,
      hasUnpublishedChanges: false,
      updatedAt: now,
    })
    .where(eq(items.id, id))
    .returning();
  return { item: asItem(row), version };
}

export async function publishItem(
  actor: Actor,
  id: string,
  options: { note?: string } = {},
): Promise<{ item: ContentItem; versionNumber: number }> {
  await requireCan(actor, "content.publish");
  const { item, version } = await getDb().transaction((tx) =>
    publishInside(tx, id, { id: actor.id, email: actor.email }, options.note),
  );
  await logActivity({
    actor,
    channel: actor.channel,
    action: "content.published",
    summary: `Published the ${label(item)} (version ${version.number}).`,
    details: { id, version: version.number },
  });
  refreshPublicSite();
  announce(item);
  return { item, versionNumber: version.number };
}

/** Sets or clears the time at which the draft publishes by itself. */
export async function schedulePublish(
  actor: Actor,
  id: string,
  when: Date | null,
): Promise<ContentItem> {
  await requireCan(actor, "content.publish");
  const current = await loadItem(id);
  if (when) {
    await requireProofForCopies(getDb(), current);
    if (when.getTime() <= Date.now()) throw new ContentError("Choose a time in the future.");
    checkContent(current.type, current.draft, { strict: true });
  }
  const [row] = await getDb()
    .update(items)
    .set({ publishAt: when, updatedAt: new Date() })
    .where(eq(items.id, id))
    .returning();
  const item = asItem(row);
  await logActivity({
    actor,
    channel: actor.channel,
    action: when ? "content.scheduled" : "content.schedule_cleared",
    summary: when
      ? `Scheduled the ${label(item)} to publish on ${when.toISOString()}.`
      : `Cancelled the scheduled publish of the ${label(item)}.`,
    details: { id },
  });
  return item;
}

/** Publishes every draft whose scheduled time has come. Run by a timer. */
export async function publishDueItems(): Promise<number> {
  const due = await getDb()
    .select({ id: items.id })
    .from(items)
    .where(and(isNotNull(items.publishAt), lte(items.publishAt, new Date()), isNull(items.deletedAt)));
  let published = 0;
  for (const { id } of due) {
    try {
      const { item, version } = await getDb().transaction((tx) =>
        publishInside(tx, id, { id: null, email: null }, "Scheduled publish"),
      );
      await logActivity({
        channel: "system",
        action: "content.published",
        summary: `Published the ${label(item)} on schedule (version ${version.number}).`,
        details: { id, version: version.number },
      });
      published += 1;
    } catch (error) {
      // A draft that is no longer complete stays a draft, with the schedule cleared.
      await getDb().update(items).set({ publishAt: null }).where(eq(items.id, id));
      await logActivity({
        channel: "system",
        action: "content.schedule_failed",
        summary: `A scheduled publish did not happen: ${error instanceof Error ? error.message : "unknown problem"}`,
        details: { id },
      });
    }
  }
  if (published > 0) refreshPublicSite();
  return published;
}

/** Takes an item off the live site. Its drafts and versions are kept. */
export async function unpublishItem(actor: Actor, id: string): Promise<ContentItem> {
  await requireCan(actor, "content.publish");
  const [row] = await getDb()
    .update(items)
    .set({
      published: null,
      publishedVersionId: null,
      publishAt: null,
      hasUnpublishedChanges: true,
      updatedAt: new Date(),
    })
    .where(eq(items.id, id))
    .returning();
  if (!row) throw new ContentError("That item does not exist.");
  const item = asItem(row);
  await logActivity({
    actor,
    channel: actor.channel,
    action: "content.unpublished",
    summary: `Took the ${label(item)} off the live site.`,
    details: { id },
  });
  refreshPublicSite();
  announce(item);
  return item;
}

/**
 * Makes an earlier version live again. This saves a new version, so a
 * rollback can itself be rolled back.
 */
export async function rollbackItem(
  actor: Actor,
  id: string,
  versionNumber: number,
): Promise<{ item: ContentItem; versionNumber: number }> {
  await requireCan(actor, "content.rollback");
  const result = await getDb().transaction(async (tx) => {
    const [locked] = await tx.select().from(items).where(eq(items.id, id)).for("update");
    if (!locked) throw new ContentError("That item does not exist.");
    const current = asItem(locked);
    if (current.deletedAt) throw new ContentError("Take this item out of the trash first.");
    const [target] = await tx
      .select()
      .from(versions)
      .where(and(eq(versions.itemId, id), eq(versions.number, versionNumber)));
    if (!target) throw new ContentError(`There is no version ${versionNumber} of this item.`);
    // Old versions are re-checked, in case the rules changed since.
    const data = checkContent(current.type, target.data, { newId: newSectionId });
    const version = await saveVersion(
      tx,
      current,
      data,
      { id: actor.id, email: actor.email },
      "rollback",
      `Restored version ${versionNumber}`,
    );
    const now = new Date();
    const [row] = await tx
      .update(items)
      .set({
        draft: data,
        title: data.title,
        published: data,
        publishedVersionId: version.id,
        publishedAt: now,
        publishAt: null,
        hasUnpublishedChanges: false,
        updatedByUserId: actor.id,
        updatedAt: now,
      })
      .where(eq(items.id, id))
      .returning();
    return { item: asItem(row), version };
  });
  await logActivity({
    actor,
    channel: actor.channel,
    action: "content.rolled_back",
    summary: `Rolled the ${label(result.item)} back to version ${versionNumber} (saved as version ${result.version.number}).`,
    details: { id, restored: versionNumber, version: result.version.number },
  });
  refreshPublicSite();
  announce(result.item);
  return { item: result.item, versionNumber: result.version.number };
}

// ---------------------------------------------------------------------------
// Trash
// ---------------------------------------------------------------------------

export async function trashItem(actor: Actor, id: string): Promise<ContentItem> {
  await requireCan(actor, "content.delete");
  const current = await loadItem(id);
  if (current.type === "page" && current.slug === "" && current.published) {
    throw new ContentError("The home page cannot go in the trash while it is live.");
  }
  const [row] = await getDb()
    .update(items)
    .set({
      deletedAt: new Date(),
      published: null,
      publishedVersionId: null,
      publishAt: null,
      hasUnpublishedChanges: true,
    })
    .where(eq(items.id, id))
    .returning();
  const item = asItem(row);
  await logActivity({
    actor,
    channel: actor.channel,
    action: "content.trashed",
    summary: `Moved the ${label(item)} to the trash.`,
    details: { id },
  });
  if (current.published) refreshPublicSite();
  return item;
}

export async function restoreItem(actor: Actor, id: string): Promise<ContentItem> {
  await requireCan(actor, "content.delete");
  const item = await getDb().transaction(async (tx) => {
    const current = await loadItem(id, tx);
    if (!current.deletedAt) return current;
    // Its old address may have been taken while it was in the trash.
    const slug = await freeSlug(tx, current.type, current.slug, current.locale);
    const [row] = await tx
      .update(items)
      .set({ deletedAt: null, slug })
      .where(eq(items.id, id))
      .returning();
    return asItem(row);
  });
  await logActivity({
    actor,
    channel: actor.channel,
    action: "content.restored",
    summary: `Took the ${label(item)} out of the trash. It is a draft.`,
    details: { id },
  });
  return item;
}

/**
 * Deletes an item and its whole history for good. Admin screen only: this
 * is never offered to chat assistants.
 */
export async function deleteForever(actor: Actor, id: string): Promise<void> {
  if (actor.channel !== "admin") {
    throw new NotAllowedError("Deleting for good is only possible in the admin screen.");
  }
  await requireCan(actor, "settings.manage");
  const current = await loadItem(id);
  if (!current.deletedAt) throw new ContentError("Move the item to the trash first.");
  await getDb().delete(items).where(eq(items.id, id));
  await logActivity({
    actor,
    action: "content.deleted",
    summary: `Deleted the ${label(current)} for good.`,
    details: { id, type: current.type, slug: current.slug },
  });
}
