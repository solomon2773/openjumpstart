import "server-only";
import { getMinimumOverrides } from "@/lib/permission-settings";
import { type Action, type Level, can } from "@/lib/permissions";

/**
 * The person making a change, and how they are making it: in the admin
 * screen or by chat. Every function that changes the site takes an actor
 * and checks their permission level itself, so the admin screen and chat
 * follow exactly the same rules.
 */
export type Actor = {
  id: string;
  email: string;
  role: Level;
  channel: "admin" | "chat";
};

export class NotAllowedError extends Error {
  constructor(message = "You do not have permission to do that.") {
    super(message);
  }
}

export async function actorCan(actor: Pick<Actor, "role">, action: Action): Promise<boolean> {
  return can(actor.role, action, await getMinimumOverrides());
}

export async function requireCan(actor: Pick<Actor, "role">, action: Action): Promise<void> {
  if (!(await actorCan(actor, action))) throw new NotAllowedError();
}
