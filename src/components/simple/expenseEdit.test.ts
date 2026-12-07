import { describe, expect, it } from "vitest";
import { editPatch } from "@/components/simple/ExpenseEdit";
import { guessTripCategory } from "@/components/simple/trips";
import type { FinanceTransaction } from "@/data/finance";

const base: FinanceTransaction = { id: "x", type: "expense", title: "טיסה", amount: 1000, category: "טיולים", date: "2026-12-01", status: "done" } as FinanceTransaction;

describe("editing an expense", () => {
  it("changes amount, name, date and details", () => {
    expect(editPatch(base, { amount: 1200, title: " טיסה ×2 ", date: "2026-12-02", notes: " אישי ואושרית " })).toEqual({
      title: "טיסה ×2",
      date: "2026-12-02",
      notes: "אישי ואושרית",
      amount: 1200,
    });
  });
  it("keeps the recorded rate for a foreign expense", () => {
    const item = { ...base, amount: 327, foreign: { currency: "USD", amount: 100, rate: 3.27 } };
    const patch = editPatch(item, { amount: 200, title: "", date: "", notes: "" });
    expect(patch.amount).toBe(654);
    expect(patch.foreign).toEqual({ currency: "USD", amount: 200, rate: 3.27 });
    expect(patch.title).toBe("טיסה");
    expect(patch.notes).toBeUndefined();
  });
  it("never changes the amount of one installment", () => {
    const item = { ...base, installment: { group: "g", index: 1, count: 3, total: 3000 } } as FinanceTransaction;
    expect(editPatch(item, { amount: 5, title: "x", date: "2026-12-01", notes: "" }).amount).toBeUndefined();
  });
  it("a flight goes under flights, not food", () => {
    expect(guessTripCategory("", "טיסה")).toBe("טיסות");
    expect(guessTripCategory("", "כרטיסי טיסה")).toBe("טיסות");
    expect(guessTripCategory("", "מסעדה")).toBe("אוכל");
  });
});
