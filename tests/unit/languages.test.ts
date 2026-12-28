import { describe, expect, it } from "vitest";
import {
  isRightToLeft,
  languageClash,
  languagePlan,
  localHref,
  prefixOf,
  shownUnder,
  splitAddress,
} from "@/lib/site/languages";

const one = languagePlan({ languages: [{ code: "en", name: "English" }], inAddress: false });
const oneShown = languagePlan({ languages: [{ code: "en", name: "English" }], inAddress: true });
const two = languagePlan({
  languages: [
    { code: "en", name: "English" },
    { code: "es", name: "Español" },
  ],
  inAddress: false,
});

describe("the languages of a site", () => {
  it("takes the first language as the main one", () => {
    expect(two.main).toBe("en");
    expect(languagePlan({ languages: [{ code: "es", name: "Español" }, { code: "en", name: "English" }], inAddress: false }).main).toBe("es");
  });

  it("falls back to English when nothing usable is saved", () => {
    expect(languagePlan(null)).toEqual({ list: [{ code: "en", name: "English" }], main: "en", prefixed: false });
    expect(languagePlan({ languages: [{ code: "not a code", name: "x" }], inAddress: false }).list).toEqual([{ code: "en", name: "English" }]);
  });

  it("tidies codes and drops repeats", () => {
    const plan = languagePlan({ languages: [{ code: " ES ", name: "" }, { code: "es", name: "Again" }, { code: "pt-BR", name: "Português" }], inAddress: false });
    expect(plan.list).toEqual([
      { code: "es", name: "es" },
      { code: "pt-br", name: "Português" },
    ]);
  });

  it("puts the code in addresses with more than one language, or when asked", () => {
    expect(one.prefixed).toBe(false);
    expect(oneShown.prefixed).toBe(true);
    expect(two.prefixed).toBe(true);
  });

  it("shows content in a language the site dropped under the main language", () => {
    expect(shownUnder(two, "es")).toBe("es");
    expect(shownUnder(two, "fr")).toBe("en");
    expect(prefixOf(two, "fr")).toBe("/en");
    expect(prefixOf(one, "en")).toBe("");
  });
});

describe("links in the page's language", () => {
  it("puts the language in front of links to pages of the site", () => {
    expect(localHref("/about", "/es", two)).toBe("/es/about");
    expect(localHref("/", "/es", two)).toBe("/es");
    expect(localHref("/blog/category/news?page=2#top", "/es", two)).toBe("/es/blog/category/news?page=2#top");
  });

  it("leaves a link alone that already names a language", () => {
    expect(localHref("/en/about", "/es", two)).toBe("/en/about");
    expect(localHref("/es", "/es", two)).toBe("/es");
    expect(localHref("/es/about", "/es")).toBe("/es/about");
  });

  it("leaves other sites, files and the admin screen alone", () => {
    for (const href of [
      "https://example.org/about",
      "//example.org/about",
      "mailto:hello@example.org",
      "#top",
      "/media/abc.png",
      "/admin",
      "/admin/content/page",
      "/api/mcp",
      "/feed.xml",
      "/sitemap.xml",
      "/llms.txt",
      "/sign-in",
      "/unsubscribe/abc",
    ]) {
      expect(localHref(href, "/es", two)).toBe(href);
    }
  });

  it("changes nothing on a site without language codes in its addresses", () => {
    expect(localHref("/about", "", one)).toBe("/about");
  });
});

describe("reading the language from an address", () => {
  it("takes a leading language code", () => {
    expect(splitAddress(["es", "about"], two)).toEqual({ locale: "es", rest: ["about"], stated: true });
    expect(splitAddress(["es"], two)).toEqual({ locale: "es", rest: [], stated: true });
  });

  it("uses the main language when the address names none", () => {
    expect(splitAddress(["about"], two)).toEqual({ locale: "en", rest: ["about"], stated: false });
    expect(splitAddress([], two)).toEqual({ locale: "en", rest: [], stated: false });
    // "fr" is not one of this site's languages, so it is an ordinary address.
    expect(splitAddress(["fr", "about"], two)).toEqual({ locale: "en", rest: ["fr", "about"], stated: false });
  });

  it("keeps a page from taking a language's address", () => {
    expect(languageClash("es", two)).toContain('"es"');
    expect(languageClash("es/about", two)).not.toBeNull();
    expect(languageClash("about/es", two)).toBeNull();
    expect(languageClash("", two)).toBeNull();
    expect(languageClash("fr", two)).toBeNull();
  });

  it("knows which languages are written from right to left", () => {
    expect(isRightToLeft("ar")).toBe(true);
    expect(isRightToLeft("he")).toBe(true);
    expect(isRightToLeft("es")).toBe(false);
    expect(isRightToLeft("arn")).toBe(false);
  });
});
