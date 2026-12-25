import type { ContentData, ContentType } from "./types";

/**
 * A quick check of what search engines and AI assistants need from a page.
 * Shown in the admin lists, and available to chat assistants.
 */
export type SearchCheck = { ready: boolean; label: string; problems: string[] };

export function searchCheck(type: ContentType, data: ContentData): SearchCheck {
  if (type === "testimonial") return { ready: true, label: "Not a page", problems: [] };
  const problems: string[] = [];
  const title = (data.title ?? "").trim();
  const description = (data.description ?? "").trim();

  if (!title) problems.push("Needs a title.");
  else if (title.length > 70) problems.push("The title is long. Search results cut it at about 60 characters.");

  if (!description) problems.push("Needs a search description.");
  else if (description.length < 50) problems.push("The search description is short. Aim for 50 to 160 characters.");
  else if (description.length > 170) problems.push("The search description is long. Aim for 50 to 160 characters.");

  if (data.noindex === true) problems.push("Hidden from search engines.");

  const label =
    problems.length === 0
      ? "Ready"
      : !description
        ? "Needs description"
        : !title
          ? "Needs title"
          : data.noindex === true && problems.length === 1
            ? "Hidden"
            : "Could be better";
  return { ready: problems.length === 0, label, problems };
}
