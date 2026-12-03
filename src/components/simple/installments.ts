import type { FinanceTransaction } from "@/data/finance";

/**
 * A purchase paid in installments ("6 תשלומים"): it is recorded once, as one
 * expense per month — what the card actually charges — so each month's
 * "יצא" is true and a card statement line finds its payment instead of
 * counting the purchase again.
 */

export type Installment = NonNullable<FinanceTransaction["installment"]>;

export const INSTALLMENT_CHOICES = [1, 2, 3, 4, 6, 10, 12, 24];

/** YYYY-MM-DD, `months` later; the day is kept when the month has it. */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const first = new Date(y, m - 1 + months, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** Whole shekels each month; what is left over goes on the first payment, as cards do. */
export function splitInstallments(total: number, count: number, firstDate: string): Array<{ amount: number; date: string }> {
  if (!(count > 1)) return [{ amount: total, date: firstDate }];
  const each = Math.floor(total / count);
  const first = Math.round((total - each * (count - 1)) * 100) / 100;
  return Array.from({ length: count }, (_, index) => ({
    amount: index === 0 ? first : each,
    date: addMonths(firstDate, index),
  }));
}

/** "תשלום 2 מתוך 6" / "2 מתוך 6" in a statement description. */
export function installmentFromText(text: string): { index: number; count: number } | null {
  const found = text.match(/(\d{1,2})\s*מתוך\s*(\d{1,2})/);
  if (!found) return null;
  const index = Number(found[1]);
  const count = Number(found[2]);
  return index >= 1 && count > 1 && index <= count ? { index, count } : null;
}

export function installmentLabel(item: FinanceTransaction): string {
  return item.installment ? `תשלום ${item.installment.index} מתוך ${item.installment.count}` : "";
}

/** The months it runs: "מדצמבר עד מאי". */
export function installmentRange(firstDate: string, count: number): string {
  const name = (iso: string) => new Intl.DateTimeFormat("he-IL", { month: "long" }).format(new Date(`${iso}T12:00:00`));
  return `מ${name(firstDate)} עד ${name(addMonths(firstDate, count - 1))}`;
}
