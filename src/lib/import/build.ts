/**
 * Turns what was read from another website into content for this one:
 * the right address, and sections in the new design. No network or
 * database code here.
 */
import { RESERVED_FIRST_SEGMENTS, slugify } from "@/lib/content/paths";

export type PictureMap = Map<string, { src: string }>;

// Brackets that come from page text are escaped with a backslash, and these
// patterns skip those, so only pictures and links the copier wrote itself match.
const PICTURE = /(?<!\\)!\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)/g;
const unescape = (text: string) => text.replace(/\\(.)/g, "$1");

/** Points pictures in the text at the library copies. A picture that could not be copied is taken out. */
export function rewritePictures(markdown: string, library: PictureMap): string {
  return markdown
    .replace(PICTURE, (_, alt: string, src: string) => {
      const copy = library.get(src);
      return copy ? `![${alt}](${copy.src})` : "";
    })
    .replace(/\[\s*\]\([^)]*\)/g, "") // links that only wrapped a removed picture
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type SectionInput = { type: string; props: Record<string, unknown> };

type Chunk = { heading: string; body: string };

function chunks(markdown: string): Chunk[] {
  const list: Chunk[] = [{ heading: "", body: "" }];
  let fenced = false;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    const heading = !fenced && /^## (.+)$/.exec(line);
    if (heading) list.push({ heading: unescape(heading[1]).trim().slice(0, 160), body: "" });
    else list.at(-1)!.body += `${line}\n`;
  }
  return list.map((chunk) => ({ ...chunk, body: chunk.body.trim() })).filter((chunk) => chunk.heading || chunk.body);
}

/**
 * Builds a page in the new design from the text of an old one: an opening
 * block with the title, then one section for each part of the text. Parts
 * with one picture become "picture with text", and parts that are mostly
 * pictures become a gallery.
 */
export function buildSections(input: {
  title: string;
  description: string;
  cover: { src: string; alt: string } | null;
  markdown: string;
}): SectionInput[] {
  const sections: SectionInput[] = [
    {
      type: "hero",
      props: {
        heading: input.title,
        text: input.description.slice(0, 600),
        ...(input.cover ? { image: input.cover, layout: "split" } : { layout: "center" }),
      },
    },
  ];
  let parts = chunks(input.markdown);
  if (parts.length > 40) {
    // A very long page keeps its first parts as sections and the rest as one block of text.
    const rest = parts.slice(39).map((part) => (part.heading ? `## ${part.heading}\n\n${part.body}` : part.body)).join("\n\n");
    parts = [...parts.slice(0, 39), { heading: "", body: rest }];
  }
  let side: "right" | "left" = "right";
  for (const part of parts) {
    const pictures = [...part.body.matchAll(PICTURE)].map((match) => ({ src: match[2], alt: unescape(match[1]).slice(0, 300) }));
    const words = part.body.replace(PICTURE, "").replace(/\n{3,}/g, "\n\n").trim();
    if (pictures.length === 1 && words.length >= 40) {
      sections.push({ type: "image_text", props: { heading: part.heading, body: words, image: pictures[0], imageSide: side } });
      side = side === "right" ? "left" : "right";
    } else if (pictures.length >= 3 && words.length < 200) {
      sections.push({
        type: "gallery",
        props: { heading: part.heading, items: pictures.slice(0, 24).map((image) => ({ image, caption: image.alt.slice(0, 200) })) },
      });
      if (words) sections.push({ type: "text", props: { heading: "", body: words } });
    } else if (part.body) {
      sections.push({ type: "text", props: { heading: part.heading, body: part.body } });
    }
  }
  return sections;
}

/**
 * How the old site lays out its addresses: which page is its home page,
 * and whether every address starts with a language folder such as "/en".
 */
export type SiteShape = { home: string; prefix: string };

const LANGUAGE_FOLDER = /^\/[a-z]{2}(-[a-z]{2,4})?$/i;

/**
 * Many sites send "/" on to another address, such as "/en" or "/home". That
 * page is the home page. When it is a language folder, the same folder in
 * front of the other pages is dropped, so "/en/about" becomes "/about".
 */
export function siteShape(typedPath: string, reachedPath: string): SiteShape {
  const language = LANGUAGE_FOLDER.test(reachedPath);
  const home = typedPath === "/" || language ? reachedPath : "/";
  return { home, prefix: language ? reachedPath : "" };
}

/** The address a page of the old site would have without the language folder. */
export function plainPath(sourcePath: string, shape: SiteShape): string {
  if (sourcePath === shape.home) return "/";
  if (shape.prefix && sourcePath.toLowerCase().startsWith(`${shape.prefix.toLowerCase()}/`)) {
    return sourcePath.slice(shape.prefix.length);
  }
  return sourcePath;
}

/** A page that lists posts has other pages beneath its own address. */
export function hasPagesBeneath(path: string, known: Iterable<string>): boolean {
  const start = `${path.replace(/\/+$/, "").toLowerCase()}/`;
  for (const other of known) if (other.toLowerCase().startsWith(start)) return true;
  return false;
}

export type Placement =
  | { kind: "page" | "post"; slug: string; path: string }
  | { skip: string };

/** Works out where a copied page goes on the new site, keeping its old address when possible. */
export function placeFor(sourcePath: string, looksLikePost: boolean, title: string): Placement {
  const parts = sourcePath.split("/").map((part) => {
    try {
      return slugify(decodeURIComponent(part).replace(/\.(html?|php|aspx?)$/i, ""));
    } catch {
      return slugify(part);
    }
  }).filter(Boolean);
  if (looksLikePost && parts.length > 0) {
    const slug = parts.at(-1) === "category" ? slugify(title) || "post" : parts.at(-1)!;
    return { kind: "post", slug, path: `/blog/${slug}` };
  }
  if (parts.length === 0) return { kind: "page", slug: "", path: "/" };
  if (["blog", "events", "programs", "donate"].includes(parts[0])) {
    return { skip: `The new site builds its own page at /${parts[0]}.` };
  }
  if (RESERVED_FIRST_SEGMENTS.includes(parts[0])) return { skip: `The address /${parts[0]} is used by the new site itself.` };
  const slug = parts.slice(0, 5).join("/");
  return { kind: "page", slug, path: `/${slug}` };
}

/** Points a link from the old site at the matching page on the new one. */
export function remapLink(href: string, source: URL, moved: Map<string, string>): string {
  let url: URL;
  try {
    url = new URL(href, source);
  } catch {
    return href;
  }
  const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
  if (bare(url.hostname) !== bare(source.hostname)) return href;
  const key = url.pathname.replace(/\/+$/, "") || "/";
  const target = moved.get(key);
  return target ? `${target}${url.hash}` : href;
}

/** Rewrites the links inside copied text so they stay on the new site. */
export function remapLinks(markdown: string, source: URL, moved: Map<string, string>): string {
  return markdown.replace(/(?<![!\\])\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)/g, (whole, label: string, href: string) => {
    const next = remapLink(href, source, moved);
    return next === href ? whole : `[${label}](${next})`;
  });
}
