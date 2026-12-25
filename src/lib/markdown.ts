import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

/**
 * Turns Markdown into safe HTML.
 *
 * Whatever is typed, only plain formatting comes out: headings, lists,
 * links, pictures, quotes, tables and code. Scripts, styles, frames and
 * unsafe link types are removed, so text written by a coworker or by a chat
 * assistant cannot run code in a visitor's browser.
 */
export function renderMarkdown(source: string): string {
  const html = marked.parse(source, { async: false, gfm: true, breaks: false });
  return sanitizeHtml(html, {
    allowedTags: [
      "h2", "h3", "h4", "p", "br", "hr", "strong", "em", "del", "blockquote",
      "ul", "ol", "li", "a", "img", "code", "pre",
      "table", "thead", "tbody", "tr", "th", "td",
    ],
    allowedAttributes: {
      a: ["href", "title", "rel"],
      img: ["src", "alt", "title", "width", "height", "loading"],
      th: ["align"],
      td: ["align"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    // A page has one h1, its title, so headings inside text start at h2.
    transformTags: {
      h1: "h2",
      a: (tagName, attribs) => {
        const external = /^https?:\/\//i.test(attribs.href ?? "");
        return {
          tagName,
          attribs: external ? { ...attribs, rel: "noopener noreferrer" } : attribs,
        };
      },
      img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: "lazy" } }),
    },
  });
}

/** Markdown reduced to plain words, for search descriptions and previews. */
export function markdownToText(source: string, max = 200): string {
  const text = sanitizeHtml(marked.parse(source, { async: false }), {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
