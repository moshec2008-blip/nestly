"use client";

import { UNCLEAR_AMOUNT, amountUnclear, parseMoneyField } from "@/lib/moneyInput";
import { useState, type FormEvent } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { checkReceiptEdit, deleteReceipt, expenseExists, updateReceipt, type ScannedReceipt } from "@/components/simple/data";
import { deleteReceiptPhotos, photoDeleteComplete, photoDeleteMessage, type PhotoDeleteResult } from "@/components/simple/receiptPhotos";
import { formatMoneyExact } from "@/components/simple/format";
import { getSyncedFamilyId } from "@/lib/familySync/syncEngine";

const toNumber = parseMoneyField;

/** Deletes a receipt from the archive and its original photos; says what really happened to each. */
export async function removeReceiptWithPhotos(
  receipt: ScannedReceipt
): Promise<{ receiptRemoved: boolean; photos: PhotoDeleteResult; message: string | null }> {
  const receiptRemoved = deleteReceipt(receipt.id);
  const empty: PhotoDeleteResult = { removed: 0, unverified: 0, failed: 0, skipped: 0, companionUnknown: 0 };
  if (!receiptRemoved) return { receiptRemoved, photos: empty, message: null };
  const had = receipt.photos?.length ?? 0;
  const photos = had
    ? await deleteReceiptPhotos(receipt.photos ?? [], { receiptId: receipt.id, familyId: getSyncedFamilyId() })
    : empty;
  return { receiptRemoved, photos, message: photoDeleteMessage(photos, had) };
}

type Props = {
  receipt: ScannedReceipt;
  /** The expense this receipt was saved with, if it still exists. */
  expense?: FinanceTransaction;
  onUpdated: (receipt: ScannedReceipt) => void;
  onDeleted: () => void;
  updateExpense: (id: string, patch: Partial<FinanceTransaction>) => boolean;
  removeExpense: (id: string) => boolean;
};

/** Edit and delete a saved receipt, saying plainly what happens to the expense it was saved with. Callers pass key={receipt.id}. */
export function ReceiptActions({ receipt, expense, onUpdated, onDeleted, updateExpense, removeExpense }: Props) {
  const [mode, setMode] = useState<"idle" | "edit" | "delete">("idle");
  const [merchant, setMerchant] = useState(receipt.merchant);
  const [date, setDate] = useState(receipt.date);
  const [total, setTotal] = useState(String(receipt.total));
  const [alsoExpense, setAlsoExpense] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [photoNote, setPhotoNote] = useState<string | null>(null);

  // The expense follows the receipt only when it is a plain shekel purchase of one payment.
  const followable = Boolean(expense && !expense.installment && !expense.foreign && !receipt.currency);
  const installments = expense?.installment && !expense.installment.group.startsWith("statement:") ? expense.installment.count : 0;
  const totalValue = toNumber(total);

  function save(event: FormEvent) {
    event.preventDefault();
    if (!(totalValue > 0)) return;
    const value = totalValue;
    const next = { merchant: merchant.trim() || receipt.merchant, date: date || receipt.date, total: value };

    // Compared with the receipt as this window opened it (`receipt`), before anything is written:
    // a receipt deleted or changed meanwhile on another device stops here, so no partial change.
    const check = checkReceiptEdit(receipt, next);
    if (check.status !== "ok") {
      setProblem(
        check.status === "missing"
          ? "הקבלה נמחקה בינתיים, ולכן לא נשמר דבר. סגרו את החלון."
          : "הקבלה השתנתה בינתיים במכשיר אחר, ולכן לא נשמר דבר. סגרו ופתחו אותה שוב כדי לראות את הגרסה העדכנית."
      );
      return;
    }
    const changed = check.changed;

    // Only what the person changed on the receipt reaches the expense, and only fields that still
    // agree with the receipt — an amount edited separately on the expense is never overwritten.
    let expensePatch: Partial<FinanceTransaction> = {};
    const linkedExpense = expense && expenseExists(expense.id) ? expense : undefined;
    if (linkedExpense && followable && alsoExpense) {
      if (changed.total !== undefined && linkedExpense.amount === receipt.total) expensePatch.amount = changed.total;
      if (changed.date !== undefined && linkedExpense.date === receipt.date) expensePatch.date = changed.date;
      if (changed.merchant !== undefined && linkedExpense.title === receipt.merchant) expensePatch.title = changed.merchant;
      // An edit that was already applied to the expense (a retry) is not applied twice.
      expensePatch = Object.fromEntries(
        Object.entries(expensePatch).filter(([key, value]) => (linkedExpense as Record<string, unknown>)[key] !== value)
      );
    }

    // Expense first: if it fails nothing has changed. If the receipt fails afterwards the expense
    // is already right and a retry only has the receipt left to do (the patch above is idempotent).
    if (Object.keys(expensePatch).length > 0 && linkedExpense && !updateExpense(linkedExpense.id, expensePatch)) {
      setProblem("השמירה לא הצליחה, ושום דבר לא השתנה. נסו שוב.");
      return;
    }
    if (Object.keys(changed).length > 0 && !updateReceipt(receipt.id, changed)) {
      setProblem(
        Object.keys(expensePatch).length > 0
          ? "ההוצאה עודכנה, אבל הקבלה לא נשמרה. לחצו שוב על שמירה כדי להשלים."
          : "השמירה לא הצליחה. נסו שוב."
      );
      return;
    }
    onUpdated({ ...receipt, ...changed });
    setProblem(null);
    setMode("idle");
  }

  async function remove(withExpense: boolean) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    // Expense first when both go: if it fails the receipt is untouched.
    if (withExpense && expense && !removeExpense(expense.id)) {
      setProblem("המחיקה לא הצליחה, ושום דבר לא נמחק. נסו שוב.");
      setBusy(false);
      return;
    }
    const outcome = await removeReceiptWithPhotos(receipt);
    setBusy(false);
    if (!outcome.receiptRemoved) {
      setProblem(
        withExpense && expense
          ? "ההוצאה נמחקה, אבל הקבלה לא. לחצו שוב כדי למחוק גם אותה."
          : "המחיקה לא הצליחה. נסו שוב."
      );
      return;
    }
    if (outcome.message && !photoDeleteComplete(outcome.photos)) {
      // The receipt is gone; the photo state is not what was promised — say so before closing.
      setPhotoNote(outcome.message);
      return;
    }
    onDeleted();
  }

  if (mode === "edit") {
    return (
      <form className="s-form s-edit-tx" onSubmit={save} aria-label="עריכת הקבלה">
        <input className="s-input" value={merchant} onChange={(event) => setMerchant(event.target.value)} aria-label="שם העסק" placeholder="שם העסק" />
        <input className="s-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="תאריך" />
        <input className="s-input" inputMode="decimal" value={total} onChange={(event) => setTotal(event.target.value)} aria-label="סה״כ בקבלה" aria-invalid={!(totalValue > 0) || undefined} />
        {!(totalValue > 0) && <p className="s-hint" role="alert">{amountUnclear(total) ? UNCLEAR_AMOUNT : "כתבו סכום גדול מאפס."}</p>}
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
        <button type="submit" className="s-primary" disabled={!(totalValue > 0)}>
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
            <button type="button" className="s-secondary-button" disabled={busy} onClick={() => void remove(false)}>
              רק את הקבלה — ההוצאה נשארת
            </button>
            <button type="button" className="s-danger" disabled={busy} onClick={() => void remove(true)}>
              {installments ? `את הקבלה ואת ההוצאה (כל ${installments} התשלומים)` : "את הקבלה ואת ההוצאה"}
            </button>
          </>
        ) : (
          <>
            <p className="s-detail">למחוק את הקבלה? אין הוצאה מקושרת, ושום סכום לא ישתנה.</p>
            <button type="button" className="s-danger" disabled={busy} onClick={() => void remove(false)}>
              מחיקת הקבלה
            </button>
          </>
        )}
        {receipt.photos?.length ? <p className="s-hint">ננסה למחוק גם את הצילום המקורי, ונגיד לכם אם לא הצלחנו לאשר זאת.</p> : null}
        {photoNote && (
          <div role="alert">
            <p className="s-detail">הקבלה נמחקה. {photoNote}</p>
            <button type="button" className="s-secondary-button" onClick={onDeleted}>
              סגירה
            </button>
          </div>
        )}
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
