import { renderMarkdown } from "@/lib/markdown";

/** Formatted text written in Markdown. The HTML is cleaned before use. */
export function Prose({ markdown, className = "" }: { markdown: string; className?: string }) {
  if (!markdown.trim()) return null;
  return (
    <div
      className={`prose ${className}`}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(markdown) }}
    />
  );
}
