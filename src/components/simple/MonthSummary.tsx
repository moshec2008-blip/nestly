"use client";

import { useMemo, useState } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { categoryLabel } from "@/components/simple/data";
import { formatFriendlyDate, formatMoney, formatSigned } from "@/components/simple/format";
import { categoryTotals, groupByBusiness } from "@/components/simple/monthSummary";
import { spendingAmount, spendingCategory } from "@/components/simple/moneyMath";
import { Sheet } from "@/components/simple/ui";

/**
 * Where the month's money went: every category with its share of the spending
 * (largest first), and a tap opens the category by business and its expenses.
 */
export default function MonthSummary({
  items,
  hidden,
  onOpenTransaction,
}: {
  items: FinanceTransaction[];
  /** A transaction opened from here is showing: step aside, come back after. */
  hidden: boolean;
  onOpenTransaction: (item: FinanceTransaction) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const { categories } = useMemo(() => categoryTotals(items), [items]);

  const inCategory = useMemo(
    () => (open ? items.filter((item) => spendingCategory(item) === open) : []),
    [items, open]
  );
  const groups = useMemo(() => groupByBusiness(inCategory), [inCategory]);
  const categoryTotal = inCategory.reduce((sum, item) => sum + spendingAmount(item), 0);
  const refunds = inCategory.filter((item) => item.type === "income").length;
  const expenseCount = inCategory.length - refunds;

  if (categories.length === 0) return null;

  return (
    <section className="m-section s-summary" aria-labelledby="summary-title" data-tour="summary">
      <header>
        <h2 id="summary-title">על מה יצא הכסף</h2>
        <p id="summary-caption">אחוז מתוך מה שיצא</p>
      </header>
      <ul className="s-summary-list" aria-labelledby="summary-caption">
        {categories.map((row) => (
          <li key={row.category}>
            <button
              type="button"
              className="s-summary-row"
              onClick={() => setOpen(row.category)}
              aria-label={`${categoryLabel(row.category)}: ${formatMoney(row.total)}, ${Math.round(row.share * 100)} אחוז. לפירוט`}
            >
              <span>{categoryLabel(row.category)}</span>
              <strong>{formatMoney(row.total)}</strong>
              <span className="s-summary-share">{Math.round(row.share * 100)}%</span>
              <span className="s-chev" aria-hidden="true">‹</span>
            </button>
          </li>
        ))}
      </ul>

      <Sheet open={open !== null && !hidden} title={open ? categoryLabel(open) : ""} onClose={() => setOpen(null)}>
        {open && (
          <div className="s-form">
            <p className="s-detail">
              יצא <strong>{formatMoney(categoryTotal)}</strong> ב־{expenseCount === 1 ? "הוצאה אחת" : `${expenseCount} הוצאות`}
              {refunds > 0 ? ` · אחרי ${refunds === 1 ? "החזר אחד" : `${refunds} החזרים`}` : ""}
            </p>

            {groups.length > 1 && (
              <ul className="s-list s-business-list" aria-label="לפי עסק">
                {groups.map((group) => (
                  <li key={group.name} className="s-row">
                    <span className="s-row-main">
                      <span className="s-row-title">{group.name}</span>
                      <span className="s-row-sub">{group.count === 1 ? "פעם אחת" : `${group.count} פעמים`}</span>
                    </span>
                    <span className="s-money-amount">{formatMoney(group.total)}</span>
                  </li>
                ))}
              </ul>
            )}

            <p className="s-label">ההוצאות · לחיצה לתיקון קטגוריה</p>
            <ul className="s-list">
              {[...inCategory]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((item) => (
                  <li key={item.id}>
                    <button type="button" className="s-row s-row-button" onClick={() => onOpenTransaction(item)}>
                      <span className="s-row-main">
                        <span className="s-row-title">{item.title}</span>
                        <span className="s-row-sub">{formatFriendlyDate(item.date)}{item.type === "income" ? " · החזר" : ""}</span>
                      </span>
                      <span className="s-money-amount" data-type={item.type}>
                        {formatSigned(item.type === "income" ? "+" : "−", item.amount)}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </Sheet>
    </section>
  );
}
