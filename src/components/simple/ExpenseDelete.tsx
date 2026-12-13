"use client";

import { useState } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { unlinkReceiptExpense, useReceipts } from "@/components/simple/data";
import { removeReceiptWithPhotos } from "@/components/simple/ReceiptActions";
import { photoDeleteComplete } from "@/components/simple/receiptPhotos";

/**
 * Delete an expense — the same in the money screen and in a trip. When a receipt is linked to it,
 * the default keeps the receipt in the archive (only the link is cleared); deleting both is a
 * separate, explicit choice. A purchase in installments says it removes all its payments.
 * Callers pass key={item.id}.
 */
export function ExpenseDelete({
  item,
  transactions,
  remove,
  onDone,
  label = "מחיקה",
}: {
  item: FinanceTransaction;
  transactions: FinanceTransaction[];
  remove: (id: string) => boolean;
  onDone: () => void;
  label?: string;
}) {
  const receipts = useReceipts();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const group = item.installment?.group;
  const wholePurchase = Boolean(group && !group.startsWith("statement:"));
  // Everything that goes with this expense: all payments of a purchase in installments.
  const ids = wholePurchase ? transactions.filter((t) => t.installment?.group === group).map((t) => t.id) : [item.id];
  if (!ids.includes(item.id)) ids.push(item.id);
  const linked = receipts.filter((receipt) => receipt.expenseId && ids.includes(receipt.expenseId));
  const ownLabel = wholePurchase ? `מחיקת הקנייה (כל ${item.installment?.count} התשלומים)` : label;

  async function run(withReceipts: boolean) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    if (!remove(item.id)) {
      setProblem("המחיקה לא הצליחה, ושום דבר לא נמחק. נסו שוב.");
      setBusy(false);
      return;
    }
    if (!withReceipts) {
      // The receipt stays in the archive; only its link to the deleted expense goes.
      if (!unlinkReceiptExpense(ids)) {
        setProblem("ההוצאה נמחקה, אבל הקישור שלה לקבלה לא נוקה. הקבלה נשארה בארכיון.");
        setBusy(false);
        return;
      }
      setBusy(false);
      onDone();
      return;
    }
    let failed = 0;
    let photoNote: string | null = null;
    for (const receipt of linked) {
      const outcome = await removeReceiptWithPhotos(receipt);
      if (!outcome.receiptRemoved) failed += 1;
      else if (outcome.message && !photoDeleteComplete(outcome.photos)) photoNote = outcome.message;
    }
    setBusy(false);
    if (failed > 0) {
      setProblem("ההוצאה נמחקה, אבל חלק מהקבלות לא נמחקו מהארכיון. אפשר למחוק אותן משם.");
      return;
    }
    if (photoNote) {
      setNote(`ההוצאה והקבלה נמחקו. ${photoNote}`);
      return;
    }
    onDone();
  }

  if (note) {
    return (
      <div role="alert">
        <p className="s-detail">{note}</p>
        <button type="button" className="s-secondary-button" onClick={onDone}>
          סגירה
        </button>
      </div>
    );
  }

  if (linked.length === 0) {
    return (
      <div className="s-form">
        {problem && <p className="s-detail" role="alert">{problem}</p>}
        <button type="button" className="s-danger" disabled={busy} onClick={() => void run(false)}>
          {ownLabel}
        </button>
      </div>
    );
  }

  if (!asking) {
    return (
      <button type="button" className="s-danger" onClick={() => setAsking(true)}>
        {ownLabel}
      </button>
    );
  }

  return (
    <div className="s-form" role="group" aria-label="מחיקת ההוצאה">
      <p className="s-detail">
        {wholePurchase ? `יימחקו כל ${item.installment?.count} התשלומים של הקנייה. ` : ""}
        {linked.length === 1 ? "יש לה קבלה בארכיון." : `יש לה ${linked.length} קבלות בארכיון.`} מה למחוק?
      </p>
      <button type="button" className="s-secondary-button" disabled={busy} onClick={() => void run(false)}>
        רק את ההוצאה — הקבלה נשארת בארכיון
      </button>
      <button type="button" className="s-danger" disabled={busy} onClick={() => void run(true)}>
        את ההוצאה ואת הקבלה
      </button>
      {problem && <p className="s-detail" role="alert">{problem}</p>}
      <button type="button" className="s-text-button" onClick={() => setAsking(false)}>
        ביטול
      </button>
    </div>
  );
}
