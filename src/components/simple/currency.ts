"use client";

import { useEffect, useState } from "react";
import { SUPABASE_URL } from "@/lib/supabase/client";

/**
 * Money paid in another currency (mostly on trips). The expense is stored in
 * shekels — every sum in the app stays as it is — with the original amount and
 * the rate used kept beside it. Rates: Bank of Israel's representative rate
 * through our `exchange-rates` function; the family can always type its own
 * (the card's rate, a money changer's).
 */

export type Foreign = { currency: string; amount: number; rate: number };

export const MAIN_CURRENCIES = ["ILS", "USD", "EUR", "GBP"] as const;
export const OTHER_CURRENCIES = ["CHF", "JPY", "THB", "TRY", "CAD", "AUD", "CZK", "HUF", "PLN", "RON", "BGN", "DKK", "SEK", "NOK", "INR", "CNY", "MXN", "BRL", "ZAR", "JOD", "EGP"];

const NAMES: Record<string, string> = {
  ILS: "שקל", USD: "דולר", EUR: "אירו", GBP: "לירה שטרלינג", CHF: "פרנק שווייצרי", JPY: "ין יפני", THB: "באט תאילנדי",
  TRY: "לירה טורקית", CAD: "דולר קנדי", AUD: "דולר אוסטרלי", CZK: "קורונה צ׳כית", HUF: "פורינט הונגרי", PLN: "זלוטי פולני",
  RON: "לאו רומני", BGN: "לב בולגרי", DKK: "כתר דני", SEK: "כתר שוודי", NOK: "כתר נורווגי", INR: "רופי הודי", CNY: "יואן סיני",
  MXN: "פסו מקסיקני", BRL: "ריאל ברזילאי", ZAR: "ראנד", JOD: "דינר ירדני", EGP: "לירה מצרית",
};

export function currencyName(code: string): string {
  return NAMES[code] ?? code;
}

export function currencySymbol(code: string): string {
  if (code === "ILS") return "₪";
  const part = new Intl.NumberFormat("en", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" })
    .formatToParts(0)
    .find((item) => item.type === "currency");
  return part?.value ?? code;
}

/** "$120.50" — the original amount, as on the receipt. */
export function formatForeign(amount: number, code: string): string {
  const whole = Number.isInteger(amount);
  return new Intl.NumberFormat("he-IL", {
    style: "currency",
    currency: code,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function isForeign(value: unknown): value is Foreign {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Foreign>;
  return typeof item.currency === "string" && typeof item.amount === "number" && item.amount > 0 && typeof item.rate === "number" && item.rate > 0;
}

/** Shekels for a foreign amount, to the agora. */
export function toShekels(amount: number, rate: number): number {
  return Math.round(amount * rate * 100) / 100;
}

/** "3.27" / "0.0204" — enough digits to be useful. */
export function formatRate(rate: number): string {
  return rate >= 1 ? rate.toFixed(rate >= 10 ? 2 : 3).replace(/0+$/, "").replace(/\.$/, "") : rate.toPrecision(3);
}

// ---------- Rates ----------

export type RateTable = { rates: Record<string, number>; date: string; sources: string[] };

const CACHE_KEY = "nestly-exchange-rates";
const FRESH_MS = 3 * 3_600_000;
let pending: Promise<RateTable | null> | null = null;

function readCache(): { at: number; table: RateTable } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as { at: number; table: RateTable }) : null;
  } catch {
    return null;
  }
}

async function loadRates(): Promise<RateTable | null> {
  const cached = readCache();
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.table;
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/exchange-rates`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(String(response.status));
    const table = (await response.json()) as RateTable;
    if (!table?.rates) throw new Error("empty");
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), table }));
    } catch {
      // storage full or blocked: the rate still works for now
    }
    return table;
  } catch {
    // Offline: the last rates we had are better than none.
    return cached?.table ?? null;
  }
}

/** Today's rates (shared by every form; fetched once). Null while loading or when unavailable. */
export function useRates(enabled: boolean): { table: RateTable | null; loading: boolean } {
  const [result, setResult] = useState<{ table: RateTable | null } | null>(null);
  useEffect(() => {
    if (!enabled || result) return;
    let alive = true;
    pending ??= loadRates().finally(() => {
      pending = null;
    });
    void pending.then((table) => {
      if (alive) setResult({ table });
    });
    return () => {
      alive = false;
    };
  }, [enabled, result]);
  return { table: result?.table ?? null, loading: enabled && result === null };
}
