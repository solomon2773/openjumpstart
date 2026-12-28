import { connection } from "next/server";
import { getPublicLanguages, getPublicSettings, listPosts } from "@/lib/content/public";
import { prefixOf } from "@/lib/site/languages";
import { atomFeed } from "@/lib/seo/documents";
import { siteAddress } from "@/lib/seo/site-data";

/** The newest blog posts as a feed. */
export async function GET() {
  await connection();
  const site = siteAddress();
  const [details, posts, plan] = await Promise.all([getPublicSettings("site"), listPosts(), getPublicLanguages()]);
  const feed = atomFeed(
    { name: details.name, url: site, tagline: details.tagline },
    posts
      .filter((post) => post.data.noindex !== true)
      .slice(0, 30)
      .map((post) => ({
        url: `${site}${prefixOf(plan, post.locale)}/blog/${post.slug}`,
        title: post.data.title,
        summary: post.data.description ?? "",
        published: new Date(Date.parse(String(post.data.date || "")) || Date.parse(post.publishedAt)).toISOString(),
        updated: post.publishedAt,
      })),
  );
  return new Response(feed, {
    headers: { "content-type": "application/atom+xml; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
