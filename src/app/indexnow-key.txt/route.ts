import { connection } from "next/server";
import { indexNowKey } from "@/lib/seo/indexnow";

/** Proves to search engines that IndexNow messages for this address come from this site. */
export async function GET() {
  await connection();
  return new Response(indexNowKey(), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
