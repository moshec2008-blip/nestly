"use client";

import { parseMoneyField } from "@/lib/moneyInput";
import { useState, type FormEvent, type ReactNode } from "react";
import { formatMoney } from "@/components/simple/format";

/**
 * "כמה יצא?" — one quiet card that turns something the family just did
 * (finished shopping, paid a bill) into an expense, without opening money.
 */
export default function PaidPrompt({
  title,
  hint,
  withPlace = false,
  extra,
  initialAmount,
  onSave,
  onSkip,
}: {
  title: ReactNode;
  hint?: ReactNode;
  withPlace?: boolean;
  extra?: ReactNode;
  /** The usual amount, ready to confirm (a fixed payment). */
  initialAmount?: number;
  onSave: (amount: number, place: string) => void;
  onSkip: () => void;
}) {
  const [amount, setAmount] = useState(initialAmount ? String(initialAmount) : "");
  const [place, setPlace] = useState("");
  const value = parseMoneyField(amount);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (value > 0) onSave(value, place.trim());
  }

  return (
    <form className="s-card s-paid" onSubmit={submit} aria-label="רישום ההוצאה">
      <p className="s-paid-title">{title}</p>
      {hint && <p className="s-hint">{hint}</p>}
      <div className="s-paid-fields">
        <label className="s-amount s-amount-small" data-type="expense">
          <span aria-hidden="true">₪</span>
          <input
            inputMode="decimal"
            enterKeyHint="done"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0"
            aria-label="כמה יצא"
          />
        </label>
        {withPlace && (
          <input
            className="s-input"
            value={place}
            onChange={(event) => setPlace(event.target.value)}
            placeholder="איפה? (לא חובה)"
            aria-label="איפה קניתם"
          />
        )}
      </div>
      <div className="s-paid-actions">
        <button type="submit" className="s-primary" disabled={!(value > 0)}>
          {value > 0 ? `רישום ${formatMoney(value)} בכספים` : "רישום בכספים"}
        </button>
        {extra}
        <button type="button" className="s-text-button" onClick={onSkip}>
          לא עכשיו
        </button>
      </div>
    </form>
  );
}
