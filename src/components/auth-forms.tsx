"use client";

import { useActionState } from "react";
import {
  type FormState,
  acceptInvitation,
  createFirstAdmin,
  signInWithPassword,
} from "@/app/(auth)/actions";
import { OAuthQueryField } from "@/components/oauth-query-field";
import { Button, Field, Notice } from "@/components/ui";

/**
 * Next.js keeps a page in memory, hidden, after you move on from it. These
 * forms hold passwords, so they clear themselves the moment they are hidden.
 */
function resetOnHide(form: HTMLFormElement | null) {
  return () => form?.reset();
}

function ErrorNotice({ state }: { state: FormState }) {
  return state?.error ? <Notice tone="bad">{state.error}</Notice> : null;
}

export function PasswordSignInForm() {
  const [state, action, pending] = useActionState(signInWithPassword, undefined);
  return (
    <form ref={resetOnHide} action={action} className="flex flex-col gap-4">
      <ErrorNotice state={state} />
      <Field
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={state?.values?.email}
        required
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <OAuthQueryField />
      <Button type="submit" variant="dark" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

export function SetupForm({ minPasswordLength }: { minPasswordLength: number }) {
  const [state, action, pending] = useActionState(createFirstAdmin, undefined);
  return (
    <form ref={resetOnHide} action={action} className="flex flex-col gap-4">
      <ErrorNotice state={state} />
      <Field
        label="Setup code"
        name="setupToken"
        type="password"
        autoComplete="off"
        required
        hint="The SETUP_TOKEN value from this site's settings."
      />
      <Field
        label="Your name"
        name="name"
        autoComplete="name"
        defaultValue={state?.values?.name}
        required
      />
      <Field
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={state?.values?.email}
        required
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={minPasswordLength}
        required
        hint={`At least ${minPasswordLength} characters.`}
      />
      <Button type="submit" variant="dark" disabled={pending}>
        {pending ? "Creating…" : "Create the super admin"}
      </Button>
    </form>
  );
}

export function AcceptInvitationForm({
  token,
  email,
  minPasswordLength,
}: {
  token: string;
  email: string;
  minPasswordLength: number;
}) {
  const [state, action, pending] = useActionState(acceptInvitation, undefined);
  return (
    <form ref={resetOnHide} action={action} className="flex flex-col gap-4">
      <ErrorNotice state={state} />
      <input type="hidden" name="token" value={token} />
      {/* Shown so password managers save the right email with the password. */}
      <Field
        label="Email address"
        name="email"
        type="email"
        value={email}
        readOnly
        autoComplete="username"
      />
      <Field
        label="Your name"
        name="name"
        autoComplete="name"
        defaultValue={state?.values?.name}
        required
      />
      <Field
        label="Choose a password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={minPasswordLength}
        required
        hint={`At least ${minPasswordLength} characters.`}
      />
      <Button type="submit" variant="dark" disabled={pending}>
        {pending ? "Creating your account…" : "Create my account"}
      </Button>
    </form>
  );
}
