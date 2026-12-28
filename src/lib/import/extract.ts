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
import { type Block, readLayout } from "./layout";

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
/** True when the element sits inside one that passes the test. */
const inside = (element: Element, test: Test): boolean => {
  for (let parent = element.parent; parent; parent = parent.parent) {
    if (isTag(parent) && test(parent)) return true;
  }
  return false;
};

const letters = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const GENERIC = new Set(["", "home", "homepage", "welcome", "index", "untitled", "main", "start", "default", "newpage", "website", "mysite", "logo", "page"]);
/** Titles such as "Home" that say nothing about the page or the site. */
export const isGenericTitle = (value: string) => GENERIC.has(letters(value));

/**
 * Some sites hide email addresses from robots behind a "/cdn-cgi/l/email-protection"
 * link. The address is in the link itself, lightly scrambled, so it can be read back.
 */
function hiddenEmail(code: string | undefined): string | null {
  if (!code || !/^[0-9a-f]{6,400}$/i.test(code) || code.length % 2 !== 0) return null;
  const key = parseInt(code.slice(0, 2), 16);
  let email = "";
  for (let at = 2; at < code.length; at += 2) email += String.fromCharCode(parseInt(code.slice(at, at + 2), 16) ^ key);
  return /^[^\s@<>()[\]\\]+@[^\s@<>()[\]\\]+\.[a-z0-9-]{2,}$/i.test(email) ? email : null;
}
const hiddenEmailOf = (element: Element): string | null =>
  hiddenEmail(/\/cdn-cgi\/l\/email-protection#([0-9a-f]+)$/i.exec(element.attribs.href ?? "")?.[1] ?? element.attribs["data-cfemail"]);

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

/**
 * Turns a piece of HTML, such as text written in the visual editor, into
 * Markdown. Used for the Markdown copies of pages that AI search reads.
 */
export function markupToMarkdown(markup: string, base: URL): string {
  return htmlToMarkdown(parse(markup), base);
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
            const email = hiddenEmailOf(node);
            if (email) return `[${escapeMarkdown(email)}](mailto:${email})`;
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
    const clean = value
      .replace(/(\]\([^)\s]*\))(?=!?\[)/g, "$1 ") // links that touch, such as two buttons side by side, get a space
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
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
  /** The title and description exactly as the page states them, before any tidying. */
  stated: { title: string; description: string };
  markdown: string;
  /** The same content, with its arrangement: text beside pictures, rows of cards and so on. */
  blocks: Block[];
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

/**
 * The main part of the page: what is left when menus, headers and footers
 * are taken away. Returns the whole body only when the page marks no main
 * part at all.
 */
function mainPart(nodes: AnyNode[]): { root: Element | null; whole: boolean } {
  const main = first(named("main"), nodes);
  const article = main ? first(named("article"), main.children) : null;
  if (article && text(article).length > 80) return { root: article, whole: false };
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
    if (found && text(found).length > 80) return { root: found, whole: false };
  }
  // A main part with little in it is still the main part. Falling back to the
  // whole page here would copy the menu and the footer as if they were its text.
  const marked = main ?? first((element) => element.attribs.role === "main", nodes);
  if (marked) return { root: marked, whole: false };
  return { root: first(named("body"), nodes), whole: true };
}

type Menu = { container: Element; anchors: Element[] };

const isHeading: Test = (element) => /^h[1-6]$/.test(element.name);
/** A link that could be a menu entry: short words, no logo and no heading inside. */
const isMenuLink: Test = (element) => {
  if (element.name !== "a" || !("href" in element.attribs)) return false;
  const label = text(element);
  return Boolean(label) && label.length <= 40 && !first((child) => child.name === "img" || child.name === "svg" || isHeading(child), element.children);
};
const menuLinks = (element: Element) => all(isMenuLink, element.children);
const inFooter = (element: Element) => inside(element, named("footer"));
/** A list whose entries are nothing but links, which is what a menu looks like. */
const isLinkList: Test = (element) => {
  if (element.name !== "ul" && element.name !== "ol") return false;
  const entries = element.children.filter((child): child is Element => isTag(child) && child.name === "li");
  return entries.length >= 2 && entries.length <= 14 && entries.every((entry) => {
    const link = first(isMenuLink, entry.children);
    return Boolean(link) && text(link) === text(entry);
  });
};

/**
 * Finds the site's main menu. Sites mark it in different ways, so the
 * surest signs are tried first: a menu inside the page header, any marked
 * menu, the header itself, and last a plain list of links that sits above
 * the main part of the page.
 */
function findMenu(nodes: AnyNode[]): Menu | null {
  const usable = (element: Element | null | undefined): Menu | null => {
    if (!element || inFooter(element)) return null;
    const anchors = menuLinks(element);
    return anchors.length >= 2 ? { container: element, anchors } : null;
  };
  const headers = all(named("header"), nodes).filter((header) => !inside(header, named("main", "article")));
  const marked: Test = (element) =>
    element.attribs.role === "navigation" || hasClass(element, "nav", "navbar", "navigation", "menu", "main-menu", "main-nav", "site-nav");
  const tries: (() => Element | null | undefined)[] = [
    () => first(named("nav"), headers.flatMap((header) => header.children)),
    () => all(named("nav"), nodes).slice(0, 50).find((nav) => !inFooter(nav) && menuLinks(nav).length >= 2),
    () => all(marked, nodes).slice(0, 50).find((element) => !inFooter(element) && menuLinks(element).length >= 2),
    () => headers.find((header) => menuLinks(header).length >= 2),
  ];
  for (const attempt of tries) {
    const menu = usable(attempt());
    if (menu) return menu;
  }
  // No marking at all: look at what stands above the main part of the page.
  const main = first(named("main"), nodes) ?? first((element) => element.attribs.role === "main", nodes);
  const above: Element[] = [];
  for (let node: AnyNode | null = main; node && isTag(node) && node.name !== "body"; node = node.parent as AnyNode | null) {
    for (let before = node.prev; before; before = before.prev) if (isTag(before)) above.unshift(before);
  }
  for (const block of above) {
    const list = isLinkList(block) ? block : first(isLinkList, block.children);
    const menu = usable(list) ?? null;
    if (menu) return { container: block, anchors: menu.anchors };
  }
  // Still nothing: the first plain list of links on the page that is not in the main part or the footer.
  const list = all((element) => element.name === "ul" || element.name === "ol", nodes).slice(0, 50).filter(isLinkList).find((element) => !inFooter(element) && !inside(element, named("main", "article")));
  return usable(list);
}

/** "Privacy-Policy" becomes "Privacy Policy": a title of last resort, from the page's address. */
function titleFromAddress(url: URL): string {
  const last = url.pathname.split("/").filter(Boolean).at(-1) ?? "";
  let words = last.replace(/\.(html?|php|aspx?)$/i, "");
  try {
    words = decodeURIComponent(words);
  } catch {
    // Keep it as written.
  }
  words = squash(words.replace(/[-_+]+/g, " "));
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/**
 * Takes the content out of one page.
 *
 * Many sites give every page the same title and description. Pass the
 * home page's own as `siteWide`, and a page that only repeats them gets its
 * title from its main heading instead.
 */
export function extractPage(html: string, url: URL, siteWide?: { title: string; description: string }): ExtractedPage {
  const nodes = parse(html);
  const links = all((element) => element.name === "a" && "href" in element.attribs, nodes)
    .map((element) => absolute(element.attribs.href, url))
    .filter((link): link is string => Boolean(link && /^https?:/.test(link)));
  const leftBehind = {
    forms: all(named("form"), nodes).length,
    embeds: all(named("iframe", "video", "audio", "object", "embed"), nodes).length,
  };

  const { root, whole } = mainPart(nodes);
  const siteName = meta(nodes, "og:site_name");
  const h1 = text((root && first(named("h1"), root.children)) ?? first(named("h1"), nodes));
  const stated = {
    title: (meta(nodes, "og:title") || text(first(named("title"), nodes))).slice(0, 300),
    description: meta(nodes, "description", "og:description").slice(0, 300),
  };
  let title = stated.title || h1;
  // "About us | Example Org" becomes "About us".
  const parts = title.split(/\s+[|–—·•-]\s+/).map(squash).filter(Boolean);
  if (parts.length > 1) title = siteName && parts.at(-1) === siteName ? parts.slice(0, -1).join(" - ") : parts[0];
  if (h1 && h1.length <= 160 && (!title || title.length > 160)) title = h1;
  // A title such as "Home", or one that every page of the site shares, says nothing about this page.
  const repeated = Boolean(siteWide && stated.title && stated.title === siteWide.title);
  if (isGenericTitle(title) || repeated) {
    const heading = h1 || text(root ? first(named("h2"), root.children) : null);
    const better = (heading.length <= 160 ? heading : "") || titleFromAddress(url);
    if (better) title = better[0].toUpperCase() + better.slice(1);
  }

  const date = meta(nodes, "article:published_time", "date", "dc.date") || first((element) => element.name === "time" && Boolean(element.attribs.datetime), nodes)?.attribs.datetime || "";
  const parsedDate = date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : "";
  const looksLikePost =
    /\/(blog|news|posts?|articles?|stories|updates)\//i.test(url.pathname) ||
    meta(nodes, "og:type") === "article" ||
    (all(named("article"), nodes).length === 1 && Boolean(parsedDate));
  const description = siteWide && stated.description === siteWide.description ? "" : stated.description;
  const author = meta(nodes, "author", "article:author").replace(/^https?:.*$/, "").slice(0, 120);
  const cover = absolute(meta(nodes, "og:image", "twitter:image") || undefined, url);

  const pictures: string[] = [];
  let markdown = "";
  let blocks: Block[] = [];
  if (root) {
    // The page title is stored on its own, so its heading is not repeated in the text.
    const heading = first(named("h1"), root.children);
    // When the page marks no main part, its menu would otherwise be copied as text.
    const menu = whole ? findMenu(nodes)?.container : null;
    // Menus and the like inside the main part are left out.
    const skip: Test = (element) => element === heading || element === menu || isClutter(element);
    markdown = htmlToMarkdown(root.children, url, pictures, skip).slice(0, 55_000);
    blocks = readLayout(root.children, {
      markdown: (nodes, omit) => htmlToMarkdown(nodes, url, pictures, (element) => skip(element) || Boolean(omit?.(element))).slice(0, 55_000),
      picture: (img) => {
        const src = pictureAddress(img, url)?.replace(/[()\s]/g, encodeURIComponent);
        if (!src) return null;
        pictures.push(src);
        const alt = squash(img.attribs.alt ?? "");
        // Some sites fill in a description such as "none provided" for every picture.
        return { src, alt: /^(none( provided)?|image|picture|photo|untitled|n\/a)$/i.test(alt) ? "" : alt.slice(0, 300) };
      },
      link: (anchor) => {
        const email = hiddenEmailOf(anchor);
        if (email) return `mailto:${email}`;
        const href = absolute(anchor.attribs.href, url);
        return href && /^(https?:|mailto:|tel:)/i.test(href) ? href : null;
      },
      skip: (element) => element === menu || isClutter(element),
      mainHeading: heading ?? null,
    });
  }

  return {
    title: title.slice(0, 160),
    description,
    stated,
    markdown,
    blocks,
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

/** What a site says about itself in the data it publishes for search engines. */
function declared(nodes: AnyNode[], url: URL): { name: string; logo: string | null } {
  const result = { name: "", logo: null as string | null };
  for (const script of all((element) => element.name === "script" && element.attribs.type === "application/ld+json", nodes).slice(0, 20)) {
    try {
      const data = JSON.parse(textContent(script)) as unknown;
      const top = (Array.isArray(data) ? data : [data]) as Record<string, unknown>[];
      const entries = top.flatMap((entry) => (Array.isArray(entry?.["@graph"]) ? (entry["@graph"] as Record<string, unknown>[]) : [entry]));
      for (const entry of entries.slice(0, 50)) {
        if (!entry || typeof entry !== "object") continue;
        const found = typeof entry.logo === "string" ? entry.logo : (entry.logo as { url?: string } | undefined)?.url;
        if (!result.logo && typeof found === "string") result.logo = absolute(found, url);
        const kind = [entry["@type"]].flat().join(" ");
        if (!result.name && typeof entry.name === "string" && /organization|website|ngo|business|corporation/i.test(kind)) {
          result.name = squash(entry.name);
        }
      }
    } catch {
      // Not valid data: look elsewhere.
    }
  }
  return result;
}

/** Takes the site-wide details out of the home page: name, logo, menu and contact details. */
export function extractSite(html: string, url: URL): ExtractedSite {
  const nodes = parse(html);
  const says = declared(nodes, url);
  let logo = says.logo;
  if (!logo || !/^https?:/.test(logo)) logo = findLogo(nodes, url);

  const anchors = all((element) => element.name === "a" && "href" in element.attribs, nodes);
  // The link around the logo often spells out the name, and so does the logo's own description.
  const isLogo: Test = (element) => element.name === "img" && (mentions(element.attribs.src, "logo") || mentions(element.attribs.alt, "logo") || mentions(element.attribs.class, "logo"));
  const homeLink = anchors.find((anchor) => {
    const target = absolute(anchor.attribs.href, url);
    return Boolean(target) && new URL(target!).pathname.replace(/\/+$/, "") === "" && Boolean(first(named("img"), anchor.children));
  });
  const brand = homeLink ? text(homeLink) : "";
  const logoWords = squash((first(isLogo, homeLink ? homeLink.children : nodes)?.attribs.alt ?? "").replace(/\blogo\b/gi, ""));
  const title = text(first(named("title"), nodes)).split(/\s+[|–—·•-]\s+/);
  const fromTitle = squash(title.length > 1 ? title.at(-1)! : title[0] ?? "");
  const usable = (value: string) => (value.length <= 80 && !isGenericTitle(value) ? value : "");
  const name =
    meta(nodes, "og:site_name") ||
    usable(says.name) ||
    usable(meta(nodes, "application-name")) ||
    usable(brand) ||
    usable(fromTitle) ||
    usable(logoWords) ||
    url.hostname.replace(/^www\./, "");

  const menu: ExtractedSite["menu"] = [];
  const seen = new Set<string>();
  for (const anchor of findMenu(nodes)?.anchors ?? []) {
    const label = text(anchor);
    const href = absolute(anchor.attribs.href, url);
    if (!href || !/^https?:/.test(href) || seen.has(href)) continue;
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
  const email =
    hrefs.find((href) => /^mailto:[^?]+@/i.test(href))?.replace(/^mailto:/i, "").split("?")[0] ??
    anchors.map(hiddenEmailOf).find(Boolean) ??
    "";
  const phone = hrefs.find((href) => /^tel:/i.test(href))?.replace(/^tel:/i, "") ?? "";
  const social: ExtractedSite["social"] = [];
  for (const href of hrefs) {
    const match = SOCIAL.find(([pattern]) => pattern.test(href));
    const full = match ? absolute(href, url) : null;
    // A link to the service's own front page, such as "youtube.com/#", is a placeholder.
    const real = full ? new URL(full).pathname.replace(/\/+$/, "").length > 0 : false;
    if (match && real && full?.startsWith("https://") && !social.some((entry) => entry.label === match[1])) {
      social.push({ label: match[1], href: full });
    }
  }
  // A description that only repeats the name, as in "Example Org Home", is not a tagline.
  const description = meta(nodes, "description", "og:description");
  const rest = letters(description).split(letters(name) || "\u0000").join("");
  const empty = ["", "home", "homepage", "welcome", "welcometo", "website", "officialwebsite", "officialsite", "index"].includes(rest);
  return {
    name: name.slice(0, 120),
    tagline: empty ? "" : description.slice(0, 200),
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
