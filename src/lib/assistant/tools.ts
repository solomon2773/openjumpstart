import "server-only";
import { createMCPClient } from "@ai-sdk/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { Actor } from "@/lib/actor";
import { buildMcpServer } from "@/lib/mcp/server";

/**
 * The built-in chat reaches the site the same way outside assistants do:
 * through the site's MCP tools. The only difference is the wire. An
 * outside assistant connects over the internet and signs in; the built-in
 * chat talks to the same tool server inside the app, for the person who is
 * already signed in to the admin screen.
 */
export async function connectSiteTools(actor: Actor) {
  const handler = createMcpHandler(() => buildMcpServer({ ...actor, channel: "chat" }));
  return createMCPClient({
    transport: {
      type: "http",
      // Never fetched over a network: every request goes to the handler above.
      url: "http://site.internal/api/mcp",
      fetch: (input, init) => handler.fetch(new Request(input, init)),
    },
  });
}

/**
 * Tools that change what visitors see, or take something away. The
 * built-in chat asks the person to approve each of these before it runs.
 */
export const NEEDS_APPROVAL = [
  "publish_content",
  "schedule_publish",
  "unpublish_content",
  "rollback_content",
  "trash_content",
  "change_address",
  "update_settings",
  "rollback_settings",
  "delete_category",
] as const;
