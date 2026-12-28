/**
 * Turns what was read from another website into content for this one:
 * the right address, and sections in the new design. No network or
 * database code here.
 */
import { isSafeHref } from "@/lib/content/fields";
import { RESERVED_FIRST_SEGMENTS, slugify } from "@/lib/content/paths";
import type { Block, Button, Picture } from "./layout";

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

/** Sections for a run of plain text: one per heading, with pictures placed beside or after the words. */
function textSections(markdown: string, state: { side: "right" | "left" }): SectionInput[] {
  const sections: SectionInput[] = [];
  let parts = chunks(markdown);
  if (parts.length > 40) {
    // A very long page keeps its first parts as sections and the rest as one block of text.
    const rest = parts.slice(39).map((part) => (part.heading ? `## ${part.heading}\n\n${part.body}` : part.body)).join("\n\n");
    parts = [...parts.slice(0, 39), { heading: "", body: rest }];
  }
  for (const part of parts) {
    const pictures = [...part.body.matchAll(PICTURE)].map((match) => ({ src: match[2], alt: unescape(match[1]).slice(0, 300) }));
    const words = part.body.replace(PICTURE, "").replace(/\n{3,}/g, "\n\n").trim();
    if (pictures.length === 1 && words.length >= 40) {
      sections.push({ type: "image_text", props: { heading: part.heading, body: words, image: pictures[0], imageSide: state.side } });
      state.side = state.side === "right" ? "left" : "right";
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

const escapeLabel = (label: string) => label.replace(/([\\\[\]])/g, "\\$1");
const asLinks = (buttons: Button[]) => buttons.map((button) => `[${escapeLabel(button.label)}](${button.href})`).join(" ");
const buttonProps = (buttons: Button[]) => ({
  ...(buttons[0] ? { primaryLabel: buttons[0].label, primaryHref: buttons[0].href } : {}),
  ...(buttons[1] ? { secondaryLabel: buttons[1].label, secondaryHref: buttons[1].href } : {}),
});

/**
 * Makes the parts of a copied page ready for the new site: pictures point
 * at their library copies, links at the pages' new addresses. A picture
 * that could not be copied is taken out, and a part that needed it becomes
 * a plainer one.
 */
export function settleBlocks(blocks: Block[], library: PictureMap, source: URL, moved: Map<string, string>): Block[] {
  const picture = (given: Picture | null): Picture | null => {
    const copy = given ? library.get(given.src) : undefined;
    return given && copy ? { src: copy.src, alt: given.alt } : null;
  };
  const button = (given: Button): Button | null => {
    const href = remapLink(given.href, source, moved);
    return href && isSafeHref(href) ? { label: given.label, href } : null;
  };
  const buttons = (given: Button[]) => given.map(button).filter((kept): kept is Button => kept !== null);
  const text = (markdown: string) => remapLinks(rewritePictures(markdown, library), source, moved);

  return blocks.flatMap((block): Block[] => {
    switch (block.kind) {
      case "text": {
        const markdown = text(block.markdown);
        return markdown ? [{ kind: "text", markdown }] : [];
      }
      case "split": {
        const copy = picture(block.picture);
        const kept = buttons(block.buttons);
        if (copy) return [{ ...block, markdown: text(block.markdown), picture: copy, buttons: kept }];
        // Without its picture it is a heading, words and buttons.
        if (block.opening && kept.length > 0 && block.plain.length <= 400) {
          return [{ kind: "callout", opening: true, heading: block.heading, text: block.plain, buttons: kept }];
        }
        const markdown = [block.heading ? `## ${block.heading}` : "", text(block.markdown), asLinks(kept)].filter(Boolean).join("\n\n");
        return markdown ? [{ kind: "text", markdown }] : [];
      }
      case "callout":
        return [{ ...block, buttons: buttons(block.buttons) }];
      case "cards":
        return [{ ...block, items: block.items.map((item) => ({ ...item, picture: picture(item.picture), link: item.link ? button(item.link) : null })) }];
      case "quotes":
        return [{ ...block, items: block.items.map((item) => ({ ...item, picture: picture(item.picture) })) }];
      default:
        return [block];
    }
  });
}

/** The people quoted on a page. They become testimonials on the new site. */
export function quotesOf(blocks: Block[]) {
  return blocks.flatMap((block) => (block.kind === "quotes" ? block.items : []));
}

/**
 * Builds a page in the new design from an old one, keeping how the old
 * page was arranged: its opening block with picture and buttons, text
 * beside pictures, rows of cards, quotes and the sign-up box. Plain text
 * becomes one section for each of its headings.
 *
 * Without "blocks" only the text is used, as one opening block and then
 * the text sections.
 */
export function buildSections(input: {
  title: string;
  description: string;
  cover: { src: string; alt: string } | null;
  markdown: string;
  blocks?: Block[];
}): SectionInput[] {
  const blocks: Block[] = input.blocks ?? [{ kind: "text", markdown: input.markdown }];
  const state = { side: "right" as "right" | "left" };
  const sections: SectionInput[] = [];
  const alt = (picture: Picture, fallback: string) => ({ src: picture.src, alt: picture.alt || fallback || input.title });

  // The page opens with its own first block when that is a heading with a picture or buttons.
  const first = blocks[0];
  let rest = blocks;
  if (first?.kind === "split" && first.plain.length <= 600 && (first.opening || first.heading)) {
    sections.push({
      type: "hero",
      props: { heading: first.heading || input.title, text: first.plain, ...buttonProps(first.buttons), image: alt(first.picture, first.heading), layout: "split" },
    });
    rest = blocks.slice(1);
  } else if (first?.kind === "callout" && first.opening) {
    sections.push({
      type: "hero",
      props: {
        heading: first.heading || input.title,
        text: first.text,
        ...buttonProps(first.buttons),
        ...(input.cover ? { image: input.cover, layout: "split" } : { layout: "center" }),
      },
    });
    rest = blocks.slice(1);
  } else {
    sections.push({
      type: "hero",
      props: {
        heading: input.title,
        text: input.description.slice(0, 600),
        ...(input.cover ? { image: input.cover, layout: "split" } : { layout: "center" }),
      },
    });
  }

  for (const block of rest) {
    switch (block.kind) {
      case "text":
        sections.push(...textSections(block.markdown, state));
        break;
      case "split": {
        const body = [block.markdown, asLinks(block.buttons)].filter(Boolean).join("\n\n");
        sections.push({ type: "image_text", props: { heading: block.heading, body, image: alt(block.picture, block.heading), imageSide: block.side } });
        state.side = block.side === "right" ? "left" : "right";
        break;
      }
      case "callout":
        if (block.buttons.length === 1) {
          sections.push({ type: "cta", props: { heading: block.heading, text: block.text, buttonLabel: block.buttons[0].label, buttonHref: block.buttons[0].href, tone: "tint" } });
        } else {
          const body = [block.text, asLinks(block.buttons)].filter(Boolean).join("\n\n");
          if (body) sections.push({ type: "text", props: { heading: block.heading, body } });
        }
        break;
      case "cards":
        sections.push({
          type: "cards",
          props: {
            heading: block.heading,
            intro: block.intro,
            items: block.items.slice(0, 24).map((item) => ({
              title: item.title,
              text: item.text,
              ...(item.picture ? { image: alt(item.picture, item.title) } : {}),
              ...(item.link ? { linkLabel: item.link.label || "Read more", href: item.link.href } : {}),
            })),
          },
        });
        break;
      case "quotes":
        // The quotes themselves are saved as testimonials, which this section shows.
        sections.push({ type: "testimonials", props: { heading: block.heading, count: Math.min(12, Math.max(1, block.items.length)) } });
        break;
      case "signup":
        sections.push({ type: "newsletter", props: { heading: block.heading, text: block.text } });
        break;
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
 * page is the home page. When it is a language folder, the pages are kept
 * in that language and without the folder ("/en/about" is the page "about"
 * in English), and the new site puts the language back in its addresses.
 */
export function siteShape(typedPath: string, reachedPath: string): SiteShape {
  const language = LANGUAGE_FOLDER.test(reachedPath);
  const home = typedPath === "/" || language ? reachedPath : "/";
  return { home, prefix: language ? reachedPath : "" };
}

/** The language a site's folder stands for: "/en" is "en". Empty when it has none. */
export function languageOf(shape: SiteShape): string {
  return shape.prefix.slice(1).toLowerCase();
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
