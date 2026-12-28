import { connection } from "next/server";
import { getPublicLanguages, getPublicSettings, listPublished } from "@/lib/content/public";
import { prefixOf } from "@/lib/site/languages";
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
  const [donations, plan] = await Promise.all([getPublicSettings("donations"), getPublicLanguages()]);
  // The lists of posts, events and programs exist once for each language that has any.
  const lists = (found: { locale: string }[], path: string) =>
    plan.list.filter((language) => found.some((item) => item.locale === language.code)).map((language) => ({ url: `${site}${prefixOf(plan, language.code)}${path}` }));
  const entries = settings.visible
    ? [
        ...items.map(({ item, url }) => ({ url: url === site ? `${site}/` : url, lastModified: item.publishedAt })),
        ...lists(posts, "/blog"),
        ...lists(events, "/events"),
        ...lists(programs, "/programs"),
        ...(donations.mode !== "off" ? plan.list.map((language) => ({ url: `${site}${prefixOf(plan, language.code)}/donate` })) : []),
      ]
    : [];
  return new Response(sitemapXml(entries), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
