import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { discardSiteCopy, proveSiteCopy } from "@/app/admin/content/actions";
import { ActionButton } from "@/components/admin/action-button";
import { PublishCopyForm, Refresher } from "@/components/admin/site-copy";
import { NoAccess } from "@/components/no-access";
import { Badge, Card, Notice, PageHeading, buttonClass } from "@/components/ui";
import { adminActor, requireUser, userCan } from "@/lib/auth/session";
import { VERIFY_FILE, VERIFY_NAME, getImport } from "@/lib/import/service";

export const metadata: Metadata = { title: "Copy a site" };

const th = "border-b border-line bg-tint/60 px-4 py-3 text-left text-sm font-semibold text-muted";
const td = "border-b border-line-soft px-4 py-3.5 align-top";
const code = "rounded bg-tint px-1.5 py-0.5 font-mono text-[14px] break-all";

function pathOf(address: string): string {
  try {
    const url = new URL(address);
    return url.pathname + url.search || "/";
  } catch {
    return address;
  }
}

export default async function CopyReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!(await userCan(user, "site.import"))) return <NoAccess />;
  const { id } = await params;
  const copy = await getImport(adminActor(user), id);
  if (!copy) notFound();
  const [canPublish, canDesign, canTrash] = await Promise.all([
    userCan(user, "content.publish"),
    userCan(user, "design.edit"),
    userCan(user, "content.delete"),
  ]);
  const source = new URL(copy.sourceUrl);
  const report = copy.report;

  return (
    <>
      <PageHeading title={`Copy of ${source.host}`} lead={`Read from ${copy.sourceUrl}`} />
      <p>
        <Link href="/admin/import" className="underline">
          Back to Copy a site
        </Link>
      </p>

      {copy.status === "running" ? (
        <Card className="flex flex-col gap-3 p-6">
          <Refresher />
          <h2 className="text-lg font-bold">Copying now</h2>
          <p role="status" aria-live="polite">
            {copy.progress}
          </p>
          <p className="text-sm text-muted">
            This can take a few minutes. You can leave this page and come back; the copy carries on.
          </p>
        </Card>
      ) : null}

      {copy.status === "failed" ? (
        <Notice tone="bad">The copy did not finish. {copy.progress}</Notice>
      ) : null}

      {copy.status === "done" && report ? (
        <>
          <Notice tone="good">
            {copy.progress} {report.pictures.copied} {report.pictures.copied === 1 ? "picture was" : "pictures were"} added
            to the library. Nothing is live yet.
          </Notice>
          {report.limitReached ? (
            <p className="max-w-2xl text-muted">
              The page limit of {copy.pageLimit} was reached, so the website may have more pages than were read.
              Start another copy with a higher limit to get the rest; pages that already exist here are left as they are.
            </p>
          ) : null}

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-bold">Side by side</h2>
            <p className="max-w-2xl text-muted">
              Open each pair and compare them. Edit a draft like any other page.
            </p>
            {report.pages.length === 0 ? (
              <p className="text-muted">No pages were copied.</p>
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-separate border-spacing-0">
                  <thead>
                    <tr>
                      <th scope="col" className={th}>Page</th>
                      <th scope="col" className={th}>On the old site</th>
                      <th scope="col" className={th}>Draft here</th>
                      <th scope="col" className={th}>Words</th>
                      <th scope="col" className={th}>Pictures</th>
                      <th scope="col" className={th}>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.pages.map((page) => (
                      <tr key={page.itemId}>
                        <th scope="row" className={`${td} text-left font-semibold`}>
                          {page.title}
                          <span className="block text-sm font-normal text-muted">
                            {page.kind === "post" ? "Blog post" : "Page"}
                          </span>
                        </th>
                        <td className={td}>
                          <a href={page.source} target="_blank" rel="noopener noreferrer" className="underline">
                            {pathOf(page.source)}
                          </a>
                        </td>
                        <td className={td}>
                          <span className="flex flex-col gap-1">
                            <a href={`/preview/${page.itemId}`} target="_blank" className="underline">
                              Preview {page.path}
                            </a>
                            <Link href={`/admin/content/${page.kind}/${page.itemId}`} className="underline">
                              Edit
                            </Link>
                          </span>
                        </td>
                        <td className={td}>{page.words}</td>
                        <td className={td}>{page.pictures}</td>
                        <td className={`${td} text-sm text-muted`}>
                          {page.notes.length === 0 ? "–" : page.notes.map((line) => <span key={line} className="block">{line}</span>)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </section>

          {report.skipped.length > 0 ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">Not copied</h2>
              <Card>
                <ul>
                  {report.skipped.map((entry) => (
                    <li key={entry.source} className="border-b border-line-soft px-5 py-3 last:border-b-0">
                      <span className="font-semibold">{pathOf(entry.source)}</span>
                      <span className="block text-sm text-muted">{entry.reason}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ) : null}

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-bold">Found on the old site</h2>
            <Card className="flex flex-col gap-2 p-6">
              <p>
                <strong>Name:</strong> {report.site.name || "not found"}
              </p>
              <p>
                <strong>Logo:</strong>{" "}
                {report.site.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={report.site.logo.src} alt={report.site.logo.alt} className="inline-block max-h-12 align-middle" />
                ) : (
                  "not found"
                )}
              </p>
              <p>
                <strong>Menu:</strong>{" "}
                {report.site.menu.length > 0 ? report.site.menu.map((entry) => entry.label).join(", ") : "not found"}
              </p>
              <p>
                <strong>Contact:</strong> {[report.site.email, report.site.phone].filter(Boolean).join(", ") || "not found"}
              </p>
              {report.categories && report.categories.length > 0 ? (
                <p>
                  <strong>Blog categories:</strong> {report.categories.map((category) => category.name).join(", ")}
                </p>
              ) : null}
              {report.language ? (
                <p>
                  <strong>Language:</strong> the old site&apos;s addresses start with /{report.language.code}. The copied pages
                  are kept in that language ({report.language.name}), and once the copy is published this site&apos;s
                  addresses start with /{report.language.code} too. More languages can be added under Languages.
                </p>
              ) : null}
              {report.testimonials ? (
                <p>
                  <strong>Testimonials:</strong> {report.testimonials} {report.testimonials === 1 ? "person" : "people"} quoted on the
                  old site, saved under Testimonials.
                </p>
              ) : null}
              {report.leftBehind.forms + report.leftBehind.embeds > 0 ? (
                <p className="text-sm text-muted">
                  The old pages also hold {report.leftBehind.forms} {report.leftBehind.forms === 1 ? "form" : "forms"} and{" "}
                  {report.leftBehind.embeds} embedded {report.leftBehind.embeds === 1 ? "item" : "items"} (such as videos),
                  which are not copied.
                </p>
              ) : null}
            </Card>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-bold">
              Show that {source.host} is yours{" "}
              {copy.verifiedAt ? <Badge tone="good">Confirmed</Badge> : <Badge>Needed before publishing</Badge>}
            </h2>
            {copy.verifiedAt ? (
              <p className="text-muted">The website is confirmed as yours. Its copies can be published.</p>
            ) : (
              <Card className="flex flex-col gap-4 p-6">
                <p>Do any one of these three, then choose “Check now”.</p>
                <ol className="list-decimal space-y-3 pl-5">
                  <li>
                    Place a text file at <span className={code}>{source.origin}{VERIFY_FILE}</span> that contains{" "}
                    <span className={code}>{copy.verifyToken}</span>
                  </li>
                  <li>
                    Or add this line to the home page of the old site:{" "}
                    <span className={code}>{`<meta name="${VERIFY_NAME}" content="${copy.verifyToken}">`}</span>
                  </li>
                  <li>
                    Or add a TXT record to the domain {source.hostname.replace(/^www\./, "")} with the value{" "}
                    <span className={code}>{`${VERIFY_NAME}=${copy.verifyToken}`}</span>
                  </li>
                </ol>
                <ActionButton action={proveSiteCopy.bind(null, copy.id)} label="Check now" variant="dark" />
              </Card>
            )}
          </section>

          {copy.verifiedAt && canPublish ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">Publish</h2>
              <Card className="flex flex-col gap-4 p-6">
                <p className="max-w-2xl">
                  This publishes every copied draft that is not in the trash. You can also publish them one at a
                  time from Pages and Blog posts instead.
                </p>
                <PublishCopyForm id={copy.id} canUseDetails={canDesign} />
              </Card>
            </section>
          ) : null}

          {canTrash && report.pages.length > 0 ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">Start over</h2>
              <p className="max-w-2xl text-muted">
                Moves the copied drafts that were never published to the trash. Published pages and the pictures in
                the library stay.
              </p>
              <ActionButton
                action={discardSiteCopy.bind(null, copy.id)}
                label="Move the drafts to the trash"
                variant="danger"
                confirm="The copied drafts go to the trash."
              />
            </section>
          ) : null}
          <p>
            <Link href="/admin/content/page" className={buttonClass("outline")}>
              Go to Pages
            </Link>
          </p>
        </>
      ) : null}
    </>
  );
}
