import "server-only";
import { createHmac } from "node:crypto";
import { getEnv } from "@/lib/env";
import { getSettings } from "@/lib/settings/service";

/**
 * IndexNow: a way to tell search engines that a page changed, so they do
 * not have to discover it. The site proves it owns its address by serving
 * a key at /indexnow-key.txt. The key is not a secret.
 */
export function indexNowKey(): string {
  return createHmac("sha256", getEnv().AUTH_SECRET).update("indexnow key").digest("hex").slice(0, 32);
}

/** Tells search engines about changed pages. Never delays or fails a publish. */
export function announceChanges(paths: string[]): void {
  void (async () => {
    try {
      const settings = await getSettings("search");
      if (!settings.indexNow || !settings.visible || paths.length === 0) return;
      const site = new URL(getEnv().SITE_URL);
      // INDEXNOW_ENDPOINT exists for automated tests only.
      const endpoint = process.env.INDEXNOW_ENDPOINT ?? "https://api.indexnow.org/indexnow";
      if (!process.env.INDEXNOW_ENDPOINT && (site.protocol !== "https:" || site.hostname === "localhost")) return;
      const origin = site.origin;
      await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          host: site.host,
          key: indexNowKey(),
          keyLocation: `${origin}/indexnow-key.txt`,
          urlList: [...new Set(paths)].slice(0, 100).map((path) => `${origin}${path === "/" ? "/" : path}`),
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      console.warn("openjumpstart: search engines could not be told about a change.", error);
    }
  })();
}
