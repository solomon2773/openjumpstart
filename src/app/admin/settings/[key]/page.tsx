import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/action-button";
import { KeysPanel } from "@/components/admin/keys";
import { SettingsEditor } from "@/components/admin/settings-editor";
import { NoAccess } from "@/components/no-access";
import { Card, PageHeading } from "@/components/ui";
import { rollbackSiteSettings, testAssistant } from "@/app/admin/content/actions";
import { requireUser, userCan } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { secretStatuses } from "@/lib/secrets";
import Link from "next/link";
import { SETTINGS, isSettingsKey, isTranslatedSetting } from "@/lib/settings/definitions";
import { getLanguagePlan, getSettingsFor, hasOwnSettings, listSettingsVersions } from "@/lib/settings/service";

export const metadata: Metadata = { title: "Settings" };

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ language?: string }>;
}) {
  const user = await requireUser();
  const { key } = await params;
  if (!isSettingsKey(key)) notFound();
  const definition = SETTINGS[key];
  if (!(await userCan(user, definition.action))) return <NoAccess />;
  // Site details and menus can be written once for each language.
  const plan = await getLanguagePlan();
  const asked = (await searchParams).language;
  const translated = isTranslatedSetting(key) && plan.list.length > 1;
  const other = translated ? plan.list.find((option) => option.code === asked && option.code !== plan.main) : undefined;
  const language = other?.code;
  const [value, versions, own] = await Promise.all([
    getSettingsFor(key, language),
    listSettingsVersions(key, language),
    language ? hasOwnSettings(key, language) : Promise.resolve(true),
  ]);
  const current = versions[0]?.number;
  const chip = (now: boolean) =>
    `rounded-full border-[1.5px] px-3.5 py-1.5 text-sm font-semibold ${now ? "border-ink bg-ink text-on-ink" : "border-control-line bg-surface hover:bg-tint"}`;

  return (
    <>
      <PageHeading title={definition.label} lead={`${definition.description} Changes here are live as soon as they are saved.`} />
      {translated ? (
        <nav aria-label="Language" className="flex flex-wrap items-center gap-2">
          {plan.list.map((option) => {
            const now = option.code === (language ?? plan.main);
            return (
              <Link
                key={option.code}
                href={`/admin/settings/${key}${option.code === plan.main ? "" : `?language=${option.code}`}`}
                aria-current={now ? "page" : undefined}
                className={chip(now)}
              >
                {option.name}
              </Link>
            );
          })}
        </nav>
      ) : null}
      {other && !own ? (
        <p className="text-body">
          Pages in {other.name} use the {plan.list[0].name} version until one is saved here. The form below starts
          from it.
        </p>
      ) : null}
      {key === "languages" ? <LanguagesHelp /> : null}
      <SettingsEditor
        key={`${key}-${language ?? ""}`}
        settingsKey={key}
        stamp={current ?? 0}
        initial={value}
        language={language}
      />
      {key === "donations" ? <PaymentKeys /> : null}
      {key === "assistant" ? <AssistantKeys /> : null}
      {versions.length > 1 ? (
        <div className="flex flex-col gap-3">
          <h2 className="font-display text-xl font-bold">Earlier versions</h2>
          {versions.slice(1, 11).map((version) => (
            <Card key={version.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
              <p>
                <span className="font-semibold">Version {version.number}</span>{" "}
                <span className="text-sm text-muted">
                  {dateFormat.format(version.createdAt)} UTC by {version.createdByEmail ?? "the system"}
                </span>
              </p>
              <ActionButton
                action={rollbackSiteSettings.bind(null, key, version.number, language)}
                label={`Restore version ${version.number}`}
                confirm="This replaces what is in use now."
              />
            </Card>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** How languages work, in a few lines above the form. */
function LanguagesHelp() {
  return (
    <Card className="flex flex-col gap-2 p-6 text-body">
      <p>
        The first language in the list is the main one. With more than one language, every address starts with
        the language code, for example /en/about and /es/about, and the main address of the site leads to the
        main language. A site with one language can show its code in addresses too.
      </p>
      <p>
        Each page, post and other item is written in one language. Open an item to start its translation. Menus
        and site details can have a version for each language. Changing a language&apos;s code moves what was
        written in it to the new code. Removing a language does not delete what was written in it: visitors no
        longer see it, and it is back when the language is added again.
      </p>
    </Card>
  );
}

/** Where the Stripe and PayPal account keys are entered. */
async function PaymentKeys() {
  const [stripe, paypal] = await Promise.all([
    secretStatuses(["stripe_secret_key", "stripe_webhook_secret"]),
    secretStatuses(["paypal_client_id", "paypal_client_secret"]),
  ]);
  const webhook = `${getEnv().SITE_URL.replace(/\/$/, "")}/api/webhooks/stripe`;
  return (
    <>
      <KeysPanel
        title="Stripe account"
        intro="For card donations with the form on this site. Find both keys in your Stripe dashboard under Developers. Keys are stored encrypted and are never shown again."
        statuses={stripe}
        help={{
          stripe_secret_key:
            "A restricted key (starting with rk_) that may only write Checkout Sessions is the safest choice. A secret key (sk_) works too.",
          stripe_webhook_secret: `In Stripe, add a webhook endpoint with the address ${webhook} and the events checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, checkout.session.expired, invoice.paid and charge.refunded. Stripe then shows a signing secret starting with whsec_.`,
        }}
      />
      <KeysPanel
        title="PayPal account"
        intro="For one-time donations with PayPal. Create an app of type Merchant in the PayPal developer dashboard to get both values. Use the sandbox values while testing, and choose the matching account type above."
        statuses={paypal}
      />
      <p className="text-sm text-muted">
        Refunds are made in your Stripe or PayPal dashboard. A Stripe refund is marked on the
        donation record here automatically.
      </p>
    </>
  );
}

/** Where the key for the AI service is entered, and where the setup can be tried. */
async function AssistantKeys() {
  const statuses = await secretStatuses(["ai_api_key", "ai_secret_access_key"]);
  return (
    <>
      <KeysPanel
        title="Key for the AI service"
        intro="Create a key in your account with the AI service and enter it here. It is stored encrypted and never shown again. The service bills you for what the chat uses."
        statuses={statuses}
        help={{
          ai_api_key: "Needed for every service except Amazon Bedrock on a server with its own role.",
          ai_secret_access_key: "Only for Amazon Bedrock, together with the access key ID above.",
        }}
      />
      <Card className="flex flex-col gap-3 p-6">
        <h2 className="font-display text-xl font-bold">Try it</h2>
        <p className="text-body">
          After saving the settings and the key, send one short test message to the service. NVIDIA&apos;s free access
          is for trying things out, not for a live site.
        </p>
        <ActionButton action={testAssistant} label="Send a test message" />
      </Card>
    </>
  );
}
