/**
 * Reads a web page and takes out what matters: its title, its words and
 * its pictures. The design, scripts, menus and forms are left behind.
 *
 * Everything read here is text written by someone else. It is stored as
 * content for a person to review. Nothing in it is ever acted on.
 */
import { type AnyNode, DomHandler, type Element, isTag, isText } from "domhandler";
import { findAll, findOne, textContent } from "domutils";
import { Parser } from "htmlparser2";

/** Thrown for a page that cannot be read safely. The message is shown to the person. */
export class PageUnreadable extends Error {
  constructor() {
    super("The page is built in a way the copier cannot read.");
  }
}

/**
 * No real page nests its parts anywhere near this deep. A page that does
 * is refused as soon as the limit is passed, because reading very deep
 * nesting takes far longer than its size suggests, and one such page
 * could otherwise keep the whole site busy.
 */
const MAX_NESTING = 400;

class LimitedHandler extends DomHandler {
  private depth = 0;
  override onopentag(name: string, attribs: Record<string, string>): void {
    this.depth += 1;
    if (this.depth > MAX_NESTING) throw new PageUnreadable();
    super.onopentag(name, attribs);
  }
  override onclosetag(): void {
    this.depth -= 1;
    super.onclosetag();
  }
}

function parse(markup: string, xmlMode = false): AnyNode[] {
  const handler = new LimitedHandler();
  new Parser(handler, { xmlMode }).end(markup);
  return handler.root.children;
}

const squash = (value: string) => value.replace(/\s+/g, " ").trim();
const escapeMarkdown = (value: string) => value.replace(/([\\`*_[\]<>])/g, "\\$1");

// Small helpers for looking through a parsed page.
type Test = (element: Element) => boolean;
const named = (...names: string[]): Test => (element) => names.includes(element.name);
const all = (test: Test, nodes: AnyNode[]) => findAll(test, nodes);
const first = (test: Test, nodes: AnyNode[]) => findOne(test, nodes, true);
const text = (node: AnyNode | null | undefined) => (node ? squash(textContent(node)) : "");
const hasClass = (element: Element, ...classes: string[]) => {
  const own = (element.attribs.class ?? "").toLowerCase().split(/\s+/);
  return classes.some((name) => own.includes(name));
};
const mentions = (value: string | undefined, word: string) => (value ?? "").toLowerCase().includes(word);

/** Text nested deeper than this inside the main part is left out. */
const MAX_DEPTH = 150;

function absolute(link: string | undefined, base: URL): string | null {
  if (!link) return null;
  try {
    const url = new URL(link.trim(), base);
    return url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:" || url.protocol === "tel:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** The best address for a picture, also when the page loads pictures lazily. */
function pictureAddress(img: Element, base: URL): string | null {
  const fromSet = (img.attribs.srcset ?? img.attribs["data-srcset"] ?? "").split(",").map((entry) => entry.trim().split(/\s+/)[0]).filter(Boolean).at(-1);
  const src = img.attribs["data-src"] ?? img.attribs["data-lazy-src"] ?? img.attribs.src;
  const chosen = src && !src.startsWith("data:") ? src : fromSet;
  const url = absolute(chosen, base);
  return url && /^https?:/.test(url) ? url : null;
}

const BLOCKS = new Set(["p", "div", "section", "article", "main", "header", "footer", "figure", "figcaption", "address", "details", "summary"]);
const DROP = new Set(["script", "style", "noscript", "template", "iframe", "object", "embed", "form", "button", "input", "select", "textarea", "svg", "canvas", "nav", "aside", "video", "audio", "dialog"]);

/** Turns the content part of a page into Markdown. Only plain formatting is kept. */
export function htmlToMarkdown(
  root: AnyNode[],
  base: URL,
  pictures: string[] = [],
  /** Parts to leave out, such as menus inside the main part. */
  skip: Test = () => false,
): string {
  const inline = (nodes: AnyNode[], depth = 0): string =>
    depth > MAX_DEPTH
      ? ""
      : nodes
          .map((node): string => {
            if (isText(node)) return escapeMarkdown(node.data.replace(/\s+/g, " "));
            if (!isTag(node)) return "";
            const name = node.name;
            if (DROP.has(name) || skip(node)) return "";
            const inner = () => inline(node.children, depth + 1);
            switch (name) {
              case "br":
                return "\n";
              case "strong":
              case "b": {
                const content = inner().trim();
                return content ? `**${content}**` : "";
              }
              case "em":
              case "i": {
                const content = inner().trim();
                return content ? `*${content}*` : "";
              }
              case "code":
                return `\`${text(node).replace(/`/g, "")}\``;
              case "a": {
                const content = inner().trim();
                const href = absolute(node.attribs.href, base);
                if (!content) return "";
                return href ? `[${content}](${href.replace(/[()\s]/g, encodeURIComponent)})` : content;
              }
              case "img": {
                const src = pictureAddress(node, base);
                if (!src) return "";
                // The same spelling is used in the text and in the list, so the two can be matched later.
                const safe = src.replace(/[()\s]/g, encodeURIComponent);
                pictures.push(safe);
                return `![${escapeMarkdown(squash(node.attribs.alt ?? ""))}](${safe})`;
              }
              default:
                return inner();
            }
          })
          .join("");

  const blocks: string[] = [];
  const push = (value: string) => {
    const clean = value.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (clean) blocks.push(clean);
  };
  const isList = (node: AnyNode): node is Element => isTag(node) && (node.name === "ul" || node.name === "ol");

  const list = (node: Element, depth: number): string => {
    if (depth > 8) return "";
    const ordered = node.name === "ol";
    return node.children
      .filter((child): child is Element => isTag(child) && child.name === "li")
      .map((item, index) => {
        const nested = item.children.filter(isList);
        const own = item.children.filter((child) => !isList(child));
        const line = `${"  ".repeat(depth)}${ordered ? `${index + 1}.` : "-"} ${squash(inline(own))}`;
        return [line, ...nested.map((child) => list(child, depth + 1))].filter(Boolean).join("\n");
      })
      .join("\n");
  };

  const walk = (nodes: AnyNode[], depth = 0) => {
    if (depth > MAX_DEPTH) return;
    let run: AnyNode[] = [];
    const flush = () => {
      if (run.length > 0) push(inline(run));
      run = [];
    };
    for (const node of nodes) {
      if (!isTag(node)) {
        if (isText(node)) run.push(node);
        continue;
      }
      const name = node.name;
      if (DROP.has(name) || skip(node)) continue;
      if (/^h[1-6]$/.test(name)) {
        flush();
        // The page title is kept separately, so headings start at the second level.
        const level = Math.max(2, Math.min(6, Number(name[1])));
        const heading = squash(inline(node.children));
        if (heading) push(`${"#".repeat(level)} ${heading}`);
      } else if (name === "ul" || name === "ol") {
        flush();
        push(list(node, 0));
      } else if (name === "blockquote") {
        flush();
        const quote = squash(inline(node.children));
        if (quote) push(`> ${quote}`);
      } else if (name === "pre") {
        flush();
        const code = textContent(node).replace(/```/g, "");
        if (code.trim()) push(`\`\`\`\n${code.trim()}\n\`\`\``);
      } else if (name === "hr") {
        flush();
        push("---");
      } else if (name === "table") {
        flush();
        // Tables become one line per row, which reads fine and never breaks.
        for (const row of all(named("tr"), node.children)) {
          const cells = row.children
            .filter((cell): cell is Element => isTag(cell) && (cell.name === "th" || cell.name === "td"))
            .map((cell) => squash(inline(cell.children)))
            .filter(Boolean);
          if (cells.length > 0) push(cells.join(" | "));
        }
      } else if (BLOCKS.has(name) || name === "li" || name === "dl" || name === "dt" || name === "dd") {
        flush();
        walk(node.children, depth + 1);
      } else {
        run.push(node);
      }
    }
    flush();
  };

  walk(root);
  return blocks.join("\n\n");
}

export type ExtractedPage = {
  title: string;
  description: string;
  markdown: string;
  /** Pictures inside the content, as full addresses. */
  pictures: string[];
  /** The picture the page offers for sharing, if any. */
  cover: string | null;
  /** Other pages on the site that this page links to. */
  links: string[];
  looksLikePost: boolean;
  date: string;
  author: string;
  words: number;
  /** Things on the page that are not copied, so the report can say so. */
  leftBehind: { forms: number; embeds: number };
};

const meta = (nodes: AnyNode[], ...names: string[]) => {
  for (const name of names) {
    const found = first((element) => element.name === "meta" && (element.attribs.property === name || element.attribs.name === name), nodes);
    const value = found?.attribs.content;
    if (value && squash(value)) return squash(value);
  }
  return "";
};

const CLUTTER_CLASSES = ["nav", "menu", "sidebar", "breadcrumb", "breadcrumbs", "share", "social", "cookie", "comments"];
const isClutter: Test = (element) =>
  ["header", "footer", "nav", "aside"].includes(element.name) || hasClass(element, ...CLUTTER_CLASSES) || element.attribs.id === "comments";

/** The main part of the page: what is left when menus, headers and footers are taken away. */
function mainPart(nodes: AnyNode[]): Element | null {
  const main = first(named("main"), nodes);
  const article = main ? first(named("article"), main.children) : null;
  if (article && text(article).length > 80) return article;
  const candidates: Test[] = [
    named("article"),
    named("main"),
    (element) => element.attribs.role === "main",
    (element) => element.attribs.id === "content",
    (element) => hasClass(element, "content"),
    (element) => element.attribs.id === "main",
  ];
  for (const candidate of candidates) {
    const found = first(candidate, nodes);
    if (found && text(found).length > 80) return found;
  }
  return first(named("body"), nodes);
}

/** Takes the content out of one page. */
export function extractPage(html: string, url: URL): ExtractedPage {
  const nodes = parse(html);
  const links = all((element) => element.name === "a" && "href" in element.attribs, nodes)
    .map((element) => absolute(element.attribs.href, url))
    .filter((link): link is string => Boolean(link && /^https?:/.test(link)));
  const leftBehind = {
    forms: all(named("form"), nodes).length,
    embeds: all(named("iframe", "video", "audio", "object", "embed"), nodes).length,
  };

  const siteName = meta(nodes, "og:site_name");
  const h1 = text(first(named("h1"), nodes));
  let title = meta(nodes, "og:title") || text(first(named("title"), nodes)) || h1;
  // "About us | Example Org" becomes "About us".
  const parts = title.split(/\s+[|–—·•-]\s+/).map(squash).filter(Boolean);
  if (parts.length > 1) title = siteName && parts.at(-1) === siteName ? parts.slice(0, -1).join(" - ") : parts[0];
  if (h1 && h1.length <= 160 && (!title || title.length > 160)) title = h1;

  const date = meta(nodes, "article:published_time", "date", "dc.date") || first((element) => element.name === "time" && Boolean(element.attribs.datetime), nodes)?.attribs.datetime || "";
  const parsedDate = date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : "";
  const looksLikePost =
    /\/(blog|news|posts?|articles?|stories|updates)\//i.test(url.pathname) ||
    meta(nodes, "og:type") === "article" ||
    (all(named("article"), nodes).length === 1 && Boolean(parsedDate));
  const description = meta(nodes, "description", "og:description").slice(0, 300);
  const author = meta(nodes, "author", "article:author").replace(/^https?:.*$/, "").slice(0, 120);
  const cover = absolute(meta(nodes, "og:image", "twitter:image") || undefined, url);

  const root = mainPart(nodes);
  const pictures: string[] = [];
  let markdown = "";
  if (root) {
    // The page title is stored on its own, so its heading is not repeated in the text.
    const heading = first(named("h1"), root.children);
    // Menus and the like inside the main part are left out.
    const skip: Test = (element) => element === heading || isClutter(element);
    markdown = htmlToMarkdown(root.children, url, pictures, skip).slice(0, 55_000);
  }

  return {
    title: title.slice(0, 160),
    description,
    markdown,
    pictures: [...new Set(pictures)],
    cover: cover && /^https?:/.test(cover) ? cover : null,
    links: [...new Set(links)],
    looksLikePost,
    date: parsedDate,
    author,
    words: markdown.split(/\s+/).filter(Boolean).length,
    leftBehind,
  };
}

export type ExtractedSite = {
  name: string;
  tagline: string;
  logo: string | null;
  menu: { label: string; href: string }[];
  email: string;
  phone: string;
  social: { label: string; href: string }[];
};

const SOCIAL: [RegExp, string][] = [
  [/facebook\.com\//i, "Facebook"],
  [/instagram\.com\//i, "Instagram"],
  [/linkedin\.com\//i, "LinkedIn"],
  [/(twitter|x)\.com\//i, "X"],
  [/youtube\.com\//i, "YouTube"],
  [/tiktok\.com\//i, "TikTok"],
  [/bsky\.app\//i, "Bluesky"],
];

/** The picture most likely to be the logo, trying the surest signs first. */
function findLogo(nodes: AnyNode[], url: URL): string | null {
  const isImg = named("img");
  const headers = all(named("header"), nodes).flatMap((header) => header.children);
  const homeLinks = all((element) => element.name === "a" && element.attribs.href === "/", nodes).flatMap((anchor) => anchor.children);
  const headerLinks = all(named("a"), headers).flatMap((anchor) => anchor.children);
  const tries: [Test, AnyNode[]][] = [
    [(element) => isImg(element) && (mentions(element.attribs.src, "logo") || mentions(element.attribs.alt, "logo")), headers],
    [(element) => isImg(element) && (mentions(element.attribs.class, "logo") || mentions(element.attribs.id, "logo")), nodes],
    [isImg, homeLinks],
    [isImg, headerLinks],
    [(element) => isImg(element) && mentions(element.attribs.src, "logo"), nodes],
  ];
  for (const [test, where] of tries) {
    const found = first(test, where);
    const address = found ? pictureAddress(found, url) : null;
    if (address) return address;
  }
  return null;
}

/** Takes the site-wide details out of the home page: name, logo, menu and contact details. */
export function extractSite(html: string, url: URL): ExtractedSite {
  const nodes = parse(html);
  let logo: string | null = null;
  for (const script of all((element) => element.name === "script" && element.attribs.type === "application/ld+json", nodes)) {
    if (logo) break;
    try {
      const data = JSON.parse(textContent(script)) as unknown;
      const entries = Array.isArray(data) ? data : [data];
      for (const entry of entries as Record<string, unknown>[]) {
        const found = typeof entry?.logo === "string" ? entry.logo : (entry?.logo as { url?: string } | undefined)?.url;
        if (typeof found === "string") logo = absolute(found, url);
      }
    } catch {
      // Not valid data: look elsewhere.
    }
  }
  if (!logo || !/^https?:/.test(logo)) logo = findLogo(nodes, url);

  const title = text(first(named("title"), nodes)).split(/\s+[|–—·•-]\s+/);
  const name = meta(nodes, "og:site_name") || squash(title.length > 1 ? title.at(-1)! : title[0] ?? "") || url.hostname;

  const menu: ExtractedSite["menu"] = [];
  const seen = new Set<string>();
  const nav = first(named("nav"), all(named("header"), nodes).flatMap((header) => header.children)) ?? first(named("nav"), nodes);
  const anchors = all((element) => element.name === "a" && "href" in element.attribs, nodes);
  for (const anchor of nav ? all(named("a"), nav.children) : []) {
    const label = text(anchor);
    const href = absolute(anchor.attribs.href, url);
    if (!label || label.length > 40 || !href || !/^https?:/.test(href) || seen.has(href)) continue;
    seen.add(href);
    menu.push({ label, href });
  }

  const hrefs = anchors.map((element) => element.attribs.href ?? "");
  const decoded = (value: string) => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  };
  const email = hrefs.find((href) => /^mailto:[^?]+@/i.test(href))?.replace(/^mailto:/i, "").split("?")[0] ?? "";
  const phone = hrefs.find((href) => /^tel:/i.test(href))?.replace(/^tel:/i, "") ?? "";
  const social: ExtractedSite["social"] = [];
  for (const href of hrefs) {
    const match = SOCIAL.find(([pattern]) => pattern.test(href));
    const full = match ? absolute(href, url) : null;
    if (match && full?.startsWith("https://") && !social.some((entry) => entry.label === match[1])) {
      social.push({ label: match[1], href: full });
    }
  }
  return {
    name: name.slice(0, 120),
    tagline: meta(nodes, "description", "og:description").slice(0, 200),
    logo,
    menu: menu.slice(0, 8),
    email: decoded(email).slice(0, 200),
    phone: decoded(phone).slice(0, 60),
    social: social.slice(0, 10),
  };
}

/** Page addresses listed in a sitemap file. */
export function sitemapLinks(xml: string): string[] {
  const nodes = parse(xml, true);
  return all((element) => element.name.toLowerCase() === "loc", nodes).map((element) => text(element)).filter(Boolean);
}
