"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import {
  type Result,
  changeAddress,
  duplicate,
  moveToTrash,
  previewUnsaved,
  saveAndPublish,
  saveDraft,
  schedule,
  unpublish,
} from "@/app/admin/content/actions";
import { Badge, Button, Card, Notice, buttonClass } from "@/components/ui";
import { emptyValues } from "@/lib/content/fields";
import { DESIGN_FIELDS, SECTIONS, type Section, type SectionDesign, sectionDefinition } from "@/lib/content/sections";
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

/** The background a section gets when "Own color" is first chosen. */
const FIRST_OWN_COLOR = "#f3f4fc";

function SectionsEditor({
  sections,
  onChange,
  categories,
  open,
  setOpen,
}: {
  sections: Section[];
  onChange: (next: Section[]) => void;
  categories: CategoryOption[];
  /** The section whose form is open, if any. */
  open: string | null;
  setOpen: (id: string | null) => void;
}) {
  const [adding, setAdding] = useState(SECTIONS[0].type);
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
          <Card key={section.id} id={`section-${section.id}`} className="flex scroll-mt-4 flex-col">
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
                  variant="outline"
                  small
                  onClick={() => {
                    const copy = { ...structuredClone(section), id: newId() };
                    const next = [...sections];
                    next.splice(index + 1, 0, copy);
                    onChange(next);
                    setOpen(copy.id);
                  }}
                  aria-label={`Duplicate ${name}`}
                >
                  Duplicate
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
                <fieldset className="mt-7 border-t border-line-soft pt-5">
                  <legend className="float-left mb-1 w-full font-display text-lg font-bold">Design of this section</legend>
                  <p className="clear-both mb-5 text-sm text-muted">
                    How this one section looks. “As designed” keeps the look this kind of section normally has.
                  </p>
                  <FieldsEditor
                    fields={DESIGN_FIELDS.filter(
                      (field) => field.key !== "color" || section.design?.background === "custom",
                    )}
                    value={{ background: "", align: "", width: "", space: "", anchor: "", ...section.design } as Values}
                    categories={categories}
                    onChange={(next) => {
                      const design = { ...next } as SectionDesign;
                      if (design.background === "custom" && !design.color) design.color = FIRST_OWN_COLOR;
                      onChange(sections.map((s) => (s.id === section.id ? { ...s, design } : s)));
                    }}
                  />
                </fieldset>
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

const SCREENS = [
  { key: "phone", label: "Phone", width: "390px" },
  { key: "tablet", label: "Tablet", width: "820px" },
  { key: "computer", label: "Computer", width: "100%" },
] as const;

/**
 * The page beside its forms. The preview on the right shows what is in the
 * forms, saved or not, a moment after each change. A click on a section in
 * the preview opens that section's form.
 */
function DesignView({
  itemId,
  data,
  open,
  setOpen,
  onClose,
  bar,
  notice,
  children,
}: {
  itemId: string;
  data: ContentData;
  open: string | null;
  setOpen: (id: string | null) => void;
  onClose: () => void;
  bar: ReactNode;
  notice: ReactNode;
  children: ReactNode;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [screen, setScreen] = useState<(typeof SCREENS)[number]["key"]>("computer");
  const [loaded, setLoaded] = useState(false);
  const [problem, setProblem] = useState<Result>();
  // The section the preview should show, read by handlers that outlive a render.
  const shown = useRef(open);
  useEffect(() => {
    shown.current = open;
    if (open) frame.current?.contentWindow?.postMessage({ type: "ojs-show-section", id: open }, window.location.origin);
  }, [open]);

  // A moment after each change, hand the form's content to the preview.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const outcome = await previewUnsaved(itemId, data);
      if (!current) return;
      setProblem(outcome.ok ? undefined : outcome);
      if (!outcome.ok) return;
      setLoaded((already) => {
        if (already) frame.current?.contentWindow?.location.reload();
        return true;
      });
    }, 600);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [itemId, data]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      const message = event.data as { type?: string; id?: string } | null;
      if (message?.type === "ojs-preview-ready" && shown.current) {
        frame.current?.contentWindow?.postMessage({ type: "ojs-show-section", id: shown.current }, window.location.origin);
      }
      if (message?.type === "ojs-section-picked" && typeof message.id === "string") {
        const id = message.id;
        setOpen(id);
        requestAnimationFrame(() => document.getElementById(`section-${id}`)?.scrollIntoView({ block: "start" }));
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, setOpen]);

  // Once, on opening: the page behind stops scrolling and the view takes the focus.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  return (
    <div
      ref={panel}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Design view"
      className="fixed inset-0 z-50 flex flex-col bg-tint outline-none"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-3">
        <h2 className="mr-auto font-display text-lg font-bold">Design view: {data.title}</h2>
        <div role="group" aria-label="Screen size of the preview" className="flex gap-1">
          {SCREENS.map((option) => (
            <Button
              key={option.key}
              type="button"
              small
              variant={screen === option.key ? "dark" : "outline"}
              aria-pressed={screen === option.key}
              onClick={() => setScreen(option.key)}
            >
              {option.label}
            </Button>
          ))}
        </div>
        {bar}
        <Button type="button" variant="outline" small onClick={onClose}>
          Close the design view
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex max-h-[50vh] w-full shrink-0 flex-col gap-4 overflow-y-auto border-b border-line bg-surface p-4 lg:max-h-none lg:w-[480px] lg:border-r lg:border-b-0">
          {notice}
          {problem && !problem.ok ? (
            <Notice tone="bad">
              The preview shows the page from before this problem. {problem.problems?.[0] ?? problem.message}
            </Notice>
          ) : null}
          <p className="text-sm text-muted">
            The preview shows what is in these forms, saved or not. Select a section in the preview to open its form.
          </p>
          {children}
        </div>
        <div className="flex min-h-0 flex-1 justify-center overflow-auto p-4">
          {loaded ? (
            <iframe
              ref={frame}
              title="Preview of this page"
              src={`/preview/${itemId}?unsaved=1&frame=1`}
              style={{ width: SCREENS.find((option) => option.key === screen)?.width }}
              className="h-full max-w-full rounded-control border border-line bg-white shadow-sm"
            />
          ) : (
            <p className="self-center text-muted">Loading the preview…</p>
          )}
        </div>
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
  const [open, setOpen] = useState<string | null>(null);
  const [designing, setDesigning] = useState(false);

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
        {definition.hasSections && can.edit ? (
          <Button type="button" variant="outline" onClick={() => setDesigning(true)}>
            Design view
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

      {definition.hasSections && !designing ? (
        <SectionsEditor
          sections={data.sections ?? []}
          categories={categories}
          onChange={(sections) => change({ ...data, sections })}
          open={open}
          setOpen={setOpen}
        />
      ) : null}
      {definition.hasSections && designing ? (
        <DesignView
          itemId={item.id}
          data={data}
          open={open}
          setOpen={setOpen}
          onClose={() => setDesigning(false)}
          bar={
            <>
              {dirty ? <span className="text-sm text-muted">Unsaved changes</span> : null}
              <Button
                type="button"
                variant="dark"
                small
                disabled={pending}
                onClick={() => run(() => saveDraft(item.id, data), () => setDirty(false))}
              >
                Save draft
              </Button>
              {can.publish ? (
                <Button
                  type="button"
                  small
                  disabled={pending}
                  onClick={() => run(() => saveAndPublish(item.id, data), () => setDirty(false))}
                >
                  Publish
                </Button>
              ) : null}
            </>
          }
          notice={<ResultNotice result={result} />}
        >
          <SectionsEditor
            sections={data.sections ?? []}
            categories={categories}
            onChange={(sections) => change({ ...data, sections })}
            open={open}
            setOpen={setOpen}
          />
        </DesignView>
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
