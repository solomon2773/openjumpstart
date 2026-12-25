import "server-only";
import { randomBytes } from "node:crypto";
import { desc, eq, ilike, or, sql } from "drizzle-orm";
import sharp, { type Metadata } from "sharp";
import { type Actor, requireCan } from "@/lib/actor";
import { logActivity } from "@/lib/activity";
import { ContentError } from "@/lib/content/types";
import { getDb, schema } from "@/lib/db";
import {
  type Extension,
  MAX_STORED_WIDTH,
  MAX_SVG_BYTES,
  MAX_UPLOAD_BYTES,
  MIME,
  mediaSrc,
  svgProblem,
  tidyFilename,
} from "./rules";
import { getFileStore } from "./storage";

const table = schema.media;

// Refuse pictures with an absurd number of pixels, which exist to exhaust memory.
const PIXEL_LIMIT = 60_000_000;

export type MediaItem = {
  id: string;
  filename: string;
  src: string;
  alt: string;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  createdAt: Date;
  createdByEmail: string | null;
};

function asItem(row: typeof table.$inferSelect): MediaItem {
  return {
    id: row.id,
    filename: row.filename,
    src: mediaSrc(row.id, row.extension),
    alt: row.alt,
    mime: row.mime,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    createdAt: row.createdAt,
    createdByEmail: row.createdByEmail,
  };
}

type Prepared = { body: Buffer; extension: Extension; width: number | null; height: number | null };

/**
 * Checks an uploaded file really is a picture and makes the copy that is
 * kept. Photos are re-encoded, which drops hidden data such as the place
 * a photo was taken, and are scaled down if they are very large.
 */
export async function preparePicture(bytes: Buffer): Promise<Prepared> {
  if (bytes.length === 0) throw new ContentError("The file is empty.");
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new ContentError(`The file is too large. The limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
  }
  let meta: Metadata;
  try {
    meta = await sharp(bytes, { limitInputPixels: PIXEL_LIMIT, animated: true }).metadata();
  } catch {
    throw new ContentError("This file is not a picture the site can use. Use JPEG, PNG, WebP, GIF, AVIF or SVG.");
  }

  if (meta.format === "svg") {
    if (bytes.length > MAX_SVG_BYTES) throw new ContentError("This SVG is too large. The limit is 512 KB.");
    const problem = svgProblem(bytes.toString("utf8"));
    if (problem) throw new ContentError(problem);
    return { body: bytes, extension: "svg", width: meta.width ?? null, height: meta.height ?? null };
  }

  const isAvif = meta.format === "heif" && meta.compression === "av1";
  const format =
    meta.format === "jpeg" ? "jpg" : meta.format === "png" || meta.format === "webp" || meta.format === "gif" ? meta.format : isAvif ? "avif" : null;
  if (!format) {
    throw new ContentError("This kind of picture is not supported. Use JPEG, PNG, WebP, GIF, AVIF or SVG.");
  }
  const animated = (meta.pages ?? 1) > 1;
  let image = sharp(bytes, { limitInputPixels: PIXEL_LIMIT, animated }).rotate();
  if ((meta.width ?? 0) > MAX_STORED_WIDTH) {
    image = image.resize({ width: MAX_STORED_WIDTH, withoutEnlargement: true });
  }
  switch (format) {
    case "jpg":
      image = image.jpeg({ quality: 86, mozjpeg: true });
      break;
    case "png":
      image = image.png({ compressionLevel: 9 });
      break;
    case "webp":
      image = image.webp({ quality: 86 });
      break;
    case "gif":
      image = image.gif();
      break;
    case "avif":
      image = image.avif({ quality: 60 });
      break;
  }
  const { data, info } = await image.toBuffer({ resolveWithObject: true });
  // For an animation, sharp reports all frames stacked; one frame is the real height.
  const height = animated && meta.pageHeight ? Math.round((meta.pageHeight * info.width) / (meta.width ?? info.width)) : info.height;
  return { body: data, extension: format, width: info.width, height };
}

/** Adds a picture to the library. */
export async function addPicture(
  actor: Actor,
  input: { bytes: Buffer; filename: string; alt?: string },
): Promise<MediaItem> {
  await requireCan(actor, "content.draft");
  const prepared = await preparePicture(input.bytes);
  const id = randomBytes(8).toString("hex");
  await getFileStore().put(`${id}/original.${prepared.extension}`, prepared.body, MIME[prepared.extension]);
  const [row] = await getDb()
    .insert(table)
    .values({
      id,
      filename: tidyFilename(input.filename),
      extension: prepared.extension,
      mime: MIME[prepared.extension],
      bytes: prepared.body.length,
      width: prepared.width,
      height: prepared.height,
      alt: (input.alt ?? "").trim().slice(0, 300),
      createdByUserId: actor.id,
      createdByEmail: actor.email,
    })
    .returning();
  await logActivity({
    actor,
    channel: actor.channel,
    action: "media.added",
    summary: `Added the picture "${row.filename}" to the library.`,
    details: { id },
  });
  return asItem(row);
}

export async function listMedia(options: { search?: string; limit?: number; offset?: number } = {}): Promise<MediaItem[]> {
  const search = options.search?.trim();
  const pattern = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : null;
  const rows = await getDb()
    .select()
    .from(table)
    .where(pattern ? or(ilike(table.filename, pattern), ilike(table.alt, pattern)) : undefined)
    .orderBy(desc(table.createdAt))
    .limit(Math.min(options.limit ?? 60, 200))
    .offset(options.offset ?? 0);
  return rows.map(asItem);
}

export async function getMedia(id: string): Promise<MediaItem | null> {
  const [row] = await getDb().select().from(table).where(eq(table.id, id)).limit(1);
  return row ? asItem(row) : null;
}

/** Changes the description read out to people who cannot see the picture. */
export async function describePicture(actor: Actor, id: string, alt: string): Promise<MediaItem> {
  await requireCan(actor, "content.draft");
  const [row] = await getDb()
    .update(table)
    .set({ alt: alt.trim().slice(0, 300) })
    .where(eq(table.id, id))
    .returning();
  if (!row) throw new ContentError("That picture is not in the library.");
  return asItem(row);
}

/** The pages and other items that show a picture, so it is not removed from under them. */
export async function findUses(id: string): Promise<{ id: string; type: string; title: string }[]> {
  const needle = `%/media/${id}/%`;
  const items = schema.contentItems;
  const rows = await getDb()
    .select({ id: items.id, type: items.type, title: sql<string>`coalesce(${items.draft}->>'title', '')` })
    .from(items)
    .where(or(sql`${items.draft}::text like ${needle}`, sql`${items.published}::text like ${needle}`))
    .limit(20);
  const settings = await getDb()
    .select({ key: schema.siteSettings.key })
    .from(schema.siteSettings)
    .where(sql`${schema.siteSettings.value}::text like ${needle}`);
  return [...rows, ...settings.map(({ key }) => ({ id: key, type: "setting", title: `the ${key} settings` }))];
}

/** Removes a picture for good. Refused while anything still shows it. */
export async function removePicture(actor: Actor, id: string): Promise<void> {
  await requireCan(actor, "content.delete");
  const item = await getMedia(id);
  if (!item) throw new ContentError("That picture is not in the library.");
  const uses = await findUses(id);
  if (uses.length > 0) {
    throw new ContentError(
      `This picture is still used by ${uses.map((use) => (use.title ? `"${use.title}"` : `a ${use.type}`)).join(", ")}. Take it off there first.`,
    );
  }
  await getDb().delete(table).where(eq(table.id, id));
  await getFileStore().removeAll(id);
  await logActivity({
    actor,
    channel: actor.channel,
    action: "media.removed",
    summary: `Removed the picture "${item.filename}" from the library.`,
    details: { id },
  });
}

/**
 * The bytes for one media address. Smaller copies are made the first time
 * someone asks for them, then kept.
 */
export async function readMediaFile(
  id: string,
  wanted: { kind: "original"; extension: Extension } | { kind: "variant"; width: number },
): Promise<{ body: Buffer; contentType: string } | null> {
  const store = getFileStore();
  if (wanted.kind === "original") {
    const body = await store.get(`${id}/original.${wanted.extension}`);
    return body ? { body, contentType: MIME[wanted.extension] } : null;
  }
  const key = `${id}/w${wanted.width}.webp`;
  const ready = await store.get(key);
  if (ready) return { body: ready, contentType: MIME.webp };

  const [row] = await getDb().select().from(table).where(eq(table.id, id)).limit(1);
  if (!row || row.extension === "svg") return null;
  const original = await store.get(`${id}/original.${row.extension}`);
  if (!original) return null;
  const body = await sharp(original, { limitInputPixels: PIXEL_LIMIT, animated: row.extension === "gif" })
    .resize({ width: wanted.width, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  await store.put(key, body, MIME.webp);
  return { body, contentType: MIME.webp };
}
