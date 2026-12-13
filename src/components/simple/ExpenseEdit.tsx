"use client";

import { parseMoneyInput } from "@/lib/moneyInput";
import { useState, type FormEvent } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { currencyName, currencySymbol, toShekels } from "@/components/simple/currency";

const toNumber = parseMoneyInput;

/** The fields an existing expense or income can change after it was written down. */
export function editPatch(
  item: FinanceTransaction,
  fields: { amount: number; title: string; date: string; notes: string }
): Partial<FinanceTransaction> {
  const patch: Partial<FinanceTransaction> = {
    title: fields.title.trim() || item.title,
    date: fields.date || item.date,
    notes: fields.notes.trim() || undefined,
  };
  if (item.installment || !(fields.amount > 0)) return patch;
  if (item.foreign) {
    patch.foreign = { ...item.foreign, amount: fields.amount };
    patch.amount = toShekels(fields.amount, item.foreign.rate);
  } else {
    patch.amount = Math.round(fields.amount * 100) / 100;
  }
  return patch;
}

/** Edit amount, name, date and details in place — the same in money and in a trip. Callers pass key={item.id}. */
export function ExpenseEditor({ item, onSave }: { item: FinanceTransaction; onSave: (patch: Partial<FinanceTransaction>) => void }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(item.foreign?.amount ?? item.amount));
  const [title, setTitle] = useState(item.title);
  const [date, setDate] = useState(item.date);
  const [notes, setNotes] = useState(item.notes ?? "");
  const kind = item.type === "income" ? "ההכנסה" : "ההוצאה";

  if (!open) {
    return (
      <button type="button" className="s-secondary-button" onClick={() => setOpen(true)}>
        עריכת {kind}
      </button>
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave(editPatch(item, { amount: toNumber(amount), title, date, notes }));
    setOpen(false);
  }

  const symbol = item.foreign ? currencySymbol(item.foreign.currency) : "₪";
  return (
    <form className="s-form s-edit-tx" onSubmit={submit} aria-label={`עריכת ${kind}`}>
      <label className="s-amount" data-type={item.type}>
        <span aria-hidden="true">{symbol}</span>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          aria-label={item.foreign ? `סכום ב${currencyName(item.foreign.currency)}` : "סכום"}
          disabled={Boolean(item.installment)}
        />
      </label>
      {item.installment && <p className="s-hint">זה תשלום אחד מתוך קנייה בתשלומים — הסכום נקבע לפי הקנייה כולה.</p>}
      {item.foreign && !item.installment && <p className="s-hint">יומר לשקלים לפי אותו שער שנרשם.</p>}
      <input className="s-input" value={title} onChange={(event) => setTitle(event.target.value)} aria-label="על מה" placeholder="על מה?" />
      <input className="s-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="תאריך" />
      <input
        className="s-input"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        aria-label="פירוט"
        placeholder="פירוט (לא חובה) — למשל למי זה"
      />
      <button type="submit" className="s-primary" disabled={!item.installment && !(toNumber(amount) > 0)}>
        שמירת השינויים
      </button>
    </form>
  );
}
