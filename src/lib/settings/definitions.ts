/**
 * Site-wide settings, described as fields just like content is, so the
 * admin form and the chat tools are built from the same description.
 */
import { type Field, buildSchema } from "@/lib/content/fields";
import type { Action } from "@/lib/permissions";
import { CORNERS, DEFAULT_THEME, FONTS, type Theme } from "@/lib/theme";

export type SettingsDefinition = {
  key: string;
  label: string;
  description: string;
  /** Who may change it. */
  action: Action;
  /** Whether chat assistants may change it. Secrets never are. */
  chat: boolean;
  fields: Field[];
};

const link: Field[] = [
  { kind: "text", key: "label", label: "Text", required: true, max: 60 },
  { kind: "url", key: "href", label: "Link", required: true },
];

export const SETTINGS = {
  site: {
    key: "site",
    label: "Site details",
    description: "The organization's name, logo and contact details, used across the site.",
    action: "design.edit",
    chat: true,
    fields: [
      { kind: "text", key: "name", label: "Organization name", required: true, max: 120 },
      { kind: "text", key: "tagline", label: "One-line description", max: 200 },
      { kind: "image", key: "logo", label: "Logo" },
      { kind: "text", key: "email", label: "Contact email", max: 200 },
      { kind: "text", key: "phone", label: "Phone", max: 60 },
      { kind: "longtext", key: "address", label: "Address", max: 300 },
      {
        kind: "text",
        key: "legal",
        label: "Legal line in the footer",
        help: "For example: A 501(c)(3) nonprofit. EIN 12-3456789.",
        max: 300,
      },
      {
        kind: "list",
        key: "social",
        label: "Social media profiles",
        itemLabel: "Profile",
        max: 10,
        fields: [
          { kind: "text", key: "label", label: "Name, such as LinkedIn", required: true, max: 40 },
          { kind: "url", key: "href", label: "Address", required: true },
        ],
      },
    ],
  },
  menus: {
    key: "menus",
    label: "Menus",
    description: "The links in the header and the footer, in order.",
    action: "design.edit",
    chat: true,
    fields: [
      { kind: "list", key: "header", label: "Header menu", itemLabel: "Link", max: 8, fields: link },
      { kind: "text", key: "buttonLabel", label: "Header button text", max: 40 },
      { kind: "url", key: "buttonHref", label: "Header button link" },
      { kind: "list", key: "footer", label: "Footer menu", itemLabel: "Link", max: 16, fields: link },
    ],
  },
  theme: {
    key: "theme",
    label: "Design",
    description: "The colors, fonts and corner rounding of the public site.",
    action: "design.edit",
    chat: true,
    fields: [
      {
        kind: "color",
        key: "accent",
        label: "Accent color",
        help: "Used for buttons, links and labels. Often the main color of the logo.",
      },
      { kind: "color", key: "dark", label: "Dark color", help: "Used for text and the footer." },
      { kind: "color", key: "tint", label: "Background tint", help: "A very light color behind every other band of a page." },
      { kind: "select", key: "headingFont", label: "Heading font", options: FONTS.map(({ value, label }) => ({ value, label })) },
      { kind: "select", key: "bodyFont", label: "Text font", options: FONTS.map(({ value, label }) => ({ value, label })) },
      { kind: "select", key: "corners", label: "Corners", options: CORNERS.map(({ value, label }) => ({ value, label })) },
    ],
  },
} as const satisfies Record<string, SettingsDefinition>;

export type SettingsKey = keyof typeof SETTINGS;

export function isSettingsKey(value: unknown): value is SettingsKey {
  return typeof value === "string" && value in SETTINGS;
}

export function settingsFields(key: SettingsKey): Field[] {
  return SETTINGS[key].fields as unknown as Field[];
}

export type LinkItem = { label: string; href: string };
export type SiteDetails = {
  name: string;
  tagline: string;
  logo: { src: string; alt: string };
  email: string;
  phone: string;
  address: string;
  legal: string;
  social: LinkItem[];
};
export type Menus = {
  header: LinkItem[];
  buttonLabel: string;
  buttonHref: string;
  footer: LinkItem[];
};
export type SettingsValues = { site: SiteDetails; menus: Menus; theme: Theme };

const FIRST_VALUES: Record<SettingsKey, Record<string, unknown>> = {
  site: { name: "Our organization" },
  menus: {},
  theme: { ...DEFAULT_THEME },
};

/** Fills in anything missing, so a new site works before it is set up. */
export function withDefaults<K extends SettingsKey>(key: K, saved: unknown): SettingsValues[K] {
  const schema = buildSchema(settingsFields(key));
  const merged = { ...FIRST_VALUES[key], ...(typeof saved === "object" && saved ? saved : {}) };
  const parsed = schema.safeParse(merged);
  return (parsed.success ? parsed.data : schema.parse(FIRST_VALUES[key])) as SettingsValues[K];
}
