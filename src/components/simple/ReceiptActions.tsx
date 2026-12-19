"use client";

import { useState, type FormEvent } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { removeReceipt, updateReceipt, type ScannedReceipt } from "@/components/simple/data";
import { editPatch } from "@/components/simple/ExpenseEdit";

const toNumber = (text: string) => Number(text.replace(/[^\d.]/g, ""));

/** Edit or delete one saved receipt, and say plainly what happens to the expense it created. */
export default function ReceiptActions({
  receipt,
  expense,
  onExpenseChange,
  onChanged,
  onRemoved,
}: {
  receipt: ScannedReceipt;
  expense?: FinanceTransaction;
  onExpenseChange: (id: string, patch: Partial<FinanceTransaction>) => void;
  onChanged: (next: ScannedReceipt) => void;
  onRemoved: () => void;
}) {
  const [mode, setMode] = useState<"idle" | "edit" | "delete">("idle");
  const [merchant, setMerchant] = useState(receipt.merchant);
  const [date, setDate] = useState(receipt.date);
  const [total, setTotal] = useState(String(receipt.total));
  const [failed, setFailed] = useState(false);

  function save(event: FormEvent) {
    event.preventDefault();
    const amount = toNumber(total);
    if (!(amount > 0)) return;
    const patch = { merchant: merchant.trim() || receipt.merchant, date: date || receipt.date, total: Math.round(amount * 100) / 100 };
    if (!updateReceipt(receipt.id, patch)) {
      setFailed(true);
      return;
    }
    if (expense) {
      // The expense follows the receipt; its name changes only if it still carried the old store name.
      const title = expense.title === receipt.merchant ? patch.merchant : expense.title;
      onExpenseChange(
        expense.id,
        editPatch(expense, { amount: patch.total, title, date: patch.date, notes: expense.notes ?? "" })
      );
    }
    onChanged({ ...receipt, ...patch });
    setFailed(false);
    setMode("idle");
  }

  function remove(withExpense: boolean) {
    if (!removeReceipt(receipt.id, withExpense)) {
      setFailed(true);
      return;
    }
    onRemoved();
  }

  if (mode === "edit") {
    return (
      <form className="s-form s-edit-tx" onSubmit={save} aria-label="עריכת הקבלה">
        <input className="s-input" value={merchant} onChange={(event) => setMerchant(event.target.value)} aria-label="שם העסק" placeholder="שם העסק" />
        <input className="s-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="תאריך" />
        <input className="s-input" inputMode="decimal" value={total} onChange={(event) => setTotal(event.target.value)} aria-label="סה״כ" />
        <p className="s-hint">
          {expense
            ? "ההוצאה שנרשמה בכספים תתעדכן יחד עם הקבלה. רשימת המוצרים נשארת כפי שנקראה."
            : "רשימת המוצרים נשארת כפי שנקראה."}
        </p>
        {failed && <p className="s-detail" role="alert">השמירה נכשלה. נסו שוב.</p>}
        <button type="submit" className="s-primary" disabled={!(toNumber(total) > 0)}>שמירת השינויים</button>
        <button type="button" className="s-secondary-button" onClick={() => setMode("idle")}>ביטול</button>
      </form>
    );
  }

  if (mode === "delete") {
    return (
      <div className="s-form" role="group" aria-label="מחיקת הקבלה">
        <p className="s-detail">למחוק את הקבלה?{expense ? " ההוצאה שנרשמה ממנה בכספים:" : ""}</p>
        {expense ? (
          <>
            <button type="button" className="s-danger" onClick={() => remove(true)}>מחיקת הקבלה וגם ההוצאה בכספים</button>
            <button type="button" className="s-secondary-button" onClick={() => remove(false)}>מחיקת הקבלה בלבד, ההוצאה נשארת</button>
          </>
        ) : (
          <button type="button" className="s-danger" onClick={() => remove(false)}>מחיקת הקבלה</button>
        )}
        <p className="s-hint">צילום הקבלה המקורי לא נמחק מהאחסון.</p>
        {failed && <p className="s-detail" role="alert">המחיקה נכשלה. נסו שוב.</p>}
        <button type="button" className="s-text-button" onClick={() => setMode("idle")}>ביטול</button>
      </div>
    );
  }

  return (
    <div className="s-form">
      <button type="button" className="s-secondary-button" onClick={() => setMode("edit")}>עריכת הקבלה</button>
      <button type="button" className="s-text-button" onClick={() => setMode("delete")}>מחיקת הקבלה</button>
    </div>
  );
}
