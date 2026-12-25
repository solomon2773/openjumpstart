"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Result } from "@/app/admin/content/actions";
import { Button } from "@/components/ui";
import { ResultNotice } from "./content-editor";

/** A button that runs one server action and shows what happened. */
export function ActionButton({
  action,
  label,
  variant = "outline",
  confirm,
}: {
  action: () => Promise<Result>;
  label: string;
  variant?: "outline" | "danger" | "dark" | "primary";
  /** When set, the button asks once before acting. */
  confirm?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<Result>();
  const go = () =>
    startTransition(async () => {
      const outcome = await action();
      setResult(outcome);
      setAsking(false);
      if (outcome.ok) router.refresh();
    });
  return (
    <div className="flex flex-col items-start gap-2">
      {asking ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{confirm}</span>
          <Button type="button" small variant={variant} disabled={pending} onClick={go}>
            Yes, {label.toLowerCase()}
          </Button>
          <Button type="button" small variant="outline" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          small
          variant={variant}
          disabled={pending}
          onClick={confirm ? () => setAsking(true) : go}
        >
          {label}
        </Button>
      )}
      <ResultNotice result={result} />
    </div>
  );
}
