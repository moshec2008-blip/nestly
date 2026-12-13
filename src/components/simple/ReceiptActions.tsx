"use client";

import { parseMoneyInput } from "@/lib/moneyInput";
import { useState, type FormEvent } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { deleteReceipt, updateReceipt, type ScannedReceipt } from "@/components/simple/data";
import { deleteReceiptPhotos } from "@/components/simple/receiptPhotos";
import { formatMoneyExact } from "@/components/simple/format";

const toNumber = parseMoneyInput;

type Props = {
  receipt: ScannedReceipt;
  /** The expense this receipt was saved with, if it still exists. */
  expense?: FinanceTransaction;
  onUpdated: (receipt: ScannedReceipt) => void;
  onDeleted: () => void;
  updateExpense: (id: string, patch: Partial<FinanceTransaction>) => void;
  removeExpense: (id: string) => void;
};

/** Edit and delete a saved receipt, saying plainly what happens to the expense it was saved with. Callers pass key={receipt.id}. */
export function ReceiptActions({ receipt, expense, onUpdated, onDeleted, updateExpense, removeExpense }: Props) {
  const [mode, setMode] = useState<"idle" | "edit" | "delete">("idle");
  const [merchant, setMerchant] = useState(receipt.merchant);
  const [date, setDate] = useState(receipt.date);
  const [total, setTotal] = useState(String(receipt.total));
  const [alsoExpense, setAlsoExpense] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);

  // The expense follows the receipt only when it is a plain shekel purchase of one payment.
  const followable = Boolean(expense && !expense.installment && !expense.foreign && !receipt.currency);
  const installments = expense?.installment && !expense.installment.group.startsWith("statement:") ? expense.installment.count : 0;

  function save(event: FormEvent) {
    event.preventDefault();
    const value = Math.round(toNumber(total) * 100) / 100;
    if (!(value > 0)) return;
    const patch = { merchant: merchant.trim() || receipt.merchant, date: date || receipt.date, total: value };
    if (!updateReceipt(receipt.id, patch)) {
      setProblem("השמירה לא הצליחה. נסו שוב.");
      return;
    }
    if (expense && followable && alsoExpense) {
      updateExpense(expense.id, {
        amount: value,
        date: patch.date,
        ...(expense.title === receipt.merchant ? { title: patch.merchant } : {}),
      });
    }
    onUpdated({ ...receipt, ...patch });
    setProblem(null);
    setMode("idle");
  }

  async function remove(withExpense: boolean) {
    if (!deleteReceipt(receipt.id)) {
      setProblem("המחיקה לא הצליחה. נסו שוב.");
      return;
    }
    if (withExpense && expense) removeExpense(expense.id);
    if (receipt.photos?.length) void deleteReceiptPhotos(receipt.photos);
    onDeleted();
  }

  if (mode === "edit") {
    return (
      <form className="s-form s-edit-tx" onSubmit={save} aria-label="עריכת הקבלה">
        <input className="s-input" value={merchant} onChange={(event) => setMerchant(event.target.value)} aria-label="שם העסק" placeholder="שם העסק" />
        <input className="s-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="תאריך" />
        <input className="s-input" inputMode="decimal" value={total} onChange={(event) => setTotal(event.target.value)} aria-label="סה״כ בקבלה" />
        <p className="s-hint">רשימת המוצרים לא משתנה.</p>
        {expense && followable && (
          <label className="s-check">
            <input type="checkbox" checked={alsoExpense} onChange={(event) => setAlsoExpense(event.target.checked)} />
            <span>לעדכן גם את ההוצאה ({formatMoneyExact(expense.amount)}) — סכום ותאריך</span>
          </label>
        )}
        {expense && !followable && (
          <p className="s-hint">ההוצאה המקושרת נשארת כמו שהיא (קנייה בתשלומים או במטבע חוץ). אפשר לערוך אותה בנפרד.</p>
        )}
        {problem && <p className="s-detail" role="alert">{problem}</p>}
        <button type="submit" className="s-primary" disabled={!(toNumber(total) > 0)}>
          שמירת השינויים
        </button>
        <button type="button" className="s-secondary-button" onClick={() => setMode("idle")}>
          ביטול
        </button>
      </form>
    );
  }

  if (mode === "delete") {
    return (
      <div className="s-form" role="group" aria-label="מחיקת הקבלה">
        {expense ? (
          <>
            <p className="s-detail">
              הקבלה נרשמה גם כהוצאה: <strong>{expense.title} · {formatMoneyExact(expense.amount)}</strong>. מה למחוק?
            </p>
            <button type="button" className="s-secondary-button" onClick={() => void remove(false)}>
              רק את הקבלה — ההוצאה נשארת
            </button>
            <button type="button" className="s-danger" onClick={() => void remove(true)}>
              {installments ? `את הקבלה ואת ההוצאה (כל ${installments} התשלומים)` : "את הקבלה ואת ההוצאה"}
            </button>
          </>
        ) : (
          <>
            <p className="s-detail">למחוק את הקבלה? אין הוצאה מקושרת, ושום סכום לא ישתנה.</p>
            <button type="button" className="s-danger" onClick={() => void remove(false)}>
              מחיקת הקבלה
            </button>
          </>
        )}
        {receipt.photos?.length ? <p className="s-hint">הצילום המקורי יימחק גם הוא.</p> : null}
        {problem && <p className="s-detail" role="alert">{problem}</p>}
        <button type="button" className="s-text-button" onClick={() => setMode("idle")}>
          ביטול
        </button>
      </div>
    );
  }

  return (
    <div className="s-form">
      <button type="button" className="s-secondary-button" onClick={() => setMode("edit")}>
        עריכת הקבלה
      </button>
      <button type="button" className="s-danger" onClick={() => setMode("delete")}>
        מחיקת הקבלה
      </button>
    </div>
  );
}
