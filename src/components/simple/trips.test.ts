import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { categoryTotals } from "./monthSummary";
import { assignableExpenses, guessTripCategory, isTrip, openTrips, sortTrips, tripSummary, tripTab, withoutTrip, type Trip } from "./trips";

const tx = (over: Partial<FinanceTransaction>): FinanceTransaction => ({
  id: Math.random().toString(), title: "x", category: "טיולים", amount: 100, type: "expense", date: "2026-12-02", status: "done", ...over,
});
const trip: Trip = { id: "t1", name: "צפון", budget: 6000, saved: 2500, createdAt: "2026-11-01" };

describe("trips", () => {
  it("adds up a trip's expenses by trip category, with what is left or over", () => {
    const items = [
      tx({ tripId: "t1", tripCategory: "לינה", amount: 3000 }),
      tx({ tripId: "t1", tripCategory: "אוכל", amount: 800 }),
      tx({ tripId: "t1", amount: 200 }),
      tx({ tripId: "other", amount: 999 }),
      tx({ amount: 50 }),
      tx({ tripId: "t1", type: "income", amount: 400, category: "החזר" }),
    ];
    const summary = tripSummary(trip, items);
    expect(summary).toMatchObject({ spent: 4000, count: 3, left: 2000, over: 0 });
    expect(summary.byCategory.map((c) => [c.category, c.total])).toEqual([["לינה", 3000], ["אוכל", 800], ["אחר", 200]]);
    expect(tripSummary({ ...trip, budget: 3500 }, items)).toMatchObject({ left: 0, over: 500 });
    expect(tripSummary({ ...trip, budget: undefined }, items)).toMatchObject({ left: 0, over: 0 });
  });

  it("counts a trip expense once in the month", () => {
    const items = [tx({ tripId: "t1", amount: 300 }), tx({ category: "סופר", amount: 200 })];
    expect(categoryTotals(items).total).toBe(500);
    expect(tripSummary(trip, items).spent).toBe(300);
  });

  it("offers recent expenses not in another trip", () => {
    const items = [
      tx({ id: "a", date: "2026-11-20", category: "רכב" }),
      tx({ id: "b", date: "2026-11-25", tripId: "t9" }),
      tx({ id: "c", date: "2026-08-01" }),
      tx({ id: "d", type: "income" }),
    ];
    expect(assignableExpenses(trip, items, "2026-12-02").map((t) => t.id)).toEqual(["a"]);
    expect(assignableExpenses({ ...trip, startDate: "2026-08-10", endDate: "2026-08-15" }, items, "2026-12-02").map((t) => t.id)).toEqual(["c"]);
  });

  it("takes an expense out of a trip", () => {
    expect(withoutTrip(tx({ tripId: "t1", tripCategory: "לינה" }))).not.toHaveProperty("tripId");
    expect(withoutTrip(tx({ tripId: "t1" })).category).toBe("אחר");
    expect(withoutTrip(tx({ tripId: "t1", category: "רכב" })).category).toBe("רכב");
  });

  it("guesses, validates and sorts", () => {
    expect(guessTripCategory("רכב")).toBe("תחבורה");
    expect(guessTripCategory("סופר")).toBe("אוכל");
    expect(guessTripCategory("אחר", "אל על נתיבי אויר")).toBe("טיסות");
    expect(guessTripCategory("אחר", "צימר בגליל")).toBe("לינה");
    expect(guessTripCategory("אחר", "מסעדת הגליל")).toBe("אוכל");
    expect(isTrip(trip)).toBe(true);
    expect(isTrip({ ...trip, name: " " })).toBe(false);
    expect(sortTrips([{ ...trip, id: "old", ended: true }, { ...trip, id: "new" }]).map((t) => t.id)).toEqual(["new", "old"]);
  });
});

describe("trip folders", () => {
  const today = "2026-12-29";
  const tab = (startDate?: string, endDate?: string, ended?: boolean) => tripTab({ startDate, endDate, ended }, today);
  it("writes the dates on the tab", () => {
    expect(tab("2026-12-28", "2026-12-31")).toBe("28 עד 31 בדצמבר");
    expect(tab("2026-09-28", "2026-10-01", true)).toBe("28.9 עד 1.10");
    expect(tab("2025-07-01", "2025-07-08", true)).toBe("1 עד 8 ביולי 2025");
    expect(tab("2025-12-30", "2026-01-02")).toBe("30.12 עד 2.1");
    expect(tab("2027-01-22")).toBe("מ־22 בינואר");
    expect(tab(undefined, "2027-01-22")).toBe("עד 22 בינואר");
    expect(tab("2027-01-22", "2027-01-22")).toBe("22 בינואר");
    expect([tab(), tab(undefined, undefined, true)]).toEqual(["בלי תאריכים", "הסתיים"]);
  });
  it("puts the trip happening now or next on top", () => {
    const make = (id: string, startDate?: string, endDate?: string, ended?: boolean): Trip => ({ id, name: id, startDate, endDate, ended, createdAt: "2026-11-01" });
    const list = [make("later", "2027-03-01", "2027-03-05"), make("over", "2026-10-01", "2026-10-03"), make("none"), make("now", "2026-12-28", "2026-12-31"), make("next", "2027-01-22", "2027-01-23"), make("ended", "2026-12-28", "2026-12-31", true)];
    expect(openTrips(list, today).map((item) => item.id)).toEqual(["now", "next", "later", "none", "over"]);
  });
});
