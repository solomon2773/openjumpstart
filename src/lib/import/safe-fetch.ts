import "server-only";
import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { isIP } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { isAllowedTestHost, isPublicAddress } from "./addresses";

/**
 * Fetches a page from the public internet, and only from there.
 *
 * The protection is at the moment of connecting: the name is looked up,
 * every address it leads to is checked, and the connection is made to an
 * address that passed. A name that points at a private network is refused,
 * including when it changes its answer between two lookups, and including
 * after a redirect, because every hop goes through the same check.
 */
export class FetchRefused extends Error {}

const USER_AGENT = "openjumpstart-importer/1.0 (+https://github.com/solomon2773/openjumpstart)";

function guardedLookup(hostWithPort: string): LookupFunction {
  return (hostname, options, callback) => {
    lookup(hostname, { ...(typeof options === "object" ? options : {}), all: true }, (error, addresses) => {
      if (error) return callback(error, "", 0);
      const list = Array.isArray(addresses) ? addresses : [];
      const safe = isAllowedTestHost(hostWithPort) ? list : list.filter((entry) => isPublicAddress(entry.address));
      // Every address must be public. A name that mixes public and private ones is refused whole.
      if (list.length === 0 || safe.length !== list.length) {
        return callback(new FetchRefused("That address leads to a private network, which the site will not read."), "", 0);
      }
      if (typeof options === "object" && options.all) return callback(null, safe as never, 0);
      callback(null, safe[0].address, safe[0].family);
    });
  };
}

export type Fetched = { url: URL; status: number; contentType: string; body: Buffer };

function once(url: URL, maxBytes: number, timeoutMs: number, accept: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    // A bare number is never looked up, so it is checked here instead.
    if (isIP(host) && !isPublicAddress(host) && !isAllowedTestHost(url.host)) {
      return reject(new FetchRefused("That address is on a private network, which the site will not read."));
    }
    const client = url.protocol === "https:" ? https : http;
    const request = client.request(
      url,
      {
        method: "GET",
        lookup: guardedLookup(url.host),
        headers: { "user-agent": USER_AGENT, accept, "accept-encoding": "gzip, deflate, br" },
        timeout: timeoutMs,
      },
      (response) => {
        const encoding = String(response.headers["content-encoding"] ?? "").toLowerCase();
        const stream =
          encoding === "gzip" ? response.pipe(createGunzip())
          : encoding === "br" ? response.pipe(createBrotliDecompress())
          : encoding === "deflate" ? response.pipe(createInflate())
          : response;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            request.destroy(new FetchRefused("That file is too large to copy."));
            return;
          }
          chunks.push(chunk);
        });
        stream.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }));
        stream.on("error", reject);
      },
    );
    request.on("timeout", () => request.destroy(new FetchRefused("The website took too long to answer.")));
    request.on("error", reject);
    request.end();
  });
}

/** Fetches one address, following up to five redirects, each one checked again. */
export async function safeGet(
  start: URL,
  options: { maxBytes?: number; timeoutMs?: number; accept?: string } = {},
): Promise<Fetched> {
  let url = start;
  for (let hop = 0; hop <= 5; hop += 1) {
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new FetchRefused("Only web addresses can be read.");
    if (url.username || url.password) throw new FetchRefused("The address must not contain a user name or password.");
    if (url.port && !["80", "443"].includes(url.port) && !isAllowedTestHost(url.host)) {
      throw new FetchRefused("The address must not name a special port.");
    }
    const response = await once(url, options.maxBytes ?? 3_000_000, options.timeoutMs ?? 15_000, options.accept ?? "text/html,*/*;q=0.5");
    const location = response.headers.location;
    if (response.status >= 300 && response.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    return {
      url,
      status: response.status,
      contentType: String(response.headers["content-type"] ?? "").toLowerCase(),
      body: response.body,
    };
  }
  throw new FetchRefused("The website redirected too many times.");
}
