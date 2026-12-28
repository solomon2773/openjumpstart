"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NotFoundChoice = {
  /** The language code, as it leads addresses. */
  code: string;
  /** Where the home page of that language is. */
  home: string;
  title: string;
  text: string;
  link: string;
};

/**
 * The words of the "not found" page. The page itself is not told which
 * address was asked for, so the language is read here from the address:
 * "/es/anything" is answered in Spanish. Other addresses get the first
 * choice, which is the site's main language.
 */
export function NotFoundText({ choices, admin }: { choices: NotFoundChoice[]; admin: NotFoundChoice }) {
  const pathname = usePathname() ?? "/";
  const first = pathname.split("/")[1] ?? "";
  const picked = first === "admin" ? admin : (choices.find((choice) => choice.code === first) ?? choices[0] ?? admin);
  return (
    <main
      lang={picked.code}
      className="mx-auto flex w-full max-w-[820px] flex-1 flex-col items-start justify-center gap-5 px-6 py-24"
    >
      <h1 className="font-display text-5xl font-extrabold tracking-tight">{picked.title}</h1>
      <p className="text-lg text-body">{picked.text}</p>
      <Link
        href={picked.home}
        className="inline-flex min-h-12 items-center rounded-control bg-ink px-6 font-semibold text-white"
      >
        {picked.link}
      </Link>
    </main>
  );
}
