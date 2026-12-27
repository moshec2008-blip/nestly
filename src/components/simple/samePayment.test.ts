import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import type { ScannedReceipt } from "@/components/simple/data";
import { doubtfulGroups } from "@/components/simple/samePayment";
import { cleanReading } from "@/components/simple/tripDocs";
import { tripReceipts } from "@/components/simple/trips";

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
