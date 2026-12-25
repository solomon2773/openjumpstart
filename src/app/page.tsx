import Link from "next/link";
import { buttonClass } from "@/components/ui";

/**
 * Placeholder home page for a new site. The real public pages, built from
 * content that owners edit, arrive with the page editor.
 */
export default function HomePage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-tint px-4 py-16">
      <div className="flex max-w-xl flex-col items-start gap-6">
        <p className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold tracking-wide text-body uppercase">
          New site
        </p>
        <h1 className="font-display text-4xl leading-tight font-extrabold sm:text-5xl">
          This website is being set up.
        </h1>
        <p className="text-lg text-body">
          It runs on openjumpstart, an open source website platform for nonprofits. The
          people who run this site can sign in to add its pages.
        </p>
        <Link href="/sign-in" className={buttonClass("dark")}>
          Sign in
        </Link>
      </div>
    </main>
  );
}
