import type { FinanceTransaction } from "@/data/finance";

export type StatementLine = {
  date: string;
  description: string;
  amount: number;
  direction: "in" | "out";
  category: string;
  isCardTotal?: boolean;
  /** "תשלום 2 מתוך 6" on a card statement. */
  installmentIndex?: number;
  installmentCount?: number;
};

/** A spreadsheet cell as the reader returns it. */
export type Cell = unknown;

export function cellText(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) return "";
    const y = cell.getFullYear();
    const m = String(cell.getMonth() + 1).padStart(2, "0");
    const d = String(cell.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof cell === "function" || typeof cell === "object") return "";
  return String(cell).replace(/\s+/g, " ").trim();
}

/**
 * Turn spreadsheet rows into compact text for the reader: empty rows and
 * columns are dropped, so a whole month fits easily.
 */
export function rowsToText(sheets: ReadonlyArray<{ sheet: string; data: ReadonlyArray<ReadonlyArray<Cell>> }>): string {
  const blocks: string[] = [];
  for (const { sheet, data } of sheets) {
    const lines = data
      .map((row) => row.map(cellText))
      .filter((row) => row.some(Boolean))
      .map((row) => {
        while (row.length && !row[row.length - 1]) row.pop();
        return row.join(" | ");
      });
    if (lines.length) blocks.push(`# ${sheet}\n${lines.join("\n")}`);
  }
  return blocks.join("\n\n");
}

/** CSV with quotes, commas or semicolons or tabs (Israeli banks use all of them). */
export function parseCsv(text: string): Cell[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const separator = [",", ";", "\t"].reduce((best, candidate) =>
    firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best
  );
  const rows: Cell[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (quoted) {
      if (char === '"' && clean[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === separator) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Old ".xls" downloads from Israeli banks are often an HTML table. */
export function htmlTableToRows(html: string): Cell[][] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return Array.from(doc.querySelectorAll("tr")).map((tr) =>
    Array.from(tr.querySelectorAll("th,td")).map((cell) => cell.textContent ?? "")
  );
}

function normalize(text: string) {
  return text.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
}

function daysBetween(a: string, b: string) {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

/**
 * Was this line already recorded (by hand, by a receipt scan, or by an
 * earlier import)? Same direction, same amount, and within three days.
 */
export function findExisting(line: StatementLine, existing: FinanceTransaction[]): FinanceTransaction | undefined {
  // A numbered payment is matched by its number only; another payment of the same purchase is not it.
  const others = line.installmentIndex ? existing.filter((item) => !item.installment) : existing;
  return findInstallmentPayment(line, existing) ?? findSameLine(line, others);
}

/**
 * A card line that is a payment of a purchase recorded in installments (or
 * recorded whole, as one expense): same business, the payment amount (±1 ₪
 * for rounding), within a month. A line marked "2 מתוך 6" matches payment 2.
 */
function findInstallmentPayment(line: StatementLine, existing: FinanceTransaction[]): FinanceTransaction | undefined {
  if (line.direction !== "out") return undefined;
  const name = normalize(line.description).replace(/תשלום|\d+|מתוך/g, "");
  const sameBusiness = (item: FinanceTransaction) => {
    const title = normalize(item.title);
    return Boolean(title && name && (title.includes(name) || name.includes(title)));
  };
  const count = line.installmentCount ?? 0;
  return existing.find((item) => {
    if (item.type !== "expense" || !sameBusiness(item)) return false;
    if (item.installment) {
      if (Math.abs(item.amount - line.amount) > 1) return false;
      if (line.installmentIndex && item.installment.count === count) return item.installment.index === line.installmentIndex;
      return daysBetween(item.date, line.date) <= 35;
    }
    // The whole purchase was recorded at once; the card charges it in parts.
    return count > 1 && Math.abs(item.amount - line.amount * count) <= count && daysBetween(item.date, line.date) <= 31 * count;
  });
}

function findSameLine(line: StatementLine, existing: FinanceTransaction[]): FinanceTransaction | undefined {
  const type = line.direction === "in" ? "income" : "expense";
  const candidates = existing.filter(
    (item) =>
      item.type === type &&
      Math.abs(item.amount - line.amount) < 0.01 &&
      daysBetween(item.date, line.date) <= 3
  );
  if (candidates.length <= 1) return candidates[0];
  const name = normalize(line.description);
  return (
    candidates.find((item) => {
      const title = normalize(item.title);
      return title && name && (title.includes(name) || name.includes(title));
    }) ?? candidates[0]
  );
}

/** Should this line be selected for saving by default? */
export function selectedByDefault(line: StatementLine, existing: FinanceTransaction[]): boolean {
  return !line.isCardTotal && !findExisting(line, existing);
}

/** Lines in the same statement that look identical are kept once. */
export function dedupeLines(lines: StatementLine[]): StatementLine[] {
  const seen = new Set<string>();
  return lines.filter((line) => {
    const key = `${line.date}|${line.amount.toFixed(2)}|${line.direction}|${normalize(line.description)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Is a scanned receipt already recorded as an expense (from a statement, by
 * hand, or from another receipt)? Same amount within three days; expenses that
 * already belong to another receipt are skipped. The closest match wins, and a
 * matching store name breaks ties.
 */
export function findMatchingExpense(
  receipt: { amount: number; date: string; title: string },
  existing: FinanceTransaction[],
  linkedIds: ReadonlySet<string> = new Set()
): FinanceTransaction | undefined {
  if (!(receipt.amount > 0)) return undefined;
  const name = normalize(receipt.title);
  const nameMatches = (item: FinanceTransaction) => {
    const title = normalize(item.title);
    return Boolean(title && name && (title.includes(name) || name.includes(title)));
  };
  return existing
    .filter(
      (item) =>
        item.type === "expense" &&
        !linkedIds.has(item.id) &&
        Math.abs(item.amount - receipt.amount) < 0.01 &&
        daysBetween(item.date, receipt.date) <= 3
    )
    .sort(
      (a, b) =>
        Number(nameMatches(b)) - Number(nameMatches(a)) ||
        daysBetween(a.date, receipt.date) - daysBetween(b.date, receipt.date)
    )[0];
}
