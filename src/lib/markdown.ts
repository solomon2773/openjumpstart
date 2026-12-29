import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

/**
 * Formatted text is stored in one of two forms. Text typed as Markdown, by
 * a person or by a chat assistant, stays Markdown. Text edited in the
 * visual editor is stored as HTML. Both go through the same cleaning before
 * they are shown.
 */
export function isHtml(source: string): boolean {
  return /^\s*<[a-z][a-z0-9]*(\s[^<>]*)?\/?>/i.test(source);
}

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i;
/** The brand color by name, so colored text follows the theme. */
const THEME_COLOR = /^var\(--color-accent\)$/;
const ALIGN = /^(left|right|center|justify)$/;

/** The only styles formatted text may carry, and on which tags. */
const STYLES: Record<string, { tags?: string[]; values: RegExp[] }> = {
  "text-align": { values: [ALIGN] },
  color: { tags: ["span", "mark"], values: [COLOR, THEME_COLOR, /^inherit$/] },
  "background-color": { tags: ["span", "mark"], values: [COLOR] },
};

/**
 * Keeps the listed styles of one tag and drops every other, so a style can
 * align or color text but never move, hide or resize anything.
 */
function cleanStyle(tag: string, style: string): string {
  return style
    .split(";")
    .map((declaration) => {
      const colon = declaration.indexOf(":");
      if (colon < 0) return "";
      const property = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).trim();
      const rule = Object.hasOwn(STYLES, property) ? STYLES[property] : undefined;
      if (!rule || (rule.tags && !rule.tags.includes(tag)) || !rule.values.some((allowed) => allowed.test(value))) return "";
      return `${property}:${value}`;
    })
    .filter(Boolean)
    .join(";");
}

/**
 * Turns formatted text into safe HTML.
 *
 * Whatever is typed, only plain formatting comes out: headings, lists,
 * links, pictures, quotes, tables, code, text alignment and text colors.
 * Scripts, frames, other styles and unsafe link types are removed, so text
 * written by a coworker or by a chat assistant cannot run code in a
 * visitor's browser.
 */
export function renderMarkdown(source: string, options: { /** Changes where a link leads, for example to add the page's language. */ link?: (href: string) => string } = {}): string {
  const html = isHtml(source) ? source : marked.parse(source, { async: false, gfm: true, breaks: false });
  return sanitizeHtml(html, {
    allowedTags: [
      "h2", "h3", "h4", "p", "br", "hr", "strong", "em", "u", "s", "del", "sub", "sup", "span", "mark", "blockquote",
      "ul", "ol", "li", "a", "img", "code", "pre",
      "table", "thead", "tbody", "tr", "th", "td",
    ],
    allowedAttributes: {
      a: ["href", "title", "rel"],
      img: ["src", "alt", "title", "width", "height", "loading"],
      th: ["align", "colspan", "rowspan", "style"],
      td: ["align", "colspan", "rowspan", "style"],
      p: ["style"],
      h2: ["style"],
      h3: ["style"],
      h4: ["style"],
      span: ["style"],
      mark: ["style"],
    },
    // Styles are cleaned by cleanStyle below, which lets through only what is listed there.
    parseStyleAttributes: false,
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    // A page has one h1, its title, so headings inside text start at h2.
    transformTags: {
      h1: "h2",
      b: "strong",
      i: "em",
      strike: "s",
      a: (tagName, attribs) => {
        const external = /^https?:\/\//i.test(attribs.href ?? "");
        if (external) return { tagName, attribs: { ...attribs, rel: "noopener noreferrer" } };
        return { tagName, attribs: options.link && attribs.href ? { ...attribs, href: options.link(attribs.href) } : attribs };
      },
      img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: "lazy" } }),
      "*": (tagName, attribs) => {
        if (attribs.style === undefined) return { tagName, attribs };
        const { style, ...rest } = attribs;
        const clean = cleanStyle(tagName, style);
        return { tagName, attribs: clean ? { ...rest, style: clean } : rest };
      },
    },
  });
}

/** Formatted text reduced to plain words, for search descriptions and previews. */
export function markdownToText(source: string, max = 200): string {
  const html = isHtml(source) ? source.replace(/<\/(p|h[1-6]|li|div|tr|blockquote)>/gi, "$& ") : marked.parse(source, { async: false });
  const text = sanitizeHtml(html, {
    allowedTags: [],
    allowedAttributes: {},
  })
    // What is left is text, not HTML, so the four characters the cleaner escapes are turned back.
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
