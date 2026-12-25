"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { type Result, saveSiteSettings } from "@/app/admin/content/actions";
import { Button, Card } from "@/components/ui";
import { SETTINGS, type SettingsKey, settingsFields } from "@/lib/settings/definitions";
import { ResultNotice } from "./content-editor";
import { FieldsEditor, type Values } from "./fields-editor";

export function SettingsEditor({ settingsKey, initial }: { settingsKey: SettingsKey; initial: Values }) {
  const router = useRouter();
  const [value, setValue] = useState<Values>(initial);
  const [result, setResult] = useState<Result>();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-5">
      <Card className="p-6">
        <FieldsEditor fields={settingsFields(settingsKey)} value={value} onChange={setValue} />
      </Card>
      <div>
        <Button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const outcome = await saveSiteSettings(settingsKey, value);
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
