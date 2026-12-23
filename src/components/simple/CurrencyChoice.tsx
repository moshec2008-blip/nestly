"use client";

import { useState, type InputHTMLAttributes } from "react";
import {
  MAIN_CURRENCIES,
  OTHER_CURRENCIES,
  currencyName,
  currencySymbol,
  formatRate,
  toShekels,
  useRates,
  type Foreign,
} from "@/components/simple/currency";
import { formatFriendlyDate, formatMoney } from "@/components/simple/format";

/** The currency an amount was paid in, and the rate to shekels — one hook for every form. */
export function useCurrencyChoice(initial = "ILS", recorded?: Foreign) {
  const [currency, setCurrencyState] = useState(initial);
  const [typed, setTyped] = useState("");
  const foreign = currency !== "ILS";
  const { table, loading } = useRates(foreign);
  const official = foreign ? table?.rates[currency] : undefined;
  const typedRate = Number(typed.replace(",", "."));
  // Editing something already written down: its own rate stays until the currency or the rate is changed.
  const kept = recorded && recorded.currency === currency && !(typedRate > 0) ? recorded.rate : undefined;
  const rate = foreign ? (typedRate > 0 ? typedRate : (kept ?? official ?? 0)) : 1;

  return {
    currency,
    foreign,
    rate,
    official,
    table,
    loading,
    /** The rate in use is the one already recorded. */
    kept: kept !== undefined,
    typed,
    setTyped,
    /** Waiting for a rate the family can still type. */
    ready: !foreign || rate > 0,
    setCurrency(next: string) {
      setCurrencyState(next);
      setTyped("");
    },
    symbol: currencySymbol(currency),
    /** Shekels to record, and the original amount to keep beside them. */
    convert(amount: number): { shekels: number; foreign?: Foreign } {
      if (!foreign || !(rate > 0)) return { shekels: amount };
      return { shekels: toShekels(amount, rate), foreign: { currency, amount, rate } };
    },
  };
}

export type CurrencyChoiceState = ReturnType<typeof useCurrencyChoice>;

/** The currency, as one small list: the phone's own picker, always in sight. */
export function CurrencySelect({ choice, label = "מטבע", className = "s-input", disabled }: { choice: CurrencyChoiceState; label?: string; className?: string; disabled?: boolean }) {
  const option = (code: string) => (
    <option key={code} value={code}>
      {currencySymbol(code) === code ? "" : `${currencySymbol(code)} `}
      {currencyName(code)}
    </option>
  );
  return (
    <select className={className} aria-label={label} value={choice.currency} disabled={disabled} onChange={(event) => choice.setCurrency(event.target.value)}>
      {MAIN_CURRENCIES.map(option)}
      <optgroup label="מטבעות נוספים">{OTHER_CURRENCIES.map(option)}</optgroup>
      {![...MAIN_CURRENCIES, ...OTHER_CURRENCIES].includes(choice.currency) && option(choice.currency)}
    </select>
  );
}

/** The big amount with its currency right beside it — the same in every form. */
export function AmountField({
  choice,
  type = "expense",
  disabled,
  ...input
}: { choice: CurrencyChoiceState; type?: "expense" | "income" } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="s-amount" data-type={type}>
      <input inputMode="decimal" aria-label={choice.foreign ? `סכום ב${currencyName(choice.currency)}` : "סכום"} placeholder="0" disabled={disabled} {...input} type="text" />
      <CurrencySelect choice={choice} className="s-currency-pick" disabled={disabled} />
    </div>
  );
}

/** "= 327 ₪ · לפי שער 3.27 (בנק ישראל)" with a way to type the card's own rate. */
export function RateLine({ choice, amount, date }: { choice: CurrencyChoiceState; amount: number; date?: string }) {
  const [editing, setEditing] = useState(false);
  if (!choice.foreign) return null;
  const source = choice.table?.sources?.[0];
  const rateDate = choice.table?.date;
  // The official rate is of one day; for an expense on another day it is only an estimate.
  const estimate = !choice.typed && !choice.kept && Boolean(date && rateDate && date !== rateDate);

  return (
    <div className="s-rate" role="group" aria-label="המרה לשקלים">
      <p className="s-rate-line">
        {choice.rate > 0 ? (
          <>
            {amount > 0 ? (
              <>
                = <strong>{formatMoney(toShekels(amount, choice.rate))}</strong> ·{" "}
              </>
            ) : null}
            {choice.typed ? "לפי השער שהקלדתם" : choice.kept ? "לפי השער שנרשם:" : estimate ? "אומדן לפי שער" : "לפי שער"} {formatRate(choice.rate)} ₪ ל־
            {choice.symbol}
            {!choice.typed && !choice.kept && source
              ? ` (${source}${rateDate ? `, ${estimate ? `מ־${Number(rateDate.slice(8))}.${Number(rateDate.slice(5, 7))}` : formatFriendlyDate(rateDate)}` : ""})`
              : ""}
          </>
        ) : choice.loading ? (
          "מביאים את השער של היום…"
        ) : (
          "אין כרגע שער מעודכן — הקלידו את השער (כמה שקלים ליחידה)."
        )}
      </p>
      {editing || (!choice.loading && !choice.kept && !(choice.official && choice.official > 0)) ? (
        <label className="s-field s-rate-field">
          <span className="s-label">שער (₪ ל־1 {currencyName(choice.currency)})</span>
          <input
            className="s-input"
            inputMode="decimal"
            value={choice.typed}
            onChange={(event) => choice.setTyped(event.target.value)}
            placeholder={choice.official ? formatRate(choice.official) : "למשל 3.7"}
          />
        </label>
      ) : (
        <button type="button" className="s-text-button" onClick={() => setEditing(true)}>
          שער אחר (של הכרטיס)
        </button>
      )}
    </div>
  );
}
