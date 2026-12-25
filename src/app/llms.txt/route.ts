import { connection } from "next/server";
import { getPublicSettings } from "@/lib/content/public";
import { type LlmsEntry, llmsTxt } from "@/lib/seo/documents";
import { listedItems, siteAddress } from "@/lib/seo/site-data";

/** A short guide to the site for AI assistants, linking to plain Markdown versions of the pages. */
export async function GET() {
  await connection();
  const site = siteAddress();
  const [details, items, settings] = await Promise.all([
    getPublicSettings("site"),
    listedItems(),
    getPublicSettings("search"),
  ]);
  const allowed = settings.visible && settings.aiSearch === "allow";
  const entry = ({ item, path }: (typeof items)[number]): LlmsEntry => ({
    title: item.data.title,
    url: `${site}${path === "/" ? "/index" : path}.md`,
    description: item.data.description ?? "",
  });
  const of = (type: string) => items.filter(({ item }) => item.type === type);
  const newest = (list: typeof items) =>
    [...list].sort((a, b) => b.item.publishedAt.localeCompare(a.item.publishedAt)).slice(0, 30);
  const body = allowed
    ? llmsTxt(details, [
        { heading: "Pages", entries: of("page").map(entry) },
        { heading: "Programs", entries: of("program").map(entry) },
        { heading: "Events", entries: newest(of("event")).map(entry) },
        { heading: "Blog posts", entries: newest(of("post")).map(entry) },
        { heading: "Ways to give", entries: of("project").map(entry) },
      ])
    : `# ${details.name}\n\n> This site has asked AI assistants not to read it.\n`;
  return new Response(body, {
    headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
