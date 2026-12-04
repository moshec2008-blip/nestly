import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { buildReport } from "@/components/simple/moneyReport";

const tx = (p: Partial<FinanceTransaction>): FinanceTransaction => ({ id: Math.random().toString(), title: "x", category: "סופר", amount: 100, type: "expense", date: "2026-12-05", status: "done", ...p });
const items = [
  tx({ id: "s", title: "שופרסל", amount: 500 }),
  tx({ title: "משכורת", category: "משכורת", type: "income", amount: 8000 }),
  tx({ title: "החזר זארה", category: "החזר", type: "income", refundOf: "ביגוד", amount: 50 }),
  tx({ title: "זארה", category: "ביגוד", amount: 200, installment: { group: "g", index: 1, count: 3, total: 600 } }),
  tx({ title: "נובמבר", date: "2026-11-02", amount: 70 }),
];
const values = (rows: unknown[][]) => rows.map((row) => row.map((cell) => (cell && typeof cell === "object" && "value" in cell ? (cell as { value: unknown }).value : cell)));

describe("money report", () => {
  it("month: same totals as the screen, every transaction with its kind and notes", () => {
    const [summary, list] = buildReport(items, [{ id: "r", merchant: "שופרסל", date: "2026-12-05", total: 500, items: [], expenseId: "s", scannedAt: "2026-12-05" }], { kind: "month", month: "2026-12" });
    const s = values(summary.data);
    expect(s[2]).toEqual(["נכנס", 8000]);
    expect(s[3]).toEqual(["יצא", 650]);
    expect(s[4]).toEqual(["נשאר", 7350]);
    const l = values(list.data);
    expect(l).toHaveLength(5); // header + 4 in December
    expect(l.find((row) => row[1] === "החזר זארה")?.slice(3, 5)).toEqual(["החזר על ביגוד", 50]);
    expect(l.find((row) => row[1] === "זארה")?.[5]).toBe("תשלום 1 מתוך 3");
    expect(l.find((row) => row[1] === "שופרסל")?.[4]).toBe(-500);
    expect(l.find((row) => row[1] === "שופרסל")?.[5]).toBe("יש קבלה");
  });

  it("year: adds a line per month", () => {
    const [summary] = buildReport(items, [], { kind: "year", year: 2026 });
    const s = values(summary.data).map((row) => row[0]);
    expect(s).toContain("לפי חודש");
    expect(s.filter((label) => typeof label === "string" && /^\S+ 2026$/.test(label as string))).toHaveLength(2);
  });
});
