/**
 * Reads a web page and takes out what matters: its title, its words and
 * its pictures. The design, scripts, menus and forms are left behind.
 *
 * Everything read here is text written by someone else. It is stored as
 * content for a person to review. Nothing in it is ever acted on.
 */
import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";

type Dom = cheerio.CheerioAPI;

const squash = (value: string) => value.replace(/\s+/g, " ").trim();
const escapeMarkdown = (value: string) => value.replace(/([\\`*_[\]<>])/g, "\\$1");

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
function pictureAddress($: Dom, element: Element, base: URL): string | null {
  const img = $(element);
  const fromSet = (img.attr("srcset") ?? img.attr("data-srcset") ?? "").split(",").map((entry) => entry.trim().split(/\s+/)[0]).filter(Boolean).at(-1);
  const src = img.attr("data-src") ?? img.attr("data-lazy-src") ?? img.attr("src");
  const chosen = src && !src.startsWith("data:") ? src : fromSet;
  const url = absolute(chosen, base);
  return url && /^https?:/.test(url) ? url : null;
}

const BLOCKS = new Set(["p", "div", "section", "article", "main", "header", "footer", "figure", "figcaption", "address", "details", "summary"]);
const DROP = new Set(["script", "style", "noscript", "template", "iframe", "object", "embed", "form", "button", "input", "select", "textarea", "svg", "canvas", "nav", "aside", "video", "audio", "dialog"]);

/** Turns the content part of a page into Markdown. Only plain formatting is kept. */
export function htmlToMarkdown($: Dom, root: AnyNode[], base: URL, pictures: string[] = []): string {
  const inline = (nodes: AnyNode[]): string =>
    nodes
      .map((node): string => {
        if (node.type === "text") return escapeMarkdown(node.data.replace(/\s+/g, " "));
        if (node.type !== "tag") return "";
        const name = node.name.toLowerCase();
        if (DROP.has(name)) return "";
        const inner = () => inline(node.children);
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
            return `\`${squash($(node).text()).replace(/`/g, "")}\``;
          case "a": {
            const content = inner().trim();
            const href = absolute($(node).attr("href"), base);
            if (!content) return "";
            return href ? `[${content}](${href.replace(/[()\s]/g, encodeURIComponent)})` : content;
          }
          case "img": {
            const src = pictureAddress($, node, base);
            if (!src) return "";
            // The same spelling is used in the text and in the list, so the two can be matched later.
            const safe = src.replace(/[()\s]/g, encodeURIComponent);
            pictures.push(safe);
            return `![${escapeMarkdown(squash($(node).attr("alt") ?? ""))}](${safe})`;
          }
          default:
            return inner();
        }
      })
      .join("");

  const blocks: string[] = [];
  const push = (text: string) => {
    const clean = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (clean) blocks.push(clean);
  };

  const list = (node: Element, depth: number): string => {
    const ordered = node.name.toLowerCase() === "ol";
    return $(node)
      .children("li")
      .toArray()
      .map((item, index) => {
        const nested = $(item).children("ul, ol").toArray();
        const own = item.children.filter((child) => !(child.type === "tag" && ["ul", "ol"].includes(child.name.toLowerCase())));
        const line = `${"  ".repeat(depth)}${ordered ? `${index + 1}.` : "-"} ${squash(inline(own))}`;
        return [line, ...nested.map((child) => list(child, depth + 1))].join("\n");
      })
      .join("\n");
  };

  const walk = (nodes: AnyNode[]) => {
    let run: AnyNode[] = [];
    const flush = () => {
      if (run.length > 0) push(inline(run));
      run = [];
    };
    for (const node of nodes) {
      if (node.type !== "tag") {
        if (node.type === "text") run.push(node);
        continue;
      }
      const name = node.name.toLowerCase();
      if (DROP.has(name)) continue;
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
        const code = $(node).text().replace(/```/g, "");
        if (code.trim()) push(`\`\`\`\n${code.trim()}\n\`\`\``);
      } else if (name === "hr") {
        flush();
        push("---");
      } else if (name === "table") {
        flush();
        // Tables become one line per row, which reads fine and never breaks.
        $(node).find("tr").each((_, row) => {
          const cells = $(row).children("th, td").toArray().map((cell) => squash(inline(cell.children))).filter(Boolean);
          if (cells.length > 0) push(cells.join(" | "));
        });
      } else if (BLOCKS.has(name) || name === "li" || name === "dl" || name === "dt" || name === "dd") {
        flush();
        walk(node.children);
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

const meta = ($: Dom, ...names: string[]) => {
  for (const name of names) {
    const value = $(`meta[property="${name}"], meta[name="${name}"]`).first().attr("content");
    if (value && squash(value)) return squash(value);
  }
  return "";
};

/** Takes the content out of one page. */
export function extractPage(html: string, url: URL): ExtractedPage {
  const $ = cheerio.load(html);
  const links = $("a[href]").toArray().map((element) => absolute($(element).attr("href"), url)).filter((link): link is string => Boolean(link && /^https?:/.test(link)));
  const leftBehind = { forms: $("form").length, embeds: $("iframe, video, audio, object, embed").length };

  const siteName = meta($, "og:site_name");
  const h1 = squash($("h1").first().text());
  let title = meta($, "og:title") || squash($("title").first().text()) || h1;
  // "About us | Example Org" becomes "About us".
  const parts = title.split(/\s+[|–—·•-]\s+/).map(squash).filter(Boolean);
  if (parts.length > 1) title = siteName && parts.at(-1) === siteName ? parts.slice(0, -1).join(" - ") : parts[0];
  if (h1 && h1.length <= 160 && (!title || title.length > 160)) title = h1;

  // The main part of the page: what is left when menus, headers and footers are taken away.
  const candidates = ["main article", "article", "main", '[role="main"]', "#content", ".content", "#main", "body"];
  let root: cheerio.Cheerio<AnyNode> = $("body");
  for (const selector of candidates) {
    const found = $(selector).first();
    if (found.length > 0 && squash(found.text()).length > 80) {
      root = found;
      break;
    }
  }
  const content = root.clone();
  content.find("header, footer, nav, aside, .nav, .menu, .sidebar, .breadcrumb, .breadcrumbs, .share, .social, .cookie, .comments, #comments").remove();
  // The page title is stored on its own, so its heading is not repeated in the text.
  content.find("h1").first().remove();
  const pictures: string[] = [];
  const markdown = htmlToMarkdown($, content.toArray(), url, pictures).slice(0, 55_000);

  const date = meta($, "article:published_time", "date", "dc.date") || $("time[datetime]").first().attr("datetime") || "";
  const parsedDate = date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : "";
  const looksLikePost =
    /\/(blog|news|posts?|articles?|stories|updates)\//i.test(url.pathname) ||
    meta($, "og:type") === "article" ||
    ($("article").length === 1 && Boolean(parsedDate));

  const cover = absolute(meta($, "og:image", "twitter:image") || undefined, url);
  return {
    title: title.slice(0, 160),
    description: meta($, "description", "og:description").slice(0, 300),
    markdown,
    pictures: [...new Set(pictures)],
    cover: cover && /^https?:/.test(cover) ? cover : null,
    links: [...new Set(links)],
    looksLikePost,
    date: parsedDate,
    author: meta($, "author", "article:author").replace(/^https?:.*$/, "").slice(0, 120),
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

/** Takes the site-wide details out of the home page: name, logo, menu and contact details. */
export function extractSite(html: string, url: URL): ExtractedSite {
  const $ = cheerio.load(html);
  let logo: string | null = null;
  $('script[type="application/ld+json"]').each((_, element) => {
    if (logo) return;
    try {
      const data = JSON.parse($(element).text()) as unknown;
      const entries = Array.isArray(data) ? data : [data];
      for (const entry of entries as Record<string, unknown>[]) {
        const found = typeof entry?.logo === "string" ? entry.logo : (entry?.logo as { url?: string } | undefined)?.url;
        if (typeof found === "string") logo = absolute(found, url);
      }
    } catch {
      // Not valid data: look elsewhere.
    }
  });
  if (!logo) {
    const candidate = $('header img[src*="logo" i], header img[alt*="logo" i], img[class*="logo" i], img[id*="logo" i], a[href="/"] img, header a img, img[src*="logo" i]').first();
    if (candidate.length > 0) logo = pictureAddress($, candidate.get(0) as Element, url);
  }

  const title = squash($("title").first().text()).split(/\s+[|–—·•-]\s+/);
  const name = meta($, "og:site_name") || squash(title.length > 1 ? title.at(-1)! : title[0] ?? "") || url.hostname;

  const menu: ExtractedSite["menu"] = [];
  const seen = new Set<string>();
  const nav = $("header nav, nav").first();
  nav.find("a[href]").each((_, element) => {
    const label = squash($(element).text());
    const href = absolute($(element).attr("href"), url);
    if (!label || label.length > 40 || !href || !/^https?:/.test(href) || seen.has(href)) return;
    seen.add(href);
    menu.push({ label, href });
  });

  const hrefs = $("a[href]").toArray().map((element) => $(element).attr("href") ?? "");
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
    tagline: meta($, "description", "og:description").slice(0, 200),
    logo,
    menu: menu.slice(0, 8),
    email: decodeURIComponent(email).slice(0, 200),
    phone: decodeURIComponent(phone).slice(0, 60),
    social: social.slice(0, 10),
  };
}

/** Page addresses listed in a sitemap file. */
export function sitemapLinks(xml: string): string[] {
  const $ = cheerio.load(xml, { xml: true });
  return $("loc").toArray().map((element) => squash($(element).text())).filter(Boolean);
}
