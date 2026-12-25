/**
 * Rules about web addresses for "copy a site from its address".
 *
 * The copying runs on the server, and the address comes from a person. So
 * the server must never be talked into fetching something on its own
 * private network (a database, a cloud control address, another service).
 * These checks are the heart of that protection. No network code here.
 */
import { isIP } from "node:net";

function ipv4Parts(address: string): number[] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  const numbers = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : -1));
  return numbers.every((n) => n >= 0 && n <= 255) ? numbers : null;
}

function isPublicIpv4(address: string): boolean {
  const parts = ipv4Parts(address);
  if (!parts) return false;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return false; // this network, private, loopback
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false; // private
  if (a === 192 && b === 168) return false; // private
  if (a === 192 && b === 0 && c === 0) return false; // protocol assignments
  if (a === 192 && b === 0 && c === 2) return false; // documentation
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // documentation
  if (a === 203 && b === 0 && c === 113) return false; // documentation
  if (a >= 224) return false; // multicast and reserved
  return true;
}

/** Expands an IPv6 address to its eight 16-bit groups, or null if it is not valid. */
function ipv6Groups(address: string): number[] | null {
  let text = address.toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  // An IPv4 address in the last 32 bits, as in ::ffff:10.0.0.1
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (tail) {
    const parts = ipv4Parts(tail[1]);
    if (!parts) return null;
    text = text.slice(0, -tail[1].length) + `${((parts[0] << 8) | parts[1]).toString(16)}:${((parts[2] << 8) | parts[3]).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...rest];
  const numbers = groups.map((group) => (/^[0-9a-f]{1,4}$/.test(group) ? Number.parseInt(group, 16) : -1));
  return numbers.length === 8 && numbers.every((n) => n >= 0) ? numbers : null;
}

function isPublicIpv6(address: string): boolean {
  const groups = ipv6Groups(address);
  if (!groups) return false;
  const [first, second] = groups;
  const embedded = `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
  if (groups.slice(0, 5).every((g) => g === 0) && (groups[5] === 0xffff || groups[5] === 0)) {
    // ::ffff:a.b.c.d (an IPv4 address in disguise) and ::, ::1
    return groups[5] === 0xffff ? isPublicIpv4(embedded) : false;
  }
  if (first === 0x64 && second === 0xff9b) return isPublicIpv4(embedded); // NAT64
  if (first === 0x2002) return isPublicIpv4(`${second >> 8}.${second & 255}.${groups[2] >> 8}.${groups[2] & 255}`); // 6to4
  if ((first & 0xfe00) === 0xfc00) return false; // unique local
  if ((first & 0xffc0) === 0xfe80) return false; // link-local
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (first === 0x2001 && second === 0xdb8) return false; // documentation
  if (first === 0x2001 && second === 0) return false; // Teredo
  // Only the global unicast block is taken as public.
  return (first & 0xe000) === 0x2000;
}

/** True only for an address on the public internet. */
export function isPublicAddress(address: string): boolean {
  const kind = isIP(address.replace(/^\[|\]$/g, ""));
  if (kind === 4) return isPublicIpv4(address);
  if (kind === 6) return isPublicIpv6(address);
  return false;
}

/**
 * Checks an address a person typed and returns it tidied up, or a sentence
 * saying what is wrong. This looks at the text only. The network address
 * the name leads to is checked again at the moment of connecting.
 */
export function checkSourceUrl(input: string): { url: URL } | { problem: string } {
  const typed = input.trim();
  if (!typed) return { problem: "Type the address of the website." };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return { problem: "That does not look like a web address." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { problem: "The address must start with https:// or http://." };
  }
  if (url.username || url.password) return { problem: "The address must not contain a user name or password." };
  if (url.port && !["80", "443"].includes(url.port) && !isAllowedTestHost(url.host)) {
    return { problem: "The address must not name a special port." };
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (!isPublicAddress(host) && !isAllowedTestHost(url.host)) {
      return { problem: "That address is on a private network, which the site will not read." };
    }
  } else if (!host.includes(".") || /\.(local|localhost|internal|lan|home|corp|test|invalid|example)$/i.test(host) || host === "localhost") {
    if (!isAllowedTestHost(url.host)) return { problem: "That address is not a public website." };
  }
  url.hash = "";
  return { url };
}

/**
 * IMPORT_ALLOW_HOSTS lists exact "host:port" values that skip the private
 * network check. It exists for automated tests, and for an owner copying a
 * site that lives on their own private network. Leave it unset otherwise.
 */
export function isAllowedTestHost(hostWithPort: string): boolean {
  const allowed = (process.env.IMPORT_ALLOW_HOSTS ?? "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(hostWithPort.toLowerCase());
}

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** True when two addresses belong to the same website ("www." does not matter). */
export function sameSite(a: URL, b: URL): boolean {
  return bare(a.hostname) === bare(b.hostname) && (a.port || "") === (b.port || "");
}

const SKIP_EXTENSION = /\.(jpe?g|png|gif|webp|avif|svg|ico|pdf|zip|gz|mp[34]|mov|avi|docx?|xlsx?|pptx?|css|js|json|xml|rss|atom|txt|woff2?|ttf|eot)$/i;
const SKIP_PATH = /(^|\/)(wp-admin|wp-login|wp-json|admin|login|logout|signin|sign-in|signup|register|cart|checkout|account|search|feed|tag|tags|author|cdn-cgi)(\/|$)/i;

/** The form of a page address used to tell pages apart, or null for something not worth copying. */
export function pageKey(link: string, base: URL): string | null {
  let url: URL;
  try {
    url = new URL(link, base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!sameSite(url, base)) return null;
  if (SKIP_EXTENSION.test(url.pathname) || SKIP_PATH.test(url.pathname)) return null;
  // Pages that differ only by a question-mark part are usually the same page, or a search.
  if (url.search) return null;
  const path = url.pathname.replace(/\/index\.(html?|php)$/i, "/").replace(/\/+$/, "") || "/";
  return `${base.protocol}//${base.host}${path}`;
}
