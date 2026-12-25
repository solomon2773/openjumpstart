import { connection } from "next/server";
import { getPublicSettings } from "@/lib/content/public";
import { robotsTxt } from "@/lib/seo/crawlers";
import { siteAddress } from "@/lib/seo/site-data";

/** Tells search engines and AI crawlers what they may read. Set under "Search engines and AI". */
export async function GET() {
  await connection();
  const settings = await getPublicSettings("search");
  return new Response(robotsTxt(settings, siteAddress()), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
