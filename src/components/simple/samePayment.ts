import type { FinanceTransaction } from "@/data/finance";

/**
 * One ticket often carries its price in two currencies (dollars and zlotys), and a reading can also
 * attach the wrong currency to the right number. Both look like new expenses unless they are compared.
 */
export type Price = { amount: number; currency: string; shekels: number };

export function priceOf(item: FinanceTransaction): Price {
  return item.foreign
    ? { amount: item.foreign.amount, currency: item.foreign.currency, shekels: item.amount }
    : { amount: item.amount, currency: "ILS", shekels: item.amount };
}

/** The same price written in two currencies: the same exact number, or the same worth. Never true within one currency. */
export function samePriceOtherCurrency(a: Price, b: Price): boolean {
  if (a.currency === b.currency) return false;
  // Small and round prices repeat by chance.
  const sameNumber = Math.abs(a.amount - b.amount) < 0.01 && a.amount >= 50 && a.amount % 1 !== 0;
  const worth = Math.max(a.shekels, b.shekels);
  return sameNumber || (worth >= 200 && Math.abs(a.shekels - b.shekels) / worth < 0.025);
}

export function samePrice(a: Price, b: Price): boolean {
  return a.currency === b.currency ? Math.abs(a.amount - b.amount) < 0.01 : samePriceOtherCurrency(a, b);
}

/** The same amount in the same currency within three days: one payment written down by hand and scanned as well. */
export function samePaymentIn(money: { amount: number; currency: string }, date: string, item: FinanceTransaction): boolean {
  const price = priceOf(item);
  return price.currency === money.currency && Math.abs(price.amount - money.amount) < 0.01 && Math.abs(Date.parse(item.date) - Date.parse(date)) <= 3 * 86_400_000;
}

/** Trip expenses of one kind that look like one price recorded in several currencies. Two equal tickets in one currency are not suspicious. */
export function doubtfulGroups(expenses: FinanceTransaction[], checked: string[] = []): FinanceTransaction[][] {
  const left = [...expenses];
  const groups: FinanceTransaction[][] = [];
  while (left.length) {
    const group = [left.shift()!];
    for (let index = 0; index < group.length; index += 1) {
      for (let at = left.length - 1; at >= 0; at -= 1) {
        if ((left[at].tripCategory ?? "") === (group[index].tripCategory ?? "") && samePrice(priceOf(group[index]), priceOf(left[at]))) group.push(...left.splice(at, 1));
      }
    }
    const mixed = new Set(group.map((item) => priceOf(item).currency)).size > 1;
    if (mixed && !group.every((item) => checked.includes(item.id))) groups.push(group);
  }
  return groups;
}
