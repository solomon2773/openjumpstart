"use client";

import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";

type Project = { slug: string; title: string };

const choice =
  "flex min-h-12 cursor-pointer items-center justify-center rounded-control border-[1.5px] border-control-line bg-surface px-5 font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-on-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink";
const input =
  "min-h-12 w-full rounded-control border-[1.5px] border-control-line bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted";
const payButton =
  "min-h-12 rounded-control px-6 font-semibold disabled:opacity-60";

/**
 * The donation form. It only asks how much and how often. Card and
 * account details are typed on Stripe's or PayPal's own page.
 */
export function DonateForm({
  amounts,
  currencySymbol,
  allowCustom,
  allowMonthly,
  stripe,
  paypal,
  projects,
  fixedProject,
}: {
  amounts: number[];
  currencySymbol: string;
  allowCustom: boolean;
  allowMonthly: boolean;
  stripe: boolean;
  paypal: boolean;
  projects: Project[];
  /** Set on a project's own page. */
  fixedProject?: string;
}) {
  const params = useSearchParams();
  const wanted = fixedProject ?? params.get("project") ?? "";
  const [project, setProject] = useState(projects.some((entry) => entry.slug === wanted) ? wanted : "");
  const [amount, setAmount] = useState(String(amounts[Math.min(1, amounts.length - 1)] ?? ""));
  const [custom, setCustom] = useState("");
  const [monthly, setMonthly] = useState(false);
  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState(
    params.get("problem") === "2"
      ? "The PayPal donation was not completed, and nothing was charged. Please try again."
      : params.get("problem")
        ? "Something was not right with the form. Please check it and try again."
        : "",
  );
  const id = useId();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const body = new FormData(event.currentTarget);
    if (submitter?.name) body.set(submitter.name, submitter.value);
    setBusy(submitter?.value ?? "stripe");
    setProblem("");
    try {
      const response = await fetch("/api/donate", { method: "POST", body, headers: { accept: "application/json" } });
      const answer = (await response.json()) as { url?: string; error?: string };
      if (response.ok && answer.url) {
        window.location.assign(answer.url);
        return;
      }
      setProblem(answer.error ?? "Something went wrong. Please try again.");
    } catch {
      setProblem("The payment service could not be reached. Please check your connection and try again.");
    }
    setBusy(undefined);
  }

  return (
    <form method="post" action="/api/donate" onSubmit={submit} className="flex flex-col gap-6">
      {fixedProject ? (
        <input type="hidden" name="project" value={fixedProject} />
      ) : projects.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-project`} className="text-[15px] font-semibold">
            What should your gift support?
          </label>
          <select id={`${id}-project`} name="project" value={project} onChange={(e) => setProject(e.target.value)} className={input}>
            <option value="">Where it is needed most</option>
            {projects.map((entry) => (
              <option key={entry.slug} value={entry.slug}>
                {entry.title}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {allowMonthly && stripe ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[15px] font-semibold">How often</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className={choice}>
              <input type="radio" name="frequency" value="once" checked={!monthly} onChange={() => setMonthly(false)} className="sr-only" />
              One time
            </label>
            <label className={choice}>
              <input type="radio" name="frequency" value="monthly" checked={monthly} onChange={() => setMonthly(true)} className="sr-only" />
              Monthly
            </label>
          </div>
        </fieldset>
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[15px] font-semibold">Amount</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {amounts.map((value) => (
            <label key={value} className={choice}>
              <input
                type="radio"
                name="amount"
                value={value}
                checked={custom === "" && amount === String(value)}
                onChange={() => {
                  setAmount(String(value));
                  setCustom("");
                }}
                className="sr-only"
              />
              {currencySymbol}
              {value}
            </label>
          ))}
        </div>
        {allowCustom ? (
          <div className="mt-1 flex flex-col gap-1.5">
            <label htmlFor={`${id}-custom`} className="text-sm text-muted">
              Or another amount ({currencySymbol})
            </label>
            <input
              id={`${id}-custom`}
              name="custom"
              inputMode="decimal"
              autoComplete="off"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="75"
              className={`${input} max-w-48`}
            />
          </div>
        ) : null}
      </fieldset>

      <div className="flex flex-wrap gap-3">
        {stripe ? (
          <button type="submit" name="provider" value="stripe" disabled={Boolean(busy)} className={`${payButton} bg-accent text-on-accent hover:brightness-95`}>
            {busy === "stripe" ? "Opening the payment page…" : monthly ? "Give monthly by card" : "Donate by card"}
          </button>
        ) : null}
        {paypal && !monthly ? (
          <button type="submit" name="provider" value="paypal" disabled={Boolean(busy)} className={`${payButton} border-[1.5px] border-ink bg-surface text-ink hover:bg-tint`}>
            {busy === "paypal" ? "Opening PayPal…" : "Donate with PayPal"}
          </button>
        ) : null}
      </div>
      <p className="text-sm text-muted">
        You will finish on the secure page of {stripe && paypal ? "Stripe or PayPal" : stripe ? "Stripe" : "PayPal"}. This site never sees your card
        or account details.
      </p>
      {problem ? (
        <p role="alert" className="rounded-control bg-bad-tint px-4 py-3 font-semibold text-bad">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
