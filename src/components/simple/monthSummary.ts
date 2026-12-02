import type { FinanceTransaction } from "@/data/finance";

export type CategoryTotal = { category: string; total: number; count: number; share: number };

/** The month's expenses by category, largest first. `share` is of all expenses. */
export function categoryTotals(items: FinanceTransaction[]): { total: number; categories: CategoryTotal[] } {
  const expenses = items.filter((item) => item.type === "expense");
  const total = expenses.reduce((sum, item) => sum + item.amount, 0);
  const map = new Map<string, { total: number; count: number }>();
  for (const item of expenses) {
    const entry = map.get(item.category) ?? { total: 0, count: 0 };
    entry.total += item.amount;
    entry.count += 1;
    map.set(item.category, entry);
  }
  const categories = Array.from(map.entries())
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
        total: list.reduce((sum, item) => sum + item.amount, 0),
        count: list.length,
        items: [...list].sort((a, b) => b.date.localeCompare(a.date)),
      };
    })
    .sort((a, b) => b.total - a.total);
}
