import { describe, expect, it } from "vitest";
import { buildSchema } from "@/lib/content/fields";
import { isMediaId, mediaIdOf, parseMediaName, srcSetFor, svgProblem, tidyFilename } from "@/lib/media/rules";
import { settingsFields, withDefaults } from "@/lib/settings/definitions";
import { DEFAULT_THEME, THEME_PRESETS, cleanTheme, contrast, mix, themeVariables, themeWarnings } from "@/lib/theme";

describe("themes", () => {
  it("measures how readable two colors are together", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrast("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
  });

  it("mixes colors", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#102030", "#ffffff", 0)).toBe("#102030");
  });

  it("ships ready-made looks that all pass the readability checks", () => {
    for (const preset of THEME_PRESETS) {
      expect(themeWarnings(preset.theme), preset.name).toEqual([]);
      expect(buildSchema(settingsFields("theme"), true).safeParse(preset.theme).success, preset.name).toBe(true);
    }
  });

  it("picks white or dark text for buttons, whichever reads better", () => {
    expect(themeVariables(DEFAULT_THEME)["--color-on-accent"]).toBe("#ffffff");
    expect(themeVariables({ ...DEFAULT_THEME, accent: "#ffe066" })["--color-on-accent"]).toBe(DEFAULT_THEME.dark);
  });

  it("flags choices that would be hard to read", () => {
    expect(themeWarnings({ ...DEFAULT_THEME, dark: "#9aa0b0" }).join(" ")).toContain("darker");
    expect(themeWarnings({ ...DEFAULT_THEME, tint: "#445566" }).join(" ")).toContain("lighter tint");
  });

  it("never lets anything but a color or a known choice into the page", () => {
    const theme = cleanTheme({
      accent: "red;} body{display:none",
      headingFont: 'x"; background:url(https://evil.example)',
      corners: "999px; position:fixed",
    });
    expect(theme).toEqual({ ...DEFAULT_THEME });
    for (const value of Object.values(themeVariables(theme))) expect(value).not.toMatch(/[;{}<>]|url\(/);
  });

  it("starts a new site with the default look", () => {
    expect(withDefaults("theme", undefined)).toEqual(DEFAULT_THEME);
    expect(withDefaults("theme", { accent: "nonsense" })).toEqual(DEFAULT_THEME);
  });
});

describe("picture addresses", () => {
  const id = "0123456789abcdef";

  it("accepts only its own ids and file names", () => {
    expect(isMediaId(id)).toBe(true);
    expect(isMediaId("../etc")).toBe(false);
    expect(parseMediaName("original.jpg")).toEqual({ kind: "original", extension: "jpg" });
    expect(parseMediaName("w960.webp")).toEqual({ kind: "variant", width: 960 });
    for (const bad of ["w961.webp", "w960.png", "original.exe", "original.jpg/..", "", "W960.webp"]) {
      expect(parseMediaName(bad), bad).toBeNull();
    }
  });

  it("offers smaller copies for library photos only", () => {
    expect(srcSetFor(`/media/${id}/original.jpg`)).toContain(`/media/${id}/w480.webp 480w`);
    expect(srcSetFor(`/media/${id}/original.svg`)).toBeUndefined();
    expect(srcSetFor("https://example.org/a.jpg")).toBeUndefined();
    expect(mediaIdOf(`/media/${id}/original.png`)).toBe(id);
    expect(mediaIdOf("/media/nope/original.png")).toBeNull();
  });

  it("refuses SVG pictures that could run code", () => {
    const svg = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
    expect(svgProblem(svg('<circle r="4"/>'))).toBeNull();
    expect(svgProblem(svg("<script>alert(1)</script>"))).toContain("script");
    expect(svgProblem(svg('<circle onload="alert(1)"/>'))).toContain("handlers");
    expect(svgProblem(svg('<a href="javascript:alert(1)">x</a>'))).toContain("script link");
    expect(svgProblem(svg("<foreignObject><body/></foreignObject>"))).toContain("embeds");
    expect(svgProblem('<!DOCTYPE svg [<!ENTITY x "y">]><svg></svg>')).toContain("entities");
    expect(svgProblem("<html></html>")).toContain("not an SVG");
  });

  it("tidies file names", () => {
    expect(tidyFilename("C:\\Users\\me\\Summer Workshop.JPG")).toBe("Summer Workshop");
    expect(tidyFilename("../../secret.png")).toBe("secret");
    expect(tidyFilename("<b>x<b>.png")).toBe("b x b");
    expect(tidyFilename(".png")).toBe("picture");
  });
});
