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
