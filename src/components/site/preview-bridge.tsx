"use client";

import { useEffect } from "react";

/**
 * Connects a preview shown inside the design view with the editor around
 * it. A click on a section tells the editor which section to open, and the
 * editor can ask the preview to show a section. Links do not navigate, so
 * the person stays on the page they are designing.
 *
 * Messages only ever go to, and are only accepted from, this same site.
 */
export function PreviewBridge() {
  useEffect(() => {
    if (window.parent === window) return;
    const origin = window.location.origin;

    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target?.closest("a, button, input, select, textarea, summary, label")) event.preventDefault();
      const section = target?.closest("[data-section]");
      if (section) {
        window.parent.postMessage({ type: "ojs-section-picked", id: section.getAttribute("data-section") }, origin);
      }
    };
    const onSubmit = (event: Event) => event.preventDefault();
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== window.parent) return;
      const data = event.data as { type?: string; id?: string } | null;
      if (data?.type !== "ojs-show-section" || typeof data.id !== "string") return;
      for (const shown of document.querySelectorAll("[data-shown]")) shown.removeAttribute("data-shown");
      const section = document.querySelector(`[data-section="${CSS.escape(data.id)}"]`);
      if (!section) return;
      section.setAttribute("data-shown", "");
      section.scrollIntoView({ block: "nearest", behavior: "auto" });
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: "ojs-preview-ready" }, origin);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("message", onMessage);
    };
  }, []);
  return null;
}
