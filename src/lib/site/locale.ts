import "server-only";
import { cache } from "react";
import { type LanguagePlan, localHref, prefixOf } from "./languages";
import { type Words, wordsFor } from "./words";

/**
 * The language of the page being drawn.
 *
 * The page sets it once, before anything else, and every part of the page
 * reads it from here: links, lists of posts, dates and built-in words. It
 * lives for one rendering of one page, so two visitors never share it.
 */
export type Alternate = { code: string; name: string; href: string; current: boolean };

type Current = {
  /** The language code, or "" while nothing set one (the main language then applies). */
  locale: string;
  /** What goes in front of this site's addresses: "/es", or "". */
  prefix: string;
  plan: LanguagePlan | null;
  /** The same page in each language, for the language switcher. */
  alternates: Alternate[];
};

const store = cache((): Current => ({ locale: "", prefix: "", plan: null, alternates: [] }));

export function setSiteLanguage(plan: LanguagePlan, locale: string, alternates: Alternate[] = []) {
  const current = store();
  current.locale = locale;
  current.prefix = prefixOf(plan, locale);
  current.plan = plan;
  current.alternates = alternates;
}

export function siteLanguage(): Current {
  return store();
}

/** A link to a page of this site, in the language of the page being drawn. */
export function local(href: string): string {
  const current = store();
  return localHref(href, current.prefix, current.plan ?? undefined);
}

/** The site's own words, such as "Learn more", in the language of the page being drawn. */
export function words(): Words {
  return wordsFor(store().locale);
}
