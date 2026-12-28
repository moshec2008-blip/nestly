import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { drawerParts } from "./drawerParts";

let n = 0;
const out = (category: string, amount: number): FinanceTransaction => ({
  id: `t${n++}`, title: category, category, amount, type: "expense", date: "2026-12-02", status: "done",
});
const income = (amount: number, over: Partial<FinanceTransaction> = {}): FinanceTransaction => ({
  ...out("משכורת", amount), type: "income", ...over,
});
const sum = (parts: Array<{ amount: number }>) => parts.reduce((total, part) => total + part.amount, 0);

describe("the money drawer", () => {
  it("an ordinary month: the cells and what is left are exactly the income", () => {
    const drawer = drawerParts([income(12440), out("סופר", 2480), out("דירה", 3900), out("ילדים", 2660)]);
    expect(drawer.cells.map((cell) => cell.category)).toEqual(["דירה", "ילדים", "סופר"]);
    expect(drawer).toMatchObject({ income: 12440, expense: 9040, left: 3400, over: 0 });
    expect(sum(drawer.cells) + drawer.left).toBeCloseTo(12440);
  });

  it("overspending: the box ends at the income, and only the excess is outside it", () => {
    const drawer = drawerParts([income(5000), out("דירה", 3900), out("סופר", 2910), out("ביגוד", 500)]);
    expect(drawer).toMatchObject({ left: 0, over: 2310 });
    expect(drawer.cells.map((cell) => [cell.category, cell.amount])).toEqual([["דירה", 3900], ["סופר", 1100]]);
  });

  it("a balanced month has neither a lit cell nor an excess, also with agorot", () => {
    expect(drawerParts([income(0.3), out("סופר", 0.1), out("רכב", 0.2)])).toMatchObject({ left: 0, over: 0 });
    expect(drawerParts([income(9040), out("סופר", 9040)])).toMatchObject({ left: 0, over: 0 });
  });

  it("no income: nothing to measure against, so no cells", () => {
    expect(drawerParts([out("סופר", 642)])).toEqual({ income: 0, expense: 642, left: 0, over: 0, cells: [] });
    expect(drawerParts([])).toEqual({ income: 0, expense: 0, left: 0, over: 0, cells: [] });
  });

  it("no spending: everything is left", () => {
    expect(drawerParts([income(12440)])).toMatchObject({ left: 12440, over: 0, cells: [] });
  });

  it("a refund larger than its category's spending: the cells still add up to what went out", () => {
    const refund = income(500, { category: "החזר", refundOf: "ביגוד" });
    const drawer = drawerParts([income(5000), out("סופר", 1000), out("דירה", 1000), out("ביגוד", 100), refund]);
    expect(drawer).toMatchObject({ income: 5000, expense: 1600, left: 3400 });
    expect(sum(drawer.cells)).toBeCloseTo(1600);
  });

  it("a trip with its own account is not in the drawer", () => {
    expect(drawerParts([income(1000), { ...out("טיול", 700), outsideMonth: true }])).toMatchObject({ expense: 0, left: 1000 });
  });
});
