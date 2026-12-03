import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { addMonths, installmentFromText, splitInstallments } from "@/components/simple/installments";
import { findExisting, type StatementLine } from "@/components/simple/statementImport";

const line = (p: Partial<StatementLine>): StatementLine => ({ date: "2027-01-15", description: "זארה", amount: 200, direction: "out", category: "ביגוד", ...p });
const tx = (p: Partial<FinanceTransaction>): FinanceTransaction => ({ id: "x", title: "זארה", category: "ביגוד", amount: 200, type: "expense", date: "2026-12-15", status: "done", ...p });

describe("installments", () => {
  it("splits into whole shekels, remainder first, month by month", () => {
    expect(splitInstallments(1000, 3, "2026-12-31")).toEqual([
      { amount: 334, date: "2026-12-31" },
      { amount: 333, date: "2027-01-31" },
      { amount: 333, date: "2027-02-28" },
    ]);
    expect(splitInstallments(500, 1, "2026-12-01")).toEqual([{ amount: 500, date: "2026-12-01" }]);
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
  });

  it("reads 'תשלום 2 מתוך 6'", () => {
    expect(installmentFromText("זארה תשלום 2 מתוך 6")).toEqual({ index: 2, count: 6 });
    expect(installmentFromText("זארה")).toBeNull();
  });

  it("a card line finds its recorded payment, not a new expense", () => {
    const pay2 = tx({ id: "p2", date: "2027-01-15", installment: { group: "g", index: 2, count: 6, total: 1200 } });
    expect(findExisting(line({ description: "זארה תשלום 2 מתוך 6", installmentIndex: 2, installmentCount: 6 }), [pay2])?.id).toBe("p2");
    expect(findExisting(line({ description: "זארה תשלום 3 מתוך 6", installmentIndex: 3, installmentCount: 6 }), [pay2])).toBeUndefined();
  });

  it("a purchase recorded whole is not counted again from its card payments", () => {
    const whole = tx({ id: "w", amount: 1200 });
    expect(findExisting(line({ installmentIndex: 2, installmentCount: 6 }), [whole])?.id).toBe("w");
    expect(findExisting(line({}), [whole])).toBeUndefined();
  });
});
