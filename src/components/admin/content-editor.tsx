"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  type Result,
  changeAddress,
  duplicate,
  moveToTrash,
  saveAndPublish,
  saveDraft,
  schedule,
  unpublish,
} from "@/app/admin/content/actions";
import { Badge, Button, Card, Notice, buttonClass } from "@/components/ui";
import { emptyValues } from "@/lib/content/fields";
import { SECTIONS, type Section, sectionDefinition } from "@/lib/content/sections";
import { CONTENT_DEFINITIONS, type ContentData, type ContentType } from "@/lib/content/types";
import { type CategoryOption, FieldsEditor, type Values } from "./fields-editor";

export type EditorItem = {
  id: string;
  type: ContentType;
  slug: string;
  draft: ContentData;
  live: boolean;
  changed: boolean;
  publishAt: string | null;
  publicPath: string | null;
  /** Changes whenever the saved item changes. */
  stamp: string;
};

export function ResultNotice({ result }: { result: Result | undefined }) {
  if (!result) return null;
  return (
    <Notice tone={result.ok ? "good" : "bad"}>
      {result.message}
      {!result.ok && result.problems && result.problems.length > 1 ? (
        <span className="mt-2 block font-normal">
          {result.problems.slice(1, 8).map((problem) => (
            <span key={problem} className="block">
              {problem}
            </span>
          ))}
        </span>
      ) : null}
    </Notice>
  );
}

function newId() {
  return Math.random().toString(36).slice(2, 10);
}

function SectionsEditor({
  sections,
  onChange,
  categories,
}: {
  sections: Section[];
  onChange: (next: Section[]) => void;
  categories: CategoryOption[];
}) {
  const [adding, setAdding] = useState(SECTIONS[0].type);
  const [open, setOpen] = useState<string | null>(null);
  const move = (from: number, to: number) => {
    const next = [...sections];
    const [section] = next.splice(from, 1);
    next.splice(to, 0, section);
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-display text-xl font-bold">Sections</h2>
      {sections.length === 0 ? (
        <p className="text-muted">This page has no sections yet. Add the first one below.</p>
      ) : null}
      {sections.map((section, index) => {
        const definition = sectionDefinition(section.type);
        const name = `${definition?.label ?? section.type} section ${index + 1}`;
        const summary =
          typeof section.props.heading === "string" && section.props.heading
            ? section.props.heading
            : "";
        const isOpen = open === section.id;
        return (
          <Card key={section.id} className="flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <button
                type="button"
                className="flex min-w-0 flex-1 cursor-pointer items-baseline gap-3 text-left"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : section.id)}
              >
                <span className="font-semibold">
                  {index + 1}. {definition?.label ?? section.type}
                </span>
                <span className="truncate text-muted">{summary}</span>
              </button>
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
                  disabled={index === sections.length - 1}
                  onClick={() => move(index, index + 1)}
                  aria-label={`Move ${name} down`}
                >
                  Down
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  small
                  onClick={() => onChange(sections.filter((s) => s.id !== section.id))}
                  aria-label={`Remove ${name}`}
                >
                  Remove
                </Button>
              </div>
            </div>
            {isOpen && definition ? (
              <div className="border-t border-line-soft p-5">
                <p className="mb-5 text-sm text-muted">{definition.description}</p>
                <FieldsEditor
                  fields={definition.fields}
                  value={section.props as Values}
                  categories={categories}
                  onChange={(props) =>
                    onChange(sections.map((s) => (s.id === section.id ? { ...s, props } : s)))
                  }
                />
              </div>
            ) : null}
          </Card>
        );
      })}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="add-section" className="text-[15px] font-semibold">
            Add a section
          </label>
          <select
            id="add-section"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            className="min-h-12 rounded-control border-[1.5px] border-control-line bg-surface px-3 text-base"
          >
            {SECTIONS.map((definition) => (
              <option key={definition.type} value={definition.type}>
                {definition.label}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const definition = sectionDefinition(adding);
            if (!definition) return;
            const section = { id: newId(), type: adding, props: emptyValues(definition.fields) };
            onChange([...sections, section]);
            setOpen(section.id);
          }}
        >
          Add section
        </Button>
      </div>
    </div>
  );
}

export function ContentEditor({
  item,
  categories,
  can,
}: {
  item: EditorItem;
  categories: CategoryOption[];
  can: { edit: boolean; publish: boolean; trash: boolean };
}) {
  const definition = CONTENT_DEFINITIONS[item.type];
  const router = useRouter();
  const [data, setData] = useState<ContentData>(item.draft);
  const [dirty, setDirty] = useState(false);
  const [slug, setSlug] = useState(item.slug);
  const [when, setWhen] = useState("");
  const [result, setResult] = useState<Result>();
  const [pending, startTransition] = useTransition();

  // When the saved item changed elsewhere (a rollback, or this form's own
  // save), show what is saved, unless there is unsaved typing to keep.
  const [stamp, setStamp] = useState(item.stamp);
  if (item.stamp !== stamp && !pending) {
    setStamp(item.stamp);
    if (!dirty) {
      setData(item.draft);
      setSlug(item.slug);
    }
  }

  const run = (work: () => Promise<Result>, after?: () => void) =>
    startTransition(async () => {
      const outcome = await work();
      setResult(outcome);
      if (outcome.ok) {
        after?.();
        router.refresh();
      }
    });
  const change = (next: ContentData) => {
    setData(next);
    setDirty(true);
  };

  const status = item.publishAt
    ? { tone: "warn" as const, label: "Scheduled" }
    : !item.live
      ? { tone: "neutral" as const, label: "Draft" }
      : item.changed || dirty
        ? { tone: "warn" as const, label: "Published, with unpublished changes" }
        : { tone: "good" as const, label: "Published" };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={status.tone}>{status.label}</Badge>
        {dirty ? <span className="text-sm text-muted">You have unsaved changes.</span> : null}
        {item.live && item.publicPath ? (
          <a href={item.publicPath} className="text-sm font-medium underline">
            See the live page
          </a>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-3">
        {can.edit ? (
          <Button
            type="button"
            variant="dark"
            disabled={pending}
            onClick={() => run(() => saveDraft(item.id, data), () => setDirty(false))}
          >
            Save draft
          </Button>
        ) : null}
        {can.publish ? (
          <Button
            type="button"
            disabled={pending}
            onClick={() => run(() => saveAndPublish(item.id, data), () => setDirty(false))}
          >
            Publish
          </Button>
        ) : null}
        <a href={`/preview/${item.id}`} target="_blank" className={buttonClass("outline")}>
          Preview the saved draft
        </a>
        <Link href={`/admin/content/${item.type}/${item.id}/history`} className={buttonClass("outline")}>
          History
        </Link>
      </div>
      <ResultNotice result={result} />
      {!can.edit ? (
        <Notice tone="bad">You can look at this draft, but only its author or an editor can change it.</Notice>
      ) : null}

      <Card className="p-6">
        <FieldsEditor
          fields={definition.fields}
          value={data as Values}
          categories={categories}
          onChange={(next) => change({ ...data, ...next } as ContentData)}
        />
      </Card>

      {definition.hasSections ? (
        <SectionsEditor
          sections={data.sections ?? []}
          categories={categories}
          onChange={(sections) => change({ ...data, sections })}
        />
      ) : null}

      {definition.basePath !== null ? (
        <Card className="flex flex-col gap-3 p-6">
          <h2 className="font-display text-xl font-bold">Address</h2>
          <p className="text-sm text-muted">
            {item.type === "page"
              ? "Leave empty for the home page. Use a slash to place a page under another, for example about/team."
              : `This ${definition.label.toLowerCase()} lives at /${definition.basePath}/…`}{" "}
            If a live address changes, the old one sends visitors to the new one.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex min-w-60 flex-1 flex-col gap-1.5">
              <label htmlFor="address" className="text-[15px] font-semibold">
                Address
              </label>
              <input
                id="address"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="min-h-12 rounded-control border-[1.5px] border-control-line bg-surface px-3.5 text-base"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={pending || !can.edit}
              onClick={() => run(() => changeAddress(item.id, slug))}
            >
              Change address
            </Button>
          </div>
        </Card>
      ) : null}

      {can.publish ? (
        <Card className="flex flex-col gap-3 p-6">
          <h2 className="font-display text-xl font-bold">Publish later</h2>
          {item.publishAt ? (
            <p>
              The saved draft will publish on{" "}
              <strong>{new Date(item.publishAt).toLocaleString()}</strong>.
            </p>
          ) : (
            <p className="text-sm text-muted">
              Choose a time and the saved draft is published then, without anyone signing in.
            </p>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="publish-at" className="text-[15px] font-semibold">
                Date and time
              </label>
              <input
                id="publish-at"
                type="datetime-local"
                value={when}
                onChange={(e) => setWhen(e.target.value)}
                className="min-h-12 rounded-control border-[1.5px] border-control-line bg-surface px-3.5 text-base"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={pending || !when || dirty}
              onClick={() => run(() => schedule(item.id, new Date(when).toISOString()))}
            >
              Schedule
            </Button>
            {item.publishAt ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => run(() => schedule(item.id, null))}
              >
                Cancel the schedule
              </Button>
            ) : null}
          </div>
          {dirty ? <p className="text-sm text-muted">Save the draft before scheduling.</p> : null}
        </Card>
      ) : null}

      <div className="flex flex-wrap gap-3 border-t border-line pt-6">
        <Button type="button" variant="outline" small disabled={pending} onClick={() => run(() => duplicate(item.id))}>
          Make a copy
        </Button>
        {can.publish && item.live ? (
          <Button type="button" variant="outline" small disabled={pending} onClick={() => run(() => unpublish(item.id))}>
            Take off the live site
          </Button>
        ) : null}
        {can.trash ? (
          <Button type="button" variant="danger" small disabled={pending} onClick={() => run(() => moveToTrash(item.id))}>
            Move to the trash
          </Button>
        ) : null}
      </div>
    </div>
  );
}
