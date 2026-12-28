"use client";

/* eslint-disable @next/next/no-img-element */
import { useId } from "react";
import type { Field } from "@/lib/content/fields";
import { emptyValues } from "@/lib/content/fields";
import { Button, cx } from "@/components/ui";
import { PictureChooser } from "./media";
import { RichText } from "./rich-text";

/**
 * Builds a form from a list of fields. Used for page sections, for every
 * kind of content and for site settings, so they all look and work alike.
 */

export type Values = Record<string, unknown>;
export type CategoryOption = { slug: string; name: string };

const inputClass =
  "min-h-12 w-full rounded-control border-[1.5px] border-control-line bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted";
const labelClass = "text-[15px] font-semibold";

function Labelled({
  id,
  field,
  children,
}: {
  id: string;
  field: Field;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {field.label}
        {field.required ? <span className="font-normal text-muted"> (needed to publish)</span> : null}
      </label>
      {children}
      {field.help ? <p className="text-sm text-muted">{field.help}</p> : null}
    </div>
  );
}

function ListEditor({
  field,
  value,
  onChange,
  categories,
}: {
  field: Extract<Field, { kind: "list" }>;
  value: Values[];
  onChange: (next: Values[]) => void;
  categories: CategoryOption[];
}) {
  const move = (from: number, to: number) => {
    const next = [...value];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };
  const full = value.length >= (field.max ?? 40);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className={cx(labelClass, "mb-2")}>{field.label}</legend>
      {value.map((item, index) => {
        const name = `${field.itemLabel} ${index + 1}`;
        return (
          <div key={index} className="flex flex-col gap-4 rounded-control border border-line bg-tint/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{name}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  small
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                  aria-label={`Move ${name} up`}
                >
                  Up
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  small
                  disabled={index === value.length - 1}
                  onClick={() => move(index, index + 1)}
                  aria-label={`Move ${name} down`}
                >
                  Down
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  small
                  onClick={() => onChange(value.filter((_, i) => i !== index))}
                  aria-label={`Remove ${name}`}
                >
                  Remove
                </Button>
              </div>
            </div>
            <FieldsEditor
              fields={field.fields}
              value={item}
              categories={categories}
              onChange={(next) => onChange(value.map((old, i) => (i === index ? next : old)))}
            />
          </div>
        );
      })}
      <div>
        <Button
          type="button"
          variant="outline"
          small
          disabled={full}
          onClick={() => onChange([...value, emptyValues(field.fields)])}
        >
          Add {field.itemLabel.toLowerCase()}
        </Button>
      </div>
    </fieldset>
  );
}

function FieldInput({
  field,
  value,
  onChange,
  categories,
}: {
  field: Field;
  value: unknown;
  onChange: (next: unknown) => void;
  categories: CategoryOption[];
}) {
  const id = useId();
  const str = typeof value === "string" ? value : "";

  switch (field.kind) {
    case "text":
    case "url":
      return (
        <Labelled id={id} field={field}>
          <input
            id={id}
            type="text"
            value={str}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.kind === "url" ? "/about or https://…" : undefined}
            className={inputClass}
          />
        </Labelled>
      );
    case "markdown":
      return (
        <RichText
          label={
            <>
              {field.label}
              {field.required ? <span className="font-normal text-muted"> (needed to publish)</span> : null}
            </>
          }
          hint={field.help}
          value={str}
          onChange={onChange}
        />
      );
    case "longtext":
      return (
        <Labelled id={id} field={field}>
          <textarea
            id={id}
            value={str}
            rows={3}
            onChange={(e) => onChange(e.target.value)}
            className={inputClass}
          />
        </Labelled>
      );
    case "image": {
      const image = (value ?? {}) as { src?: string; alt?: string };
      const altId = `${id}-alt`;
      return (
        <fieldset className="flex flex-col gap-2">
          <legend className={cx(labelClass, "mb-1.5")}>
            {field.label}
            {field.required ? <span className="font-normal text-muted"> (needed to publish)</span> : null}
          </legend>
          <div className="flex flex-wrap items-start gap-3">
            {image.src ? (
              <img
                src={image.src}
                alt=""
                className="size-20 rounded-control border border-line object-cover"
              />
            ) : null}
            <div className="flex min-w-60 flex-1 flex-col gap-2">
              <label htmlFor={id} className="text-sm text-muted">
                Picture address
              </label>
              <input
                id={id}
                type="text"
                value={image.src ?? ""}
                onChange={(e) => onChange({ src: e.target.value, alt: image.alt ?? "" })}
                placeholder="/media/… or https://…"
                className={inputClass}
              />
              <div className="flex flex-wrap gap-2">
                <PictureChooser
                  onPick={(picked) => onChange({ src: picked.src, alt: image.alt || picked.alt })}
                />
                {image.src ? (
                  <Button type="button" small variant="outline" onClick={() => onChange({ src: "", alt: "" })}>
                    Take the picture off
                  </Button>
                ) : null}
              </div>
              <label htmlFor={altId} className="text-sm text-muted">
                Description for people who cannot see it
              </label>
              <input
                id={altId}
                type="text"
                value={image.alt ?? ""}
                onChange={(e) => onChange({ src: image.src ?? "", alt: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
        </fieldset>
      );
    }
    case "color": {
      const color = /^#[0-9a-fA-F]{6}$/.test(str) ? str : "#000000";
      return (
        <Labelled id={id} field={field}>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label={`${field.label}, color picker`}
              value={color}
              onChange={(e) => onChange(e.target.value)}
              className="size-12 shrink-0 cursor-pointer rounded-control border-[1.5px] border-control-line bg-surface p-1"
            />
            <input
              id={id}
              type="text"
              value={str}
              onChange={(e) => onChange(e.target.value.trim())}
              placeholder="#c8254b"
              className={cx(inputClass, "max-w-40 font-mono")}
            />
          </div>
        </Labelled>
      );
    }
    case "select":
      return (
        <Labelled id={id} field={field}>
          <select id={id} value={str} onChange={(e) => onChange(e.target.value)} className={inputClass}>
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Labelled>
      );
    case "number":
      return (
        <Labelled id={id} field={field}>
          <input
            id={id}
            type="number"
            min={field.min}
            max={field.max}
            value={typeof value === "number" ? value : ""}
            onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
            className={cx(inputClass, "max-w-48")}
          />
        </Labelled>
      );
    case "datetime":
      return (
        <Labelled id={id} field={field}>
          <input
            id={id}
            type="datetime-local"
            value={str.slice(0, 16)}
            onChange={(e) => onChange(e.target.value)}
            className={cx(inputClass, "max-w-72")}
          />
        </Labelled>
      );
    case "boolean":
      return (
        <label htmlFor={id} className="flex items-center gap-3 font-medium">
          <input
            id={id}
            type="checkbox"
            checked={value === true}
            onChange={(e) => onChange(e.target.checked)}
            className="size-5"
          />
          {field.label}
        </label>
      );
    case "categories": {
      const chosen = Array.isArray(value) ? (value as string[]) : [];
      return (
        <fieldset className="flex flex-col gap-2">
          <legend className={cx(labelClass, "mb-1.5")}>{field.label}</legend>
          {categories.length === 0 ? (
            <p className="text-sm text-muted">
              There are no categories yet. Create them under Blog categories.
            </p>
          ) : (
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {categories.map((category) => (
                <label key={category.slug} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={chosen.includes(category.slug)}
                    onChange={(e) =>
                      onChange(
                        e.target.checked
                          ? [...chosen, category.slug]
                          : chosen.filter((slug) => slug !== category.slug),
                      )
                    }
                  />
                  {category.name}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      );
    }
    case "list":
      return (
        <ListEditor
          field={field}
          value={Array.isArray(value) ? (value as Values[]) : []}
          onChange={onChange}
          categories={categories}
        />
      );
  }
}

export function FieldsEditor({
  fields,
  value,
  onChange,
  categories = [],
}: {
  fields: Field[];
  value: Values;
  onChange: (next: Values) => void;
  categories?: CategoryOption[];
}) {
  return (
    <div className="flex flex-col gap-5">
      {fields.map((field) => (
        <FieldInput
          key={field.key}
          field={field}
          value={value[field.key]}
          categories={categories}
          onChange={(next) => onChange({ ...value, [field.key]: next })}
        />
      ))}
    </div>
  );
}
