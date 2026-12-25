import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/action-button";
import { SettingsEditor } from "@/components/admin/settings-editor";
import { NoAccess } from "@/components/no-access";
import { Card, PageHeading } from "@/components/ui";
import { rollbackSiteSettings } from "@/app/admin/content/actions";
import { requireUser, userCan } from "@/lib/auth/session";
import { SETTINGS, isSettingsKey } from "@/lib/settings/definitions";
import { getSettings, listSettingsVersions } from "@/lib/settings/service";

export const metadata: Metadata = { title: "Settings" };

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function SettingsPage({ params }: { params: Promise<{ key: string }> }) {
  const user = await requireUser();
  const { key } = await params;
  if (!isSettingsKey(key)) notFound();
  const definition = SETTINGS[key];
  if (!(await userCan(user, definition.action))) return <NoAccess />;
  const [value, versions] = await Promise.all([getSettings(key), listSettingsVersions(key)]);
  const current = versions[0]?.number;

  return (
    <>
      <PageHeading title={definition.label} lead={`${definition.description} Changes here are live as soon as they are saved.`} />
      <SettingsEditor key={key} settingsKey={key} stamp={current ?? 0} initial={value} />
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
                action={rollbackSiteSettings.bind(null, key, version.number)}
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
