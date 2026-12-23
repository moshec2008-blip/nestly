"use client";

import { useState, type FormEvent } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { sheetSaved } from "@/components/simple/ui";
import { currencyName, toShekels, type Foreign } from "@/components/simple/currency";
import { AmountField, RateLine, useCurrencyChoice } from "@/components/simple/CurrencyChoice";

const toNumber = (text: string) => Number(text.replace(/[^\d.]/g, ""));

/** The fields an existing expense or income can change after it was written down. */
export function editPatch(
  item: FinanceTransaction,
  fields: { amount: number; title: string; date: string; notes: string },
  /** The amount in the currency chosen now; without it the recorded currency and rate stay. */
  money?: { shekels: number; foreign?: Foreign }
): Partial<FinanceTransaction> {
  const patch: Partial<FinanceTransaction> = {
    title: fields.title.trim() || item.title,
    date: fields.date || item.date,
    notes: fields.notes.trim() || undefined,
  };
  if (item.installment || !(fields.amount > 0)) return patch;
  if (money) {
    patch.foreign = money.foreign;
    patch.amount = Math.round(money.shekels * 100) / 100;
  } else if (item.foreign) {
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
  const fx = useCurrencyChoice(item.foreign?.currency ?? "ILS", item.foreign);
  const kind = item.type === "income" ? "ההכנסה" : "ההוצאה";

  if (!open) {
    return (
      <button type="button" className="s-secondary-button" onClick={() => setOpen(true)}>
        <span className="s-button-lines">
          עריכת {kind}
          <small>{item.installment ? "שם, תאריך ופירוט" : "סכום, מטבע, שם, תאריך ופירוט"}</small>
        </span>
      </button>
    );
  }

  const value = toNumber(amount);
  const before = item.foreign?.currency ?? "ILS";

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave(editPatch(item, { amount: value, title, date, notes }, fx.convert(value)));
    sheetSaved();
    setOpen(false);
  }

  return (
    <form className="s-form s-edit-tx" onSubmit={submit} aria-label={`עריכת ${kind}`}>
      <AmountField choice={fx} type={item.type} value={amount} onChange={(event) => setAmount(event.target.value)} disabled={Boolean(item.installment)} />
      {item.installment && <p className="s-hint">זה תשלום אחד מתוך קנייה בתשלומים — הסכום נקבע לפי הקנייה כולה.</p>}
      {!item.installment && <RateLine choice={fx} amount={value} date={date} />}
      {fx.currency !== before && (
        <p className="s-hint" role="status">
          המטבע השתנה מ{currencyName(before)} ל{currencyName(fx.currency)}. המספר עצמו נשאר — בדקו שהוא הסכום הנכון.
        </p>
      )}
      <input className="s-input" value={title} onChange={(event) => setTitle(event.target.value)} aria-label="על מה" placeholder="על מה?" />
      <input className="s-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="תאריך" />
      <input
        className="s-input"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        aria-label="פירוט"
        placeholder="פירוט (לא חובה) — למשל למי זה"
      />
      <button type="submit" className="s-primary" disabled={!item.installment && (!(value > 0) || !fx.ready)}>
        שמירת השינויים
      </button>
      <button type="button" className="s-text-button s-center" onClick={() => setOpen(false)}>
        ביטול
      </button>
    </form>
  );
}
