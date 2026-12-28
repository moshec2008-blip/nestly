import type { FinanceTransaction } from "@/data/finance";
import { moneyTotals } from "@/components/simple/moneyMath";
import { categoryTotals } from "@/components/simple/monthSummary";

const agorot = (value: number) => Math.round(value * 100) / 100;

/**
 * The month as a drawer: the box is the income, each category takes its share of it, and what is
 * left is the lit cell. Spending beyond the income is `over`, outside the box, and is never in a
 * cell as well. The cells and `left` always add up to the income.
 */
export function drawerParts(items: FinanceTransaction[]) {
  const totals = moneyTotals(items);
  const income = agorot(totals.income);
  const expense = agorot(totals.expense);
  const cells: Array<{ category: string; amount: number }> = [];
  if (income <= 0) return { income, expense, left: 0, over: 0, cells };

  const { total, categories } = categoryTotals(items);
  // A refund larger than its category's spending lowers the month but belongs to no cell, so the others shrink evenly.
  const scale = total > 0 ? expense / total : 0;
  let room = Math.min(income, expense);
  for (const row of categories) {
    const amount = Math.min(row.total * scale, room);
    if (amount < 0.005) break;
    room -= amount;
    cells.push({ category: row.category, amount });
  }
  return { income, expense, left: Math.max(0, agorot(income - expense)), over: Math.max(0, agorot(expense - income)), cells };
}
