/**
 * Rules for the mailing list that need no database, so they are easy to test.
 */

/** A practical check that something looks like an email address. */
export function cleanEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@<>(),;:"\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email) ? email : null;
}

/**
 * Makes a value safe for a spreadsheet. A cell that starts with = + - or @
 * would be run as a formula by Excel and others, so it gets a leading quote.
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(header: string[], rows: string[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/**
 * A small guard against floods of requests: at most `limit` per `windowMs`
 * for one key (for example a visitor's network address). Kept in memory,
 * which is enough to blunt abuse without storing visitors' addresses.
 */
export function createLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const seen = new Map<string, { count: number; resetAt: number }>();
  return function allow(key: string): boolean {
    const time = now();
    if (seen.size > 5000) {
      for (const [entry, value] of seen) if (value.resetAt <= time) seen.delete(entry);
    }
    const current = seen.get(key);
    if (!current || current.resetAt <= time) {
      seen.set(key, { count: 1, resetAt: time + windowMs });
      return true;
    }
    current.count += 1;
    return current.count <= limit;
  };
}
