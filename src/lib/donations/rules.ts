/**
 * Money rules for donations. No database or framework code here.
 */

/** Currencies offered. All use two decimals, which keeps the sums simple. */
export const CURRENCIES = [
  { value: "usd", label: "US dollars (USD)" },
  { value: "eur", label: "Euros (EUR)" },
  { value: "gbp", label: "British pounds (GBP)" },
  { value: "cad", label: "Canadian dollars (CAD)" },
  { value: "aud", label: "Australian dollars (AUD)" },
  { value: "nzd", label: "New Zealand dollars (NZD)" },
  { value: "chf", label: "Swiss francs (CHF)" },
] as const;

export const MIN_DONATION = 100; // 1.00
export const MAX_DONATION = 10_000_000; // 100,000.00

export function isCurrency(value: unknown): boolean {
  return CURRENCIES.some((currency) => currency.value === value);
}

/**
 * Reads an amount a visitor typed, such as "25", "25.50" or "1,000", and
 * returns it in cents. Returns a sentence explaining the problem otherwise.
 */
export function parseAmount(input: unknown): { cents: number } | { problem: string } {
  const text = String(input ?? "").trim().replace(/^[$€£]\s*/, "").replace(/,(?=\d{3}(\D|$))/g, "");
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) return { problem: "Enter an amount in numbers, such as 25 or 25.50." };
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents < MIN_DONATION) return { problem: "The smallest donation is 1.00." };
  if (cents > MAX_DONATION) return { problem: "For a gift this large, please contact us directly. Thank you." };
  return { cents };
}

export function formatMoney(cents: number, currency: string, whole = false): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: isCurrency(currency) ? currency.toUpperCase() : "USD",
    minimumFractionDigits: whole && cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

/** How far a project is toward its goal, as a whole percentage from 0 to 100. */
export function progress(raisedCents: number, goalCents: number): number {
  if (goalCents <= 0) return 0;
  return Math.max(0, Math.min(100, Math.floor((raisedCents / goalCents) * 100)));
}
