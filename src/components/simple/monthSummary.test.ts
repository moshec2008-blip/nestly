import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { businessKey, categoryTotals, groupByBusiness } from "./monthSummary";

const tx = (over: Partial<FinanceTransaction>): FinanceTransaction => ({
  id: Math.random().toString(), title: "פז", category: "רכב", amount: 100, type: "expense", date: "2026-12-02", status: "done", ...over,
});

describe("monthly summary", () => {
  it("adds up expenses by category, largest first, ignoring income", () => {
    const { total, categories } = categoryTotals([
      tx({ amount: 300 }), tx({ amount: 100, title: "רב קו" }), tx({ category: "סופר", amount: 600 }), tx({ type: "income", amount: 5000, category: "משכורת" }),
    ]);
    expect(total).toBe(1000);
    expect(categories.map((c) => [c.category, c.total, c.count])).toEqual([["סופר", 600, 1], ["רכב", 400, 2]]);
    expect(categories[1].share).toBeCloseTo(0.4);
  });

  it("treats branch numbers and punctuation as the same business", () => {
    expect(businessKey("שופרסל דיל 123")).toBe(businessKey("שופרסל-דיל"));
    expect(businessKey("פז 4521")).toBe("פז");
  });

  it("groups a category's expenses by business", () => {
    const groups = groupByBusiness([
      tx({ amount: 300, date: "2026-12-01" }), tx({ title: "פז 77", amount: 240, date: "2026-12-09" }), tx({ title: "רב קו", amount: 50 }),
    ]);
    expect(groups.map((g) => [g.name, g.total, g.count])).toEqual([["פז", 540, 2], ["רב קו", 50, 1]]);
    expect(groups[0].items[0].date).toBe("2026-12-09");
  });
});
