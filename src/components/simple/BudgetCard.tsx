"use client";

import { parseMoneyInput } from "@/lib/moneyInput";
import { useState, type FormEvent } from "react";
import { useMoney } from "@/components/simple/data";
import { budgetStatus, daysLeftInMonth, monthExpenses, previousMonth, useBudget } from "@/components/simple/budget";
import { formatMoney, todayIso } from "@/components/simple/format";
import { Sheet } from "@/components/simple/ui";
import { useModuleAccess } from "@/components/simple/wealth";
import { Icon } from "@/components/simple/icons";
import { usePlanRequest } from "@/components/simple/planEvents";

/**
 * An optional monthly budget for all expenses. Families that never set one see
 * only a small link; families that do see spent / planned / left or over.
 */
export default function BudgetCard({ month, isCurrentMonth }: { month: string; isCurrentMonth: boolean }) {
  const { transactions } = useMoney();
  const { budget, setBudget, clearBudget } = useBudget();
  const access = useModuleAccess("finance", "edit");
  const canEdit = access === "edit";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const lastMonth = monthExpenses(transactions, previousMonth(todayIso().slice(0, 7)));

  function open() {
    setDraft(budget ? String(budget) : "");
    setEditing(true);
  }
  usePlanRequest(
    "budget",
    () => {
      if (canEdit) open();
    },
    access !== null
  );

  function save(event: FormEvent) {
    event.preventDefault();
    const value = parseMoneyInput(draft);
    if (value > 0) setBudget(value);
    setEditing(false);
  }

  const sheet = (
    <Sheet open={editing} title="תקציב חודשי" onClose={() => setEditing(false)}>
      <form className="s-form" onSubmit={save}>
        <p className="s-detail">כמה אתם רוצים להוציא בחודש, על הכול יחד?</p>
        <label className="s-amount" data-type="expense">
          <span aria-hidden="true">₪</span>
          <input
            id="budget-amount"
            inputMode="numeric"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="סכום התקציב החודשי"
            placeholder="0"
            autoFocus
          />
        </label>
        {lastMonth > 0 && (
          <button type="button" className="s-chip-suggest" onClick={() => setDraft(String(Math.round(lastMonth)))}>
            בחודש שעבר יצא {formatMoney(lastMonth)} — להשתמש בסכום הזה
          </button>
        )}
        <p className="s-hint">
          התקציב חל על כל חודש, עד שתשנו אותו. כל ההוצאות שנרשמות נספרות בו — גם קבלות, תדפיסים והחזרי הלוואות.
          כולם במשפחה רואים אותו.
        </p>
        <button type="submit" className="s-primary" disabled={!(parseMoneyInput(draft) > 0)}>
          שמירה
        </button>
        {budget !== null && (
          <button
            type="button"
            className="s-text-button s-center"
            onClick={() => {
              clearBudget();
              setEditing(false);
            }}
          >
            הסרת התקציב
          </button>
        )}
      </form>
    </Sheet>
  );

  if (budget === null) {
    if (!canEdit) return null;
    return (
      <>
        <button type="button" className="s-budget-link" onClick={open}>
          <Icon name="target" /> הגדרת תקציב חודשי
        </button>
        {sheet}
      </>
    );
  }

  const status = budgetStatus(budget, monthExpenses(transactions, month));
  const isOver = status.over > 0;

  return (
    <section className="s-card s-budget" aria-labelledby="budget-title" data-over={isOver ? "true" : undefined}>
      <div className="s-budget-head">
        <h2 id="budget-title">תקציב חודשי</h2>
        {canEdit && (
          <button type="button" className="s-text-button" onClick={open} aria-label="עריכת התקציב החודשי">
            עריכה
          </button>
        )}
      </div>
      <p className="s-budget-line">
        הוצאנו <strong>{formatMoney(status.spent)}</strong> מתוך {formatMoney(status.budget)}
      </p>
      <div
        className="s-budget-track"
        role="img"
        aria-label={`נוצלו ${Math.round((status.spent / status.budget) * 100)} אחוז מהתקציב`}
      >
        <div className="s-budget-fill" style={{ width: `${status.share * 100}%` }} />
      </div>
      <p className="s-budget-status">
        {isOver ? (
          <>
            חרגנו מהתקציב ב־<strong>{formatMoney(status.over)}</strong>
          </>
        ) : (
          <>
            נותר בתקציב <strong>{formatMoney(status.left)}</strong>
            {isCurrentMonth && (
              <span className="s-budget-days">
                {daysLeftInMonth(todayIso()) === 1 ? "היום האחרון בחודש" : `עוד ${daysLeftInMonth(todayIso())} ימים לסוף החודש`}
              </span>
            )}
          </>
        )}
      </p>
      {sheet}
    </section>
  );
}

/** The budget in one line inside the month summary: spent of planned, and what is left. Nothing without a budget. */
export function BudgetMini({ month }: { month: string }) {
  const { transactions } = useMoney();
  const { budget } = useBudget();
  if (budget === null) return null;
  const status = budgetStatus(budget, monthExpenses(transactions, month));
  const isOver = status.over > 0;
  return (
    <div className="s-hero-budget" data-over={isOver ? "true" : undefined}>
      <p className="s-hero-budget-line">
        מתוך תקציב <strong>{formatMoney(status.budget)}</strong> ·{" "}
        {isOver ? (
          <>
            חריגה <strong>{formatMoney(status.over)}</strong>
          </>
        ) : (
          <>
            נותר <strong>{formatMoney(status.left)}</strong>
          </>
        )}
      </p>
      <div
        className="s-hero-budget-track"
        role="img"
        aria-label={`נוצלו ${Math.round((status.spent / status.budget) * 100)} אחוז מהתקציב`}
      >
        <div className="s-hero-budget-fill" style={{ width: `${status.share * 100}%` }} />
      </div>
    </div>
  );
}
