/**
 * Fields: the building blocks of every editable thing on the site.
 *
 * A section ("hero", "cards") and a content type ("page", "blog post") are
 * each described as a list of fields. From that one description the app
 * builds the admin form, checks what is saved, and tells a chat assistant
 * what it may send. Adding a field here is all it takes to make it editable
 * everywhere.
 *
 * This file has no database or framework code.
 */
import { z } from "zod";

type Base = {
  key: string;
  label: string;
  help?: string;
  /** Must be filled in before publishing. Drafts may leave it empty. */
  required?: boolean;
};

export type Field =
  | (Base & { kind: "text"; max?: number })
  | (Base & { kind: "longtext"; max?: number })
  | (Base & { kind: "markdown"; max?: number })
  | (Base & { kind: "url" })
  | (Base & { kind: "image" })
  | (Base & { kind: "color" })
  | (Base & { kind: "select"; options: { value: string; label: string }[] })
  | (Base & { kind: "number"; min?: number; max?: number })
  | (Base & { kind: "boolean" })
  | (Base & { kind: "datetime" })
  | (Base & { kind: "categories" })
  | (Base & { kind: "list"; itemLabel: string; fields: Field[]; max?: number });

export type ImageValue = { src: string; alt: string };

const LIMITS = { text: 300, longtext: 2000, markdown: 60_000, list: 40 };

/**
 * Links may point inside the site ("/about", "#top") or to a web, email or
 * phone address. Anything else, such as "javascript:", is refused.
 */
export function isSafeHref(value: string): boolean {
  if (value === "") return true;
  if (/[\u0000-\u001f\s]/.test(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  if (value.startsWith("#")) return true;
  return /^(https?:\/\/|mailto:|tel:)/i.test(value);
}

/** Images come from the site's own library or from an https address. */
export function isSafeImageSrc(value: string): boolean {
  if (value === "") return true;
  if (/[\u0000-\u001f\s]/.test(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  return /^https:\/\//i.test(value);
}

function isDateTime(value: string): boolean {
  return value === "" || !Number.isNaN(Date.parse(value));
}

function fieldSchema(field: Field, strict: boolean): z.ZodType {
  const needed = strict && field.required === true;
  switch (field.kind) {
    case "text":
    case "longtext":
    case "markdown": {
      const max = field.max ?? LIMITS[field.kind];
      const base = z.string().max(max, `${field.label} is too long (at most ${max} characters).`);
      const checked = needed
        ? base.refine((v) => v.trim() !== "", `${field.label} is needed.`)
        : base;
      return checked.default("");
    }
    case "url": {
      const base = z.string().max(2000).refine(isSafeHref, {
        message: `${field.label} must start with /, #, https://, http://, mailto: or tel:.`,
      });
      const checked = needed ? base.refine((v) => v !== "", `${field.label} is needed.`) : base;
      return checked.default("");
    }
    case "image": {
      const src = z.string().max(2000).refine(isSafeImageSrc, {
        message: `${field.label} must come from the image library or an https:// address.`,
      });
      return z
        .object({
          src: needed ? src.refine((v) => v !== "", `${field.label} is needed.`) : src,
          alt: z.string().max(300).default(""),
        })
        .default({ src: "", alt: "" });
    }
    case "color":
      return z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/, `${field.label} must be a color such as #c8254b.`)
        .default("#000000");
    case "select": {
      const values = field.options.map((option) => option.value);
      return z
        .string()
        .refine((v) => values.includes(v), `${field.label} must be one of: ${values.join(", ")}.`)
        .default(values[0] ?? "");
    }
    case "number": {
      let base = z.number();
      if (field.min !== undefined) base = base.min(field.min);
      if (field.max !== undefined) base = base.max(field.max);
      return needed ? base : base.nullable().default(null);
    }
    case "boolean":
      return z.boolean().default(false);
    case "datetime": {
      const base = z.string().max(40).refine(isDateTime, `${field.label} must be a date.`);
      const checked = needed ? base.refine((v) => v !== "", `${field.label} is needed.`) : base;
      return checked.default("");
    }
    case "categories":
      return z.array(z.string().max(100)).max(20).default([]);
    case "list": {
      const max = field.max ?? LIMITS.list;
      return z
        .array(buildSchema(field.fields, strict))
        .max(max, `${field.label} can have at most ${max} items.`)
        .default([]);
    }
  }
}

/**
 * Builds the checker for a list of fields. With `strict`, required fields
 * must be filled in (used when publishing). Without it they may be empty
 * (used when saving a draft). Unknown keys are dropped either way.
 */
export function buildSchema(fields: Field[], strict = false) {
  const shape: Record<string, z.ZodType> = {};
  for (const field of fields) shape[field.key] = fieldSchema(field, strict);
  return z.object(shape);
}

/** The starting value for a new, empty set of fields. */
export function emptyValues(fields: Field[]): Record<string, unknown> {
  return buildSchema(fields).parse({}) as Record<string, unknown>;
}

/** A short, plain description of fields, for chat assistants and docs. */
export function describeFields(fields: Field[], indent = ""): string {
  return fields
    .map((field) => {
      const need = field.required ? ", needed to publish" : "";
      const line = (kind: string) => `${indent}- ${field.key} (${kind}${need}): ${field.label}`;
      switch (field.kind) {
        case "image":
          return line('image: {"src": "...", "alt": "..."}');
        case "color":
          return line('color such as "#c8254b"');
        case "select":
          return line(`one of ${field.options.map((o) => `"${o.value}"`).join(", ")}`);
        case "list":
          return `${line("list of objects")}\n${describeFields(field.fields, `${indent}  `)}`;
        case "categories":
          return line("list of category slugs");
        case "url":
          return line("link: /path, #anchor or https://...");
        case "datetime":
          return line("date and time, ISO 8601");
        default:
          return line(field.kind);
      }
    })
    .join("\n");
}
