import Link from "next/link";
import { startWithSample } from "@/app/admin/content/actions";
import { ActionButton } from "@/components/admin/action-button";
import { Card, Notice, PageHeading, buttonClass } from "@/components/ui";
import { requireUser, userCan } from "@/lib/auth/session";
import { LEVEL_DESCRIPTIONS, LEVEL_LABELS } from "@/lib/permissions";
import { sampleSiteAvailable } from "@/lib/sample";

type Step = { title: string; text: string; href: string; label: string };

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ sample?: string }> }) {
  const user = await requireUser();
  const sampleAdded = Number((await searchParams).sample);
  const [draft, publish, design, people, copySite, settings, noHomePage] = await Promise.all([
    userCan(user, "content.draft"),
    userCan(user, "content.publish"),
    userCan(user, "design.edit"),
    userCan(user, "users.manage"),
    userCan(user, "site.import"),
    userCan(user, "settings.manage"),
    sampleSiteAvailable(),
  ]);

  const steps: Step[] = [];
  if (draft) {
    steps.push({
      title: "Write and edit",
      text: "Pages are built from sections. Posts, events and programs each have their own list. Everything starts as a draft.",
      href: "/admin/content/page",
      label: "Open Pages",
    });
  }
  steps.push({
    title: "Edit by chat",
    text: "Connect Claude, ChatGPT or another assistant to this site, then ask it to make changes for you.",
    href: "/admin/connect",
    label: "Connect an assistant",
  });
  if (design) {
    steps.push({
      title: "Make it yours",
      text: "Set your name, logo and menu, then choose colors and fonts. Every change can be undone.",
      href: "/admin/settings/theme",
      label: "Open Design",
    });
  }
  if (settings) {
    steps.push({
      title: "Take donations",
      text: "Connect Stripe and PayPal, or point the Donate button at a payment link you already have.",
      href: "/admin/settings/donations",
      label: "Donation settings",
    });
  }
  if (people) {
    steps.push({
      title: "Bring in coworkers",
      text: "Invite people by email and choose what each of them may do.",
      href: "/admin/users",
      label: "Invite a coworker",
    });
  }

  return (
    <>
      <PageHeading title={`Welcome, ${user.name}`} />
      {Number.isInteger(sampleAdded) && sampleAdded >= 0 && !noHomePage ? (
        <Notice tone="good">
          Added the sample site: {sampleAdded} {sampleAdded === 1 ? "item" : "items"}, all published. Open your site to see it.
        </Notice>
      ) : null}
      <Card className="flex flex-col gap-2 p-6">
        <h2 className="font-display text-xl font-bold">Your level: {LEVEL_LABELS[user.role]}</h2>
        <p className="text-body">{LEVEL_DESCRIPTIONS[user.role]}</p>
        <p>
          <Link href="/admin/permissions" className="font-semibold underline">
            See what each level may do
          </Link>
        </p>
      </Card>

      {noHomePage && (copySite || (publish && design)) ? (
        <Card className="flex flex-col gap-4 p-6">
          <h2 className="font-display text-xl font-bold">Your site has no home page yet</h2>
          <p className="max-w-2xl text-body">Choose how to begin. You can change everything afterwards.</p>
          <div className="grid gap-5 md:grid-cols-2">
            {copySite ? (
              <div className="flex flex-col items-start gap-3">
                <h3 className="font-semibold">Copy a website you already have</h3>
                <p className="text-sm text-muted">
                  Type its address. Its pages, posts, pictures and logo are rebuilt here as drafts in the new design.
                </p>
                <Link href="/admin/import" className={buttonClass("dark", true)}>
                  Copy a site
                </Link>
              </div>
            ) : null}
            {publish && design ? (
              <div className="flex flex-col items-start gap-3">
                <h3 className="font-semibold">Start with a sample site</h3>
                <p className="text-sm text-muted">
                  Adds a home page, an About page, two posts, two programs, an event and a donation project to
                  edit or remove.
                </p>
                <ActionButton action={startWithSample} label="Add the sample site" variant="outline" />
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      <div className="grid gap-5 md:grid-cols-2">
        {steps.map((step) => (
          <Card key={step.title} className="flex flex-col items-start gap-3 p-6">
            <h2 className="font-display text-lg font-bold">{step.title}</h2>
            <p className="text-body">{step.text}</p>
            <Link href={step.href} className={buttonClass("outline", true)}>
              {step.label}
            </Link>
          </Card>
        ))}
      </div>
      <p>
        <a href="/" target="_blank" className="font-semibold underline">
          Open the public site
        </a>
      </p>
    </>
  );
}
