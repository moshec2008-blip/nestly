import type { FinanceTransaction } from "@/data/finance";
import { spendingAmount, spendingCategory } from "@/components/simple/moneyMath";

export type CategoryTotal = { category: string; total: number; count: number; share: number };

/** The month's spending by category (refunds lower their category), largest first. `share` is of all spending. */
export function categoryTotals(items: FinanceTransaction[]): { total: number; categories: CategoryTotal[] } {
  const map = new Map<string, { total: number; count: number }>();
  for (const item of items) {
    const category = spendingCategory(item);
    if (!category) continue;
    const entry = map.get(category) ?? { total: 0, count: 0 };
    entry.total += spendingAmount(item);
    entry.count += 1;
    map.set(category, entry);
  }
  const rows = Array.from(map.entries()).filter(([, entry]) => entry.total > 0);
  const total = rows.reduce((sum, [, entry]) => sum + entry.total, 0);
  const categories = rows
    .map(([category, entry]) => ({ category, ...entry, share: total > 0 ? entry.total / total : 0 }))
    .sort((a, b) => b.total - a.total);
  return { total, categories };
}

/** "שופרסל דיל 123" and "שופרסל דיל" are the same business. */
export function businessKey(title: string): string {
  return title
    .replace(/["'״׳`.,()\-–—_/\\*#]/g, " ")
    .replace(/\d+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type BusinessGroup = { name: string; total: number; count: number; items: FinanceTransaction[] };

/** A category's expenses grouped by business name, largest first. */
export function groupByBusiness(items: FinanceTransaction[]): BusinessGroup[] {
  const groups = new Map<string, FinanceTransaction[]>();
  for (const item of items) {
    const key = businessKey(item.title) || item.title.trim();
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return Array.from(groups.entries())
    .map(([key, list]) => {
      // Show the most common spelling of the name.
      const counts = new Map<string, number>();
      list.forEach((item) => counts.set(item.title.trim(), (counts.get(item.title.trim()) ?? 0) + 1));
      const name = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? key;
      return {
        name,
        total: list.reduce((sum, item) => sum + spendingAmount(item), 0),
        count: list.length,
        items: [...list].sort((a, b) => b.date.localeCompare(a.date)),
      };
    })
    .sort((a, b) => b.total - a.total);
}
