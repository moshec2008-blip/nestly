import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { dedupeLines, findExisting, parseCsv, rowsToText, selectedByDefault, type StatementLine } from "./statementImport";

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
});
