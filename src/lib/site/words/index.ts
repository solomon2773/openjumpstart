import { type Words, en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { zh } from "./zh";
import { zhHant } from "./zh-hant";

/**
 * The words the public site says by itself, such as "Learn more" and the
 * labels of the donation form, in each language that has a translation.
 *
 * To add a language, copy en.ts to a file named after its code, translate
 * it, and list it here. A language without a file uses English, and a
 * regional code such as "es-mx" uses the file of its language ("es").
 */
const CATALOG: Record<string, Words> = { en, es, fr, zh, "zh-hant": zhHant, "zh-tw": zhHant, "zh-hk": zhHant };

export type { Words };

/** Every language's words, for checking that none is missing a word. */
export const ALL_WORDS: Readonly<Record<string, Words>> = CATALOG;

export function wordsFor(locale: string | undefined): Words {
  const code = (locale ?? "").toLowerCase();
  return CATALOG[code] ?? CATALOG[code.split("-")[0]] ?? en;
}

export { fill } from "./fill";
