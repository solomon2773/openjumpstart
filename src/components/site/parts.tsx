import type { ReactNode } from "react";
import { SmartLink, container } from "./frame";

/** Layout pieces shared by the sections and the public pages. */

export const displayHeading =
  "font-display font-extrabold tracking-tight text-[clamp(30px,3.4vw,42px)] leading-[1.12]";

export function Band({
  tone = "plain",
  children,
  narrow = false,
}: {
  tone?: "plain" | "tint";
  children: ReactNode;
  narrow?: boolean;
}) {
  return (
    <section className={tone === "tint" ? "bg-tint" : "bg-surface"}>
      <div
        className={`${container} flex flex-col gap-10 py-16 md:py-[88px] ${narrow ? "max-w-[820px]" : ""}`}
      >
        {children}
      </div>
    </section>
  );
}

export function SectionHeading({ heading, intro }: { heading: string; intro?: string }) {
  if (!heading && !intro) return null;
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      {heading ? <h2 className={displayHeading}>{heading}</h2> : null}
      {intro ? <p className="text-lg text-body">{intro}</p> : null}
    </div>
  );
}

export function ButtonLink({
  href,
  label,
  variant = "dark",
}: {
  href: string;
  label: string;
  variant?: "dark" | "outline" | "accent" | "light";
}) {
  if (!href || !label) return null;
  const styles = {
    dark: "bg-ink text-on-ink hover:bg-body",
    outline: "border-[1.5px] border-ink bg-surface text-ink hover:bg-tint",
    accent: "bg-accent text-on-accent hover:brightness-95",
    light: "bg-surface text-ink hover:bg-tint",
  }[variant];
  return (
    <SmartLink
      href={href}
      className={`inline-flex min-h-12 items-center rounded-control px-[26px] font-semibold ${styles}`}
    >
      {label}
    </SmartLink>
  );
}

export const cardGrid = "grid gap-6 sm:grid-cols-2 lg:grid-cols-3";
export const cardBox =
  "flex flex-col overflow-hidden rounded-card border border-line bg-surface";

