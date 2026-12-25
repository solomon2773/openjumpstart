import { isClockToken } from "@/lib/clock";
import { publishDueItems } from "@/lib/content/service";
import { getEnv } from "@/lib/env";

/**
 * Called by the app itself once a minute (see src/instrumentation.ts).
 * Anyone else gets "not found".
 */
export async function POST(request: Request) {
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? null;
  if (!(await isClockToken(getEnv().AUTH_SECRET, given))) {
    return new Response("Not found", { status: 404 });
  }
  const published = await publishDueItems();
  return Response.json({ published });
}
