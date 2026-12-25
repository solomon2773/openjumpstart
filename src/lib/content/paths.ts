/**
 * Web addresses for content.
 *
 * A page lives at its own address ("about", "about/team"; the home page is
 * the empty address). Other content lives under a fixed folder, for example
 * a blog post at "blog/<slug>".
 */
import { CONTENT_DEFINITIONS, type ContentType } from "./types";

/** First parts of an address that belong to the app itself. */
export const RESERVED_FIRST_SEGMENTS = [
  "admin",
  "api",
  "sign-in",
  "setup",
  "invite",
  "consent",
  "preview",
  "media",
  "blog",
  "events",
  "programs",
  "donate",
  "unsubscribe",
  "_next",
  ".well-known",
  "robots.txt",
  "sitemap.xml",
  "llms.txt",
  "feed.xml",
  "indexnow-key.txt",
  "index",
  "favicon.ico",
];

const SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Turns any text into a tidy address part: "Our Team!" becomes "our-team". */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** Cleans what a person typed as an address: trims slashes and spaces. */
export function tidySlug(type: ContentType, typed: string): string {
  const parts = typed
    .trim()
    .split("/")
    .map((part) => slugify(part))
    .filter(Boolean);
  return type === "page" ? parts.join("/") : (parts.at(-1) ?? "");
}

/** Returns a sentence saying what is wrong with the address, or null. */
export function slugProblem(type: ContentType, slug: string): string | null {
  if (type === "page") {
    if (slug === "") return null; // the home page
    const parts = slug.split("/");
    if (parts.length > 5) return "An address can be at most five parts deep.";
    if (!parts.every((part) => SEGMENT.test(part))) {
      return "Use lower-case letters, numbers and dashes in the address.";
    }
    if (RESERVED_FIRST_SEGMENTS.includes(parts[0])) {
      return `An address cannot start with "${parts[0]}", which the site uses itself.`;
    }
    return null;
  }
  if (!SEGMENT.test(slug)) return "Use lower-case letters, numbers and dashes in the address.";
  if (type === "post" && slug === "category") return 'A post cannot be called "category".';
  if (type === "project" && (slug === "thanks" || slug === "paypal-return")) {
    return `A donation project cannot be called "${slug}", which the site uses itself.`;
  }
  return null;
}

/** The public address of an item, starting with "/", or null if it has none. */
export function publicPath(type: ContentType, slug: string): string | null {
  const base = CONTENT_DEFINITIONS[type].basePath;
  if (base === null) return null;
  if (base === "") return `/${slug}`;
  return `/${base}/${slug}`;
}
