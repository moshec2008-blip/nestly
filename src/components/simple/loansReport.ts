import { LOAN_KINDS, formatLoanDate, personBalances, type LoanEntry } from "@/components/simple/loans";

type Cell = { value?: string | number; type?: StringConstructor | NumberConstructor; format?: string; fontWeight?: "bold" } | null;
export type LoansSheet = { sheet: string; data: Cell[][]; columns: Array<{ width: number }> };

const MONEY = "#,##0.00";
const text = (value: string, bold = false): Cell => ({ value, type: String, ...(bold ? { fontWeight: "bold" as const } : {}) });
const money = (value: number): Cell => ({ value, type: Number, format: MONEY });

export function kindLabel(entry: Pick<LoanEntry, "kind" | "direction">): string {
  if (entry.kind === "expected") return entry.direction === "to-us" ? "החזר צפוי אלינו" : "החזר צפוי מאיתנו";
  return LOAN_KINDS.find((kind) => kind.id === entry.kind)?.label ?? entry.kind;
}

/** Two sheets: a balance per person, and every line, oldest first. */
export function buildLoansReport(entries: LoanEntry[]): LoansSheet[] {
  const people = personBalances(entries);
  const summary: Cell[][] = [
    ["עם מי", "הלווינו", "קיבלנו בחזרה", "לווינו", "החזרנו", "יתרה (חיובי = חייב לנו)", "צפוי אלינו", "צפוי מאיתנו"].map((h) => text(h, true)),
    ...people.map((row) => [
      text(row.person),
      money(row.lent),
      money(row.got),
      money(row.borrowed),
      money(row.repaid),
      money(row.balance),
      money(row.expectedToUs),
      money(row.expectedFromUs),
    ]),
  ];
  const sorted = [...entries].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.createdAt.localeCompare(b.createdAt));
  const lines: Cell[][] = [
    ["תאריך", "מה קרה", "עם מי", "על מה", "סכום", "איך שולם", "מי העביר בפועל", "הערה", "מצב"].map((h) => text(h, true)),
    ...sorted.map((entry) => [
      text(formatLoanDate(entry.date) || "אין תאריך"),
      text(kindLabel(entry)),
      text(entry.person),
      text(entry.topic),
      money(entry.amount),
      text(entry.method),
      text(entry.via ?? ""),
      text(entry.note ?? ""),
      text(entry.kind === "expected" ? (entry.closed ? "שולם" : "פתוח") : ""),
    ]),
  ];
  return [
    { sheet: "מאזן לפי אנשים", data: summary, columns: [{ width: 20 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 22 }, { width: 13 }, { width: 13 }] },
    { sheet: "כל התנועות", data: lines, columns: [{ width: 30 }, { width: 16 }, { width: 18 }, { width: 18 }, { width: 12 }, { width: 16 }, { width: 16 }, { width: 40 }, { width: 8 }] },
  ];
}

/** `person`: only that person's lines, to send them their own statement. */
export async function downloadLoansReport(all: LoanEntry[], person?: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const entries = person ? all.filter((entry) => entry.person.trim() === person) : all;
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const sheets = buildLoansReport(entries).map((sheet) => ({ ...sheet, rightToLeft: true, stickyRowsCount: 1 }));
  const blob = await writeXlsxFile(sheets, { fontFamily: "Arial", fontSize: 11 }).toBlob();
  // Latin only: some browsers drop a Hebrew download name.
  const name = `Nestly-loans-${new Date().toISOString().slice(0, 10)}.xlsx`;
  const file = new File([blob], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });

  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return "shared";
    } catch (error) {
      if ((error as DOMException)?.name === "AbortError") return "cancelled";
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
