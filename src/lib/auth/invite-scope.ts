import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Marks "our own server code has checked an invitation link for this email
 * address" for the duration of one sign-up call. The admission rule reads
 * it. A request that reaches the sign-up address directly never has it.
 */
type InviteScope = { email: string; invitationId: string };

const storage = new AsyncLocalStorage<InviteScope>();

export function runWithApprovedInvitation<T>(
  scope: InviteScope,
  fn: () => Promise<T>,
): Promise<T> {
  return storage.run(scope, fn);
}

export function getApprovedInvitation(): InviteScope | undefined {
  return storage.getStore();
}
