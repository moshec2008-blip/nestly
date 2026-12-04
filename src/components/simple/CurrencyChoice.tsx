"use client";

import { useState } from "react";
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
import { Chips } from "@/components/simple/ui";

/** The currency an amount was paid in, and the rate to shekels — one hook for every form. */
export function useCurrencyChoice(initial = "ILS") {
  const [currency, setCurrencyState] = useState(initial);
  const [typed, setTyped] = useState("");
  const foreign = currency !== "ILS";
  const { table, loading } = useRates(foreign);
  const official = foreign ? table?.rates[currency] : undefined;
  const typedRate = Number(typed.replace(",", "."));
  const rate = foreign ? (typedRate > 0 ? typedRate : (official ?? 0)) : 1;

  return {
    currency,
    foreign,
    rate,
    official,
    table,
    loading,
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

/** ₪ $ € £ and the rest in a list. */
export function CurrencyChips({ id, choice }: { id: string; choice: CurrencyChoiceState }) {
  const isOther = !(MAIN_CURRENCIES as readonly string[]).includes(choice.currency);
  return (
    <>
      <p className="s-label" id={id}>באיזה מטבע?</p>
      <div className="s-currency-row" aria-labelledby={id}>
        <Chips
          options={MAIN_CURRENCIES.map((code) => ({ id: code as string, label: `${currencySymbol(code)} ${currencyName(code)}` }))}
          value={isOther ? "" : choice.currency}
          onChange={choice.setCurrency}
        />
        <select
          className="s-input s-currency-other"
          aria-label="מטבע אחר"
          value={isOther ? choice.currency : ""}
          onChange={(event) => event.target.value && choice.setCurrency(event.target.value)}
        >
          <option value="">מטבע אחר…</option>
          {OTHER_CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {currencyName(code)} ({code})
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/** "= 327 ₪ · לפי שער 3.27 (בנק ישראל)" with a way to type the card's own rate. */
export function RateLine({ choice, amount, date }: { choice: CurrencyChoiceState; amount: number; date?: string }) {
  const [editing, setEditing] = useState(false);
  if (!choice.foreign) return null;
  const source = choice.table?.sources?.[0];
  const rateDate = choice.table?.date;
  // The official rate is of one day; for an expense on another day it is only an estimate.
  const estimate = !choice.typed && Boolean(date && rateDate && date !== rateDate);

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
            {choice.typed ? "לפי השער שהקלדתם" : estimate ? "אומדן לפי שער" : "לפי שער"} {formatRate(choice.rate)} ₪ ל־
            {choice.symbol}
            {!choice.typed && source
              ? ` (${source}${rateDate ? `, ${estimate ? `מ־${Number(rateDate.slice(8))}.${Number(rateDate.slice(5, 7))}` : formatFriendlyDate(rateDate)}` : ""})`
              : ""}
          </>
        ) : choice.loading ? (
          "מביאים את השער של היום…"
        ) : (
          "אין כרגע שער מעודכן — הקלידו את השער (כמה שקלים ליחידה)."
        )}
      </p>
      {editing || (!choice.loading && !(choice.official && choice.official > 0)) ? (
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
