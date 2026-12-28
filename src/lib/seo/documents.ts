/**
 * The files search engines and AI assistants read: the sitemap, the blog
 * feed, structured data, llms.txt and Markdown versions of pages.
 * No database or framework code here.
 */
import type { Field } from "@/lib/content/fields";
import { sectionDefinition } from "@/lib/content/sections";
import { CONTENT_DEFINITIONS, type ContentData, type ContentType } from "@/lib/content/types";
import { markupToMarkdown } from "@/lib/import/extract";
import { isHtml, renderMarkdown } from "@/lib/markdown";

const xml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export type SitemapEntry = { url: string; lastModified?: string };

export function sitemapXml(entries: SitemapEntry[]): string {
  const rows = entries.map(
    (entry) =>
      `  <url><loc>${xml(entry.url)}</loc>${entry.lastModified ? `<lastmod>${xml(entry.lastModified)}</lastmod>` : ""}</url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join("\n")}\n</urlset>\n`;
}

export type FeedPost = { url: string; title: string; summary: string; published: string; updated: string };

/** The blog as an Atom feed, for feed readers and for search engines. */
export function atomFeed(site: { name: string; url: string; tagline: string }, posts: FeedPost[]): string {
  const updated = posts.map((post) => post.updated).sort().at(-1) ?? new Date(0).toISOString();
  const entries = posts.map(
    (post) => `  <entry>
    <id>${xml(post.url)}</id>
    <title>${xml(post.title)}</title>
    <link href="${xml(post.url)}"/>
    <published>${xml(post.published)}</published>
    <updated>${xml(post.updated)}</updated>
    <summary>${xml(post.summary)}</summary>
  </entry>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${xml(site.url)}/</id>
  <title>${xml(site.name)}</title>
  ${site.tagline ? `<subtitle>${xml(site.tagline)}</subtitle>` : ""}
  <link href="${xml(site.url)}/blog"/>
  <link rel="self" href="${xml(site.url)}/feed.xml"/>
  <updated>${xml(updated)}</updated>
  <author><name>${xml(site.name)}</name></author>
${entries.join("\n")}
</feed>
`;
}

/**
 * Structured data goes into the page inside a script tag. Escaping "<"
 * keeps any text in it from ending that tag early.
 */
export function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const absolute = (site: string, src: string) => (src.startsWith("/") ? `${site}${src}` : src);

/** Formatted text as Markdown. Text from the visual editor is stored as HTML and is converted. */
function asMarkdown(source: string, site: string): string {
  if (!isHtml(source) || !URL.canParse(site)) return source;
  return markupToMarkdown(renderMarkdown(source), new URL(site));
}
const imageOf = (site: string, value: unknown) => {
  const src = text((value as { src?: unknown } | undefined)?.src);
  return src ? absolute(site, src) : undefined;
};

export type OrganizationInfo = {
  name: string;
  url: string;
  kind: string;
  tagline: string;
  logo: string;
  email: string;
  phone: string;
  address: string;
  social: string[];
};

/** Who runs the site, in the form search engines understand (schema.org). */
export function organizationData(org: OrganizationInfo) {
  return {
    "@context": "https://schema.org",
    "@type": org.kind === "Organization" ? "Organization" : "NGO",
    "@id": `${org.url}/#organization`,
    name: org.name,
    url: `${org.url}/`,
    ...(org.tagline ? { description: org.tagline } : {}),
    ...(org.logo ? { logo: absolute(org.url, org.logo) } : {}),
    ...(org.email ? { email: org.email } : {}),
    ...(org.phone ? { telephone: org.phone } : {}),
    ...(org.address ? { address: org.address.replace(/\s*\n\s*/g, ", ") } : {}),
    ...(org.social.length > 0 ? { sameAs: org.social } : {}),
  };
}

export function websiteData(org: { name: string; url: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${org.url}/#website`,
    name: org.name,
    url: `${org.url}/`,
    publisher: { "@id": `${org.url}/#organization` },
  };
}

/** Structured data for one item: an article, an event, or the questions on a page. */
export function itemData(input: {
  site: string;
  siteName: string;
  type: ContentType;
  url: string;
  data: ContentData;
  publishedAt: string;
  updatedAt: string;
}): Record<string, unknown>[] {
  const { site, type, url, data } = input;
  const found: Record<string, unknown>[] = [];
  const publisher = { "@id": `${site}/#organization` };
  if (type === "post") {
    found.push({
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: data.title,
      ...(data.description ? { description: data.description } : {}),
      ...(imageOf(site, data.image) ? { image: imageOf(site, data.image) } : {}),
      datePublished: text(data.date) || input.publishedAt,
      dateModified: input.updatedAt,
      author: text(data.authorName) ? { "@type": "Person", name: text(data.authorName) } : publisher,
      publisher,
      mainEntityOfPage: url,
    });
  }
  if (type === "event" && text(data.startsAt)) {
    found.push({
      "@context": "https://schema.org",
      "@type": "Event",
      name: data.title,
      ...(data.description ? { description: data.description } : {}),
      startDate: text(data.startsAt),
      ...(text(data.endsAt) ? { endDate: text(data.endsAt) } : {}),
      ...(text(data.location) ? { location: { "@type": "Place", name: text(data.location), address: text(data.location) } } : {}),
      ...(imageOf(site, data.image) ? { image: imageOf(site, data.image) } : {}),
      organizer: publisher,
      url,
    });
  }
  const questions = (data.sections ?? [])
    .filter((section) => section.type === "faq")
    .flatMap((section) => (Array.isArray(section.props.items) ? (section.props.items as Record<string, unknown>[]) : []))
    .filter((entry) => text(entry.question) && text(entry.answer));
  if (questions.length > 0) {
    found.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: questions.map((entry) => ({
        "@type": "Question",
        name: text(entry.question),
        acceptedAnswer: { "@type": "Answer", text: text(entry.answer) },
      })),
    });
  }
  // A path of two or more parts gets a trail, such as Home > Blog > Post.
  const parts = new URL(url).pathname.split("/").filter(Boolean);
  if (parts.length >= 2) {
    found.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: input.siteName, item: `${site}/` },
        ...parts.slice(0, -1).map((part, index) => ({
          "@type": "ListItem",
          position: index + 2,
          name: part.charAt(0).toUpperCase() + part.slice(1).replace(/-/g, " "),
          item: `${site}/${parts.slice(0, index + 1).join("/")}`,
        })),
        { "@type": "ListItem", position: parts.length + 1, name: data.title },
      ],
    });
  }
  return found;
}

// --- Markdown versions ------------------------------------------------------

function fieldsToMarkdown(fields: Field[], values: Record<string, unknown>, site: string, depth: number): string[] {
  const out: string[] = [];
  const done = new Set<string>();
  for (const field of fields) {
    if (done.has(field.key)) continue;
    const value = values[field.key];
    switch (field.kind) {
      case "text":
      case "longtext": {
        if (!text(value)) break;
        // A button's text and its link are written as one Markdown link.
        const linkKey = field.key.replace(/Label$/, "Href");
        const link = field.key.endsWith("Label") ? text(values[linkKey]) : "";
        if (link) {
          out.push(`[${text(value)}](${absolute(site, link)})`);
          done.add(linkKey);
        } else if (field.key === "heading" || field.key === "title" || field.key === "question") {
          out.push(`${"#".repeat(Math.min(depth, 6))} ${text(value)}`);
        } else {
          out.push(text(value));
        }
        break;
      }
      case "markdown":
        if (text(value)) out.push(asMarkdown(text(value), site));
        break;
      case "image": {
        const src = text((value as { src?: unknown } | undefined)?.src);
        const alt = text((value as { alt?: unknown } | undefined)?.alt);
        if (src && alt) out.push(`![${alt}](${absolute(site, src)})`);
        break;
      }
      case "list":
        for (const entry of Array.isArray(value) ? (value as Record<string, unknown>[]) : []) {
          out.push(...fieldsToMarkdown(field.fields, entry, site, depth + 1));
        }
        break;
      default:
        break;
    }
  }
  return out;
}

/** A plain Markdown version of an item: the same words, without the layout. */
export function itemMarkdown(input: { site: string; type: ContentType; url: string; data: ContentData }): string {
  const { site, type, url, data } = input;
  const out: string[] = [`# ${data.title}`];
  if (data.description) out.push(`> ${data.description}`);
  const definition = CONTENT_DEFINITIONS[type];
  const skip = new Set(["title", "description", "noindex", "image", "categories"]);
  const details: string[] = [];
  for (const [key, label] of [["date", "Date"], ["authorName", "By"], ["startsAt", "Starts"], ["endsAt", "Ends"], ["location", "Place"]] as const) {
    if (text(data[key])) details.push(`- ${label}: ${text(data[key])}`);
    skip.add(key);
  }
  if (details.length > 0) out.push(details.join("\n"));
  out.push(...fieldsToMarkdown(definition.fields.filter((field) => !skip.has(field.key)), data, site, 2));
  for (const section of data.sections ?? []) {
    const fields = sectionDefinition(section.type)?.fields;
    if (fields) out.push(...fieldsToMarkdown(fields as Field[], section.props, site, 2));
  }
  out.push(`---\nSource: ${url}`);
  return `${out.join("\n\n")}\n`;
}

export type LlmsEntry = { title: string; url: string; description: string };

/** llms.txt: a short guide to the site for AI assistants, with links to Markdown versions. */
export function llmsTxt(
  site: { name: string; tagline: string },
  groups: { heading: string; entries: LlmsEntry[] }[],
): string {
  const out = [`# ${site.name}`];
  if (site.tagline) out.push(`> ${site.tagline}`);
  for (const group of groups) {
    if (group.entries.length === 0) continue;
    out.push(
      `## ${group.heading}\n\n${group.entries
        .map((entry) => `- [${entry.title}](${entry.url})${entry.description ? `: ${entry.description}` : ""}`)
        .join("\n")}`,
    );
  }
  return `${out.join("\n\n")}\n`;
}
