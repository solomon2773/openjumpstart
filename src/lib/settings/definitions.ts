/**
 * Site-wide settings, described as fields just like content is, so the
 * admin form and the chat tools are built from the same description.
 */
import { type Field, buildSchema } from "@/lib/content/fields";
import { CURRENCIES } from "@/lib/donations/rules";
import type { Action } from "@/lib/permissions";
import { FIRST_LANGUAGE, type LanguageSettings } from "@/lib/site/languages";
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
  donations: {
    key: "donations",
    label: "Donation settings",
    description: "How the site takes donations, and the words on the donation page.",
    action: "settings.manage",
    // Where money goes is changed in the admin screen only, never by chat.
    chat: false,
    fields: [
      {
        kind: "select",
        key: "mode",
        label: "How donations work",
        options: [
          { value: "off", label: "Off: no donation page" },
          { value: "link", label: "Open a payment link I already have" },
          { value: "form", label: "Donation form on this site, paid on Stripe or PayPal" },
        ],
      },
      {
        kind: "url",
        key: "link",
        label: "Payment link",
        help: "For the payment link choice. For example a Stripe payment link, starting with https://.",
      },
      { kind: "text", key: "heading", label: "Heading of the donation page", max: 120 },
      { kind: "longtext", key: "text", label: "Text under the heading", max: 600 },
      { kind: "select", key: "currency", label: "Currency", options: [...CURRENCIES] },
      {
        kind: "list",
        key: "amounts",
        label: "Suggested amounts",
        itemLabel: "Amount",
        max: 6,
        fields: [{ kind: "number", key: "amount", label: "Amount", min: 1, max: 100_000, required: true }],
      },
      { kind: "boolean", key: "allowCustom", label: "Let donors type their own amount" },
      { kind: "boolean", key: "allowMonthly", label: "Offer monthly donations (card payments only)" },
      {
        kind: "select",
        key: "paypalMode",
        label: "PayPal account type",
        options: [
          { value: "live", label: "Live: real payments" },
          { value: "sandbox", label: "Sandbox: test payments only" },
        ],
      },
      {
        kind: "longtext",
        key: "thanks",
        label: "Thank-you message after a donation",
        max: 600,
      },
      {
        kind: "text",
        key: "taxNote",
        label: "Tax note under the form",
        help: "For example: Donations are tax-deductible in the US. EIN 12-3456789.",
        max: 300,
      },
    ],
  },
  assistant: {
    key: "assistant",
    label: "Built-in chat",
    description:
      "Which AI service answers in the built-in chat. You bring your own account with the service; the site talks to it directly.",
    action: "settings.manage",
    chat: false,
    fields: [
      {
        kind: "select",
        key: "provider",
        label: "AI service",
        options: [
          { value: "none", label: "None: the built-in chat is off" },
          { value: "openai", label: "OpenAI" },
          { value: "anthropic", label: "Anthropic (Claude)" },
          { value: "google", label: "Google (Gemini)" },
          { value: "bedrock", label: "Amazon Bedrock" },
          { value: "azure", label: "Microsoft Azure OpenAI" },
          { value: "nvidia", label: "NVIDIA (free for testing only)" },
          { value: "compatible", label: "Another service that works like OpenAI" },
        ],
      },
      {
        kind: "text",
        key: "model",
        label: "Model name",
        help: "Copy it from the service's own list of models, for example claude-sonnet-5-6 for Anthropic. For Azure, use your deployment name. The model must support tool calling.",
        max: 200,
      },
      {
        kind: "url",
        key: "baseUrl",
        label: "Service address",
        help: "Only for Azure (https://your-resource.openai.azure.com/openai) and for another service (for example https://api.example.com/v1). Leave empty otherwise.",
      },
      {
        kind: "text",
        key: "region",
        label: "Amazon region",
        help: "Only for Amazon Bedrock, for example us-east-1.",
        max: 40,
      },
      {
        kind: "text",
        key: "accessKeyId",
        label: "Amazon access key ID",
        help: "Only for Amazon Bedrock, and only if the server has no role of its own. The secret part goes in the key box below.",
        max: 200,
      },
    ],
  },
  search: {
    key: "search",
    label: "Search engines and AI",
    description: "How search engines and AI assistants may read the site.",
    action: "design.edit",
    chat: true,
    fields: [
      {
        kind: "boolean",
        key: "visible",
        label: "Let search engines list this site",
        help: "Turn this off while a site is being built. Turned off, every page asks not to be listed.",
      },
      {
        kind: "select",
        key: "aiSearch",
        label: "AI search and assistants",
        help: "Services such as ChatGPT, Claude and Perplexity reading a page to answer someone, usually with a link back.",
        options: [
          { value: "allow", label: "Allowed" },
          { value: "block", label: "Blocked" },
        ],
      },
      {
        kind: "select",
        key: "aiTraining",
        label: "AI training",
        help: "Crawlers that collect text to train future AI models.",
        options: [
          { value: "allow", label: "Allowed" },
          { value: "block", label: "Blocked" },
        ],
      },
      {
        kind: "boolean",
        key: "indexNow",
        label: "Tell search engines at once when something is published",
        help: "Uses IndexNow, which Bing and several other search engines listen to.",
      },
      {
        kind: "select",
        key: "kind",
        label: "Kind of organization",
        options: [
          { value: "NGO", label: "Nonprofit organization" },
          { value: "Organization", label: "Other organization" },
        ],
      },
      {
        kind: "text",
        key: "googleVerification",
        label: "Google Search Console code",
        help: "The code from the HTML tag method, only the part inside content=\"...\".",
        max: 200,
      },
      {
        kind: "text",
        key: "bingVerification",
        label: "Bing Webmaster Tools code",
        help: "The code from the meta tag method.",
        max: 200,
      },
    ],
  },
  languages: {
    key: "languages",
    label: "Languages",
    description:
      "The languages the site is written in. The first one is the main language. Each page, post and event is written in one language and can have a translation in the others.",
    action: "design.edit",
    chat: true,
    fields: [
      {
        kind: "list",
        key: "languages",
        label: "Languages",
        itemLabel: "Language",
        max: 20,
        fields: [
          {
            kind: "text",
            key: "code",
            label: "Code",
            help: "The short code used in addresses: en, es, zh, fr, pt-br.",
            required: true,
            max: 12,
          },
          { kind: "text", key: "name", label: "Name, as visitors see it", help: "For example English, Español, 中文.", required: true, max: 40 },
        ],
      },
      {
        kind: "boolean",
        key: "inAddress",
        label: "Start every address with the language code, as in /en/about",
        help: "Always on when the site has more than one language. The address without a code then leads to the main language.",
      },
    ],
  },
} as const satisfies Record<string, SettingsDefinition>;

export type SettingsKey = keyof typeof SETTINGS;

export function isSettingsKey(value: unknown): value is SettingsKey {
  return typeof value === "string" && value in SETTINGS;
}

/** Settings made of words, which can have their own version for each language. */
const TRANSLATED: SettingsKey[] = ["site", "menus"];
export const isTranslatedSetting = (key: SettingsKey) => TRANSLATED.includes(key);

/** The name a setting is stored under: its own, or "menus@es" for the version in one language. */
export function settingsStorageKey(key: SettingsKey, locale?: string): string {
  return locale && isTranslatedSetting(key) ? `${key}@${locale}` : key;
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
export type DonationSettings = {
  mode: "off" | "link" | "form";
  link: string;
  heading: string;
  text: string;
  currency: string;
  amounts: { amount: number }[];
  allowCustom: boolean;
  allowMonthly: boolean;
  paypalMode: "live" | "sandbox";
  thanks: string;
  taxNote: string;
};
export type AssistantSettings = {
  provider: "none" | "openai" | "anthropic" | "google" | "bedrock" | "azure" | "nvidia" | "compatible";
  model: string;
  baseUrl: string;
  region: string;
  accessKeyId: string;
};
export type SearchSettings = {
  visible: boolean;
  aiSearch: "allow" | "block";
  aiTraining: "allow" | "block";
  indexNow: boolean;
  kind: "NGO" | "Organization";
  googleVerification: string;
  bingVerification: string;
};
export type SettingsValues = {
  search: SearchSettings;
  site: SiteDetails;
  menus: Menus;
  theme: Theme;
  donations: DonationSettings;
  assistant: AssistantSettings;
  languages: LanguageSettings;
};

const FIRST_VALUES: Record<SettingsKey, Record<string, unknown>> = {
  site: { name: "Our organization" },
  menus: {},
  theme: { ...DEFAULT_THEME },
  donations: {
    mode: "off",
    currency: "usd",
    amounts: [{ amount: 25 }, { amount: 50 }, { amount: 100 }, { amount: 250 }],
    allowCustom: true,
    allowMonthly: true,
    paypalMode: "live",
  },
  assistant: { provider: "none" },
  search: { visible: true, aiSearch: "allow", aiTraining: "allow", indexNow: false, kind: "NGO" },
  languages: { languages: [{ ...FIRST_LANGUAGE }], inAddress: false },
};

/** Fills in anything missing, so a new site works before it is set up. */
export function withDefaults<K extends SettingsKey>(key: K, saved: unknown): SettingsValues[K] {
  const schema = buildSchema(settingsFields(key));
  const merged = { ...FIRST_VALUES[key], ...(typeof saved === "object" && saved ? saved : {}) };
  const parsed = schema.safeParse(merged);
  return (parsed.success ? parsed.data : schema.parse(FIRST_VALUES[key])) as SettingsValues[K];
}
