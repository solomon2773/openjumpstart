/**
 * The sections a page can be built from.
 *
 * To add a new kind of section: describe it here, then add a component
 * with the same name in src/components/site/sections.tsx. The admin form
 * and the chat tools pick it up automatically.
 */
import type { Field } from "./fields";

export type SectionDefinition = {
  type: string;
  label: string;
  description: string;
  fields: Field[];
};

const heading: Field = { kind: "text", key: "heading", label: "Heading", max: 160 };
const button = (prefix: string, label: string): Field[] => [
  { kind: "text", key: `${prefix}Label`, label: `${label} text`, max: 60 },
  { kind: "url", key: `${prefix}Href`, label: `${label} link` },
];

export const SECTIONS: SectionDefinition[] = [
  {
    type: "hero",
    label: "Hero",
    description: "The large opening block of a page: heading, a few words, buttons and a picture.",
    fields: [
      { kind: "text", key: "eyebrow", label: "Small line above the heading", max: 80 },
      { ...heading, required: true },
      { kind: "longtext", key: "text", label: "Text", max: 600 },
      ...button("primary", "Main button"),
      ...button("secondary", "Second button"),
      { kind: "image", key: "image", label: "Picture" },
      {
        kind: "select",
        key: "layout",
        label: "Layout",
        options: [
          { value: "split", label: "Text beside the picture" },
          { value: "center", label: "Centered, no picture" },
        ],
      },
    ],
  },
  {
    type: "text",
    label: "Text",
    description: "A heading and formatted text. The text is written in Markdown.",
    fields: [heading, { kind: "markdown", key: "body", label: "Text", required: true }],
  },
  {
    type: "image_text",
    label: "Picture with text",
    description: "A picture on one side and text on the other.",
    fields: [
      heading,
      { kind: "markdown", key: "body", label: "Text" },
      { kind: "image", key: "image", label: "Picture", required: true },
      {
        kind: "select",
        key: "imageSide",
        label: "Picture side",
        options: [
          { value: "right", label: "Right" },
          { value: "left", label: "Left" },
        ],
      },
      ...button("button", "Button"),
    ],
  },
  {
    type: "cards",
    label: "Cards",
    description: "A row of cards, each with a title, a few words and an optional picture and link.",
    fields: [
      heading,
      { kind: "longtext", key: "intro", label: "Introduction", max: 600 },
      {
        kind: "list",
        key: "items",
        label: "Cards",
        itemLabel: "Card",
        max: 12,
        fields: [
          { kind: "text", key: "title", label: "Title", required: true, max: 120 },
          { kind: "longtext", key: "text", label: "Text", max: 600 },
          { kind: "image", key: "image", label: "Picture" },
          { kind: "text", key: "linkLabel", label: "Link text", max: 60 },
          { kind: "url", key: "href", label: "Link" },
        ],
      },
    ],
  },
  {
    type: "stats",
    label: "Numbers",
    description: "A few key numbers, such as people served or years active.",
    fields: [
      heading,
      {
        kind: "list",
        key: "items",
        label: "Numbers",
        itemLabel: "Number",
        max: 6,
        fields: [
          { kind: "text", key: "value", label: "Number", required: true, max: 20 },
          { kind: "text", key: "label", label: "What it counts", required: true, max: 80 },
        ],
      },
    ],
  },
  {
    type: "cta",
    label: "Call to action",
    description: "A colored band asking the visitor to do one thing.",
    fields: [
      { ...heading, required: true },
      { kind: "longtext", key: "text", label: "Text", max: 400 },
      ...button("button", "Button"),
      {
        kind: "select",
        key: "tone",
        label: "Color",
        options: [
          { value: "accent", label: "Brand color" },
          { value: "dark", label: "Dark" },
          { value: "tint", label: "Light" },
        ],
      },
    ],
  },
  {
    type: "faq",
    label: "Questions and answers",
    description: "A list of questions that open to show their answers.",
    fields: [
      heading,
      {
        kind: "list",
        key: "items",
        label: "Questions",
        itemLabel: "Question",
        max: 30,
        fields: [
          { kind: "text", key: "question", label: "Question", required: true, max: 200 },
          { kind: "markdown", key: "answer", label: "Answer", required: true, max: 4000 },
        ],
      },
    ],
  },
  {
    type: "quote",
    label: "Quote",
    description: "One quote with the name of the person who said it.",
    fields: [
      { kind: "longtext", key: "quote", label: "Quote", required: true, max: 800 },
      { kind: "text", key: "name", label: "Name", max: 120 },
      { kind: "text", key: "role", label: "Role or place", max: 120 },
      { kind: "image", key: "image", label: "Photo" },
    ],
  },
  {
    type: "gallery",
    label: "Picture gallery",
    description: "A grid of pictures with optional captions.",
    fields: [
      heading,
      {
        kind: "list",
        key: "items",
        label: "Pictures",
        itemLabel: "Picture",
        max: 24,
        fields: [
          { kind: "image", key: "image", label: "Picture", required: true },
          { kind: "text", key: "caption", label: "Caption", max: 200 },
        ],
      },
    ],
  },
  {
    type: "posts",
    label: "Latest blog posts",
    description: "The newest blog posts, optionally from one category. Fills in by itself.",
    fields: [
      heading,
      { kind: "text", key: "category", label: "Only this category (its slug)", max: 100 },
      { kind: "number", key: "count", label: "How many posts", min: 1, max: 12 },
    ],
  },
  {
    type: "events",
    label: "Upcoming events",
    description: "The next events from the calendar. Fills in by itself.",
    fields: [heading, { kind: "number", key: "count", label: "How many events", min: 1, max: 12 }],
  },
  {
    type: "programs",
    label: "Programs",
    description: "Every published program, as cards. Fills in by itself.",
    fields: [heading, { kind: "longtext", key: "intro", label: "Introduction", max: 600 }],
  },
  {
    type: "testimonials",
    label: "Testimonials",
    description: "Published testimonials. Fills in by itself.",
    fields: [heading, { kind: "number", key: "count", label: "How many", min: 1, max: 12 }],
  },
  {
    type: "donate",
    label: "Donate",
    description: "A donation box with suggested amounts. Optionally for one donation project.",
    fields: [
      heading,
      { kind: "longtext", key: "text", label: "Text", max: 600 },
      { kind: "text", key: "project", label: "Donation project (its slug)", max: 100 },
    ],
  },
  {
    type: "newsletter",
    label: "Mailing list sign-up",
    description: "A box where visitors join the mailing list.",
    fields: [
      heading,
      { kind: "longtext", key: "text", label: "Text", max: 400 },
      { kind: "text", key: "buttonLabel", label: "Button text", max: 40 },
    ],
  },
  {
    type: "contact",
    label: "Contact details",
    description: "The organization's email, phone and address from the site settings.",
    fields: [heading, { kind: "longtext", key: "text", label: "Text", max: 600 }],
  },
];

const byType = new Map(SECTIONS.map((definition) => [definition.type, definition]));

export function sectionDefinition(type: string): SectionDefinition | undefined {
  return byType.get(type);
}

export type Section = {
  /** Stays the same while the section is edited or moved. */
  id: string;
  type: string;
  props: Record<string, unknown>;
};
