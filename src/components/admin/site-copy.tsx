"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { type Result, beginSiteCopy, publishSiteCopy } from "@/app/admin/content/actions";
import { Button, Field, Select } from "@/components/ui";
import { ResultNotice } from "./content-editor";

/** The form that starts a copy: the address, how many pages, and the promise that the site is theirs. */
export function StartCopyForm({ limits, defaultLimit }: { limits: readonly number[]; defaultLimit: number }) {
  const [state, action, pending] = useActionState<Result | undefined, FormData>(beginSiteCopy, undefined);
  return (
    <form action={action} className="flex max-w-2xl flex-col gap-5">
      <Field
        label="Address of the website"
        name="url"
        type="text"
        inputMode="url"
        autoComplete="url"
        placeholder="https://www.example.org"
        required
        hint="Only public pages are read. Nothing on that website is changed."
      />
      <Select label="How many pages to read, at most" name="pageLimit" defaultValue={String(defaultLimit)}>
        {limits.map((limit) => (
          <option key={limit} value={limit}>
            {limit} pages
          </option>
        ))}
      </Select>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name="ownsIt" className="mt-1 size-5 shrink-0" required />
        <span>This website is mine, or I have permission from its owner to copy it.</span>
      </label>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Starting…" : "Copy this site"}
        </Button>
      </div>
      <ResultNotice result={state} />
    </form>
  );
}

/** Reloads the page every few seconds while a copy is running, so the progress stays current. */
export function Refresher({ everyMs = 2500 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), everyMs);
    return () => clearInterval(timer);
  }, [router, everyMs]);
  return null;
}

/** Publishes every draft of one copy, and optionally takes over the name, logo and menu. */
export function PublishCopyForm({ id, canUseDetails }: { id: string; canUseDetails: boolean }) {
  const [state, action, pending] = useActionState<Result | undefined, FormData>(publishSiteCopy.bind(null, id), undefined);
  return (
    <form action={action} className="flex flex-col items-start gap-4">
      {canUseDetails ? (
        <label className="flex items-start gap-3 text-[15px]">
          <input type="checkbox" name="useDetails" defaultChecked className="mt-1 size-5 shrink-0" />
          <span>
            Also use its name, logo, contact details and menu. The earlier ones are kept and can be restored under
            Site details and Menus.
          </span>
        </label>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Publishing…" : "Publish everything that was copied"}
      </Button>
      <ResultNotice result={state} />
    </form>
  );
}
