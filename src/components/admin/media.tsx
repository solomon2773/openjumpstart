"use client";

/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { type Result, describeMedia, removeMedia } from "@/app/admin/content/actions";
import { Button, Card, cx } from "@/components/ui";
import { ActionButton } from "./action-button";
import { ResultNotice } from "./content-editor";

export type Picked = { id: string; src: string; alt: string; filename: string };

const inputClass =
  "min-h-12 w-full rounded-control border-[1.5px] border-control-line bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted";

/** Sends one file to the library and returns what was stored. */
async function upload(file: File): Promise<{ item?: Picked; error?: string }> {
  const body = new FormData();
  body.set("file", file);
  try {
    const response = await fetch("/api/admin/media", { method: "POST", body });
    const answer = (await response.json()) as { item?: Picked; error?: string };
    return response.ok ? answer : { error: answer.error ?? "The upload failed." };
  } catch {
    return { error: "The upload failed. Check your connection and try again." };
  }
}

/** A button that uploads one or more pictures. */
export function UploadButton({
  label = "Upload pictures",
  multiple = true,
  onDone,
}: {
  label?: string;
  multiple?: boolean;
  onDone?: (items: Picked[]) => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>();
  const id = useId();

  async function send(chosen: FileList | null) {
    // Copied at once: the browser's own list empties when the field is cleared.
    const files = Array.from(chosen ?? []);
    if (files.length === 0) return;
    setBusy(true);
    setResult(undefined);
    const done: Picked[] = [];
    const problems: string[] = [];
    for (const file of files) {
      const answer = await upload(file);
      if (answer.item) done.push(answer.item);
      else problems.push(`${file.name}: ${answer.error}`);
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    setResult(
      problems.length > 0
        ? (() => {
            const message = `${problems.length} of ${files.length} could not be added.`;
            return { ok: false, message, problems: [message, ...problems] };
          })()
        : { ok: true, message: done.length === 1 ? "Added 1 picture." : `Added ${done.length} pictures.` },
    );
    if (done.length > 0) {
      onDone?.(done);
      router.refresh();
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <label
        htmlFor={id}
        className={cx(
          "inline-flex min-h-12 cursor-pointer items-center rounded-control bg-ink px-5 font-semibold text-white hover:brightness-110",
          "focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ink",
          busy && "pointer-events-none opacity-60",
        )}
      >
        {busy ? "Uploading…" : label}
        <input
          ref={input}
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/svg+xml"
          multiple={multiple}
          disabled={busy}
          className="sr-only"
          onChange={(event) => void send(event.target.files)}
        />
      </label>
      <ResultNotice result={result} />
    </div>
  );
}

/** One picture in the library, with its description and a remove button. */
export function MediaCard({
  item,
  canRemove,
}: {
  item: Picked & { width: number | null; height: number | null; bytes: number };
  canRemove: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [alt, setAlt] = useState(item.alt);
  const [result, setResult] = useState<Result>();
  const [pending, startTransition] = useTransition();
  const size = item.bytes > 1024 * 1024 ? `${(item.bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(item.bytes / 1024)} KB`;
  return (
    <Card className="flex flex-col overflow-hidden">
      <img src={item.src} alt="" loading="lazy" className="aspect-[4/3] w-full bg-tint object-contain" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <p className="font-semibold break-words">{item.filename}</p>
          <p className="text-sm text-muted">
            {item.width && item.height ? `${item.width} × ${item.height}, ` : ""}
            {size}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-sm font-semibold">
            Description for people who cannot see it
          </label>
          <input id={id} type="text" value={alt} maxLength={300} onChange={(e) => setAlt(e.target.value)} className={inputClass} />
        </div>
        <div className="mt-auto flex flex-wrap items-start gap-2">
          <Button
            type="button"
            small
            variant="outline"
            disabled={pending || alt === item.alt}
            aria-label={`Save description of ${item.filename}`}
            onClick={() =>
              startTransition(async () => {
                const outcome = await describeMedia(item.id, alt);
                setResult(outcome);
                if (outcome.ok) router.refresh();
              })
            }
          >
            Save description
          </Button>
          {canRemove ? (
            <ActionButton
              action={removeMedia.bind(null, item.id)}
              label="Remove"
              variant="danger"
              confirm="This cannot be undone."
            />
          ) : null}
        </div>
        <ResultNotice result={result} />
      </div>
    </Card>
  );
}

/** A window for choosing a picture from the library, or uploading a new one. */
export function PictureChooser({
  onPick,
  label = "Choose from the library",
  buttonClassName,
}: {
  onPick: (picture: Picked) => void;
  label?: string;
  /** For a button that sits in a toolbar and should look like its neighbors. */
  buttonClassName?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<Picked[] | null>(null);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const searchId = useId();

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/admin/media?search=${encodeURIComponent(search)}`, { signal: controller.signal })
        .then((response) => response.json())
        .then((answer: { items?: Picked[] }) => setItems(answer.items ?? []))
        .catch(() => undefined);
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, search]);

  const close = () => {
    dialog.current?.close();
    setOpen(false);
  };
  const show = () => {
    setOpen(true);
    dialog.current?.showModal();
  };
  const pick = (picture: Picked) => {
    onPick(picture);
    close();
  };

  return (
    <>
      {buttonClassName ? (
        <button type="button" className={buttonClassName} onClick={show}>
          {label}
        </button>
      ) : (
        <Button type="button" small variant="outline" onClick={show}>
          {label}
        </Button>
      )}
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label="Choose a picture"
        className="m-auto w-[min(920px,94vw)] rounded-card border border-line bg-surface p-0 text-ink backdrop:bg-ink/50"
      >
        <div className="flex max-h-[86vh] flex-col gap-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="font-display text-xl font-bold">Choose a picture</h2>
            <Button type="button" small variant="outline" onClick={close}>
              Close
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex min-w-56 flex-1 flex-col gap-1.5">
              <label htmlFor={searchId} className="text-sm font-semibold">
                Search by name or description
              </label>
              <input id={searchId} type="search" value={search} onChange={(e) => setSearch(e.target.value)} className={inputClass} />
            </div>
            <UploadButton label="Upload a new picture" multiple={false} onDone={(done) => pick(done[0])} />
          </div>
          <div className="min-h-40 overflow-y-auto">
            {items === null ? (
              <p className="text-muted">Loading…</p>
            ) : items.length === 0 ? (
              <p className="text-muted">No pictures found. Upload one to get started.</p>
            ) : (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => pick(item)}
                      className="flex w-full flex-col gap-1.5 rounded-control border-[1.5px] border-line p-2 text-left hover:border-ink"
                    >
                      <img src={item.src} alt={item.alt} loading="lazy" className="aspect-square w-full rounded-[6px] bg-tint object-contain" />
                      <span className="truncate text-sm">{item.filename}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
