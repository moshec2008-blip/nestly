import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { moneyTotals } from "@/components/simple/moneyMath";
import { categoryTotals } from "@/components/simple/monthSummary";
import { monthExpenses } from "@/components/simple/budget";
import { maaserStatus } from "@/components/simple/setAside";
import { guessIncomeCategory } from "@/components/simple/categoryGuess";

const tx = (p: Partial<FinanceTransaction>): FinanceTransaction => ({
  id: Math.random().toString(),
  title: "x",
  category: "אחר",
  amount: 100,
  type: "expense",
  date: "2026-12-01",
  status: "done",
  ...p,
});

const items = [
  tx({ category: "ביגוד", amount: 300 }),
  tx({ category: "סופר", amount: 500 }),
  tx({ type: "income", category: "משכורת", amount: 8000 }),
  tx({ type: "income", category: "החזר", refundOf: "ביגוד", amount: 120 }),
  tx({ type: "income", category: "החזר", amount: 400, title: "החזר מס" }),
];

describe("refunds", () => {
  it("a store refund lowers spending, a refund with no expense is income", () => {
    expect(moneyTotals(items)).toEqual({ income: 8400, expense: 680 });
    expect(monthExpenses(items, "2026-12")).toBe(680);
  });

  it("lowers its own category only", () => {
    const { total, categories } = categoryTotals(items);
    expect(total).toBe(680);
    expect(categories.find((row) => row.category === "ביגוד")?.total).toBe(180);
  });

  it("a refund of last month's purchase does not show a negative category", () => {
    const { categories } = categoryTotals([tx({ type: "income", category: "החזר", refundOf: "ביגוד", amount: 50 })]);
    expect(categories).toEqual([]);
  });

  it("is not counted for maaser", () => {
    expect(maaserStatus({ id: "maaser", kind: "maaser", percent: 10, startMonth: "2026-12" }, items).income).toBe(8400);
  });

  it("recognises refund words", () => {
    expect(guessIncomeCategory("זיכוי זארה")).toBe("החזר");
    expect(guessIncomeCategory("משכורת")).toBeNull();
  });
});

import { currencySymbol, formatRate, toShekels } from "@/components/simple/currency";
describe("currency", () => {
  it("converts to the agora and shows sensible symbols and rates", () => {
    expect(toShekels(100, 3.27)).toBe(327);
    expect(toShekels(12.5, 3.5405)).toBe(44.26);
    expect(currencySymbol("USD")).toBe("$");
    expect(currencySymbol("EUR")).toBe("€");
    expect(currencySymbol("ILS")).toBe("₪");
    expect(formatRate(3.27)).toBe("3.27");
    expect(formatRate(0.020392)).toBe("0.0204");
  });
});
