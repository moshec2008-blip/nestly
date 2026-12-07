import type { FinanceTransaction } from "@/data/finance";

/**
 * One place for "how much came in / went out". A store refund that names the
 * expense it returns (`refundOf`) is not income: it lowers that category's
 * spending. A refund with no expense (e.g. tax) stays ordinary income.
 */

export const REFUND_CATEGORY = "החזר";

export function isCategoryRefund(item: FinanceTransaction): boolean {
  return item.type === "income" && item.category === REFUND_CATEGORY && Boolean(item.refundOf);
}

/** The expense category this item counts in (refunds included), or null. */
export function spendingCategory(item: FinanceTransaction): string | null {
  if (item.outsideMonth) return null;
  if (item.type === "expense") return item.category;
  return isCategoryRefund(item) ? (item.refundOf as string) : null;
}

/** What this item adds to spending: expenses plus, refunds minus, income 0. */
export function spendingAmount(item: FinanceTransaction): number {
  if (item.outsideMonth) return 0;
  if (item.type === "expense") return item.amount;
  return isCategoryRefund(item) ? -item.amount : 0;
}

/** Income and spending of a list of transactions (already filtered to a period). */
export function moneyTotals(items: FinanceTransaction[]): { income: number; expense: number } {
  let income = 0;
  let expense = 0;
  for (const item of items) {
    if (item.outsideMonth) continue;
    if (item.type === "income" && !isCategoryRefund(item)) income += item.amount;
    else expense += spendingAmount(item);
  }
  return { income, expense: Math.max(0, expense) };
}
