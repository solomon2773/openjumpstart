import { getAuth } from "@/lib/auth";

/**
 * Standard discovery addresses. An assistant that is given the chat
 * address reads these to find out where to sign in:
 *
 *   /.well-known/oauth-protected-resource/api/mcp
 *   /.well-known/oauth-authorization-server/api/auth
 *
 * The sign-in library answers them. Anything else here is "not found".
 */
export async function GET(request: Request) {
  return getAuth().handler(request);
}
