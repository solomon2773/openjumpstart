/**
 * The app wakes itself once a minute to do timed work, such as publishing
 * scheduled drafts. The wake-up is a request to its own address, so the
 * work runs like any other request. This token proves the request came
 * from the app itself. It is derived from AUTH_SECRET and never leaves
 * the server.
 */
export async function clockToken(secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode("openjumpstart clock"));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function isClockToken(secret: string, given: string | null): Promise<boolean> {
  if (!given) return false;
  const expected = await clockToken(secret);
  if (expected.length !== given.length) return false;
  // Compare every character, so the time taken says nothing about the token.
  let difference = 0;
  for (let i = 0; i < expected.length; i += 1) {
    difference |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  }
  return difference === 0;
}
