import { describe, expect, it } from "vitest";
import { cleanEmail, createLimiter, csvCell, toCsv } from "@/lib/audience/rules";
import { formatMoney, parseAmount, progress } from "@/lib/donations/rules";
import { decryptText, encryptText } from "@/lib/secrets/crypto";

describe("mailing list rules", () => {
  it("tidies and checks email addresses", () => {
    expect(cleanEmail("  Vera@Example.ORG ")).toBe("vera@example.org");
    for (const bad of ["", "vera", "vera@", "@example.org", "vera@example", "a b@example.org", "a@b.org\nbcc: x@y.org", 42, null]) {
      expect(cleanEmail(bad), String(bad)).toBeNull();
    }
  });

  it("stops spreadsheet formulas hidden in exported values", () => {
    expect(csvCell("=HYPERLINK(\"https://evil.example\")")).toBe("\"'=HYPERLINK(\"\"https://evil.example\"\")\"");
    expect(csvCell("+1 555 0100")).toBe("'+1 555 0100");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("Smith, Jo")).toBe('"Smith, Jo"');
    expect(toCsv(["a", "b"], [["1", "x,y"]])).toBe('a,b\r\n1,"x,y"\r\n');
  });

  it("limits how often one visitor can submit", () => {
    let time = 0;
    const allow = createLimiter(2, 1000, () => time);
    expect([allow("a"), allow("a"), allow("a")]).toEqual([true, true, false]);
    expect(allow("b")).toBe(true);
    time = 1001;
    expect(allow("a")).toBe(true);
  });
});

describe("donation amounts", () => {
  it("reads what donors type", () => {
    expect(parseAmount("25")).toEqual({ cents: 2500 });
    expect(parseAmount("25.5")).toEqual({ cents: 2550 });
    expect(parseAmount(" $1,000.00 ")).toEqual({ cents: 100_000 });
    expect(parseAmount(50)).toEqual({ cents: 5000 });
  });

  it("refuses amounts that are not sensible", () => {
    for (const bad of ["", "abc", "-5", "1e3", "25.555", "0", "0.99", "100000.01", "12 34", "1.2.3", "٢٥", null, undefined]) {
      expect("problem" in parseAmount(bad), String(bad)).toBe(true);
    }
  });

  it("never loses a cent to rounding", () => {
    expect(parseAmount("19.99")).toEqual({ cents: 1999 });
    expect(parseAmount("0.1")).toEqual({ problem: "The smallest donation is 1.00." });
    expect(parseAmount("1.10")).toEqual({ cents: 110 });
  });

  it("shows money and progress", () => {
    expect(formatMoney(5000, "usd")).toBe("$50.00");
    expect(formatMoney(5000, "usd", true)).toBe("$50");
    expect(formatMoney(5050, "usd", true)).toBe("$50.50");
    expect(formatMoney(1000, "eur")).toBe("€10.00");
    expect(progress(250, 1000)).toBe(25);
    expect(progress(5000, 1000)).toBe(100);
    expect(progress(10, 0)).toBe(0);
  });
});

describe("saved keys", () => {
  const secret = "s".repeat(40);
  it("can be read back with the same site secret only", () => {
    const stored = encryptText("sk_test_123", secret);
    expect(stored).not.toContain("sk_test_123");
    expect(decryptText(stored, secret)).toBe("sk_test_123");
    expect(decryptText(stored, "t".repeat(40))).toBeNull();
  });

  it("are stored differently every time, and tampering is noticed", () => {
    const [a, b] = [encryptText("same", secret), encryptText("same", secret)];
    expect(a).not.toBe(b);
    const tampered = `${a.slice(0, -2)}${a.endsWith("AA") ? "BB" : "AA"}`;
    expect(decryptText(tampered, secret)).toBeNull();
    expect(decryptText("not encrypted", secret)).toBeNull();
  });
});
