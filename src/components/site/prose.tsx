import { renderMarkdown } from "@/lib/markdown";
import { local } from "@/lib/site/locale";

/**
 * Formatted text, written in the visual editor or as Markdown. The HTML is
 * cleaned before use, and links to pages of this site stay in the language
 * of the page.
 */
export function Prose({ markdown, className = "" }: { markdown: string; className?: string }) {
  if (!markdown.trim()) return null;
  return (
    <div
      className={`prose ${className}`}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(markdown, { link: local }) }}
    />
  );
}
