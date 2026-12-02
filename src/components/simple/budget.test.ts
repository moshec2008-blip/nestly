import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { budgetStatus, daysLeftInMonth, isMonthlyBudget, monthExpenses, previousMonth } from "./budget";

const tx = (over: Partial<FinanceTransaction>): FinanceTransaction => ({
  id: "1", title: "x", category: "סופר", amount: 100, type: "expense", date: "2026-12-02", status: "done", ...over,
});

describe("monthly budget", () => {
  it("shows what is left, or by how much it went over", () => {
    expect(budgetStatus(8000, 6200)).toMatchObject({ left: 1800, over: 0, share: 0.775 });
    expect(budgetStatus(8000, 8450)).toMatchObject({ left: 0, over: 450, share: 1 });
  });

  it("counts every expense of the month, and only expenses", () => {
    const items = [tx({}), tx({ amount: 50, date: "2026-12-30" }), tx({ type: "income", amount: 999 }), tx({ date: "2026-11-30" })];
    expect(monthExpenses(items, "2026-12")).toBe(150);
    expect(monthExpenses(items, "2026-11")).toBe(100);
  });

  it("knows the previous month and the days left", () => {
    expect(previousMonth("2026-01")).toBe("2025-12");
    expect(previousMonth("2026-12")).toBe("2026-11");
    expect(daysLeftInMonth("2026-12-02")).toBe(30);
    expect(daysLeftInMonth("2026-02-28")).toBe(1);
  });

  it("accepts only a positive budget", () => {
    expect(isMonthlyBudget({ id: "monthly", amount: 8000, updatedAt: "x" })).toBe(true);
    expect(isMonthlyBudget({ id: "monthly", amount: 0, updatedAt: "x" })).toBe(false);
    expect(isMonthlyBudget({ id: "other", amount: 5, updatedAt: "x" })).toBe(false);
  });
});
