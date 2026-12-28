"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { generateText } from "ai";
import { NotAllowedError, requireCan } from "@/lib/actor";
import { getAssistantModel } from "@/lib/assistant/model";
import { requireActor } from "@/lib/auth/session";
import { createCategory, deleteCategory, updateCategory } from "@/lib/content/categories";
import {
  changeSlug,
  createItem,
  deleteForever,
  duplicateItem,
  publishItem,
  refreshPublicSite,
  restoreItem,
  rollbackItem,
  schedulePublish,
  stashPreview,
  translateItem,
  trashItem,
  unpublishItem,
  updateDraft,
} from "@/lib/content/service";
import { CONTENT_DEFINITIONS, ContentError, isContentType } from "@/lib/content/types";
import { removeSubscriber } from "@/lib/audience/service";
import { discardImport, publishImport, startImport, verifyImport } from "@/lib/import/service";
import { describePicture, removePicture } from "@/lib/media/service";
import { addSampleSite } from "@/lib/sample";
import { clearSecret, isSecretName, saveSecret } from "@/lib/secrets";
import { isSettingsKey } from "@/lib/settings/definitions";
import { rollbackSettings, saveSettings } from "@/lib/settings/service";

export type Result =
  | { ok: true; message: string }
  | { ok: false; message: string; problems?: string[] };

/** Turns expected problems into a message, and lets real bugs surface. */
async function attempt(work: () => Promise<string>): Promise<Result> {
  try {
    const message = await work();
    revalidatePath("/admin", "layout");
    return { ok: true, message };
  } catch (error) {
    if (error instanceof ContentError) {
      return { ok: false, message: error.message, problems: error.problems };
    }
    if (error instanceof NotAllowedError) return { ok: false, message: error.message };
    throw error;
  }
}

export async function createContent(_previous: Result | undefined, formData: FormData) {
  const type = formData.get("type");
  const title = String(formData.get("title") ?? "").trim();
  if (!isContentType(type)) return { ok: false, message: "Unknown kind of content." } as Result;
  let id = "";
  const result = await attempt(async () => {
    const actor = await requireActor();
    const language = String(formData.get("language") ?? "").trim();
    const item = await createItem(actor, { type, data: { title }, locale: language || undefined });
    id = item.id;
    return "Created.";
  });
  if (result.ok) redirect(`/admin/content/${type}/${id}`);
  return result;
}

export async function saveDraft(id: string, data: unknown): Promise<Result> {
  return attempt(async () => {
    await updateDraft(await requireActor(), id, { data });
    return "Draft saved.";
  });
}

/**
 * Stores what is in the form, unsaved, for the design view's preview. It
 * does not touch the draft, so it does not refresh the admin screens.
 */
export async function previewUnsaved(id: string, data: unknown): Promise<Result> {
  try {
    await stashPreview(await requireActor(), id, { data });
    return { ok: true, message: "" };
  } catch (error) {
    if (error instanceof ContentError) return { ok: false, message: error.message, problems: error.problems };
    if (error instanceof NotAllowedError) return { ok: false, message: error.message };
    throw error;
  }
}

export async function saveAndPublish(id: string, data: unknown): Promise<Result> {
  return attempt(async () => {
    const actor = await requireActor();
    await updateDraft(actor, id, { data });
    const { versionNumber } = await publishItem(actor, id);
    return `Published. This is version ${versionNumber}.`;
  });
}

export async function unpublish(id: string): Promise<Result> {
  return attempt(async () => {
    await unpublishItem(await requireActor(), id);
    return "Taken off the live site. The draft is kept.";
  });
}

export async function changeAddress(id: string, slug: string): Promise<Result> {
  return attempt(async () => {
    const item = await changeSlug(await requireActor(), id, slug);
    return `The address is now /${item.slug}.`;
  });
}

export async function schedule(id: string, iso: string | null): Promise<Result> {
  return attempt(async () => {
    const when = iso ? new Date(iso) : null;
    if (when && Number.isNaN(when.getTime())) throw new ContentError("Choose a date and time.");
    await schedulePublish(await requireActor(), id, when);
    return when ? "Scheduled." : "The schedule is cancelled.";
  });
}

export async function rollback(id: string, versionNumber: number): Promise<Result> {
  return attempt(async () => {
    const result = await rollbackItem(await requireActor(), id, versionNumber);
    return `Version ${versionNumber} is live again, saved as version ${result.versionNumber}.`;
  });
}

export async function moveToTrash(id: string): Promise<Result> {
  let type = "page";
  const result = await attempt(async () => {
    const item = await trashItem(await requireActor(), id);
    type = item.type;
    return "Moved to the trash.";
  });
  if (result.ok) redirect(`/admin/content/${type}`);
  return result;
}

export async function restoreFromTrash(id: string): Promise<Result> {
  return attempt(async () => {
    await restoreItem(await requireActor(), id);
    return "Taken out of the trash. It is a draft.";
  });
}

export async function removeForever(id: string): Promise<Result> {
  return attempt(async () => {
    await deleteForever(await requireActor(), id);
    return "Deleted for good.";
  });
}

export async function duplicate(id: string): Promise<Result> {
  let target = "";
  const result = await attempt(async () => {
    const copy = await duplicateItem(await requireActor(), id);
    target = `/admin/content/${copy.type}/${copy.id}`;
    return `Copied as a new ${CONTENT_DEFINITIONS[copy.type].label.toLowerCase()} draft.`;
  });
  if (result.ok) redirect(target);
  return result;
}

/** Starts a translation of an item and opens it. */
export async function translate(id: string, language: string): Promise<Result> {
  let next = "";
  const result = await attempt(async () => {
    const item = await translateItem(await requireActor(), id, language);
    next = `/admin/content/${item.type}/${item.id}`;
    return "Translation started.";
  });
  if (result.ok) redirect(next);
  return result;
}

export async function saveSiteSettings(key: string, value: unknown, language?: string): Promise<Result> {
  return attempt(async () => {
    if (!isSettingsKey(key)) throw new ContentError("Unknown setting.");
    await saveSettings(await requireActor(), key, value, language || undefined);
    return "Saved. The change is live.";
  });
}

export async function rollbackSiteSettings(key: string, versionNumber: number, language?: string): Promise<Result> {
  return attempt(async () => {
    if (!isSettingsKey(key)) throw new ContentError("Unknown setting.");
    await rollbackSettings(await requireActor(), key, versionNumber, language || undefined);
    return `Version ${versionNumber} is in use again.`;
  });
}

export async function addCategory(_previous: Result | undefined, formData: FormData) {
  return attempt(async () => {
    const category = await createCategory(await requireActor(), {
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
    });
    return `Created "${category.name}".`;
  });
}

export async function editCategory(_previous: Result | undefined, formData: FormData) {
  return attempt(async () => {
    const category = await updateCategory(await requireActor(), String(formData.get("slug") ?? ""), {
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
    });
    return `Saved "${category.name}".`;
  });
}

export async function removeCategory(slug: string): Promise<Result> {
  return attempt(async () => {
    await deleteCategory(await requireActor(), slug);
    return "Category deleted. Its posts are kept.";
  });
}

export async function describeMedia(id: string, alt: string): Promise<Result> {
  return attempt(async () => {
    await describePicture(await requireActor(), id, alt);
    return "Saved.";
  });
}

export async function removeMedia(id: string): Promise<Result> {
  return attempt(async () => {
    await removePicture(await requireActor(), id);
    return "Removed.";
  });
}

export async function removeFromMailingList(id: string): Promise<Result> {
  return attempt(async () => {
    await removeSubscriber(await requireActor(), id);
    return "Removed.";
  });
}

/** Saves a key for an outside service. It is stored encrypted and never shown again. */
export async function saveKey(name: string, _previous: Result | undefined, formData: FormData): Promise<Result> {
  return attempt(async () => {
    if (!isSecretName(name)) throw new ContentError("Unknown key.");
    await saveSecret(await requireActor(), name, String(formData.get("value") ?? ""));
    refreshPublicSite();
    return "Saved. The key is stored encrypted and will not be shown again.";
  });
}

export async function removeKey(name: string): Promise<Result> {
  return attempt(async () => {
    if (!isSecretName(name)) throw new ContentError("Unknown key.");
    await clearSecret(await requireActor(), name);
    refreshPublicSite();
    return "Removed.";
  });
}

/** Sends one tiny message to the chosen AI service, to check the settings and key. */
export async function testAssistant(): Promise<Result> {
  return attempt(async () => {
    const actor = await requireActor();
    await requireCan(actor, "settings.manage");
    const assistant = await getAssistantModel();
    if (!assistant.ready) throw new ContentError(assistant.problem);
    try {
      const { text } = await generateText({
        model: assistant.model,
        prompt: "Reply with the single word: ready",
        maxOutputTokens: 200,
        abortSignal: AbortSignal.timeout(30_000),
      });
      return `It works. ${assistant.label} answered: "${text.trim().slice(0, 80)}"`;
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 200) : "unknown error";
      throw new ContentError(`The service did not answer as expected. It said: ${reason}`);
    }
  });
}

/** Starts copying a website from its address, then opens the page that shows how it is going. */
export async function beginSiteCopy(_previous: Result | undefined, formData: FormData): Promise<Result> {
  let id = "";
  const result = await attempt(async () => {
    const copy = await startImport(await requireActor(), {
      url: String(formData.get("url") ?? ""),
      ownsIt: formData.get("ownsIt") === "on",
      pageLimit: Number(formData.get("pageLimit") ?? 0),
    });
    id = copy.id;
    return "Started.";
  });
  if (result.ok && id) redirect(`/admin/import/${id}`);
  return result;
}

export async function proveSiteCopy(id: string): Promise<Result> {
  return attempt(async () => {
    await verifyImport(await requireActor(), id);
    return "Thank you. The website is confirmed as yours, and its copies can be published.";
  });
}

export async function publishSiteCopy(id: string, _previous: Result | undefined, formData: FormData): Promise<Result> {
  return attempt(async () => {
    const { published, testimonials, problems } = await publishImport(await requireActor(), id, {
      useDetails: formData.get("useDetails") === "on",
    });
    if (problems.length > 0) {
      throw new ContentError(
        `Published ${published}. ${problems.length} could not be published and stay drafts.`,
        [`Published ${published}. ${problems.length} could not be published and stay drafts.`, ...problems],
      );
    }
    const people = testimonials > 0 ? ` and ${testimonials} ${testimonials === 1 ? "testimonial" : "testimonials"}` : "";
    return `Published ${published} ${published === 1 ? "page" : "pages"}${people}. They are live now.`;
  });
}

export async function discardSiteCopy(id: string): Promise<Result> {
  return attempt(async () => {
    const count = await discardImport(await requireActor(), id);
    return `Moved ${count} ${count === 1 ? "draft" : "drafts"} to the trash.`;
  });
}

/** Adds the sample site: a home page, an About page and one of everything else. */
export async function startWithSample(): Promise<Result> {
  let added = 0;
  const result = await attempt(async () => {
    added = await addSampleSite(await requireActor());
    return "Added.";
  });
  // The dashboard no longer offers the sample once it is added, so the
  // confirmation is shown by the dashboard itself.
  if (result.ok) redirect(`/admin?sample=${added}`);
  return result;
}
