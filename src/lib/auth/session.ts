import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getMinimumOverrides } from "@/lib/permission-settings";
import { type Action, type Level, can, isLevel } from "@/lib/permissions";
import { type Actor, NotAllowedError } from "@/lib/actor";
import { getAuth } from "./index";

export { NotAllowedError };

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: Level;
};

/**
 * The signed-in person, or null. Read from the session cookie and the
 * database on every request, so a change of level or a removal takes effect
 * at once.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Reading the request comes first. It tells Next.js this depends on the
  // visitor, so nothing below runs while the site is being built, when the
  // settings and database are not there yet.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const role = (session.user as { role?: unknown }).role;
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    // An unknown value is treated as the lowest level, never a higher one.
    role: isLevel(role) ? role : "contributor",
  };
});

/** For pages: sends people who are not signed in to the sign-in page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

/** Whether the signed-in person may do `action` right now. */
export async function userCan(user: CurrentUser, action: Action): Promise<boolean> {
  return can(user.role, action, await getMinimumOverrides());
}

/**
 * For server actions: returns the signed-in person, or throws when nobody
 * is signed in or their level is too low. Every action that changes data
 * must call this itself. Hiding a button is not protection.
 */
export async function authorize(action: Action): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user || !(await userCan(user, action))) throw new NotAllowedError();
  return user;
}

/** The signed-in person as an actor for the admin screen. */
export function adminActor(user: CurrentUser): Actor {
  return { id: user.id, email: user.email, role: user.role, channel: "admin" };
}

/** For server actions that call a service: who is signed in, or an error. */
export async function requireActor(): Promise<Actor> {
  const user = await getCurrentUser();
  if (!user) throw new NotAllowedError();
  return adminActor(user);
}
