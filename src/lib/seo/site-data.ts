import "server-only";
import { getPublicSettings, listPosts, listPublished, type PublicItem } from "@/lib/content/public";
import { publicPath } from "@/lib/content/paths";
import { getEnv } from "@/lib/env";

/** The address of the site, without a slash at the end. */
export function siteAddress(): string {
  return getEnv().SITE_URL.replace(/\/$/, "");
}

export type Listed = { item: PublicItem; path: string; url: string };

/** Every published item that has its own address and may be listed by search engines. */
export async function listedItems(): Promise<Listed[]> {
  const site = siteAddress();
  const groups = await Promise.all(
    (["page", "post", "event", "program", "project"] as const).map((type) => listPublished(type)),
  );
  return groups
    .flat()
    .filter((item) => item.data.noindex !== true)
    .flatMap((item) => {
      const path = publicPath(item.type, item.slug);
      return path === null ? [] : [{ item, path, url: `${site}${path === "/" ? "" : path}` || site }];
    });
}

export { getPublicSettings, listPosts };
