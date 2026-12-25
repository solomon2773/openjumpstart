/**
 * The look of the public site: colors, fonts and corner rounding.
 *
 * A theme is a handful of values. They become CSS variables on the public
 * pages, and every component reads those variables, so changing a value
 * here restyles the whole site. The admin screens keep their own look.
 *
 * This file has no database or framework code.
 */

export const FONTS = [
  { value: "inter", label: "Inter (clean, modern)", css: '"Inter Variable"', serif: false },
  { value: "montserrat", label: "Montserrat (bold, geometric)", css: '"Montserrat Variable"', serif: false },
  { value: "source-sans", label: "Source Sans (calm, readable)", css: '"Source Sans 3 Variable"', serif: false },
  { value: "nunito", label: "Nunito (round, friendly)", css: '"Nunito Variable"', serif: false },
  { value: "dm-sans", label: "DM Sans (compact, modern)", css: '"DM Sans Variable"', serif: false },
  { value: "lora", label: "Lora (bookish serif)", css: '"Lora Variable"', serif: true },
  { value: "playfair", label: "Playfair Display (elegant serif)", css: '"Playfair Display Variable"', serif: true },
  { value: "system", label: "The visitor's own system font (fastest)", css: "system-ui", serif: false },
] as const;

export const CORNERS = [
  { value: "square", label: "Square", control: 2, card: 2 },
  { value: "soft", label: "Slightly rounded", control: 8, card: 10 },
  { value: "round", label: "Rounded", control: 14, card: 18 },
  { value: "pill", label: "Very rounded", control: 999, card: 26 },
] as const;

export type Theme = {
  accent: string;
  dark: string;
  tint: string;
  headingFont: string;
  bodyFont: string;
  corners: string;
};

export const DEFAULT_THEME: Theme = {
  accent: "#c8254b",
  dark: "#0d0d12",
  tint: "#f3f4fc",
  headingFont: "montserrat",
  bodyFont: "inter",
  corners: "round",
};

/** Ready-made looks. Picking one fills in the values, which can then be changed. */
export const THEME_PRESETS: { name: string; description: string; theme: Theme }[] = [
  { name: "Jump start", description: "Raspberry on soft periwinkle", theme: DEFAULT_THEME },
  {
    name: "Forest",
    description: "Deep green on warm cream",
    theme: { accent: "#1f6b45", dark: "#10201a", tint: "#f3f1e7", headingFont: "lora", bodyFont: "source-sans", corners: "soft" },
  },
  {
    name: "Ocean",
    description: "Clear blue on pale sky",
    theme: { accent: "#0b5cad", dark: "#0a1a2f", tint: "#eef5fc", headingFont: "dm-sans", bodyFont: "dm-sans", corners: "round" },
  },
  {
    name: "Sunrise",
    description: "Warm orange on light sand",
    theme: { accent: "#b8430a", dark: "#261a12", tint: "#fbf3ea", headingFont: "nunito", bodyFont: "nunito", corners: "pill" },
  },
  {
    name: "Classic",
    description: "Navy and serif headings on light grey",
    theme: { accent: "#1d3a6e", dark: "#111827", tint: "#f2f4f7", headingFont: "playfair", bodyFont: "source-sans", corners: "square" },
  },
  {
    name: "Violet",
    description: "Purple on soft lilac",
    theme: { accent: "#6b2fb3", dark: "#1a1026", tint: "#f5f1fc", headingFont: "montserrat", bodyFont: "inter", corners: "round" },
  },
];

export function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

function channels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How readable one color is on another, from 1 (not at all) to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Mixes two colors. `share` is how much of the second one, from 0 to 1. */
export function mix(a: string, b: string, share: number): string {
  const [first, second] = [channels(a), channels(b)];
  return `#${first
    .map((channel, i) => Math.round(channel + (second[i] - channel) * share).toString(16).padStart(2, "0"))
    .join("")}`;
}

/**
 * Advice shown beside the theme form. Text and buttons must stay readable
 * (a contrast of 4.5 or more is the accessibility standard for text).
 */
export function themeWarnings(theme: Theme): string[] {
  const warnings: string[] = [];
  if (Math.max(contrast(theme.accent, "#ffffff"), contrast(theme.accent, theme.dark)) < 4.5) {
    warnings.push("Text on the accent color will be hard to read. Pick a darker or a lighter accent.");
  }
  if (contrast(theme.accent, "#ffffff") < 3) {
    warnings.push("The accent color is faint on a white page. Links and labels in it may be hard to see.");
  }
  if (contrast(theme.dark, "#ffffff") < 7) {
    warnings.push("The dark color is used for text. A darker one will be easier to read.");
  }
  if (contrast(theme.dark, theme.tint) < 7) {
    warnings.push("The background tint is too dark for text to read well on it. Pick a lighter tint.");
  }
  return warnings;
}

function fontStack(value: string): string {
  const font = FONTS.find((entry) => entry.value === value) ?? FONTS[0];
  const fallback = font.serif ? 'Georgia, "Times New Roman", serif' : 'system-ui, -apple-system, "Segoe UI", sans-serif';
  return font.value === "system" ? fallback : `${font.css}, ${fallback}`;
}

/** Fills in anything missing or invalid with the default look. */
export function cleanTheme(input: Partial<Record<keyof Theme, unknown>> | null | undefined): Theme {
  const given = input ?? {};
  const color = (key: "accent" | "dark" | "tint") =>
    typeof given[key] === "string" && isHexColor(given[key] as string)
      ? (given[key] as string).toLowerCase()
      : DEFAULT_THEME[key];
  const pick = (key: "headingFont" | "bodyFont" | "corners", allowed: readonly { value: string }[]) =>
    allowed.some((entry) => entry.value === given[key]) ? (given[key] as string) : DEFAULT_THEME[key];
  return {
    accent: color("accent"),
    dark: color("dark"),
    tint: color("tint"),
    headingFont: pick("headingFont", FONTS),
    bodyFont: pick("bodyFont", FONTS),
    corners: pick("corners", CORNERS),
  };
}

/** The CSS variables for a theme, ready to put on the element around the site. */
export function themeVariables(input: Theme): Record<string, string> {
  const theme = cleanTheme(input);
  const corners = CORNERS.find((entry) => entry.value === theme.corners) ?? CORNERS[2];
  const onAccent = contrast(theme.accent, "#ffffff") >= contrast(theme.accent, theme.dark) ? "#ffffff" : theme.dark;
  return {
    "--color-accent": theme.accent,
    "--color-on-accent": onAccent,
    "--color-ink": theme.dark,
    "--color-body": mix(theme.dark, "#ffffff", 0.2),
    "--color-muted": mix(theme.dark, "#ffffff", 0.34),
    "--color-tint": theme.tint,
    "--color-line": mix(theme.tint, theme.dark, 0.12),
    "--color-line-soft": mix(theme.tint, theme.dark, 0.06),
    "--radius-control": `${corners.control}px`,
    "--radius-card": `${corners.card}px`,
    "--font-sans": fontStack(theme.bodyFont),
    "--font-display": fontStack(theme.headingFont),
  };
}
