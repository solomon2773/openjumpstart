/**
 * The languages of a site, and how they show in addresses.
 *
 * A site has one or more languages. The first is the main one. When the
 * site has more than one language, or when its owner asks for it, every
 * address starts with the language code: "/en/about", "/es/about". The
 * address without a code then leads on to the main language.
 */

export type Language = { code: string; name: string };
export type LanguageSettings = { languages: Language[]; inAddress: boolean };

/** "en", "es", "zh", "pt-br", "zh-hant". Lower case, as it appears in addresses. */
export const LANGUAGE_CODE = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;

export const FIRST_LANGUAGE: Language = { code: "en", name: "English" };

export type LanguagePlan = {
  list: Language[];
  /** The code of the main language. */
  main: string;
  /** Whether addresses start with the language code. */
  prefixed: boolean;
};

export function languagePlan(settings: LanguageSettings | null | undefined): LanguagePlan {
  const seen = new Set<string>();
  const list = (settings?.languages ?? [])
    .map((language) => ({ code: language.code.trim().toLowerCase(), name: language.name.trim() }))
    .map((language) => ({ ...language, name: language.name || language.code }))
    .filter((language) => LANGUAGE_CODE.test(language.code) && !seen.has(language.code) && seen.add(language.code));
  if (list.length === 0) list.push(FIRST_LANGUAGE);
  return { list, main: list[0].code, prefixed: Boolean(settings?.inAddress) || list.length > 1 };
}

export const hasLanguage = (plan: LanguagePlan, code: string) => plan.list.some((language) => language.code === code);

/**
 * The language whose menus and links surround a piece of content in the
 * admin screen's preview. For content in a language the site does not
 * list, that is the main language. Visitors are not shown such content.
 */
export const shownUnder = (plan: LanguagePlan, locale: string) => (hasLanguage(plan, locale) ? locale : plan.main);

/** What to put in front of addresses for one language: "/es", or nothing. */
export const prefixOf = (plan: LanguagePlan, locale: string) => (plan.prefixed ? `/${shownUnder(plan, locale)}` : "");

/** Parts of the site that are the same in every language and never get a language code. */
const SHARED = /^\/(admin|api|media|preview|sign-in|setup|invite|consent|unsubscribe|_next|\.well-known)(\/|$)|^\/[^/]+\.(xml|txt|ico|png|svg|webmanifest)$/;

/**
 * Puts the language in front of a link to a page of this site. Links to
 * other sites, to files and to the admin screen are left as they are, and
 * so is a link that already names a language.
 */
export function localHref(href: string, prefix: string, plan?: LanguagePlan): string {
  if (!prefix || !href.startsWith("/") || href.startsWith("//") || SHARED.test(href)) return href;
  const first = href.split(/[/?#]/)[1] ?? "";
  if (plan ? hasLanguage(plan, first) : `/${first}` === prefix) return href;
  return href === "/" ? prefix : `${prefix}${href}`;
}

/**
 * A page cannot live at an address that starts with one of the site's
 * language codes, because "/es" and everything under it is that language.
 */
export function languageClash(slug: string, plan: LanguagePlan): string | null {
  const first = slug.split("/")[0];
  return first && hasLanguage(plan, first)
    ? `The address cannot start with "${first}", because that is the code of one of this site's languages.`
    : null;
}

/** Splits an address into its language and the rest. "stated" says whether the address named the language. */
export function splitAddress(segments: string[], plan: LanguagePlan): { locale: string; rest: string[]; stated: boolean } {
  const [first] = segments;
  if (first !== undefined && hasLanguage(plan, first)) return { locale: first, rest: segments.slice(1), stated: true };
  return { locale: plan.main, rest: segments, stated: false };
}

/** Common languages, offered when adding one. Any other code can be typed. */
export const KNOWN_LANGUAGES: Language[] = [
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
  { code: "zh", name: "中文" },
  { code: "zh-hant", name: "繁體中文" },
  { code: "fr", name: "Français" },
  { code: "de", name: "Deutsch" },
  { code: "pt", name: "Português" },
  { code: "it", name: "Italiano" },
  { code: "ja", name: "日本語" },
  { code: "ko", name: "한국어" },
  { code: "vi", name: "Tiếng Việt" },
  { code: "hi", name: "हिन्दी" },
  { code: "ar", name: "العربية" },
  { code: "ru", name: "Русский" },
  { code: "tl", name: "Tagalog" },
];

/** Languages written from right to left. */
export const isRightToLeft = (code: string) => /^(ar|he|fa|ur)(-|$)/.test(code);
