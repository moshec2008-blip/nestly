import type { FinanceTransaction } from "@/data/finance";
import { cellText, type Cell } from "@/components/simple/statementImport";
import { TRIP_CATEGORIES, guessTripCategory } from "@/components/simple/trips";

/**
 * A trip's expenses that the family listed in its own spreadsheet. Read here
 * on the device (no AI, nothing sent): find the columns by their headings,
 * each line's currency from a currency column or the amount itself ($ 120,
 * 80 יורו), and the trip type from a type column or the description.
 */

export type TripSheetLine = {
  title: string;
  amount: number;
  currency: string;
  date?: string;
  tripCategory: string;
  notes?: string;
  /** A credit or refund (negative amount): never added as a trip expense. */
  credit?: boolean;
};

const CREDIT_WORDS = /זיכוי|החזר|refund|credit/i;

/** -120, −120, 120-, (120): money that came back, not an expense. */
export function isNegative(cell: Cell): boolean {
  if (typeof cell === "number") return cell < 0;
  const text = cellText(cell);
  return /^[^\d]*[-−–]\s*[\d.,]/.test(text) || /[\d.,]\s*[-−–]\s*[^\d]*$/.test(text) || /\(\s*[^\d()]*[\d.,]+[^\d()]*\)/.test(text);
}

/** Only real expenses go into the trip; credits are shown but blocked. */
export function linesToAdd<T extends { credit?: boolean }>(lines: T[], chosen: boolean[]): T[] {
  return lines.filter((line, index) => chosen[index] && !line.credit);
}

const HEAD = {
  amount: /סכום|מחיר|עלות|תשלום|שולם|amount|price|cost|sum|paid/i,
  title: /תיאור|פירוט|על מה|הוצאה|שם|פריט|מה|עסק|ספק|description|item|name|what|expense/i,
  date: /תאריך|יום|date|day/i,
  currency: /מטבע|currency|curr/i,
  type: /קטגורי|סוג|category|type/i,
  notes: /הערה|הערות|למי|notes?|comment/i,
};

const CURRENCY_WORDS: Array<[string, RegExp]> = [
  ["USD", /\$|דולר|usd|us\s?dollar|dollar/i],
  ["EUR", /€|אירו|יורו|eur|euro/i],
  ["GBP", /£|פאונד|שטרלינג|gbp|pound/i],
  ["ILS", /₪|ש"ח|ש״ח|שח\b|שקל|ils|nis/i],
  ["CHF", /פרנק|chf/i],
  ["THB", /באט|thb|baht/i],
  ["TRY", /לירה טורקית|try\b/i],
  ["JPY", /ין\b|jpy|yen/i],
];

export function currencyIn(text: string): string | undefined {
  const code = text.trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(code) && code !== "SUM") return code;
  return CURRENCY_WORDS.find(([, pattern]) => pattern.test(text))?.[0];
}

/** "1,200.50", "120$", "€ 80", 95 → a positive number, or 0. */
export function amountIn(cell: Cell): number {
  if (typeof cell === "number") return Number.isFinite(cell) ? Math.abs(cell) : 0;
  const text = cellText(cell).replace(/[^\d.,]/g, ""); // the sign is read by isNegative
  if (!/\d/.test(text)) return 0;
  // 1.200,50 (European) vs 1,200.50: the last separator is the decimal one.
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  let clean = text;
  if (lastComma > lastDot && text.length - lastComma <= 3) clean = text.replace(/\./g, "").replace(",", ".");
  else clean = text.replace(/,/g, "");
  const value = Math.abs(Number(clean));
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

/** A spreadsheet date, "3/12/2026", "3.12.26" or "2026-12-03" → ISO, or undefined. */
export function dateIn(cell: Cell): string | undefined {
  if (cell instanceof Date) return cellText(cell) || undefined;
  if (typeof cell === "number" && cell > 30000 && cell < 80000) {
    // An Excel day number that arrived as a plain number.
    return new Date(Date.UTC(1899, 11, 30) + cell * 86_400_000).toISOString().slice(0, 10);
  }
  const text = cellText(cell);
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const local = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (!local) return undefined;
  const year = local[3].length === 2 ? `20${local[3]}` : local[3];
  const month = Number(local[2]);
  const day = Number(local[1]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function typeFrom(text: string, title: string): string {
  const named = text.trim() ? TRIP_CATEGORIES.find((item) => text.includes(item)) : undefined;
  return named ?? guessTripCategory("", `${text} ${title}`);
}

type Columns = Partial<Record<keyof typeof HEAD, number>>;

function findColumns(row: Cell[]): Columns | null {
  const columns: Columns = {};
  row.forEach((cell, index) => {
    const text = cellText(cell);
    if (!text || text.length > 30) return;
    for (const key of ["currency", "date", "amount", "type", "notes", "title"] as const) {
      if (columns[key] === undefined && HEAD[key].test(text)) {
        columns[key] = index;
        return;
      }
    }
  });
  return columns.amount !== undefined ? columns : null;
}

const TOTAL_ROW = /סה"כ|סה״כ|סך הכל|סיכום|total/i;

/** Read the family's own list of trip expenses. `fallbackCurrency`: the trip's. */
export function readTripSheet(rows: Cell[][], fallbackCurrency = "ILS"): TripSheetLine[] {
  const headerAt = rows.slice(0, 15).findIndex((row) => findColumns(row) !== null);
  const columns: Columns | null = headerAt >= 0 ? findColumns(rows[headerAt]) : null;
  const body = headerAt >= 0 ? rows.slice(headerAt + 1) : rows;
  // "סכום בדולר": the amount column's own currency.
  const columnCurrency = columns ? currencyIn(cellText(rows[headerAt][columns.amount as number]).replace(/סכום|מחיר|עלות/g, "")) : undefined;
  const lines: TripSheetLine[] = [];

  for (const row of body) {
    const texts = row.map(cellText);
    if (!texts.some(Boolean) || texts.some((text) => TOTAL_ROW.test(text))) continue;

    let amountCell: Cell;
    let title = "";
    if (columns) {
      amountCell = row[columns.amount as number];
      title = columns.title !== undefined ? texts[columns.title] : "";
      if (!title) title = texts.find((text, index) => index !== columns.amount && text && !/^[\d.,\s/₪$€£-]+$/.test(text) && !dateIn(row[index])) ?? "";
    } else {
      // No headings: the first number is the amount, the first words are the description.
      const at = row.findIndex((cell, index) => amountIn(cell) > 0 && !dateIn(cell) && !/[א-תa-z]{3,}/i.test(texts[index].replace(/דולר|יורו|אירו|שקל|פאונד|usd|eur|gbp|ils/gi, "")));
      if (at < 0) continue;
      amountCell = row[at];
      title = texts.find((text, index) => index !== at && /[א-תa-z]/i.test(text) && !currencyIn(text) && !dateIn(row[index])) ?? "";
    }

    const amount = amountIn(amountCell);
    if (!(amount > 0)) continue;
    const currencyText = columns?.currency !== undefined ? texts[columns.currency] : "";
    const currency = currencyIn(currencyText) ?? currencyIn(cellText(amountCell)) ?? columnCurrency ?? fallbackCurrency;
    const date = columns?.date !== undefined ? dateIn(row[columns.date]) : row.map(dateIn).find(Boolean);
    const typeText = columns?.type !== undefined ? texts[columns.type] : "";
    const notes = columns?.notes !== undefined ? texts[columns.notes] : "";
    const cleanTitle = title.trim() || typeText || "הוצאה";
    const credit = isNegative(amountCell) || CREDIT_WORDS.test(`${cleanTitle} ${typeText}`);
    lines.push({
      title: cleanTitle,
      amount,
      currency,
      ...(date ? { date } : {}),
      tripCategory: typeFrom(typeText, cleanTitle),
      ...(notes ? { notes } : {}),
      ...(credit ? { credit: true } : {}),
    });
  }
  return lines;
}

/** Already in the trip (same title, original amount and date) — importing the file again adds nothing twice. */
export function alreadyInTrip(line: TripSheetLine, tripId: string, transactions: FinanceTransaction[]): boolean {
  return transactions.some(
    (item) =>
      item.tripId === tripId &&
      item.title === line.title &&
      (line.date ? item.date === line.date : true) &&
      (line.currency === "ILS" ? !item.foreign && item.amount === line.amount : item.foreign?.currency === line.currency && item.foreign.amount === line.amount)
  );
}
