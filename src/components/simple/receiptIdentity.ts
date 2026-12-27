import type { ScannedReceipt } from "@/components/simple/data";

/** What tells one receipt from another. */
export type ReceiptFacts = { merchant: string; date: string; total: number; currency?: string; number?: string; time?: string };

/**
 * "same": the printed number says so, or the same shop, day, minute and total.
 * "maybe": the total and the day fit but the receipts cannot be told apart for sure; the family decides.
 */
export type ReceiptTwin = { receipt: ScannedReceipt; level: "same" | "maybe"; equal: string[]; differ: string[] };

const plainNumber = (value?: string) => (value ?? "").toUpperCase().replace(/[^0-9A-Z\u05d0-\u05ea]/g, "").replace(/^0+/, "");
const minutes = (value?: string) => {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
};
const words = (value: string) => value.toLowerCase().replace(/["'״׳.,\-_/()]/g, "").split(/\s+/).filter((word) => word.length > 1);
/** The same shop, also when one reading added a branch, "S.A." or a Hebrew name. */
function sameShop(a: string, b: string): boolean {
  const left = words(a), right = words(b);
  if (!left.length || !right.length) return false;
  const [few, many] = left.length <= right.length ? [left, right] : [right, left];
  return few.filter((word) => many.includes(word)).length / few.length >= 0.6;
}

/** The time printed on a receipt, as HH:MM; undefined when it is not a time. */
export function cleanTime(value?: string): string | undefined {
  const at = minutes(value?.trim());
  return at !== undefined && at < 1440 && Number(value!.trim().split(":")[1].slice(0, 2)) < 60 ? `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}` : undefined;
}

export function compareReceipts(next: ReceiptFacts, old: ScannedReceipt): ReceiptTwin | null {
  const total = next.total > 0 && (next.currency ?? "ILS") === (old.currency ?? "ILS") && Math.abs(next.total - old.total) < 0.01;
  const day = next.date === old.date;
  const shop = sameShop(next.merchant, old.merchant);
  const a = plainNumber(next.number), b = plainNumber(old.number);
  const bothNumbers = a.length >= 2 && b.length >= 2;
  const number = bothNumbers && a === b;
  const t1 = minutes(next.time), t2 = minutes(old.time);
  const bothTimes = t1 !== undefined && t2 !== undefined;
  const time = bothTimes && t1 === t2;

  const equal = [number && "מספר קבלה", shop && "חנות", total && "סכום", day && "תאריך", time && "שעה"].filter((item): item is string => Boolean(item));
  const differ = [bothNumbers && !number && "מספר קבלה", !shop && "שם החנות", !total && "סכום", !day && "תאריך", bothTimes && !time && "שעה"].filter((item): item is string => Boolean(item));
  const twin = (level: ReceiptTwin["level"]): ReceiptTwin => ({ receipt: old, level, equal, differ });

  if (number) {
    // Short numbers (order 12) repeat every day, so the day has to fit too.
    if (total && day && (shop || a.length >= 6)) return twin("same");
    // The same number in the same shop, with a total or a day that was read differently (or corrected by hand).
    return (shop && (total || day)) || (total && day) ? twin("maybe") : null;
  }
  if (!total || !day) return null;
  if (bothTimes && !time) return null;
  // Two different numbers are two receipts. Only in the very same minute can it be a misread digit.
  if (bothNumbers) return time && shop ? twin("maybe") : null;
  if (time && shop) return twin("same");
  return twin("maybe");
}

/** The saved receipt that this one repeats, the surest one first. */
export function findTwin(next: ReceiptFacts, receipts: ScannedReceipt[]): ReceiptTwin | undefined {
  const twins = receipts.map((receipt) => compareReceipts(next, receipt)).filter((item): item is ReceiptTwin => Boolean(item));
  const score = (twin: ReceiptTwin) => (twin.level === "same" ? 100 : 0) + twin.equal.length;
  return twins.sort((a, b) => score(b) - score(a))[0];
}
