import "server-only";
import {
  type PublicItem,
  findRedirect,
  getPublicLanguages,
  getPublished,
  listCategories,
  listTranslations,
} from "@/lib/content/public";
import { publicPath } from "@/lib/content/paths";
import { type LanguagePlan, localHref, prefixOf, splitAddress } from "./languages";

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
  /** "lasting" is false for the step from an address without a language to the main language, which can change. */
  | { kind: "redirect"; to: string; lasting: boolean }
  | { kind: "welcome" }
  | { kind: "not_found" };

/** What an address shows, in which language, and the address without its language code. */
export type Resolved = { route: Route; locale: string; plan: LanguagePlan; rest: string[] };

export async function resolveRoute(segments: string[]): Promise<Resolved> {
  const plan = await getPublicLanguages();
  const { locale, rest, stated } = splitAddress(segments.map((segment) => segment.toLowerCase()), plan);
  const done = (route: Route): Resolved => ({ route, locale, plan, rest });
  const full = segments.join("/");
  /**
   * A saved redirect is only followed when it leads somewhere else. One
   * that would lead back to the address being asked for is ignored, so an
   * old redirect can never send a visitor round in a circle.
   */
  const elsewhere = (to: string | null) => (to !== null && to.split(/[?#]/)[0].replace(/\/+$/, "") !== `/${full}`.replace(/\/+$/, "") ? to : null);

  // Addresses are lower case. Anything else is sent on: to where a saved
  // redirect says, or else to the same address in lower case.
  if (segments.some((segment) => segment !== segment.toLowerCase())) {
    const lower = full.toLowerCase();
    return done({ kind: "redirect", to: (await findRedirect(`/${lower}`)) ?? `/${lower}`, lasting: true });
  }

  if (plan.prefixed && !stated) {
    // An address without a language: a saved redirect wins, otherwise it leads on to the main language.
    const saved = await findRedirect(`/${full}`);
    const to = elsewhere(saved === null ? null : localHref(saved, `/${plan.main}`, plan));
    if (to) return done({ kind: "redirect", to, lasting: true });
    return done({ kind: "redirect", to: `/${plan.main}${full ? `/${full}` : ""}`, lasting: false });
  }

  const prefix = prefixOf(plan, locale);
  const within = plan.prefixed ? rest : segments;
  const path = within.join("/");
  /** A saved redirect for this address, with or without its language code. */
  const redirectOr = async (): Promise<Route> => {
    // A redirect saved before addresses carried a language may point at the address
    // without one, which is this same address once the language is put back in front.
    const exact = await findRedirect(`/${full}`);
    const there = elsewhere(exact !== null && plan.prefixed ? localHref(exact, prefix, plan) : exact);
    if (there) return { kind: "redirect", to: there, lasting: true };
    const plain = plan.prefixed ? await findRedirect(`/${path}`) : null;
    const localized = elsewhere(plain === null ? null : localHref(plain, prefix, plan));
    if (localized) return { kind: "redirect", to: localized, lasting: true };
    // A site with one language and no code in its addresses still answers "/en/about".
    if (!plan.prefixed && stated) return { kind: "redirect", to: `/${rest.join("/")}`, lasting: false };
    return { kind: "not_found" };
  };
  const itemOr = async (type: "post" | "event" | "program" | "project", slug: string): Promise<Route> => {
    const item = await getPublished(type, slug, locale);
    return item ? { kind: "item", item } : redirectOr();
  };
  const [first, second, third] = within;

  if (first === "blog") {
    if (within.length === 1) return done({ kind: "blog" });
    if (second === "category" && within.length === 3) {
      const category = (await listCategories()).find((c) => c.slug === third);
      return done(category ? { kind: "blog", category } : await redirectOr());
    }
    if (within.length === 2) return done(await itemOr("post", second));
    // An older site may have kept its posts deeper, as in "/blog/news/a-post".
    return done(await redirectOr());
  }
  if (first === "events") {
    if (within.length === 1) return done({ kind: "events" });
    return done(within.length === 2 ? await itemOr("event", second) : await redirectOr());
  }
  if (first === "programs") {
    if (within.length === 1) return done({ kind: "programs" });
    return done(within.length === 2 ? await itemOr("program", second) : await redirectOr());
  }
  if (first === "donate") {
    if (within.length === 1) return done({ kind: "donate" });
    return done(within.length === 2 ? await itemOr("project", second) : await redirectOr());
  }

  const page = await getPublished("page", path, locale);
  if (page) return done({ kind: "item", item: page });
  // A new site has no home page yet. Say so instead of "not found".
  if (path === "") return done({ kind: "welcome" });
  return done(await redirectOr());
}

/** The address a route lives at, starting with "/". */
export function pathOf(segments: string[]): string {
  return `/${segments.join("/")}`;
}

/**
 * The same page in each of the site's languages, for the language
 * switcher and for search engines. "exact" is true where that language
 * really has this page; otherwise the link leads to the language's home
 * page. A language with neither is left out, so no link leads to nothing.
 */
export type LanguageLink = { code: string; name: string; href: string; current: boolean; exact: boolean };

export async function languageLinks({ route, locale, plan, rest }: Resolved): Promise<LanguageLink[]> {
  if (plan.list.length < 2) return [];
  const translations = route.kind === "item" ? await listTranslations(route.item) : [];
  const links = await Promise.all(
    plan.list.map(async (language): Promise<LanguageLink | null> => {
      const prefix = prefixOf(plan, language.code);
      const current = language.code === locale;
      const twin =
        route.kind !== "item"
          ? null
          : current
            ? route.item
            : (translations.find((item) => item.locale === language.code && item.id !== route.item.id) ?? null);
      const path = twin ? publicPath(twin.type, twin.slug) : null;
      if (path !== null) return { ...language, current, exact: true, href: localHref(path, prefix, plan) };
      // Without this page, the language is offered only once it has a home page to land on.
      if (!current && !(await getPublished("page", "", language.code))) return null;
      const same = route.kind !== "item" && route.kind !== "not_found" && route.kind !== "redirect";
      return { ...language, current, exact: same, href: same && rest.length > 0 ? `${prefix}/${rest.join("/")}` : prefix || "/" };
    }),
  );
  return links.filter((link) => link !== null);
}
