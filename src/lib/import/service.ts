import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { and, desc, eq, isNotNull, isNull, ne } from "drizzle-orm";
import { after } from "next/server";
import { type Actor, NotAllowedError, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { ContentError } from "@/lib/content/types";
import { createCategory } from "@/lib/content/categories";
import { slugify } from "@/lib/content/paths";
import { createItem, publishItem, refreshPublicSite, trashItem } from "@/lib/content/service";
import { getDb, schema } from "@/lib/db";
import { addPicture, preparePicture } from "@/lib/media/service";
import { getLanguagePlan, getSettings, getSettingsFor, saveSettings } from "@/lib/settings/service";
import { checkSourceUrl, pageKey, sameSite } from "./addresses";
import { type PictureMap, buildSections, hasPagesBeneath, languageOf, placeFor, plainPath, quotesOf, remapLink, remapLinks, rewritePictures, settleBlocks, siteShape } from "./build";
import { KNOWN_LANGUAGES, LANGUAGE_CODE } from "@/lib/site/languages";
import { type ExtractedPage, PageUnreadable, extractPage, extractSite, sitemapLinks } from "./extract";
import { FetchRefused, safeGet } from "./safe-fetch";

/**
 * "Copy a site from its address": reads the public pages of an existing
 * website and rebuilds them here as drafts in the new design.
 *
 * Three rules shape this file:
 * - It only reads the public internet (see safe-fetch.ts).
 * - Whatever a copied page says is content for a person to review. It is
 *   never treated as an instruction, and no AI reads it during the copy.
 * - Copies stay drafts until the person proves the copied site is theirs.
 */

const table = schema.imports;
const items = schema.contentItems;

export const PAGE_LIMITS = [10, 25, 50, 100, 200] as const;
export const DEFAULT_PAGE_LIMIT = 50;
const MAX_PICTURES = 300;
const MAX_TESTIMONIALS = 60;
const TIME_BUDGET_MS = 15 * 60_000;
const STALE_AFTER_MS = 20 * 60_000;
const PAUSE_MS = Number(process.env.IMPORT_PAUSE_MS ?? 250);

export type ImportedPage = {
  source: string;
  kind: "page" | "post";
  title: string;
  itemId: string;
  path: string;
  words: number;
  pictures: number;
  notes: string[];
};

export type ImportReport = {
  site: {
    name: string;
    tagline: string;
    logo: { src: string; alt: string } | null;
    email: string;
    phone: string;
    social: { label: string; href: string }[];
    menu: { label: string; href: string }[];
  };
  /**
   * The language the old site states in its addresses, as in "/en/about".
   * The copied pages are in that language, and the new site's addresses
   * start with it once the copy is live.
   */
  language?: { code: string; name: string };
  /** Blog categories made from the old site's lists of posts. */
  categories?: { name: string; slug: string }[];
  /** How many people quoted on the old site were saved as testimonials. */
  testimonials?: number;
  pages: ImportedPage[];
  skipped: { source: string; reason: string }[];
  pictures: { copied: number; failed: number };
  leftBehind: { forms: number; embeds: number };
  /** Old addresses that moved, so they can redirect once the copy is live. */
  moved: { from: string; to: string }[];
  limitReached: boolean;
  problem?: string;
};

export type SiteImport = Omit<typeof table.$inferSelect, "report"> & { report: ImportReport | null };

const asImport = (row: typeof table.$inferSelect): SiteImport => ({ ...row, report: (row.report as ImportReport | null) ?? null });

function decode(body: Buffer, contentType: string): string {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}

function fileNameOf(url: URL): string {
  const last = url.pathname.split("/").filter(Boolean).at(-1) ?? "picture";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

const pause = () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
const pathOf = (address: string) => new URL(address).pathname.replace(/\/+$/, "") || "/";
const readable = (error: unknown) =>
  error instanceof FetchRefused || error instanceof PageUnreadable ? error.message : "The website could not be reached.";

/** Marks copies that stopped without finishing, for example because the site restarted. */
async function closeStale(): Promise<void> {
  const running = await getDb().select().from(table).where(eq(table.status, "running"));
  for (const row of running) {
    if (Date.now() - row.createdAt.getTime() > STALE_AFTER_MS) {
      await getDb()
        .update(table)
        .set({ status: "failed", progress: "The copy stopped before it finished. Start it again.", finishedAt: new Date() })
        .where(and(eq(table.id, row.id), eq(table.status, "running")));
    }
  }
}

export async function listImports(actor: Actor): Promise<SiteImport[]> {
  await requireCan(actor, "site.import");
  await closeStale();
  const rows = await getDb().select().from(table).orderBy(desc(table.createdAt)).limit(20);
  return rows.map(asImport);
}

export async function getImport(actor: Actor, id: string): Promise<SiteImport | null> {
  await requireCan(actor, "site.import");
  await closeStale();
  const [row] = await getDb().select().from(table).where(eq(table.id, id)).limit(1);
  return row ? asImport(row) : null;
}

/** Starts copying a website. The work carries on after this returns. */
export async function startImport(
  actor: Actor,
  input: { url: string; ownsIt: boolean; pageLimit?: number },
): Promise<SiteImport> {
  await requireCan(actor, "site.import");
  const checked = checkSourceUrl(input.url);
  if ("problem" in checked) throw new ContentError(checked.problem);
  if (!input.ownsIt) {
    throw new ContentError("Confirm that the website is yours, or that you have permission to copy it.");
  }
  const pageLimit = (PAGE_LIMITS as readonly number[]).includes(input.pageLimit ?? 0) ? input.pageLimit! : DEFAULT_PAGE_LIMIT;
  await closeStale();
  const [busy] = await getDb().select({ id: table.id }).from(table).where(eq(table.status, "running")).limit(1);
  if (busy) throw new ContentError("Another copy is still running. Wait for it to finish first.");

  const [row] = await getDb()
    .insert(table)
    .values({
      id: randomUUID(),
      sourceUrl: checked.url.toString(),
      pageLimit,
      progress: "Starting.",
      verifyToken: randomBytes(16).toString("hex"),
      createdByUserId: actor.id,
      createdByEmail: actor.email,
    })
    .returning();
  await logActivity({
    actor,
    channel: actor.channel,
    action: "import.started",
    summary: `Started copying the website ${checked.url.host}.`,
    details: { id: row.id, pageLimit },
  });
  const work = () => runImport(row.id, actor);
  try {
    // Keeps the work alive after the answer is sent, also on hosts that pause idle servers.
    after(work);
  } catch {
    void work();
  }
  return asImport(row);
}

async function note(id: string, progress: string): Promise<void> {
  await getDb().update(table).set({ progress }).where(eq(table.id, id));
}

type Found = { source: URL; page: ExtractedPage };

async function runImport(id: string, actor: Actor): Promise<void> {
  const started = Date.now();
  const outOfTime = () => Date.now() - started > TIME_BUDGET_MS;
  const report: ImportReport = {
    site: { name: "", tagline: "", logo: null, email: "", phone: "", social: [], menu: [] },
    pages: [],
    skipped: [],
    pictures: { copied: 0, failed: 0 },
    leftBehind: { forms: 0, embeds: 0 },
    moved: [],
    limitReached: false,
  };
  try {
    const [row] = await getDb().select().from(table).where(eq(table.id, id)).limit(1);
    if (!row) return;

    // 1. The home page, which also gives the name, logo and menu.
    await note(id, "Reading the home page.");
    const first = await safeGet(new URL(row.sourceUrl));
    if (first.status !== 200 || !first.contentType.includes("html")) {
      throw new FetchRefused(
        first.status === 200 ? "That address is not a web page." : `The website answered with an error (${first.status}).`,
      );
    }
    const base = new URL(first.url.origin);
    const homeHtml = decode(first.body, first.contentType);
    const site = extractSite(homeHtml, first.url);
    // Where the old site keeps its home page, and whether it puts a language folder in front of everything.
    const shape = siteShape(pathOf(row.sourceUrl), pathOf(first.url.toString()));
    const code = LANGUAGE_CODE.test(languageOf(shape)) ? languageOf(shape) : "";
    if (code) report.language = { code, name: KNOWN_LANGUAGES.find((language) => language.code === code)?.name ?? code.toUpperCase() };
    /** An address of the new site as visitors will see it, with the language the old site had in front. */
    const shownAt = (path: string) => (code ? `/${code}${path === "/" ? "" : path}` : path);

    // 2. Find the pages: the site's own list (sitemap), then links from page to page.
    const queue: string[] = [];
    const seen = new Set<string>();
    const add = (link: string) => {
      const key = pageKey(link, base);
      if (key && !seen.has(key)) {
        seen.add(key);
        queue.push(key);
      }
    };
    add(first.url.toString());
    // One page can answer at several addresses, for example "/" and "/en". These are remembered,
    // so that links and old addresses still find the page after the move.
    const aliases = new Map<string, Set<string>>();
    const alias = (pagePath: string, other: string) => {
      if (pagePath === other) return;
      if (!aliases.has(pagePath)) aliases.set(pagePath, new Set());
      aliases.get(pagePath)!.add(other);
    };
    const typedKey = pageKey(row.sourceUrl, base);
    const homeKey = pageKey(first.url.toString(), base);
    if (typedKey && homeKey && typedKey !== homeKey) {
      seen.add(typedKey);
      alias(pathOf(homeKey), pathOf(typedKey));
    }
    // True once the site is seen to send an address on to the same address inside its language folder.
    let sendsOn = Boolean(shape.prefix && typedKey && pathOf(typedKey) === "/");
    const inFolder = (path: string) => `${shape.prefix}${path === "/" ? "" : path}`;
    site.menu.forEach((entry) => add(entry.href));
    try {
      const sitemap = await safeGet(new URL("/sitemap.xml", base), { accept: "application/xml,text/xml,*/*;q=0.5" });
      if (sitemap.status === 200) {
        const links = sitemapLinks(decode(sitemap.body, sitemap.contentType));
        const nested = links.filter((link) => /\.xml(\.gz)?$/i.test(link) && !/\.gz$/i.test(link)).slice(0, 5);
        for (const link of nested) {
          const url = new URL(link, base);
          if (!sameSite(url, base)) continue;
          const inner = await safeGet(url, { accept: "application/xml,text/xml,*/*;q=0.5" }).catch(() => null);
          if (inner?.status === 200) sitemapLinks(decode(inner.body, inner.contentType)).slice(0, 5000).forEach(add);
        }
        links.slice(0, 5000).forEach(add);
      }
    } catch {
      // No sitemap: the links between pages are enough.
    }

    const found: Found[] = [];
    // Many sites repeat one title and description on every page. The home page's own are the yardstick.
    let siteWide: { title: string; description: string } | undefined;
    for (let index = 0; index < queue.length; index += 1) {
      if (found.length >= row.pageLimit) {
        report.limitReached = true;
        break;
      }
      if (outOfTime()) {
        report.limitReached = true;
        break;
      }
      const address = queue[index];
      await note(id, `Reading page ${found.length + 1} of up to ${row.pageLimit}: ${pathOf(address)}`);
      try {
        const isHome = address === homeKey;
        // On such a site "/about" and "/en/about" are one page, so the second is not read again.
        const twin = sendsOn && plainPath(pathOf(address), shape) === pathOf(address) ? pageKey(inFolder(pathOf(address)), base) : null;
        if (twin && twin !== address && seen.has(twin)) {
          alias(pathOf(twin), pathOf(address));
          continue;
        }
        const fetched = isHome ? first : await safeGet(new URL(address));
        if (!isHome) await pause();
        if (!sameSite(fetched.url, base)) {
          report.skipped.push({ source: address, reason: "It leads to a different website." });
          continue;
        }
        if (fetched.status !== 200) {
          report.skipped.push({ source: address, reason: `The website answered with an error (${fetched.status}).` });
          continue;
        }
        if (!fetched.contentType.includes("html")) continue;
        // A page reached under two addresses is copied once.
        const finalKey = pageKey(fetched.url.toString(), base);
        if (finalKey && finalKey !== address) {
          alias(pathOf(finalKey), pathOf(address));
          if (shape.prefix && pathOf(finalKey) === inFolder(pathOf(address))) sendsOn = true;
          if (seen.has(finalKey)) continue;
          seen.add(finalKey);
        }
        const page = extractPage(isHome ? homeHtml : decode(fetched.body, fetched.contentType), fetched.url, isHome ? undefined : siteWide);
        if (isHome) {
          siteWide = page.stated;
          // A description that only repeats the site's name is not worth showing under the title.
          if (!site.tagline) page.description = "";
        }
        page.links.forEach(add);
        found.push({ source: new URL(finalKey ?? address), page });
      } catch (error) {
        report.skipped.push({ source: address, reason: readable(error) });
      }
    }

    // 3. Decide where each page goes on the new site.
    type Planned = Found & { kind: "page" | "post"; slug: string; path: string; category?: string };
    const planned: Planned[] = [];
    const takenPaths = new Set<string>();
    const moved = new Map<string, string>();
    /** Notes where a page of the old site now lives, under every address it answered at. */
    const remember = (sourcePath: string, target: string) => {
      moved.set(sourcePath, target);
      for (const other of [plainPath(sourcePath, shape), ...(aliases.get(sourcePath) ?? [])]) {
        if (!moved.has(other)) moved.set(other, target);
      }
    };
    const sourcePathOf = (entry: Found) => entry.source.pathname.replace(/\/+$/, "") || "/";

    // A page under the blog that has posts beneath it is a list of posts. It becomes a blog category.
    const known = [...seen].map((key) => plainPath(pathOf(key), shape));
    const lists = new Map<string, { name: string; slug: string }>();
    for (const entry of found) {
      const plain = plainPath(sourcePathOf(entry), shape);
      if (plain === "/" || !entry.page.looksLikePost || lists.size >= 20 || !hasPagesBeneath(plain, known)) continue;
      const name = entry.page.title.slice(0, 80);
      const slug = slugify(name);
      if (slug) lists.set(plain.toLowerCase(), { name, slug });
    }
    const usedCategories = new Map<string, string>();

    for (const entry of found) {
      const sourcePath = sourcePathOf(entry);
      const plain = plainPath(sourcePath, shape);
      const isHome = plain === "/";
      report.leftBehind.forms += entry.page.leftBehind.forms;
      report.leftBehind.embeds += entry.page.leftBehind.embeds;
      const list = lists.get(plain.toLowerCase());
      if (list) {
        report.skipped.push({
          source: entry.source.toString(),
          reason: `It is a list of posts. The blog category "${list.name}" takes its place.`,
        });
        remember(sourcePath, `/blog/category/${list.slug}`);
        continue;
      }
      const place = placeFor(plain, entry.page.looksLikePost && !isHome, entry.page.title);
      if ("skip" in place) {
        report.skipped.push({ source: entry.source.toString(), reason: place.skip });
        if (/^\/(blog|events|programs|donate)$/.test(plain)) remember(sourcePath, plain);
        continue;
      }
      if (!entry.page.title) {
        report.skipped.push({ source: entry.source.toString(), reason: "The page has no title." });
        continue;
      }
      if (!isHome && entry.page.words < 15 && entry.page.pictures.length === 0) {
        // A calendar is usually drawn by scripts. The new site has its own list of events, so links follow there.
        const events = /^\/(calendar|events?|agenda|schedule)$/i.test(plain);
        if (events) remember(sourcePath, "/events");
        report.skipped.push({
          source: entry.source.toString(),
          reason: `Almost no text was found. The page may be drawn by scripts, which the copier cannot read.${events ? " Links to it now lead to the new site's Events page." : ""}`,
        });
        continue;
      }
      if (takenPaths.has(place.path)) {
        report.skipped.push({ source: entry.source.toString(), reason: `Another copied page already uses the address ${shownAt(place.path)}.` });
        continue;
      }
      const [existing] = await getDb()
        .select({ id: items.id })
        .from(items)
        .where(and(eq(items.type, place.kind), eq(items.slug, place.slug), code ? eq(items.locale, code) : undefined, isNull(items.deletedAt)))
        .limit(1);
      if (existing) {
        report.skipped.push({
          source: entry.source.toString(),
          reason: `This site already has something at ${shownAt(place.path)}. It was left as it is.`,
        });
        remember(sourcePath, place.path);
        continue;
      }
      takenPaths.add(place.path);
      remember(sourcePath, place.path);
      const parent = place.kind === "post" ? lists.get(plain.slice(0, plain.lastIndexOf("/")).toLowerCase()) : undefined;
      if (parent) usedCategories.set(parent.slug, parent.name);
      planned.push({ ...entry, ...place, ...(parent ? { category: parent.slug } : {}) });
    }

    // The categories exist before the posts that carry them. One that is already here is used as it is.
    for (const [slug, name] of usedCategories) {
      await createCategory(actor, { name }).catch(() => undefined);
      report.categories = [...(report.categories ?? []), { name, slug }];
    }

    // 4. Copy the pictures into the library, each one once.
    const library: PictureMap = new Map();
    const failed = new Set<string>();
    const copyPicture = async (address: string, alt: string): Promise<{ src: string } | null> => {
      const known = library.get(address);
      if (known) return known;
      if (failed.has(address) || library.size >= MAX_PICTURES || outOfTime()) return null;
      try {
        const url = new URL(address);
        const fetched = await safeGet(url, { maxBytes: 10_000_000, accept: "image/*" });
        await pause();
        if (fetched.status !== 200) throw new Error("not found");
        // Dots used as spacers or trackers are not real pictures.
        const size = await preparePicture(fetched.body);
        if (size.width !== null && size.height !== null && (size.width < 24 || size.height < 24)) throw new Error("too small");
        const item = await addPicture(actor, { bytes: fetched.body, filename: fileNameOf(fetched.url), alt });
        const copy = { src: item.src };
        library.set(address, copy);
        report.pictures.copied += 1;
        return copy;
      } catch {
        failed.add(address);
        report.pictures.failed += 1;
        return null;
      }
    };

    await note(id, "Copying the logo.");
    const logo = site.logo ? await copyPicture(site.logo, `${site.name} logo`) : null;

    // 5. Create the drafts.
    const quoted = new Set<string>();
    for (const [index, entry] of planned.entries()) {
      await note(id, `Creating draft ${index + 1} of ${planned.length}: ${entry.page.title}`);
      const notes: string[] = [];
      for (const picture of entry.page.pictures) await copyPicture(picture, "");
      const cover = entry.page.cover ? await copyPicture(entry.page.cover, entry.page.title) : null;
      const missing = entry.page.pictures.filter((picture) => !library.has(picture)).length;
      if (missing > 0) notes.push(`${missing} ${missing === 1 ? "picture" : "pictures"} could not be copied.`);
      if (entry.page.leftBehind.forms > 0) notes.push("A form on this page was not copied.");
      if (entry.page.leftBehind.embeds > 0) notes.push("A video or embedded item on this page was not copied.");
      if (entry.page.markdown.length >= 55_000) notes.push("The page is very long. The end of its text was left out.");

      const markdown = remapLinks(rewritePictures(entry.page.markdown, library), entry.source, moved);
      const blocks = entry.kind === "page" ? settleBlocks(entry.page.blocks, library, entry.source, moved) : [];
      const image = cover ? { src: cover.src, alt: entry.page.title } : undefined;
      const data =
        entry.kind === "post"
          ? {
              title: entry.page.title,
              description: entry.page.description,
              ...(image ? { image } : {}),
              authorName: entry.page.author,
              date: entry.page.date,
              ...(entry.category ? { categories: [entry.category] } : {}),
              body: markdown || entry.page.description || entry.page.title,
            }
          : {
              title: entry.page.title,
              description: entry.page.description,
              ...(image ? { image } : {}),
              sections: buildSections({
                title: entry.page.title,
                description: entry.page.description,
                cover: image ?? null,
                markdown,
                blocks,
              }),
            };
      try {
        const item = await createItem(actor, { type: entry.kind, slug: entry.slug, data, ...(code ? { locale: code, unlistedLanguage: true } : {}) });
        await getDb().update(items).set({ importId: id }).where(eq(items.id, item.id));
        // People quoted on the page become testimonials, each one once.
        for (const quote of quotesOf(blocks)) {
          const key = `${quote.name}\n${quote.quote}`.toLowerCase();
          if (quoted.has(key) || quoted.size >= MAX_TESTIMONIALS) continue;
          quoted.add(key);
          try {
            const testimonial = await createItem(actor, {
              type: "testimonial",
              data: {
                title: quote.name || "A friend of ours",
                role: quote.role,
                quote: quote.quote,
                ...(quote.picture ? { image: { src: quote.picture.src, alt: quote.picture.alt || quote.name } } : {}),
              },
              ...(code ? { locale: code, unlistedLanguage: true } : {}),
            });
            await getDb().update(items).set({ importId: id }).where(eq(items.id, testimonial.id));
            report.testimonials = (report.testimonials ?? 0) + 1;
          } catch (error) {
            if (!(error instanceof ContentError)) throw error;
          }
        }
        report.pages.push({
          source: entry.source.toString(),
          kind: entry.kind,
          title: entry.page.title,
          itemId: item.id,
          path: shownAt(entry.path),
          words: entry.page.words,
          pictures: entry.page.pictures.length - missing,
          notes,
        });
      } catch (error) {
        // Nothing lives at that address after all, so nothing should point there.
        for (const [from, to] of moved) if (to === entry.path) moved.delete(from);
        report.skipped.push({
          source: entry.source.toString(),
          reason: error instanceof ContentError ? error.problems[0] : "The page could not be saved.",
        });
      }
    }

    // Old addresses that now differ from the new ones. Addresses on the new site are lower case.
    // A page that keeps its language folder and its address has not moved at all.
    report.moved = [...moved]
      .map(([from, to]) => ({ from, to: shownAt(to) }))
      .filter(({ from, to }) => from.toLowerCase() !== to && shownAt(from.toLowerCase()) !== to)
      .slice(0, 1000);

    report.site = {
      name: site.name,
      tagline: site.tagline,
      logo: logo ? { src: logo.src, alt: `${site.name} logo` } : null,
      email: site.email,
      phone: site.phone,
      social: site.social,
      menu: site.menu
        .map((entry) => ({ label: entry.label, href: remapLink(entry.href, base, moved) }))
        .filter((entry) => entry.href.startsWith("/"))
        .slice(0, 8),
    };

    await getDb()
      .update(table)
      .set({
        status: "done",
        progress: `Copied ${report.pages.length} ${report.pages.length === 1 ? "page" : "pages"} as drafts.`,
        report,
        finishedAt: new Date(),
      })
      .where(eq(table.id, id));
    await logActivity({
      actor,
      channel: actor.channel,
      action: "import.finished",
      summary: `Copied ${report.pages.length} pages and ${report.pictures.copied} pictures from ${base.host} as drafts.`,
      details: { id },
    });
  } catch (error) {
    report.problem = readable(error);
    if (!(error instanceof FetchRefused || error instanceof PageUnreadable)) console.error("Site copy failed:", error);
    await getDb()
      .update(table)
      .set({ status: "failed", progress: report.problem, report, finishedAt: new Date() })
      .where(eq(table.id, id))
      .catch(() => undefined);
  }
}

export const VERIFY_FILE = "/openjumpstart-verify.txt";
export const VERIFY_NAME = "openjumpstart-verify";

/**
 * Checks that the person controls the copied website. Any one of three
 * signs is enough: a small file on the site, a line in the home page, or a
 * DNS record on its domain.
 */
export async function verifyImport(actor: Actor, id: string): Promise<SiteImport> {
  await requireCan(actor, "site.import");
  const [row] = await getDb().select().from(table).where(eq(table.id, id)).limit(1);
  if (!row) throw new ContentError("That copy does not exist.");
  if (row.verifiedAt) return asImport(row);
  const source = new URL(row.sourceUrl);
  const token = row.verifyToken;
  let how = "";

  try {
    const file = await safeGet(new URL(VERIFY_FILE, source), { maxBytes: 10_000, accept: "text/plain,*/*;q=0.5" });
    if (file.status === 200 && sameSite(file.url, source) && file.body.toString("utf8").includes(token)) how = "a file on the site";
  } catch {
    // Try the next sign.
  }
  if (!how) {
    try {
      const home = await safeGet(source);
      const html = decode(home.body, home.contentType);
      const pattern = new RegExp(`<meta[^>]+name=["']${VERIFY_NAME}["'][^>]*>`, "i");
      if (home.status === 200 && sameSite(home.url, source) && (pattern.exec(html)?.[0] ?? "").includes(token)) how = "a line in the home page";
    } catch {
      // Try the next sign.
    }
  }
  if (!how) {
    const host = source.hostname;
    for (const name of new Set([host, host.replace(/^www\./, "")])) {
      try {
        const records = await resolveTxt(name);
        if (records.some((parts) => parts.join("").trim() === `${VERIFY_NAME}=${token}`)) how = "a DNS record";
      } catch {
        // No such record.
      }
    }
  }
  if (!how) {
    throw new ContentError(
      "The proof was not found yet. Check that the file, the line or the DNS record is in place, then try again. A DNS record can take a while to show.",
    );
  }
  const [updated] = await getDb().update(table).set({ verifiedAt: new Date() }).where(eq(table.id, id)).returning();
  await logActivity({
    actor,
    channel: actor.channel,
    action: "import.verified",
    summary: `Proved control of ${source.host} with ${how}.`,
    details: { id },
  });
  return asImport(updated);
}

/**
 * Publishes everything from one copy that is still a draft, and can also
 * take over the copied site's name, logo, contact details and menu. Needs
 * proof of ownership first.
 */
export async function publishImport(
  actor: Actor,
  id: string,
  options: { useDetails: boolean },
): Promise<{ published: number; testimonials: number; problems: string[] }> {
  await requireCan(actor, "site.import");
  await requireCan(actor, "content.publish");
  if (options.useDetails) await requireCan(actor, "design.edit");
  const [row] = await getDb().select().from(table).where(eq(table.id, id)).limit(1);
  if (!row) throw new ContentError("That copy does not exist.");
  if (row.status !== "done") throw new ContentError("This copy did not finish.");
  if (!row.verifiedAt) throw new ContentError("First show that the copied website is yours.");
  const report = asImport(row).report;

  const drafts = await getDb()
    .select({ id: items.id, type: items.type, title: items.title, published: items.published, changed: items.hasUnpublishedChanges })
    .from(items)
    .where(and(eq(items.importId, id), isNull(items.deletedAt)));
  let published = 0;
  let testimonials = 0;
  const problems: string[] = [];
  if (report?.language) {
    // The old site's addresses start with its language, so the new site's do too.
    const { code, name } = report.language;
    try {
      const current = await getSettings("languages");
      const listed = current.languages.some((language) => language.code === code);
      // A site whose only content is this copy takes the copy's language. Otherwise the language is added.
      const [other] = listed
        ? [undefined]
        : await getDb()
            .select({ id: items.id })
            .from(items)
            .where(and(isNull(items.deletedAt), isNotNull(items.published), ne(items.locale, code)))
            .limit(1);
      const languages = listed
        ? current.languages
        : other
          ? [...current.languages, { code, name }]
          : [{ code, name }];
      if (!listed || !current.inAddress) await saveSettings(actor, "languages", { ...current, languages, inAddress: true });
    } catch (error) {
      if (!(error instanceof NotAllowedError)) throw error;
      problems.push(`Addresses do not start with /${code} yet, because you may not change the site's languages. Someone who may can turn that on under Languages.`);
    }
  }

  for (const draft of drafts) {
    if (draft.published && !draft.changed) continue;
    try {
      await publishItem(actor, draft.id, { note: `Copied from ${new URL(row.sourceUrl).host}` });
      if (draft.type === "testimonial") testimonials += 1;
      else published += 1;
    } catch (error) {
      problems.push(`${draft.title}: ${error instanceof ContentError ? error.problems[0] : "could not be published."}`);
    }
  }

  if (report) {
    // Old addresses that moved keep working.
    for (const move of report.moved) {
      // The site looks redirects up in lower case.
      const from = move.from.toLowerCase();
      if (!/^\/[\w\-./%]*$/.test(from) || from === move.to) continue;
      // A redirect left by an earlier copy is replaced, so the newest copy decides where an old address leads.
      await getDb()
        .insert(schema.redirects)
        .values({ fromPath: from, toPath: move.to })
        .onConflictDoUpdate({ target: schema.redirects.fromPath, set: { toPath: move.to } });
    }
    if (options.useDetails) {
      // The details and the menu are those of the copied language.
      const plan = await getLanguagePlan();
      const language = report.language && plan.list.some((entry) => entry.code === report.language?.code) ? report.language.code : undefined;
      const current = await getSettingsFor("site", language);
      await saveSettings(actor, "site", {
        ...current,
        name: report.site.name || current.name,
        tagline: report.site.tagline || current.tagline,
        logo: report.site.logo ?? current.logo,
        email: report.site.email || current.email,
        phone: report.site.phone || current.phone,
        social: report.site.social.length > 0 ? report.site.social : current.social,
      }, language);
      if (report.site.menu.length > 0) {
        const menus = await getSettingsFor("menus", language);
        await saveSettings(actor, "menus", { ...menus, header: report.site.menu }, language);
      }
    }
  }
  refreshPublicSite();
  await logActivity({
    actor,
    channel: actor.channel,
    action: "import.published",
    summary: `Published ${published} copied ${published === 1 ? "page" : "pages"} from ${new URL(row.sourceUrl).host}.`,
    details: { id, problems: problems.length },
  });
  return { published, testimonials, problems };
}

/** Moves the drafts of one copy that were never published to the trash, to start over. */
export async function discardImport(actor: Actor, id: string): Promise<number> {
  await requireCan(actor, "site.import");
  await requireCan(actor, "content.delete");
  const drafts = await getDb()
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.importId, id), isNull(items.deletedAt), isNull(items.published)));
  for (const draft of drafts) await trashItem(actor, draft.id);
  return drafts.length;
}

/** Copies one picture from a public address into the library. Used by chat. */
export async function addPictureFromAddress(actor: Actor, input: { url: string; alt?: string }) {
  await requireCan(actor, "media.upload");
  const checked = checkSourceUrl(input.url);
  if ("problem" in checked) throw new ContentError(checked.problem);
  let fetched;
  try {
    fetched = await safeGet(checked.url, { maxBytes: 15_000_000, accept: "image/*" });
  } catch (error) {
    throw new ContentError(readable(error));
  }
  if (fetched.status !== 200) throw new ContentError(`That address answered with an error (${fetched.status}).`);
  return addPicture(actor, { bytes: fetched.body, filename: fileNameOf(fetched.url), alt: input.alt });
}
