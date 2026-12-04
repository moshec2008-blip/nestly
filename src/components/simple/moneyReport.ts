import type { FinanceTransaction } from "@/data/finance";
import type { ScannedReceipt } from "@/components/simple/data";
import { categoryLabel } from "@/components/simple/data";
import { installmentLabel } from "@/components/simple/installments";
import { formatForeign, formatRate } from "@/components/simple/currency";
import { isCategoryRefund, moneyTotals } from "@/components/simple/moneyMath";
import { categoryTotals } from "@/components/simple/monthSummary";

/**
 * "הורדת דוח": the month or the year as an Excel file — a summary sheet and
 * every transaction. All sums come from moneyMath, so the file says exactly
 * what the screen says (refunds lower their category, installments count in
 * their own month).
 */

export type ReportPeriod = { kind: "month"; month: string } | { kind: "year"; year: number };

type Cell = { value?: string | number | Date; type?: StringConstructor | NumberConstructor | DateConstructor; format?: string; fontWeight?: "bold" } | null;
export type ReportSheet = { sheet: string; data: Cell[][]; columns: Array<{ width: number }> };

const MONEY = "#,##0.00";
const PERCENT = "0%";

const monthName = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric" }).format(new Date(year, number - 1, 1));
};

export function periodLabel(period: ReportPeriod): string {
  return period.kind === "month" ? monthName(period.month) : `שנת ${period.year}`;
}

export function inPeriod(item: FinanceTransaction, period: ReportPeriod): boolean {
  return period.kind === "month" ? item.date.startsWith(period.month) : item.date.startsWith(`${period.year}-`);
}

const text = (value: string, bold = false): Cell => ({ value, type: String, ...(bold ? { fontWeight: "bold" as const } : {}) });
const money = (value: number, bold = false): Cell => ({ value, type: Number, format: MONEY, ...(bold ? { fontWeight: "bold" as const } : {}) });

function kindOf(item: FinanceTransaction): string {
  if (isCategoryRefund(item)) return `החזר על ${categoryLabel(item.refundOf as string)}`;
  return item.type === "income" ? "הכנסה" : "הוצאה";
}

function noteOf(item: FinanceTransaction, hasReceipt: boolean): string {
  return [
    installmentLabel(item),
    item.foreign ? `שולם ${formatForeign(item.foreign.amount, item.foreign.currency)} לפי שער ${formatRate(item.foreign.rate)}` : "",
    item.source === "statement" ? "מתדפיס" : item.source === "receipt_scan" ? "מקבלה" : "",
    hasReceipt ? "יש קבלה" : "",
    item.id.startsWith("fixed-") ? "תשלום קבוע" : item.id.startsWith("loan-") ? "החזר הלוואה" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function buildReport(
  transactions: FinanceTransaction[],
  receipts: ScannedReceipt[],
  period: ReportPeriod
): ReportSheet[] {
  const items = transactions.filter((item) => inPeriod(item, period)).sort((a, b) => a.date.localeCompare(b.date));
  const withReceipt = new Set(receipts.map((receipt) => receipt.expenseId).filter(Boolean));
  const { income, expense } = moneyTotals(items);
  const { categories } = categoryTotals(items);

  const summary: Cell[][] = [
    [text(`דוח כספים · ${periodLabel(period)}`, true)],
    [],
    [text("נכנס"), money(income)],
    [text("יצא"), money(expense)],
    [text("נשאר", true), money(income - expense, true)],
    [],
    [text("לאן הלך הכסף", true)],
    [text("קטגוריה", true), text("סכום", true), text("חלק מההוצאות", true)],
    ...categories.map((row) => [text(categoryLabel(row.category)), money(row.total), { value: row.share, type: Number, format: PERCENT } as Cell]),
  ];

  if (period.kind === "year") {
    summary.push([], [text("לפי חודש", true)], [text("חודש", true), text("נכנס", true), text("יצא", true), text("נשאר", true)]);
    for (let index = 1; index <= 12; index += 1) {
      const month = `${period.year}-${String(index).padStart(2, "0")}`;
      const totals = moneyTotals(items.filter((item) => item.date.startsWith(month)));
      if (totals.income === 0 && totals.expense === 0) continue;
      summary.push([text(monthName(month)), money(totals.income), money(totals.expense), money(totals.income - totals.expense)]);
    }
  }

  const header = ["תאריך", "תיאור", "קטגוריה", "סוג", "סכום", "הערות"].map((title) => text(title, true));
  const rows: Cell[][] = items.map((item) => [
    { value: new Date(`${item.date}T12:00:00`), type: Date, format: "dd/mm/yyyy" },
    text(item.title),
    text(categoryLabel(item.category)),
    text(kindOf(item)),
    money(item.type === "income" ? item.amount : -item.amount),
    text(noteOf(item, withReceipt.has(item.id))),
  ]);

  return [
    { sheet: "סיכום", data: summary, columns: [{ width: 26 }, { width: 14 }, { width: 14 }, { width: 14 }] },
    { sheet: "תנועות", data: [header, ...rows], columns: [{ width: 12 }, { width: 30 }, { width: 16 }, { width: 18 }, { width: 13 }, { width: 34 }] },
  ];
}

export function reportFileName(period: ReportPeriod): string {
  // Latin only: some browsers drop a Hebrew download name. The Hebrew title is inside the file.
  return `Nestly-${period.kind === "month" ? period.month : period.year}.xlsx`;
}

/**
 * Builds the file in the browser. On a phone it opens the share sheet (save to
 * Files, send to the accountant); elsewhere it downloads.
 */
export async function downloadReport(
  transactions: FinanceTransaction[],
  receipts: ScannedReceipt[],
  period: ReportPeriod
): Promise<"shared" | "downloaded" | "cancelled"> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const sheets = buildReport(transactions, receipts, period).map((sheet) => ({
    ...sheet,
    rightToLeft: true,
    stickyRowsCount: sheet.sheet === "תנועות" ? 1 : 0,
  }));
  const blob = await writeXlsxFile(sheets, { fontFamily: "Arial", fontSize: 11 }).toBlob();
  const name = reportFileName(period);
  const file = new File([blob], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });

  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return "shared";
    } catch (error) {
      if ((error as DOMException)?.name === "AbortError") return "cancelled";
      // fall through to a plain download
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
