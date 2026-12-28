import type { ReactNode } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { categoryLabel } from "@/components/simple/data";
import { drawerParts } from "@/components/simple/drawerParts";
import { formatMoney } from "@/components/simple/format";

/**
 * The month as a drawer with compartments: its width is the income, every compartment is a
 * category at its true share, and what is left is the lit one. Overspending stands outside the
 * drawer's box. What was recorded is all it knows, and the label says so.
 */
export default function MoneyDrawer({
  items,
  month,
  budget,
  actions,
}: {
  items: FinanceTransaction[];
  /** The month and its arrows. */
  month: ReactNode;
  budget: ReactNode;
  /** The two daily actions, on the drawer's front. */
  actions: ReactNode;
}) {
  const { income, expense, left, over, cells } = drawerParts(items);
  const label = income === 0 ? "יצא החודש" : over > 0 ? "חריגה החודש, לפי מה שנרשם" : "נשאר החודש, לפי מה שנרשם";
  const amount = formatMoney(income === 0 ? expense : over || left);
  const litShare = income > 0 ? (left / income) * 100 : 0;
  const tone = over > 0 ? "over" : left > 0 ? "left" : undefined;

  return (
    <section className="m-drawer" aria-label="החודש">
      {month}
      <div className="m-head s-hero-money">
        <p className="m-label">{label}</p>
        <p className="m-amount" data-tone={tone}>
          {amount.replace(/[^\d,]/g, "")} <small>₪</small>
        </p>
        <p className="m-split s-hero-split">
          {income > 0 ? (
            <>
              נכנס <strong>{formatMoney(income)}</strong>, יצא <strong>{formatMoney(expense)}</strong>
            </>
          ) : expense > 0 ? (
            "עוד לא נרשמה הכנסה החודש"
          ) : (
            "עוד לא נרשם כלום החודש"
          )}
        </p>
        {budget}
      </div>
      {income > 0 && (
        <div
          className="m-tray"
          role="img"
          aria-label={[
            `מתוך ${formatMoney(income)} שנכנסו`,
            ...cells.map((cell) => `${categoryLabel(cell.category)} ${formatMoney(cell.amount)}`),
            `${over > 0 ? "חריגה" : "נשאר"} ${formatMoney(over || left)}`,
          ].join(", ")}
        >
          <div className="m-box" style={{ flexGrow: income }}>
            {cells.map((cell) => (
              <div key={cell.category} className="m-cell" style={{ width: `${(cell.amount / income) * 100}%` }}>
                <span>{categoryLabel(cell.category)}</span>
              </div>
            ))}
            {left > 0 && (
              <>
                <div className="m-cell" data-lit style={{ width: `${litShare}%` }}>
                  <span>נשאר</span>
                </div>
                <i className="m-spill" style={{ insetInlineEnd: `${litShare}%` }} />
              </>
            )}
          </div>
          {over > 0 && (
            <div className="m-over" style={{ flexGrow: over }}>
              <span>חריגה</span>
            </div>
          )}
        </div>
      )}
      <div className="m-front" data-tour="money-buttons">
        {left > 0 && <i className="m-glow" style={{ width: `calc(${litShare}% + 32px)` }} />}
        {actions}
      </div>
    </section>
  );
}
