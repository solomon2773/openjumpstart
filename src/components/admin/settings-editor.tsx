"use client";

import { useRouter } from "next/navigation";
import { type CSSProperties, useState, useTransition } from "react";
import { type Result, saveSiteSettings } from "@/app/admin/content/actions";
import { Button, Card } from "@/components/ui";
import { SETTINGS, type SettingsKey, settingsFields } from "@/lib/settings/definitions";
import { THEME_PRESETS, type Theme, cleanTheme, themeVariables, themeWarnings } from "@/lib/theme";
import { ResultNotice } from "./content-editor";
import { FieldsEditor, type Values } from "./fields-editor";

export function SettingsEditor({
  settingsKey,
  initial,
  stamp,
  language,
}: {
  settingsKey: SettingsKey;
  /** Saves the version for this language, for the settings that have one per language. */
  language?: string;
  initial: Values;
  /** The saved version shown. When it changes, the form takes the new values. */
  stamp: number;
}) {
  const router = useRouter();
  const [value, setValue] = useState<Values>(initial);
  // The form follows the saved version without being rebuilt, so the
  // "Saved" message stays on screen after a save or a restore.
  const [seen, setSeen] = useState(stamp);
  if (stamp !== seen) {
    setSeen(stamp);
    setValue(initial);
  }
  const [result, setResult] = useState<Result>();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-5">
      {settingsKey === "theme" ? (
        <ThemeTools theme={cleanTheme(value as Partial<Theme>)} onPick={(theme) => setValue({ ...theme })} />
      ) : null}
      <Card className="p-6">
        <FieldsEditor fields={settingsFields(settingsKey)} value={value} onChange={setValue} />
      </Card>
      <div>
        <Button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setResult(undefined);
              const outcome = await saveSiteSettings(settingsKey, value, language);
              setResult(outcome);
              if (outcome.ok) router.refresh();
            })
          }
        >
          Save {SETTINGS[settingsKey].label.toLowerCase()}
        </Button>
      </div>
      <ResultNotice result={result} />
    </div>
  );
}

/** Ready-made looks, a small preview and readability advice for the design page. */
function ThemeTools({ theme, onPick }: { theme: Theme; onPick: (theme: Theme) => void }) {
  const warnings = themeWarnings(theme);
  return (
    <>
      <Card className="flex flex-col gap-4 p-6">
        <h2 className="font-display text-lg font-bold">Start from a ready-made look</h2>
        <div className="flex flex-wrap gap-3">
          {THEME_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => onPick(preset.theme)}
              className="flex min-w-44 flex-col gap-2 rounded-control border-[1.5px] border-control-line bg-surface p-3 text-left hover:bg-tint"
            >
              <span className="flex gap-1.5" aria-hidden="true">
                {[preset.theme.accent, preset.theme.dark, preset.theme.tint].map((color) => (
                  <span key={color} className="size-6 rounded-full border border-line" style={{ background: color }} />
                ))}
              </span>
              <span className="font-semibold">{preset.name}</span>
              <span className="text-sm text-muted">{preset.description}</span>
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">Picking one fills in the form below. Nothing changes on the site until you save.</p>
      </Card>
      <Card className="overflow-hidden">
        <div style={themeVariables(theme) as CSSProperties} className="site-theme" aria-label="Preview">
          <div className="bg-tint p-6">
            <p className="text-sm font-bold tracking-widest text-accent uppercase">Preview</p>
            <p className="mt-2 font-display text-3xl font-extrabold text-ink">Helping people get a new start</p>
            <p className="mt-2 max-w-xl text-body">
              This is how headings, text and buttons will look on your site with these choices.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <span className="rounded-control bg-accent px-5 py-2.5 font-semibold text-on-accent">Donate</span>
              <span className="rounded-control border-[1.5px] border-ink px-5 py-2.5 font-semibold text-ink">Learn more</span>
            </div>
          </div>
        </div>
      </Card>
      {warnings.length > 0 ? (
        <div role="status" className="rounded-control bg-warn-tint p-4 text-warn">
          <p className="font-semibold">Worth a second look</p>
          <ul className="mt-1 list-disc pl-5">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
