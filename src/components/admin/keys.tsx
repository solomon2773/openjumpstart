"use client";

import { useActionState, useId } from "react";
import { type Result, removeKey, saveKey } from "@/app/admin/content/actions";
import { Badge, Button, Card } from "@/components/ui";
import type { SecretStatus } from "@/lib/secrets";
import { ActionButton } from "./action-button";
import { ResultNotice } from "./content-editor";

const inputClass =
  "min-h-12 w-full rounded-control border-[1.5px] border-control-line bg-surface px-3.5 py-2.5 font-mono text-base text-ink";

/** One key: whether it is set, a box to enter a new one, and a remove button. */
function KeyRow({ status, help }: { status: SecretStatus; help?: string }) {
  const [state, action, pending] = useActionState<Result | undefined, FormData>(
    saveKey.bind(null, status.name),
    undefined,
  );
  const id = useId();
  return (
    <div className="flex flex-col gap-3 border-b border-line-soft pb-5 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-semibold">{status.label}</h3>
        {status.source === "environment" ? (
          <Badge tone="good">Set in the server settings</Badge>
        ) : status.source === "saved" ? (
          <Badge tone="good">Saved, ending in {status.hint}</Badge>
        ) : status.source === "unreadable" ? (
          <Badge tone="bad">Cannot be read any more. Enter it again.</Badge>
        ) : (
          <Badge>Not set</Badge>
        )}
      </div>
      {help ? <p className="text-sm text-muted">{help}</p> : null}
      {status.source === "environment" ? (
        <p className="text-sm text-muted">
          This key comes from the server&apos;s own settings, which take priority. Change it there.
        </p>
      ) : (
        <form action={action} className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-64 flex-1 flex-col gap-1.5">
            <label htmlFor={id} className="text-sm font-semibold">
              {status.source === "none" ? `Enter the ${status.label}` : `Replace the ${status.label}`}
            </label>
            <input id={id} name="value" type="password" required autoComplete="off" spellCheck={false} className={inputClass} />
          </div>
          <Button type="submit" variant="dark" disabled={pending}>
            Save key
          </Button>
          {status.source !== "none" ? (
            <ActionButton
              action={removeKey.bind(null, status.name)}
              label="Remove"
              variant="danger"
              confirm="The site will stop using this key."
            />
          ) : null}
        </form>
      )}
      <ResultNotice result={state} />
    </div>
  );
}

/** A group of keys for one outside service. */
export function KeysPanel({
  title,
  intro,
  statuses,
  help = {},
}: {
  title: string;
  intro: string;
  statuses: SecretStatus[];
  help?: Record<string, string>;
}) {
  return (
    <Card className="flex flex-col gap-5 p-6">
      <div>
        <h2 className="font-display text-xl font-bold">{title}</h2>
        <p className="mt-1 text-body">{intro}</p>
      </div>
      {statuses.map((status) => (
        <KeyRow key={`${status.name}-${status.source}-${status.hint}`} status={status} help={help[status.name]} />
      ))}
    </Card>
  );
}
