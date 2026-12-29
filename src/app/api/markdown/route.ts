import { getPublicSettings } from "@/lib/content/public";
import { itemMarkdown } from "@/lib/seo/documents";
import { siteAddress } from "@/lib/seo/site-data";
import { resolveRoute } from "@/lib/site/router";

/**
 * The plain Markdown version of a page. Adding ".md" to a page's address
 * leads here (see src/proxy.ts). AI assistants read this far more easily
 * than a designed page.
 */
export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const segments = path.split("/").filter(Boolean);
  if (segments.length > 7 || segments.some((part) => !/^[a-z0-9-]+$/.test(part))) {
    return new Response("Not found", { status: 404 });
  }
  const settings = await getPublicSettings("search");
  // "/index.md" is the home page, and so is "/es/index.md" for the home page in Spanish.
  if (segments.at(-1) === "index") segments.pop();
  const { route } = await resolveRoute(segments);
  if (route.kind !== "item" || route.item.data.noindex === true || !settings.visible) {
    return new Response("Not found", { status: 404 });
  }
  const site = siteAddress();
  const pagePath = segments.length === 0 ? "" : `/${segments.join("/")}`;
  const body = itemMarkdown({ site, type: route.item.type, url: `${site}${pagePath}` || site, data: route.item.data });
  return new Response(body, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=300",
      // The designed page is the one to list in search results.
      link: `<${site}${pagePath || "/"}>; rel="canonical"`,
      "x-robots-tag": "noindex",
    },
  });
}
