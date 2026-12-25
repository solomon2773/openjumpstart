"use client";

import { useActionState, useState } from "react";
import {
  type AdminFormState,
  cancelInvitation,
  changeLevel,
  inviteUser,
  removePerson,
  setMinimumLevel,
} from "@/app/admin/actions";
import { Button, Field, Notice, Select } from "@/components/ui";

type Option = { value: string; label: string };

function Result({ state }: { state: AdminFormState }) {
  if (!state) return null;
  return <Notice tone={state.ok ? "good" : "bad"}>{state.message}</Notice>;
}

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1">
        <Field label="Invitation link" name="inviteLink" value={link} readOnly />
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={async () => {
          await navigator.clipboard.writeText(link);
          setCopied(true);
        }}
      >
        {copied ? "Copied" : "Copy link"}
      </Button>
    </div>
  );
}

export function InviteForm({ levels }: { levels: Option[] }) {
  const [state, action, pending] = useActionState(inviteUser, undefined);
  const kept = state && !state.ok ? state.values : undefined;
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Field
            label="Email address"
            name="email"
            type="email"
            required
            autoComplete="off"
            defaultValue={kept?.email}
          />
        </div>
        <Select label="Level" name="role" defaultValue={kept?.role || levels[0]?.value} required>
          {levels.map((level) => (
            <option key={level.value} value={level.value}>
              {level.label}
            </option>
          ))}
        </Select>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create invitation"}
        </Button>
      </div>
      <Result state={state} />
      {state?.ok && state.inviteLink ? <CopyLink link={state.inviteLink} /> : null}
    </form>
  );
}

export function CancelInvitationForm({ invitationId, email }: { invitationId: string; email: string }) {
  const [state, action, pending] = useActionState(cancelInvitation, undefined);
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="invitationId" value={invitationId} />
      <input type="hidden" name="email" value={email} />
      <Button type="submit" variant="outline" small disabled={pending}>
        Cancel<span className="sr-only"> invitation for {email}</span>
      </Button>
      {state && !state.ok ? <Result state={state} /> : null}
    </form>
  );
}

export function ChangeLevelForm({
  userId,
  email,
  current,
  levels,
}: {
  userId: string;
  email: string;
  current: string;
  levels: Option[];
}) {
  const [state, action, pending] = useActionState(changeLevel, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex flex-wrap items-end gap-2">
        <Select
          label={`Level for ${email}`}
          hideLabel
          name="role"
          defaultValue={current}
          className="min-h-10"
        >
          {levels.map((level) => (
            <option key={level.value} value={level.value}>
              {level.label}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="outline" small disabled={pending}>
          Save<span className="sr-only"> level for {email}</span>
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}

export function RemovePersonForm({ userId, email }: { userId: string; email: string }) {
  const [state, action, pending] = useActionState(removePerson, undefined);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <Button type="button" variant="danger" small onClick={() => setConfirming(true)}>
        Remove<span className="sr-only"> {email}</span>
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="userId" value={userId} />
      <p className="text-sm text-body">Remove {email}? They lose access at once.</p>
      <div className="flex gap-2">
        <Button type="submit" variant="danger" small disabled={pending}>
          Yes, remove
        </Button>
        <Button type="button" variant="outline" small onClick={() => setConfirming(false)}>
          Keep
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}

export function MinimumLevelForm({
  action: actionKey,
  label,
  current,
  levels,
}: {
  action: string;
  label: string;
  current: string;
  levels: Option[];
}) {
  const [state, action, pending] = useActionState(setMinimumLevel, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="action" value={actionKey} />
      <div className="flex flex-wrap items-end gap-2">
        <Select
          label={`Lowest level that may: ${label}`}
          hideLabel
          name="minimum"
          defaultValue={current}
          className="min-h-10"
        >
          {levels.map((level) => (
            <option key={level.value} value={level.value}>
              {level.label} and above
            </option>
          ))}
        </Select>
        <Button
          type="submit"
          variant="outline"
          small
          disabled={pending}
          aria-label={`Save: ${label}`}
        >
          Save
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}
