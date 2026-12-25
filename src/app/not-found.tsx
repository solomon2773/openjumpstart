import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col items-start justify-center gap-5 px-6 py-24">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">Page not found</h1>
      <p className="text-lg text-body">
        The page you were looking for does not exist, or it has moved.
      </p>
      <Link
        href="/"
        className="inline-flex min-h-12 items-center rounded-control bg-ink px-6 font-semibold text-white"
      >
        Go to the home page
      </Link>
    </main>
  );
}
