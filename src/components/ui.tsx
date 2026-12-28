import { type ComponentProps, type ReactNode, useId } from "react";

/** Small building blocks shared by the sign-in and admin screens. */

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

type ButtonVariant = "primary" | "dark" | "outline" | "danger";

const buttonStyles: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:brightness-95",
  dark: "bg-ink text-white hover:bg-body",
  outline: "border-[1.5px] border-ink bg-surface text-ink hover:bg-tint",
  danger: "border-[1.5px] border-bad bg-surface text-bad hover:bg-bad-tint",
};

export function buttonClass(variant: ButtonVariant = "primary", small = false) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-control font-semibold",
    "cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
    small ? "min-h-10 px-4 text-sm" : "min-h-12 px-6 text-base",
    buttonStyles[variant],
  );
}

export function Button({
  variant = "primary",
  small = false,
  className,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; small?: boolean }) {
  return (
    <button {...props} className={cx(buttonClass(variant, small), className)} />
  );
}

export function Field({
  label,
  hint,
  className,
  ...props
}: ComponentProps<"input"> & { label: string; hint?: string }) {
  // A generated id, so the same field can appear many times on one page
  // (once per table row, for example) and each label still finds its own.
  const generatedId = useId();
  const id = props.id ?? generatedId;
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[15px] font-semibold">
        {label}
      </label>
      <input
        {...props}
        id={id}
        aria-describedby={hintId}
        className={cx(
          "min-h-12 rounded-control border-[1.5px] border-control-line bg-surface px-3.5 text-base text-ink",
          "placeholder:text-muted",
          className,
        )}
      />
      {hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Select({
  label,
  className,
  children,
  hideLabel = false,
  ...props
}: ComponentProps<"select"> & { label: string; hideLabel?: boolean }) {
  // A generated id, so the same field can appear many times on one page
  // (once per table row, for example) and each label still finds its own.
  const generatedId = useId();
  const id = props.id ?? generatedId;
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className={hideLabel ? "sr-only" : "text-[15px] font-semibold"}
      >
        {label}
      </label>
      <select
        {...props}
        id={id}
        className={cx(
          "min-h-12 rounded-control border-[1.5px] border-control-line bg-surface px-3 text-base text-ink",
          className,
        )}
      >
        {children}
      </select>
    </div>
  );
}

export function Card({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={cx(
        "rounded-card border border-line bg-surface",
        className,
      )}
    >
      {children}
    </div>
  );
}

type Tone = "good" | "warn" | "bad" | "neutral";

const toneStyles: Record<Tone, string> = {
  good: "bg-good-tint text-good",
  warn: "bg-warn-tint text-warn",
  bad: "bg-bad-tint text-bad",
  neutral: "bg-tint text-body",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        "inline-block whitespace-nowrap rounded-full px-3 py-0.5 text-sm font-semibold",
        toneStyles[tone],
      )}
    >
      {children}
    </span>
  );
}

/** A message shown after a form is sent. Announced to screen readers. */
export function Notice({ tone, children }: { tone: "good" | "bad"; children: ReactNode }) {
  return (
    <p
      role={tone === "bad" ? "alert" : "status"}
      className={cx(
        "rounded-control px-4 py-3 text-[15px] font-medium",
        toneStyles[tone],
      )}
    >
      {children}
    </p>
  );
}

export function PageHeading({ title, lead }: { title: string; lead?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="font-display text-[32px] leading-tight font-extrabold">{title}</h1>
      {lead ? <p className="max-w-2xl text-muted">{lead}</p> : null}
    </div>
  );
}

export { cx };
