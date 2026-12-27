import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import type { ScannedReceipt } from "@/components/simple/data";
import { doubtfulGroups, samePaymentIn } from "@/components/simple/samePayment";
import { cleanReading, ticketsWithoutExpense } from "@/components/simple/tripDocs";
import { groupLostPhotos } from "@/components/simple/receiptPhotos";
import { guessTripCategory, missingExpenses, tripOn, tripReceipts, type Trip } from "@/components/simple/trips";

const tx = (id: string, amount: number, foreign?: [string, number], tripCategory = "טיסות") =>
  ({ id, title: id, amount, type: "expense", date: "2027-01-10", tripId: "t", tripCategory, ...(foreign ? { foreign: { currency: foreign[0], amount: foreign[1], rate: amount / foreign[1] } } : {}) }) as unknown as FinanceTransaction;

describe("one price in several currencies", () => {
  const usd = tx("usd", 1200, ["USD", 400.5]), pln = tx("pln", 1201, ["PLN", 1481.85]), ils = tx("ils", 1481.85);
  it("finds the ticket recorded in dollars, zlotys and by mistake in shekels", () => {
    expect(doubtfulGroups([usd, pln, ils, tx("food", 1200, undefined, "אוכל")])[0].map((item) => item.id).sort()).toEqual(["ils", "pln", "usd"]);
    expect(doubtfulGroups([usd, pln], ["usd", "pln"])).toEqual([]);
  });
  it("leaves two equal tickets in one currency, and round prices, alone", () => {
    expect(doubtfulGroups([usd, tx("second", 1200, ["USD", 400.5])])).toEqual([]);
    expect(doubtfulGroups([tx("a", 100), tx("b", 85, ["PLN", 100])])).toEqual([]);
  });
  it("does not turn an unread currency into shekels silently", () => {
    expect(cleanReading({ total: 1481.85 }).currencyRead).toBe(false);
    expect(cleanReading({ total: 1481.85, currency: "PLN" })).toMatchObject({ currency: "PLN", currencyRead: true });
  });
});

it("a trip shows every receipt: scanned in it, or behind an expense assigned to it", () => {
  const receipt = (id: string, rest: Partial<ScannedReceipt>) => ({ id, merchant: id, date: "2027-01-10", total: 1, items: [], scannedAt: "", ...rest });
  const other = { ...tx("moved", 5), tripId: undefined };
  const list = [receipt("linked", { expenseId: "usd" }), receipt("only-photo", { tripId: "t" }), receipt("expense-deleted", { tripId: "t", expenseId: "gone" }), receipt("taken-out", { tripId: "t", expenseId: "moved" }), receipt("home", {})];
  expect(tripReceipts("t", list, [tx("usd", 5), other]).map((item) => item.id)).toEqual(["linked", "only-photo", "expense-deleted"]);
});

describe("what a trip misses", () => {
  const trip: Trip = { id: "t", name: "x", createdAt: "", startDate: "2027-01-10", endDate: "2027-01-13" };
  const loose = (id: string, date: string) => ({ ...tx(id, 10), tripId: undefined, date });
  it("points at expenses made during it, and only then", () => {
    const list = [loose("in", "2027-01-13"), loose("before", "2027-01-09"), loose("skipped", "2027-01-11"), tx("already", 5)];
    expect(missingExpenses({ ...trip, skippedCosts: ["skipped"] }, list).map((item) => item.id)).toEqual(["in"]);
    expect(tripOn([{ ...trip, id: "undated", startDate: undefined }, trip], "2027-01-12")?.id).toBe("t");
    expect(tripOn([trip], "2027-01-14")).toBeUndefined();
  });
  it("finds the second passenger's ticket that shares an expense", () => {
    const doc = (id: string, name: string) => ({ id, kind: "flight" as const, title: id, flights: [], files: [], addedAt: "", passengers: [name], expenseId: "e" });
    const docs = [doc("a", "ISRAELI/DAN MR"), doc("b", "ISRAELI/DANA MRS"), doc("again", "Dan Israeli")];
    expect(ticketsWithoutExpense({ ...trip, docs }, [tx("e", 100)]).map((item) => item.doc.id)).toEqual(["b"]);
    expect(ticketsWithoutExpense({ ...trip, docs, checkedCosts: ["b"] }, [tx("e", 100)])).toEqual([]);
  });
  it("knows a cafe at the airport is food", () => {
    expect(["קפה טרמינל 3 נתב\"ג", "לחמניות לטיסה", "חניה רכבל", "אופנועי שלג"].map((title) => guessTripCategory("", title))).toEqual(["אוכל", "אוכל", "תחבורה", "אטרקציות"]);
  });
  it("lists photos no receipt points to, once each", () => {
    const at = "2027-01-10T10:00:00Z";
    const files = ["kept-1.jpg", "lost-1.jpg", "lost-1.jpg.enc", "lost-2.jpg", "trip-x-1.pdf"].map((name) => ({ name, created_at: at }));
    expect(groupLostPhotos(files, "f", ["kept"], Date.parse(at) + 9e6)).toEqual([{ id: "lost", date: "2027-01-10", paths: ["f/lost-1.jpg", "f/lost-2.jpg"] }]);
    expect(groupLostPhotos(files, "f", [], Date.parse(at) + 1000)).toEqual([]);
  });
});

describe("one payment written by hand and scanned", () => {
  it("needs the same currency, amount and days", () => {
    const item: FinanceTransaction = { ...tx("a", 80), date: "2027-01-10", foreign: { currency: "PLN", amount: 100.5, rate: 0.8 } };
    expect(samePaymentIn({ amount: 100.5, currency: "PLN" }, "2027-01-11", item)).toBe(true);
    expect(samePaymentIn({ amount: 100.5, currency: "ILS" }, "2027-01-10", item)).toBe(false);
    expect(samePaymentIn({ amount: 100.5, currency: "PLN" }, "2027-01-20", item)).toBe(false);
  });
});
