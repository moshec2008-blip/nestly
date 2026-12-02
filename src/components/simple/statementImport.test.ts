import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { dedupeLines, findExisting, findMatchingExpense, parseCsv, rowsToText, selectedByDefault, type StatementLine } from "./statementImport";

const tx = (over: Partial<FinanceTransaction>): FinanceTransaction => ({
  id: "1", title: "שופרסל", category: "סופר", amount: 245.9, type: "expense", date: "2026-11-20", status: "done", ...over,
});
const line = (over: Partial<StatementLine>): StatementLine => ({
  date: "2026-11-21", description: "שופרסל דיל", amount: 245.9, direction: "out", category: "סופר", ...over,
});

describe("statement import", () => {
  it("parses CSV with quotes and semicolons", () => {
    expect(parseCsv('תאריך;תיאור;סכום\n01/11/2026;"חשמל; חודשי";350\n')).toEqual([
      ["תאריך", "תיאור", "סכום"],
      ["01/11/2026", "חשמל; חודשי", "350"],
    ]);
  });

  it("drops empty rows and trailing cells", () => {
    expect(rowsToText([{ sheet: "גיליון", data: [["a", 1, null], [null, null], [new Date(2026, 10, 3), "b"]] }])).toBe(
      "# גיליון\na | 1\n2026-11-03 | b"
    );
  });

  it("finds an expense already recorded within three days", () => {
    expect(findExisting(line({}), [tx({})])).toBeDefined();
    expect(findExisting(line({ date: "2026-11-28" }), [tx({})])).toBeUndefined();
    expect(findExisting(line({ direction: "in" }), [tx({})])).toBeUndefined();
  });

  it("does not select card totals or existing lines", () => {
    expect(selectedByDefault(line({ isCardTotal: true }), [])).toBe(false);
    expect(selectedByDefault(line({}), [tx({})])).toBe(false);
    expect(selectedByDefault(line({ amount: 12 }), [tx({})])).toBe(true);
  });

  it("removes repeated lines from overlapping screenshots", () => {
    expect(dedupeLines([line({}), line({ description: "שופרסל-דיל" }), line({ amount: 3 })])).toHaveLength(2);
  });

  it("finds the expense a scanned receipt already has", () => {
    const receipt = { amount: 245.9, date: "2026-11-22", title: "שופרסל" };
    expect(findMatchingExpense(receipt, [tx({ source: "statement" })])?.id).toBe("1");
    expect(findMatchingExpense({ ...receipt, amount: 245 }, [tx({})])).toBeUndefined();
    expect(findMatchingExpense({ ...receipt, date: "2026-11-30" }, [tx({})])).toBeUndefined();
    expect(findMatchingExpense(receipt, [tx({ type: "income" })])).toBeUndefined();
    // already linked to another receipt
    expect(findMatchingExpense(receipt, [tx({})], new Set(["1"]))).toBeUndefined();
    // the same store wins, then the closest date
    const picked = findMatchingExpense(receipt, [
      tx({ id: "far", title: "פז", date: "2026-11-22" }),
      tx({ id: "store", date: "2026-11-20" }),
    ]);
    expect(picked?.id).toBe("store");
    expect(
      findMatchingExpense(receipt, [tx({ id: "a", title: "x", date: "2026-11-19" }), tx({ id: "b", title: "y", date: "2026-11-21" })])?.id
    ).toBe("b");
  });
});
