import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { eq } from "drizzle-orm";
import type { Actor } from "@/lib/actor";
import { getAuth, mcpResource } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { buildMcpServer } from "@/lib/mcp/server";
import { isLevel } from "@/lib/permissions";

/**
 * The address AI assistants connect to: SITE_URL/api/mcp.
 *
 * Every request must carry a token that this site issued to a signed-in
 * person for this address. The person's permission level is read from the
 * database on every request, so lowering a level or removing an account
 * takes effect at once, even for an assistant that is already connected.
 */
async function chatActor(userId: string | undefined): Promise<Actor | null> {
  if (!userId) return null;
  const [user] = await getDb()
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!user || !isLevel(user.role)) return null;
  return { id: user.id, email: user.email, role: user.role, channel: "chat" };
}

function jsonError(status: number, message: string) {
  return Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status });
}

export async function POST(request: Request) {
  const resource = mcpResource(getEnv().SITE_URL);
  if (!resource) {
    return jsonError(404, "The chat connection needs the site to use an https:// address.");
  }
  const guarded = requireMcpAuth(
    getAuth(),
    async (authorized, claims) => {
      const actor = await chatActor(claims.sub);
      if (!actor) return jsonError(403, "This account no longer has access to the site.");
      return createMcpHandler(() => buildMcpServer(actor)).fetch(authorized);
    },
    { resource },
  );
  return guarded(request);
}

function notAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export { notAllowed as GET, notAllowed as DELETE };
