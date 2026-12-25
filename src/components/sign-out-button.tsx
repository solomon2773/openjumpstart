"use client";

import { useTransition } from "react";
import { signOut } from "@/app/(auth)/actions";
import { Button } from "@/components/ui";

export function SignOutButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      small
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await signOut();
          // A full reload, not an in-app move: it clears every screen the
          // browser was keeping in memory for the person who just left.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign("/sign-in");
        })
      }
    >
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
