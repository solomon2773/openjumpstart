import { Suspense } from "react";
import { getDonationInfo, getPublicSettings, listPublished } from "@/lib/content/public";
import { formatMoney, progress } from "@/lib/donations/rules";
import { siteLanguage, words } from "@/lib/site/locale";
import { fill } from "@/lib/site/words";
import { DonateForm } from "./donate-form";
import { SmartLink, container } from "./frame";
import { Band, ButtonLink, SectionHeading, cardBox, cardGrid } from "./parts";

const SYMBOLS: Record<string, string> = { usd: "$", eur: "€", gbp: "£", cad: "CA$", aud: "A$", nzd: "NZ$", chf: "CHF " };

/** How far a project is toward its goal, counting gifts made on and off the site. */
export async function ProjectProgress({
  slug,
  goal,
  raisedElsewhere,
}: {
  slug: string;
  goal: number;
  raisedElsewhere: number;
}) {
  if (goal <= 0) return null;
  const info = await getDonationInfo();
  const raised = Math.round(raisedElsewhere * 100) + (info.raised[slug] ?? 0);
  const percent = progress(raised, Math.round(goal * 100));
  const currency = info.settings.currency;
  return (
    <div className="flex flex-col gap-2">
      <p className="font-medium">
        {fill(words().raisedOf, {
          raised: formatMoney(raised, currency, true),
          goal: formatMoney(Math.round(goal * 100), currency, true),
        })}
      </p>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={words().progressLabel}
        className="h-3 overflow-hidden rounded-full bg-tint"
      >
        <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/**
 * The way to give, in whichever form the site has set up: a form paid on
 * Stripe or PayPal, a button to an existing payment link, or nothing yet.
 */
export async function GiveBox({ project }: { project?: string }) {
  const [info, projects] = await Promise.all([getDonationInfo(), listPublished("project", siteLanguage().locale || undefined)]);
  const { settings } = info;
  const w = words();
  if (settings.mode === "link" && settings.link) {
    return (
      <div className="flex flex-col items-start gap-3">
        <ButtonLink href={settings.link} label={w.donateNow} variant="accent" />
        <p className="text-sm text-muted">{w.finishOnOurPage}</p>
      </div>
    );
  }
  if (settings.mode === "form" && (info.stripe || info.paypal)) {
    return (
      <Suspense fallback={<p className="text-muted">{w.loadingForm}</p>}>
        <DonateForm
          amounts={settings.amounts.map((entry) => entry.amount)}
          currencySymbol={SYMBOLS[settings.currency] ?? "$"}
          allowCustom={settings.allowCustom}
          allowMonthly={settings.allowMonthly}
          stripe={info.stripe}
          paypal={info.paypal}
          projects={projects.map((entry) => ({ slug: entry.slug, title: entry.data.title }))}
          fixedProject={project}
          words={w}
        />
      </Suspense>
    );
  }
  return <p className="text-lg text-body">{w.notOpen}</p>;
}

/** The main donation page. */
export async function DonatePage() {
  const [info, projects, site] = await Promise.all([
    getDonationInfo(),
    listPublished("project", siteLanguage().locale || undefined),
    getPublicSettings("site", siteLanguage().locale || undefined),
  ]);
  const { settings } = info;
  const w = words();
  return (
    <>
      <section className="bg-tint">
        <div className={`${container} flex max-w-[820px] flex-col gap-4 py-14 md:py-16`}>
          <h1 className="font-display text-[clamp(34px,4.4vw,54px)] leading-[1.08] font-extrabold tracking-tight">
            {settings.heading || w.donate}
          </h1>
          <p className="text-lg whitespace-pre-line text-body">
            {settings.text || fill(w.giftSupports, { name: site.name })}
          </p>
        </div>
      </section>
      <Band narrow>
        <GiveBox />
        {settings.taxNote || site.legal ? (
          <p className="text-sm text-muted">{settings.taxNote || site.legal}</p>
        ) : null}
      </Band>
      {projects.length > 0 ? (
        <Band tone="tint">
          <SectionHeading heading={w.projectsToSupport} />
          <div className={cardGrid}>
            {projects.map((project) => (
              <article key={project.id} className={`${cardBox} gap-3 p-6`}>
                <h3 className="font-display text-xl font-bold">
                  <SmartLink href={`/donate/${project.slug}`} className="hover:underline">
                    {project.data.title}
                  </SmartLink>
                </h3>
                {project.data.description ? <p className="text-body">{project.data.description}</p> : null}
                <ProjectProgress
                  slug={project.slug}
                  goal={typeof project.data.goal === "number" ? project.data.goal : 0}
                  raisedElsewhere={typeof project.data.raisedElsewhere === "number" ? project.data.raisedElsewhere : 0}
                />
              </article>
            ))}
          </div>
        </Band>
      ) : null}
    </>
  );
}
