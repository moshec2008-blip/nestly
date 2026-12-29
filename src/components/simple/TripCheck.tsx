"use client";

import { useMemo, useState } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { addExpenseNow, setReceiptTrip, useMoney, type ScannedReceipt } from "@/components/simple/data";
import { formatForeign } from "@/components/simple/currency";
import { formatFriendlyDate, formatMoney, formatMoneyExact, todayIso } from "@/components/simple/format";
import { receiptMoney } from "@/components/simple/ReceiptView";
import { samePaymentIn, priceOf } from "@/components/simple/samePayment";
import { assignableExpenses, guessTripCategory, looseReceipts, missingExpenses, useTrips, type Trip } from "@/components/simple/trips";
import { saveTripDoc, ticketsWithoutExpense, type TripDoc } from "@/components/simple/tripDocs";
import { Icon } from "@/components/simple/icons";
import { Sheet } from "@/components/simple/ui";

const paid = (item: FinanceTransaction) => (item.foreign ? formatForeign(item.foreign.amount, item.foreign.currency) : formatMoneyExact(item.amount));

/** Choose what belongs to the trip. What was paid during it is ticked; the family confirms. */
function AssignForm({ trip, receipts, onDone }: { trip: Trip; receipts: ScannedReceipt[]; onDone: () => void }) {
  const { transactions, update } = useMoney();
  const { saveTrip } = useTrips();
  // The list as it was when opened: it does not jump while choosing.
  const [{ missing, others, loose }] = useState(() => {
    const during = missingExpenses(trip, transactions);
    return {
      missing: during,
      others: assignableExpenses(trip, transactions, todayIso()).filter((item) => !during.some((entry) => entry.id === item.id)),
      loose: looseReceipts(trip, receipts, transactions),
    };
  });
  // Written by hand and scanned as well: only the one with the receipt is ticked.
  const withReceipt = new Set(receipts.map((receipt) => receipt.expenseId));
  const twinOf = (item: FinanceTransaction) =>
    withReceipt.has(item.id)
      ? undefined
      : transactions.find((other) => other.id !== item.id && other.type === "expense" && withReceipt.has(other.id) && (!other.tripId || other.tripId === trip.id) && samePaymentIn(priceOf(item), item.date, other));
  const [picked, setPicked] = useState<string[]>(() => missing.filter((item) => item.source !== "statement" && !twinOf(item)).map((item) => item.id));
  const toggle = (id: string, on: boolean) => setPicked((current) => (on ? [...current, id] : current.filter((item) => item !== id)));
  const sum = [...missing, ...others].filter((item) => picked.includes(item.id)).reduce((total, item) => total + item.amount, 0);

  function save() {
    for (const item of [...missing, ...others]) {
      if (picked.includes(item.id)) update(item.id, { tripId: trip.id, tripCategory: guessTripCategory(item.category, item.title), outsideMonth: trip.apart || undefined });
    }
    for (const receipt of loose) if (picked.includes(receipt.id)) setReceiptTrip(receipt.id, trip.id);
    // Left out on purpose: not asked again.
    const skipped = missing.filter((item) => !picked.includes(item.id)).map((item) => item.id);
    if (skipped.length) saveTrip({ ...trip, skippedCosts: [...new Set([...(trip.skippedCosts ?? []), ...skipped])] });
    onDone();
  }

  const row = (id: string, title: string, date: string, amount: string, sub = "") => (
    <li key={id} className="s-import-row">
      <label className="s-import-check">
        <input type="checkbox" checked={picked.includes(id)} onChange={(event) => toggle(id, event.target.checked)} />
        <span className="s-import-main">
          <span className="s-row-title">{title}</span>
          <span className="s-row-sub">{[formatFriendlyDate(date), sub].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="s-import-amount"><bdi>{amount}</bdi></span>
      </label>
    </li>
  );
  const expenseRow = (item: FinanceTransaction) =>
    row(item.id, item.title, item.date, formatMoneyExact(item.amount), [item.foreign ? paid(item) : "", receipts.some((receipt) => receipt.expenseId === item.id) ? "עם קבלה" : "", twinOf(item) ? `כנראה כבר רשומה: ${twinOf(item)!.title}` : ""].filter(Boolean).join(" · "));

  return (
    <div className="s-form">
      <p className="s-hint">ההוצאה לא נרשמת שוב, היא רק מסומנת כחלק מהטיול. אם יש לה קבלה, גם הקבלה תופיע בטיול.</p>
      {missing.length > 0 && (
        <>
          <h3 className="s-label">נרשמו בתאריכי הטיול</h3>
          <ul className="s-list s-import-list">{missing.map(expenseRow)}</ul>
        </>
      )}
      {loose.length > 0 && (
        <>
          <h3 className="s-label">קבלות בלי הוצאה</h3>
          <p className="s-hint">יופיעו בטיול בלי לשנות את הסכום. ייתכן שהן כפולות.</p>
          <ul className="s-list s-import-list">
            {loose.map((receipt) => row(receipt.id, receipt.merchant || "קבלה", receipt.date, receiptMoney(receipt.total, receipt.currency)))}
          </ul>
        </>
      )}
      {others.length > 0 && (
        <>
          <h3 className="s-label">לפני הטיול או אחריו</h3>
          <ul className="s-list s-import-list">{others.map(expenseRow)}</ul>
        </>
      )}
      <button type="button" className="s-primary" disabled={picked.length === 0 && missing.length === 0} onClick={save}>
        {picked.length === 0 ? "אף אחת לא שייכת לטיול" : `שיוך לטיול · ${picked.length}${sum > 0 ? ` · ${formatMoney(sum)}` : ""}`}
      </button>
    </div>
  );
}

/** `ask` waits for an answer and stands above the trip; `link` is the quiet way in, among the other ways to add.
 * What the trip still misses: expenses made during it, and a second passenger's ticket with no expense of its own. */
export default function TripCheck({ trip, receipts, part }: { trip: Trip; receipts: ScannedReceipt[]; part: "ask" | "link" }) {
  const { transactions } = useMoney();
  const { saveTrip } = useTrips();
  const [open, setOpen] = useState(false);
  const missing = useMemo(() => missingExpenses(trip, transactions), [trip, transactions]);
  const loose = useMemo(() => looseReceipts(trip, receipts, transactions), [trip, receipts, transactions]);
  const others = useMemo(() => assignableExpenses(trip, transactions, todayIso()), [trip, transactions]);
  const tickets = ticketsWithoutExpense(trip, transactions);

  function addTicket(doc: TripDoc, like: FinanceTransaction) {
    const expenseId = addExpenseNow({
      type: "expense",
      amount: like.amount,
      ...(like.foreign ? { foreign: like.foreign } : {}),
      title: like.title,
      notes: doc.passengers?.join(", "),
      category: like.category,
      date: like.date,
      tripId: trip.id,
      tripCategory: like.tripCategory ?? "טיסות",
      outsideMonth: trip.apart,
    });
    saveTripDoc(trip.id, { ...doc, expenseId });
  }

  return (
    <>
      {part === "ask" && tickets.map(({ doc, expense }) => (
        <section key={doc.id} className="s-warn t-ticket" aria-label="כרטיס שלא נרשם בהוצאות">
          <p>
            <strong>שני כרטיסים, הוצאה אחת</strong>
            <br />
            הכרטיס על שם <bdi>{doc.passengers?.join(", ")}</bdi> מקושר לאותה הוצאה של כרטיס אחר (<bdi>{paid(expense)}</bdi>). האם לרשום גם אותו?
          </p>
          <div className="s-row-2">
            <button type="button" className="s-primary" onClick={() => addTicket(doc, expense)}>
              לרשום עוד <bdi>{paid(expense)}</bdi>
            </button>
            <button type="button" className="s-secondary-button" onClick={() => saveTrip({ ...trip, checkedCosts: [...(trip.checkedCosts ?? []), doc.id] })}>
              הסכום כולל את שניהם
            </button>
          </div>
        </section>
      ))}
      {missing.length > 0 ? part === "ask" && (
        <button type="button" className="s-warn t-doubles" onClick={() => setOpen(true)}>
          <span>
            <strong>{missing.length === 1 ? "הוצאה אחת מתאריכי הטיול לא משויכת אליו" : `${missing.length} הוצאות מתאריכי הטיול לא משויכות אליו`}</strong>
            <br />
            {formatMoney(missing.reduce((sum, item) => sum + item.amount, 0))}, כולל הקבלות שלהן. לחצו לבדיקה ולאישור.
          </span>
          <span aria-hidden="true">‹</span>
        </button>
      ) : (
        part === "link" && (others.length > 0 || loose.length > 0) && (
          <button type="button" className="s-link-row" onClick={() => setOpen(true)}>
            <Icon name="link" />
            שיוך הוצאה או קבלה שכבר נרשמה
            <span aria-hidden="true">‹</span>
          </button>
        )
      )}
      <Sheet open={open} title="מה שייך לטיול?" onClose={() => setOpen(false)}>
        {open && <AssignForm trip={trip} receipts={receipts} onDone={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}
