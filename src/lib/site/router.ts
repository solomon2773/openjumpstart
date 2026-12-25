import "server-only";
import {
  type PublicItem,
  findRedirect,
  getPublished,
  listCategories,
} from "@/lib/content/public";

/**
 * Works out what a public address shows. Page addresses are chosen by the
 * site's editors, so they are looked up in the database rather than being
 * fixed in the code.
 */
export type Route =
  | { kind: "item"; item: PublicItem }
  | { kind: "blog"; category?: { slug: string; name: string; description: string } }
  | { kind: "events" }
  | { kind: "programs" }
  | { kind: "donate" }
  | { kind: "redirect"; to: string }
  | { kind: "welcome" }
  | { kind: "not_found" };

async function itemOr(
  type: "post" | "event" | "program" | "project",
  slug: string,
  path: string,
): Promise<Route> {
  const item = await getPublished(type, slug);
  return item ? { kind: "item", item } : redirectOr(path);
}

async function redirectOr(path: string): Promise<Route> {
  const to = await findRedirect(`/${path}`);
  return to ? { kind: "redirect", to } : { kind: "not_found" };
}

export async function resolveRoute(segments: string[]): Promise<Route> {
  // Addresses are lower case. Anything else cannot match.
  if (segments.some((segment) => segment !== segment.toLowerCase())) {
    return redirectOr(segments.join("/").toLowerCase());
  }
  const path = segments.join("/");
  const [first, second, third] = segments;

  if (first === "blog") {
    if (segments.length === 1) return { kind: "blog" };
    if (second === "category" && segments.length === 3) {
      const category = (await listCategories()).find((c) => c.slug === third);
      return category ? { kind: "blog", category } : { kind: "not_found" };
    }
    if (segments.length === 2) return itemOr("post", second, path);
    return { kind: "not_found" };
  }
  if (first === "events") {
    if (segments.length === 1) return { kind: "events" };
    return segments.length === 2 ? itemOr("event", second, path) : { kind: "not_found" };
  }
  if (first === "programs") {
    if (segments.length === 1) return { kind: "programs" };
    return segments.length === 2 ? itemOr("program", second, path) : { kind: "not_found" };
  }
  if (first === "donate") {
    if (segments.length === 1) return { kind: "donate" };
    return segments.length === 2 ? itemOr("project", second, path) : { kind: "not_found" };
  }

  const page = await getPublished("page", path);
  if (page) return { kind: "item", item: page };
  // A new site has no home page yet. Say so instead of "not found".
  if (path === "") return { kind: "welcome" };
  return redirectOr(path);
}

/** The address a route lives at, starting with "/". */
export function pathOf(segments: string[]): string {
  return `/${segments.join("/")}`;
}
