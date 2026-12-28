"use client";

import { Highlight } from "@tiptap/extension-highlight";
import { Image } from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { type Editor, EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { marked } from "marked";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { cx } from "@/components/ui";
import { PictureChooser } from "./media";

/**
 * The visual editor for formatted text: what you see while typing is what
 * visitors get. It keeps the text as HTML. Text that was saved as Markdown,
 * by a chat assistant or by an earlier version, opens here just the same.
 *
 * The "HTML" button shows the HTML itself for people who want to edit it
 * by hand. Whatever is typed there is cleaned on the server before it is
 * shown to anyone (see src/lib/markdown.ts).
 */

const looksLikeHtml = (source: string) => /^\s*<[a-z][a-z0-9]*(\s[^<>]*)?\/?>/i.test(source);
const toHtml = (source: string) => (looksLikeHtml(source) ? source : (marked.parse(source, { async: false, gfm: true }) as string));
/** One block per line, so the HTML view can be read. */
const readable = (html: string) =>
  html.replace(/(<\/(p|h[2-4]|ul|ol|li|blockquote|pre|table|thead|tbody|tr)>|<hr\s*\/?>)(?!\n)/g, "$1\n").trim();

const COLORS = [
  { name: "Standard", value: "" },
  { name: "Brand color", value: "var(--color-accent)" },
  { name: "Gray", value: "#5b5e6e" },
  { name: "Red", value: "#b3261e" },
  { name: "Orange", value: "#b25e09" },
  { name: "Green", value: "#0b6b3a" },
  { name: "Blue", value: "#1a56b0" },
  { name: "Purple", value: "#6b3fa0" },
];

const tool =
  "inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg border border-transparent px-2 text-sm font-semibold text-ink hover:bg-tint disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-ink aria-pressed:bg-tint";

function Tool({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={tool}
      title={label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled}
      // Keeps the selection in the text while a tool is pressed.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const Divider = () => <span aria-hidden className="mx-1 h-6 w-px bg-line" />;

function Toolbar({ editor, onHtml }: { editor: Editor; onHtml: () => void }) {
  const [linking, setLinking] = useState(false);
  const [href, setHref] = useState("");
  const linkId = useId();
  const styleId = useId();
  const colorId = useId();
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: e.isActive("heading", { level: 2 }) ? "h2" : e.isActive("heading", { level: 3 }) ? "h3" : e.isActive("heading", { level: 4 }) ? "h4" : "p",
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      left: e.isActive({ textAlign: "left" }),
      center: e.isActive({ textAlign: "center" }),
      right: e.isActive({ textAlign: "right" }),
      highlight: e.isActive("highlight"),
      table: e.isActive("table"),
      color: (e.getAttributes("textStyle").color as string | undefined) ?? "",
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();

  const openLink = () => {
    setHref((editor.getAttributes("link").href as string | undefined) ?? "");
    setLinking(true);
  };
  const applyLink = () => {
    const address = href.trim();
    if (!address) run().extendMarkRange("link").unsetLink().run();
    else {
      // Afterwards the cursor sits behind the link, so the next thing typed or inserted does not replace it.
      run()
        .extendMarkRange("link")
        .setLink({ href: address })
        .command(({ tr, commands }) => commands.setTextSelection(tr.selection.to))
        .run();
    }
    setLinking(false);
  };

  return (
    <div className="flex flex-col border-b border-line bg-surface">
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 p-1.5">
        <label htmlFor={styleId} className="sr-only">
          Text style
        </label>
        <select
          id={styleId}
          value={state.block}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "p") run().setParagraph().run();
            else run().setHeading({ level: Number(value[1]) as 2 | 3 | 4 }).run();
          }}
          className="min-h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold"
        >
          <option value="p">Normal text</option>
          <option value="h2">Heading</option>
          <option value="h3">Subheading</option>
          <option value="h4">Small heading</option>
        </select>
        <Divider />
        <Tool label="Bold" active={state.bold} onClick={() => run().toggleBold().run()}>
          <span className="font-extrabold">B</span>
        </Tool>
        <Tool label="Italic" active={state.italic} onClick={() => run().toggleItalic().run()}>
          <span className="italic">I</span>
        </Tool>
        <Tool label="Underline" active={state.underline} onClick={() => run().toggleUnderline().run()}>
          <span className="underline">U</span>
        </Tool>
        <Tool label="Strike through" active={state.strike} onClick={() => run().toggleStrike().run()}>
          <span className="line-through">S</span>
        </Tool>
        <Tool label="Highlight" active={state.highlight} onClick={() => run().toggleHighlight({ color: "#fff3a3" }).run()}>
          <span className="rounded bg-[#fff3a3] px-1">H</span>
        </Tool>
        <label htmlFor={colorId} className="sr-only">
          Text color
        </label>
        <select
          id={colorId}
          value={COLORS.some((color) => color.value === state.color) ? state.color : ""}
          onChange={(event) => {
            if (event.target.value) run().setColor(event.target.value).run();
            else run().unsetColor().run();
          }}
          className="min-h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold"
        >
          {COLORS.map((color) => (
            <option key={color.name} value={color.value}>
              {color.value ? `${color.name} text` : "Text color"}
            </option>
          ))}
        </select>
        <Divider />
        <Tool label="Bulleted list" active={state.bullet} onClick={() => run().toggleBulletList().run()}>
          • List
        </Tool>
        <Tool label="Numbered list" active={state.ordered} onClick={() => run().toggleOrderedList().run()}>
          1. List
        </Tool>
        <Tool label="Quote" active={state.quote} onClick={() => run().toggleBlockquote().run()}>
          Quote
        </Tool>
        <Divider />
        <Tool label="Align left" active={state.left} onClick={() => run().setTextAlign("left").run()}>
          Left
        </Tool>
        <Tool label="Align center" active={state.center} onClick={() => run().setTextAlign("center").run()}>
          Center
        </Tool>
        <Tool label="Align right" active={state.right} onClick={() => run().setTextAlign("right").run()}>
          Right
        </Tool>
        <Divider />
        <Tool label="Link" active={state.link} onClick={openLink}>
          Link
        </Tool>
        <PictureChooser
          label="Picture"
          buttonClassName={tool}
          onPick={(picture) => editor.chain().focus().setImage({ src: picture.src, alt: picture.alt }).run()}
        />
        <Tool label="Table" onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
          Table
        </Tool>
        <Tool label="Dividing line" onClick={() => run().setHorizontalRule().run()}>
          Line
        </Tool>
        <Divider />
        <Tool label="Remove formatting" onClick={() => run().unsetAllMarks().clearNodes().run()}>
          Clear
        </Tool>
        <Tool label="Undo" disabled={!state.undo} onClick={() => run().undo().run()}>
          Undo
        </Tool>
        <Tool label="Redo" disabled={!state.redo} onClick={() => run().redo().run()}>
          Redo
        </Tool>
        <Divider />
        <Tool label="Edit as HTML" onClick={onHtml}>
          HTML
        </Tool>
      </div>
      {state.table ? (
        <div role="toolbar" aria-label="Table" className="flex flex-wrap items-center gap-0.5 border-t border-line-soft p-1.5">
          <span className="px-2 text-sm text-muted">Table:</span>
          <Tool label="Add a row below" onClick={() => run().addRowAfter().run()}>
            + Row
          </Tool>
          <Tool label="Add a column to the right" onClick={() => run().addColumnAfter().run()}>
            + Column
          </Tool>
          <Tool label="Remove this row" onClick={() => run().deleteRow().run()}>
            − Row
          </Tool>
          <Tool label="Remove this column" onClick={() => run().deleteColumn().run()}>
            − Column
          </Tool>
          <Tool label="Remove the table" onClick={() => run().deleteTable().run()}>
            Remove table
          </Tool>
        </div>
      ) : null}
      {linking ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line-soft p-2">
          <label htmlFor={linkId} className="text-sm font-semibold">
            Link address
          </label>
          <input
            id={linkId}
            type="text"
            value={href}
            autoFocus
            placeholder="/about or https://…"
            onChange={(event) => setHref(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                applyLink();
              }
              if (event.key === "Escape") setLinking(false);
            }}
            className="min-h-9 min-w-56 flex-1 rounded-lg border border-control-line bg-surface px-3 text-sm"
          />
          <button type="button" className={cx(tool, "border-ink")} onClick={applyLink}>
            {href.trim() ? "Set link" : "Remove link"}
          </button>
          <button type="button" className={tool} onClick={() => setLinking(false)}>
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function RichText({
  label,
  hint,
  value,
  onChange,
}: {
  label: ReactNode;
  hint?: ReactNode;
  value: string;
  onChange: (next: string) => void;
}) {
  const labelId = useId();
  const sourceId = useId();
  const [html, setHtml] = useState(false);
  const [source, setSource] = useState("");
  // What this editor last handed up, so a change from outside (a restore, a reset) can be told apart.
  const emitted = useRef(value);
  const report = useRef(onChange);
  useEffect(() => {
    report.current = onChange;
  });

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: { openOnClick: false, autolink: true, protocols: ["http", "https", "mailto", "tel"], HTMLAttributes: { target: null, rel: null } },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"], alignments: ["left", "center", "right"] }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      Image.configure({ inline: false }),
      TableKit.configure({ table: { resizable: false } }),
    ],
    content: toHtml(value),
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
        class: "prose min-h-40 max-w-none px-4 py-3 focus:outline-none",
      },
    },
    onUpdate: ({ editor: current }) => {
      const next = current.isEmpty ? "" : current.getHTML();
      emitted.current = next;
      report.current(next);
    },
  });

  useEffect(() => {
    if (!editor || value === emitted.current) return;
    emitted.current = value;
    editor.commands.setContent(toHtml(value), { emitUpdate: false });
  }, [editor, value]);

  const showVisual = () => {
    editor?.commands.setContent(toHtml(value), { emitUpdate: false });
    setHtml(false);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-[15px] font-semibold">
        {label}
      </span>
      <div className="overflow-hidden rounded-control border-[1.5px] border-control-line bg-surface focus-within:border-ink">
        {html ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface p-1.5">
              <label htmlFor={sourceId} className="px-2 text-sm font-semibold">
                HTML of “{label}”
              </label>
              <button type="button" className={cx(tool, "border-ink")} onClick={showVisual}>
                Back to the visual editor
              </button>
            </div>
            <textarea
              id={sourceId}
              value={source}
              rows={14}
              spellCheck={false}
              onChange={(event) => {
                setSource(event.target.value);
                emitted.current = event.target.value;
                onChange(event.target.value);
              }}
              className="block w-full bg-surface px-4 py-3 font-mono text-[14px] leading-relaxed focus:outline-none"
            />
          </>
        ) : editor ? (
          <>
            <Toolbar
              editor={editor}
              onHtml={() => {
                setSource(editor.isEmpty ? "" : readable(editor.getHTML()));
                setHtml(true);
              }}
            />
            <EditorContent editor={editor} />
          </>
        ) : (
          <div className="min-h-52 px-4 py-3 text-muted">Loading the editor…</div>
        )}
      </div>
      {hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  );
}
