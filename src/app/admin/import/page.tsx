import type { Metadata } from "next";
import Link from "next/link";
import { StartCopyForm } from "@/components/admin/site-copy";
import { NoAccess } from "@/components/no-access";
import { Badge, Card, PageHeading } from "@/components/ui";
import { adminActor, requireUser, userCan } from "@/lib/auth/session";
import { DEFAULT_PAGE_LIMIT, PAGE_LIMITS, listImports } from "@/lib/import/service";

export const metadata: Metadata = { title: "Copy a site" };

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

const COPIED = [
  "Public pages, posts, text and pictures",
  "Page titles, search descriptions and web addresses",
  "The name, logo, contact details and menu",
];
const NOT_COPIED = [
  "The old design. Pages are rebuilt in this site's design",
  "Forms, sign-ups and member-only pages",
  "Payments and donation buttons. Set these up under Donation settings",
  "Videos and items embedded from other services",
];

export default async function CopySitePage() {
  const user = await requireUser();
  if (!(await userCan(user, "site.import"))) return <NoAccess />;
  const copies = await listImports(adminActor(user));

  return (
    <>
      <PageHeading
        title="Copy a site"
        lead="Type the address of a website you already have. Its public pages are read and rebuilt here as drafts in the new design, for you to check before anything goes live."
      />
      <Card className="flex flex-col gap-6 p-6">
        <StartCopyForm limits={PAGE_LIMITS} defaultLimit={DEFAULT_PAGE_LIMIT} />
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card className="flex flex-col gap-3 p-6">
          <h2 className="text-lg font-bold">What is copied</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            {COPIED.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
        <Card className="flex flex-col gap-3 p-6">
          <h2 className="text-lg font-bold">What needs setting up again</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            {NOT_COPIED.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
      </div>
      <p className="max-w-2xl text-muted">
        Copies stay drafts. Before they can be published, you show that the copied website is yours by placing a
        small file on it or adding a record to its domain. This stops anyone from using this tool to copy a site
        that belongs to someone else.
      </p>
      {copies.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">Earlier copies</h2>
          <Card>
            <ul>
              {copies.map((copy) => (
                <li key={copy.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-4 last:border-b-0">
                  <div className="flex flex-col">
                    <Link href={`/admin/import/${copy.id}`} className="font-semibold underline">
                      {new URL(copy.sourceUrl).host}
                    </Link>
                    <span className="text-sm text-muted">
                      {dateFormat.format(copy.createdAt)} UTC{copy.createdByEmail ? `, by ${copy.createdByEmail}` : ""}
                    </span>
                  </div>
                  {copy.status === "running" ? (
                    <Badge>Running</Badge>
                  ) : copy.status === "failed" ? (
                    <Badge tone="bad">Did not finish</Badge>
                  ) : (
                    <Badge tone="good">{copy.report?.pages.length ?? 0} pages copied</Badge>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
    </>
  );
}
