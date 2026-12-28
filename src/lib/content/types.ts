/**
 * The kinds of content a site has, and the fields each one carries.
 *
 * Everything here goes through the same drafts, publishing, version
 * history and rollback, in the admin screen and by chat alike.
 */
import { z } from "zod";
import { type Field, buildSchema, describeFields } from "./fields";
import { DESIGN_FIELDS, SECTIONS, type Section, type SectionDesign, sectionDefinition } from "./sections";

export const CONTENT_TYPES = ["page", "post", "event", "program", "testimonial", "project"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export function isContentType(value: unknown): value is ContentType {
  return typeof value === "string" && (CONTENT_TYPES as readonly string[]).includes(value);
}

export type ContentTypeDefinition = {
  type: ContentType;
  label: string;
  plural: string;
  /** Where its public pages live, or null when it has no page of its own. */
  basePath: string | null;
  /** Built from sections (pages) rather than one body of text. */
  hasSections: boolean;
  fields: Field[];
};

const title = (label = "Title"): Field => ({
  kind: "text",
  key: "title",
  label,
  required: true,
  max: 160,
});
const description: Field = {
  kind: "longtext",
  key: "description",
  label: "Search description",
  help: "One or two sentences shown by search engines and when the page is shared. Aim for 50 to 160 characters.",
  max: 320,
};
const image = (label: string): Field => ({ kind: "image", key: "image", label });
const body: Field = { kind: "markdown", key: "body", label: "Text", required: true };

export const CONTENT_DEFINITIONS: Record<ContentType, ContentTypeDefinition> = {
  page: {
    type: "page",
    label: "Page",
    plural: "Pages",
    basePath: "",
    hasSections: true,
    fields: [
      title(),
      description,
      image("Sharing picture"),
      { kind: "boolean", key: "noindex", label: "Hide this page from search engines" },
    ],
  },
  post: {
    type: "post",
    label: "Blog post",
    plural: "Blog posts",
    basePath: "blog",
    hasSections: false,
    fields: [
      title(),
      description,
      image("Cover picture"),
      { kind: "text", key: "authorName", label: "Author", max: 120 },
      { kind: "datetime", key: "date", label: "Date shown on the post" },
      { kind: "categories", key: "categories", label: "Categories" },
      body,
    ],
  },
  event: {
    type: "event",
    label: "Event",
    plural: "Events",
    basePath: "events",
    hasSections: false,
    fields: [
      title(),
      description,
      image("Picture"),
      { kind: "datetime", key: "startsAt", label: "Starts", required: true },
      { kind: "datetime", key: "endsAt", label: "Ends" },
      { kind: "text", key: "location", label: "Place", max: 200 },
      { kind: "text", key: "signupLabel", label: "Sign-up button text", max: 60 },
      { kind: "url", key: "signupHref", label: "Sign-up link" },
      { kind: "markdown", key: "body", label: "Details" },
    ],
  },
  program: {
    type: "program",
    label: "Program",
    plural: "Programs",
    basePath: "programs",
    hasSections: false,
    fields: [title("Name"), description, image("Picture"), body],
  },
  testimonial: {
    type: "testimonial",
    label: "Testimonial",
    plural: "Testimonials",
    basePath: null,
    hasSections: false,
    fields: [
      title("Person's name"),
      { kind: "text", key: "role", label: "Role or place", max: 120 },
      { kind: "longtext", key: "quote", label: "What they said", required: true, max: 800 },
      image("Photo"),
    ],
  },
  project: {
    type: "project",
    label: "Donation project",
    plural: "Donation projects",
    basePath: "donate",
    hasSections: false,
    fields: [
      title("Name"),
      description,
      image("Picture"),
      { kind: "number", key: "goal", label: "Goal amount", min: 0, max: 1_000_000_000 },
      {
        kind: "number",
        key: "raisedElsewhere",
        label: "Already raised outside this site",
        min: 0,
        max: 1_000_000_000,
      },
      { kind: "markdown", key: "body", label: "Story" },
    ],
  },
};

/** What is stored for one item: its fields, plus sections for pages. */
export type ContentData = Record<string, unknown> & {
  title: string;
  description?: string;
  sections?: Section[];
};

export class ContentError extends Error {
  constructor(
    message: string,
    /** One plain sentence per problem. */
    readonly problems: string[] = [message],
  ) {
    super(message);
  }
}

function problemsOf(error: z.ZodError, prefix = ""): string[] {
  return error.issues.map((issue) => {
    const where = issue.path.length > 0 ? ` (at ${prefix}${issue.path.join(".")})` : "";
    return `${issue.message}${where}`;
  });
}

const sectionEnvelope = z.object({
  id: z.string().min(1).max(64).optional(),
  type: z.string(),
  props: z.record(z.string(), z.unknown()).default({}),
  design: z.record(z.string(), z.unknown()).optional(),
});

/** Checks a section's design choices. Choices left "as designed" are not stored. */
function checkDesign(input: Record<string, unknown> | undefined, where: string, problems: string[]): SectionDesign | undefined {
  if (!input) return undefined;
  const parsed = buildSchema(DESIGN_FIELDS).safeParse(input);
  if (!parsed.success) {
    problems.push(...problemsOf(parsed.error).map((p) => `${where} design: ${p}`));
    return undefined;
  }
  const design = Object.fromEntries(Object.entries(parsed.data as Record<string, string>).filter(([, value]) => value !== ""));
  if (design.anchor) {
    design.anchor = design.anchor.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (!design.anchor) delete design.anchor;
  }
  if (design.background !== "custom") delete design.color;
  else if (!design.color) delete design.background;
  return Object.keys(design).length > 0 ? (design as SectionDesign) : undefined;
}

function checkSections(input: unknown, strict: boolean, newId: () => string): Section[] {
  const list = z.array(sectionEnvelope).max(60).safeParse(input ?? []);
  if (!list.success) {
    throw new ContentError("The sections are not in the right shape.", problemsOf(list.error));
  }
  const problems: string[] = [];
  const seen = new Set<string>();
  const sections = list.data.map((raw, index) => {
    const definition = sectionDefinition(raw.type);
    if (!definition) {
      problems.push(
        `Section ${index + 1} has an unknown type "${raw.type}". Known types: ${SECTIONS.map((s) => s.type).join(", ")}.`,
      );
      return { id: "", type: raw.type, props: {} };
    }
    const parsed = buildSchema(definition.fields, strict).safeParse(raw.props);
    if (!parsed.success) {
      problems.push(
        ...problemsOf(parsed.error).map((p) => `Section ${index + 1} (${definition.label}): ${p}`),
      );
      return { id: "", type: raw.type, props: {} };
    }
    let id = raw.id && !seen.has(raw.id) ? raw.id : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    const design = checkDesign(raw.design, `Section ${index + 1} (${definition.label})`, problems);
    return { id, type: raw.type, props: parsed.data as Record<string, unknown>, ...(design ? { design } : {}) };
  });
  if (problems.length > 0) throw new ContentError(problems[0], problems);
  return sections;
}

/**
 * Checks and tidies content before it is saved. `strict` also insists on
 * the fields that are needed to publish. Throws a ContentError that lists
 * every problem in plain words.
 */
export function checkContent(
  type: ContentType,
  input: unknown,
  options: { strict?: boolean; newId?: () => string } = {},
): ContentData {
  const definition = CONTENT_DEFINITIONS[type];
  const strict = options.strict ?? false;
  const newId = options.newId ?? (() => Math.random().toString(36).slice(2, 10));
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ContentError("The content must be an object of fields.");
  }
  const parsed = buildSchema(definition.fields, strict).safeParse(input);
  if (!parsed.success) {
    const problems = problemsOf(parsed.error);
    throw new ContentError(problems[0], problems);
  }
  const data = parsed.data as ContentData;
  if (definition.hasSections) {
    data.sections = checkSections((input as { sections?: unknown }).sections, strict, newId);
  }
  return data;
}

/** A plain-words guide to one content type, for chat assistants. */
export function describeContentType(type: ContentType): string {
  const definition = CONTENT_DEFINITIONS[type];
  const lines = [`${definition.label} fields:`, describeFields(definition.fields)];
  if (definition.hasSections) {
    lines.push(
      '- sections (list): each is {"type": "...", "props": {...}, "design": {...}}. "design" is optional. Call the section types tool for the list.',
    );
  }
  return lines.join("\n");
}

export function describeSections(): string {
  const sections = SECTIONS.map(
    (section) =>
      `## ${section.type}: ${section.label}\n${section.description}\nprops:\n${describeFields(section.fields)}`,
  ).join("\n\n");
  return `${sections}\n\n## design (optional, on any section)\nSits beside "props". Leave a choice out to keep the section as designed.\n${describeFields(DESIGN_FIELDS)}\n\nText fields marked markdown also accept HTML from the visual editor: p, h2 to h4, strong, em, u, s, mark, lists, links, img, tables, text-align and color styles. Anything else is removed when shown.`;
}
