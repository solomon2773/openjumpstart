"use client";

import { useActionState } from "react";
import { type Result, addCategory, createContent, editCategory } from "@/app/admin/content/actions";
import { Button, Field, Select } from "@/components/ui";
import { ResultNotice } from "./content-editor";

export function NewContentForm({
  type,
  label,
  languages = [],
  language,
}: {
  type: string;
  label: string;
  /** The site's languages. The choice only shows when there is more than one. */
  languages?: { code: string; name: string }[];
  /** The language chosen to start with. */
  language?: string;
}) {
  const [state, action, pending] = useActionState<Result | undefined, FormData>(createContent, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="type" value={type} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-60 flex-1">
          <Field label={`Title of the new ${label.toLowerCase()}`} name="title" required maxLength={160} />
        </div>
        {languages.length > 1 ? (
          <Select label="Language" name="language" defaultValue={language ?? languages[0].code}>
            {languages.map((option) => (
              <option key={option.code} value={option.code}>
                {option.name}
              </option>
            ))}
          </Select>
        ) : null}
        <Button type="submit" disabled={pending}>
          Create draft
        </Button>
      </div>
      <ResultNotice result={state} />
    </form>
  );
}

export function CategoryForm({
  category,
}: {
  category?: { slug: string; name: string; description: string };
}) {
  const [state, action, pending] = useActionState<Result | undefined, FormData>(
    category ? editCategory : addCategory,
    undefined,
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      {category ? <input type="hidden" name="slug" value={category.slug} /> : null}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <Field label="Name" name="name" required maxLength={80} defaultValue={category?.name} />
        </div>
        <div className="min-w-60 flex-[2]">
          <Field
            label="Description"
            name="description"
            maxLength={300}
            defaultValue={category?.description}
          />
        </div>
        <Button type="submit" variant={category ? "outline" : "primary"} disabled={pending}>
          {category ? "Save" : "Add category"}
        </Button>
      </div>
      <ResultNotice result={state} />
    </form>
  );
}
