import { describe, expect, it } from "vitest";
import { alreadyInTrip, amountIn, currencyIn, dateIn, readTripSheet } from "@/components/simple/tripSheet";
import type { FinanceTransaction } from "@/data/finance";

describe("a trip's own expense sheet", () => {
  it("reads headings, a currency column, and currency inside the amount", () => {
    const rows = [
      ["הוצאות טיול לרומא"],
      ["תאריך", "על מה", "סכום", "מטבע", "סוג", "הערות"],
      [new Date(2026, 11, 3), "כרטיסי טיסה", 3000, "שקל", "טיסות", "אישי ואושרית"],
      ["4/12/2026", "מלון", "120 יורו", "", "", ""],
      ["5.12.26", "מונית", "$45", "", "", ""],
      ["", "ארוחת ערב", 80, "פאונד", "", ""],
      ["", "סה\"כ", 3245, "", "", ""],
    ];
    const lines = readTripSheet(rows);
    expect(lines).toEqual([
      { title: "כרטיסי טיסה", amount: 3000, currency: "ILS", date: "2026-12-03", tripCategory: "טיסות", notes: "אישי ואושרית" },
      { title: "מלון", amount: 120, currency: "EUR", date: "2026-12-04", tripCategory: "לינה" },
      { title: "מונית", amount: 45, currency: "USD", date: "2026-12-05", tripCategory: "תחבורה" },
      { title: "ארוחת ערב", amount: 80, currency: "GBP", tripCategory: "אוכל" },
    ]);
  });
  it("works with no headings, and with the trip's currency as the default", () => {
    const lines = readTripSheet([["מוזיאון", 25], ["פיצה", "18.5"]], "EUR");
    expect(lines.map((l) => `${l.title}:${l.amount}:${l.currency}:${l.tripCategory}`)).toEqual(["מוזיאון:25:EUR:אטרקציות", "פיצה:18.5:EUR:אוכל"]);
  });
  it("takes the currency from the amount heading", () => {
    expect(readTripSheet([["פריט", "סכום בדולר"], ["שאטל", 30]])[0].currency).toBe("USD");
  });
  it("parses amounts, currencies and dates", () => {
    expect(amountIn("1,200.50")).toBe(1200.5);
    expect(amountIn("1.200,50 €")).toBe(1200.5);
    expect(currencyIn("USD")).toBe("USD");
    expect(currencyIn("יורו")).toBe("EUR");
    expect(dateIn(46359)).toBe("2026-12-03");
    expect(dateIn("31/13/2026")).toBeUndefined();
  });
  it("knows a line that is already in the trip", () => {
    const tx = { id: "a", type: "expense", title: "מלון", amount: 432, foreign: { currency: "EUR", amount: 120, rate: 3.6 }, date: "2026-12-04", tripId: "t", category: "טיולים", status: "done" } as FinanceTransaction;
    expect(alreadyInTrip({ title: "מלון", amount: 120, currency: "EUR", date: "2026-12-04", tripCategory: "לינה" }, "t", [tx])).toBe(true);
    expect(alreadyInTrip({ title: "מלון", amount: 120, currency: "EUR", date: "2026-12-05", tripCategory: "לינה" }, "t", [tx])).toBe(false);
  });
});

import { isNegative, linesToAdd } from "@/components/simple/tripSheet";
import { linesFromReading } from "@/components/simple/TripImport";
import { tripSummary, type Trip } from "@/components/simple/trips";
import { toShekels } from "@/components/simple/currency";

describe("a credit in the trip's list", () => {
  const trip = { id: "t", name: "רומא", createdAt: "2026-12-01" } as Trip;
  const asExpenses = (lines: ReturnType<typeof readTripSheet>) =>
    linesToAdd(lines, lines.map(() => true)).map((line, i) => ({
      id: String(i), type: "expense", title: line.title, category: "טיולים", status: "done", date: "2026-12-04", tripId: "t",
      amount: line.currency === "ILS" ? line.amount : toShekels(line.amount, 4),
    }) as FinanceTransaction);

  it("a €120 credit never adds €120 to the trip's expenses", () => {
    for (const cell of [-120, "-120", "−120 €", "120-", "(120)", "€ -120"]) {
      const lines = readTripSheet([["על מה", "סכום", "מטבע"], ["מלון", 480, "יורו"], ["ביטול לילה", cell, "יורו"]]);
      expect(lines[1]).toMatchObject({ amount: 120, currency: "EUR", credit: true });
      expect(tripSummary(trip, asExpenses(lines)).spent).toBe(1920); // only the hotel: 480 × 4
    }
  });
  it("the words זיכוי / החזר mark a credit too, a plain amount does not", () => {
    const lines = readTripSheet([["על מה", "סכום"], ["זיכוי מהמלון", 120], ["מונית", 45]]);
    expect(lines.map((l) => Boolean(l.credit))).toEqual([true, false]);
    expect(isNegative("1,200.50")).toBe(false);
    expect(isNegative("2026-12-03")).toBe(false);
  });
  it("a credit read from a photo is kept apart as well", () => {
    const lines = linesFromReading([{ description: "החזר", amount: -120, currency: "EUR", tripCategory: "אחר" }, { description: "פיצה", amount: 20, currency: "EUR", tripCategory: "אוכל", credit: true }], "ILS");
    expect(lines.every((l) => l.credit && l.amount > 0)).toBe(true);
    expect(linesToAdd(lines, [true, true])).toEqual([]);
  });
});

import { savedProtectionNote } from "@/components/simple/EncryptionSheet";

describe("the privacy line under AI imports follows the real encryption state", () => {
  const at = (phase: string | null) => (phase ? { kind: "ready", row: { phase } } : { kind: "off" }) as unknown as Parameters<typeof savedProtectionNote>[0];
  it("never says 'encrypted' while a readable copy is still on the server", () => {
    expect(savedProtectionNote(at(null))).toMatch(/בהרשאות בלבד/);
    expect(savedProtectionNote(at("copying"))).toMatch(/עותק קריא שלו יישאר בשרת/);
    expect(savedProtectionNote(at("switching"))).toMatch(/עוד לא הסתיים/);
    expect(savedProtectionNote(at("done"))).toMatch(/מוצפן מקצה לקצה/);
    expect(savedProtectionNote(at("done"))).toMatch(/הקריאה ב־AI עצמה לא מוצפנת/);
    expect(savedProtectionNote(at("done"), false)).not.toMatch(/AI/);
  });
});
