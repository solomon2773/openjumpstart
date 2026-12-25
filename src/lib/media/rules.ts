/**
 * Rules for the image library that both the server and the browser use.
 * This file has no database or framework code.
 */

/** Widths the site can serve an image at. Others are refused. */
export const WIDTHS = [320, 480, 640, 960, 1280, 1600, 2000] as const;

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const MAX_SVG_BYTES = 512 * 1024;
/** Uploaded pictures are scaled down to at most this width. */
export const MAX_STORED_WIDTH = 2400;

export const EXTENSIONS = ["jpg", "png", "webp", "gif", "avif", "svg"] as const;
export type Extension = (typeof EXTENSIONS)[number];

export const MIME: Record<Extension, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
};

const ID = /^[a-f0-9]{16}$/;
const ORIGINAL = /^original\.(jpg|png|webp|gif|avif|svg)$/;
const VARIANT = /^w(\d{3,4})\.webp$/;
const LIBRARY_SRC = /^\/media\/([a-f0-9]{16})\/original\.(jpg|png|webp|gif|avif|svg)$/;

export function isMediaId(value: string): boolean {
  return ID.test(value);
}

/** What a file name in a media address asks for, or null if it is not valid. */
export function parseMediaName(
  name: string,
): { kind: "original"; extension: Extension } | { kind: "variant"; width: number } | null {
  const original = ORIGINAL.exec(name);
  if (original) return { kind: "original", extension: original[1] as Extension };
  const variant = VARIANT.exec(name);
  if (variant && (WIDTHS as readonly number[]).includes(Number(variant[1]))) {
    return { kind: "variant", width: Number(variant[1]) };
  }
  return null;
}

export function mediaSrc(id: string, extension: string): string {
  return `/media/${id}/original.${extension}`;
}

/** The library id in a picture address, or null for a picture from elsewhere. */
export function mediaIdOf(src: string): string | null {
  return LIBRARY_SRC.exec(src)?.[1] ?? null;
}

/**
 * The smaller copies a browser may choose from, so a phone does not
 * download a picture sized for a desktop. Only for library pictures.
 */
export function srcSetFor(src: string, upTo = 2000): string | undefined {
  const match = LIBRARY_SRC.exec(src);
  if (!match || match[2] === "svg") return undefined;
  return WIDTHS.filter((width) => width <= upTo)
    .map((width) => `/media/${match[1]}/w${width}.webp ${width}w`)
    .join(", ");
}

/**
 * A quick look for the things that make an SVG picture dangerous. SVG
 * files are also always served locked down (see the media route), so this
 * is a second line of defence, not the only one.
 */
export function svgProblem(text: string): string | null {
  if (!/<svg[\s>]/i.test(text)) return "This is not an SVG picture.";
  if (/<script[\s>]/i.test(text)) return "This SVG contains a script, which is not allowed.";
  if (/\son[a-z]+\s*=/i.test(text)) return "This SVG contains script handlers, which are not allowed.";
  if (/javascript:/i.test(text)) return "This SVG contains a script link, which is not allowed.";
  if (/<(foreignObject|iframe|embed|object)[\s>]/i.test(text)) return "This SVG embeds other content, which is not allowed.";
  if (/<!ENTITY/i.test(text)) return "This SVG uses entities, which are not allowed.";
  return null;
}

/** A tidy name to show in the library, from whatever the file was called. */
export function tidyFilename(name: string): string {
  const base = name.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "");
  const clean = base.replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim();
  return (clean || "picture").slice(0, 120);
}
