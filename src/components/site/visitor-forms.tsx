"use client";

import { usePathname } from "next/navigation";
import { useActionState, useId } from "react";
import { type VisitorResult, joinMailingList, leaveMailingList } from "@/app/(site)/actions";

const input =
  "min-h-12 w-full rounded-control border-[1.5px] border-control-line bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted";
const button =
  "min-h-12 rounded-control bg-accent px-6 font-semibold text-on-accent hover:brightness-95 disabled:opacity-60";

function Outcome({ state }: { state: VisitorResult }) {
  if (!state) return null;
  return (
    <p
      role={state.ok ? "status" : "alert"}
      className={`rounded-control px-4 py-3 font-semibold ${state.ok ? "bg-good-tint text-good" : "bg-bad-tint text-bad"}`}
    >
      {state.message}
    </p>
  );
}

/** The box where a visitor joins the mailing list. */
export function NewsletterForm({ buttonLabel }: { buttonLabel: string }) {
  const [state, action, pending] = useActionState<VisitorResult, FormData>(joinMailingList, undefined);
  const id = useId();
  const pathname = usePathname();
  if (state?.ok) return <Outcome state={state} />;
  return (
    <form action={action} className="flex max-w-xl flex-col gap-3">
      <input type="hidden" name="source" value={pathname} />
      {/* Hidden from people; automated form-fillers complete it and are ignored. */}
      <div aria-hidden="true" className="absolute -left-[9999px]">
        <label>
          Leave this empty
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <label htmlFor={id} className="text-[15px] font-semibold">
        Your email address
      </label>
      <div className="flex flex-wrap gap-3">
        <input
          id={id}
          type="email"
          name="email"
          required
          maxLength={254}
          autoComplete="email"
          placeholder="you@example.org"
          className={`${input} min-w-56 flex-1`}
        />
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Signing up…" : buttonLabel}
        </button>
      </div>
      <p className="text-sm text-muted">We only use it to send you our news. You can leave the list at any time.</p>
      <Outcome state={state} />
    </form>
  );
}

/** Asks once before taking someone off the list, so a link checker cannot do it by accident. */
export function UnsubscribeForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState<VisitorResult, FormData>(leaveMailingList, undefined);
  if (state?.ok) return <Outcome state={state} />;
  return (
    <form action={action} className="flex flex-col items-start gap-4">
      <input type="hidden" name="token" value={token} />
      <p className="text-lg text-body">
        Take <strong className="text-ink">{email}</strong> off our mailing list?
      </p>
      <button type="submit" disabled={pending} className={button}>
        Yes, unsubscribe me
      </button>
      <Outcome state={state} />
    </form>
  );
}
