import { connection } from "next/server";
import { getPublicSettings, listPublished } from "@/lib/content/public";
import { sitemapXml } from "@/lib/seo/documents";
import { listedItems, siteAddress } from "@/lib/seo/site-data";

/** The list of every page, for search engines. Always up to date. */
export async function GET() {
  await connection();
  const site = siteAddress();
  const [items, settings, posts, events, programs] = await Promise.all([
    listedItems(),
    getPublicSettings("search"),
    listPublished("post"),
    listPublished("event"),
    listPublished("program"),
  ]);
  const donations = await getPublicSettings("donations");
  const entries = settings.visible
    ? [
        ...items.map(({ item, url }) => ({ url: url === site ? `${site}/` : url, lastModified: item.publishedAt })),
        ...(posts.length > 0 ? [{ url: `${site}/blog` }] : []),
        ...(events.length > 0 ? [{ url: `${site}/events` }] : []),
        ...(programs.length > 0 ? [{ url: `${site}/programs` }] : []),
        ...(donations.mode !== "off" ? [{ url: `${site}/donate` }] : []),
      ]
    : [];
  return new Response(sitemapXml(entries), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
