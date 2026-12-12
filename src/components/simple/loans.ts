"use client";

import { useCallback } from "react";
import { mutate } from "@/components/simple/data";
import { todayIso } from "@/components/simple/format";
import { usePersistentArrayState } from "@/hooks/usePersistentArrayState";
import { storageKeys } from "@/lib/storageKeys";
import { createUuid } from "@/utils/ids";
import { formatGregorianDate, formatHebrewDate } from "@/utils/hebrewDate";

/**
 * A ledger of money between the family and other people: what we lent, what
 * came back, what we borrowed and what we repaid. One line per movement, so
 * every balance can be traced back to the lines it came from.
 */
export type LoanKind = "lent" | "got" | "borrowed" | "repaid" | "expected";

export type LoanEntry = {
  id: string;
  kind: LoanKind;
  /** For an expected repayment: who is expected to pay. */
  direction?: "to-us" | "from-us";
  /** For an expected repayment: set once it was paid (the payment is its own line). */
  closed?: boolean;
  person: string;
  /** What the money was for ("" = general). Repayments reduce the topic they name. */
  topic: string;
  amount: number;
  /** YYYY-MM-DD, or "" when the date is not known. */
  date: string;
  method: string;
  /** Someone else who actually handed over the money, if not the person. */
  via?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
};

export const LOAN_KINDS: Array<{ id: LoanKind; label: string; hint: string }> = [
  { id: "lent", label: "הלווינו כסף", hint: "נתנו כסף או שילמנו בשבילו" },
  { id: "got", label: "קיבלנו החזר", hint: "החזיר לנו, גם בקיזוז" },
  { id: "borrowed", label: "לווינו כסף", hint: "קיבלנו ממנו כסף שצריך להחזיר" },
  { id: "repaid", label: "החזרנו חוב", hint: "החזרנו לו, גם בקיזוז" },
  { id: "expected", label: "החזר צפוי", hint: "תזכורת, עוד לא שולם" },
];

export const DEFAULT_METHODS = ["מזומן", "העברה", "ביט", "צ׳ק", "אשראי", "קיזוז", "לא ידוע"];

/** How each kind moves the balance. Positive balance = the person owes us. */
const SIGN: Record<LoanKind, number> = { lent: 1, got: -1, borrowed: -1, repaid: 1, expected: 0 };

const KINDS = new Set<LoanKind>(["lent", "got", "borrowed", "repaid", "expected"]);
const isText = (value: unknown) => typeof value === "string";

export function isLoanEntry(value: unknown): value is LoanEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<LoanEntry>;
  return (
    isText(entry.id) &&
    KINDS.has(entry.kind as LoanKind) &&
    isText(entry.person) &&
    (entry.person as string).trim() !== "" &&
    isText(entry.topic) &&
    typeof entry.amount === "number" &&
    Number.isFinite(entry.amount) &&
    entry.amount > 0 &&
    isText(entry.date) &&
    isText(entry.method) &&
    (entry.kind !== "expected" || entry.direction === "to-us" || entry.direction === "from-us")
  );
}

const round = (value: number) => Math.round(value * 100) / 100;

export function signedAmount(entry: LoanEntry): number {
  return SIGN[entry.kind] * entry.amount;
}

export type PersonBalance = {
  person: string;
  lent: number;
  got: number;
  borrowed: number;
  repaid: number;
  /** Positive: owes us. Negative: we owe. */
  balance: number;
  expectedToUs: number;
  expectedFromUs: number;
  lastDate: string;
  count: number;
};

export function personBalances(entries: LoanEntry[]): PersonBalance[] {
  const map = new Map<string, PersonBalance>();
  for (const entry of entries) {
    const person = entry.person.trim();
    const row =
      map.get(person) ??
      { person, lent: 0, got: 0, borrowed: 0, repaid: 0, balance: 0, expectedToUs: 0, expectedFromUs: 0, lastDate: "", count: 0 };
    row.count += 1;
    if (entry.date > row.lastDate) row.lastDate = entry.date;
    if (entry.kind === "expected") {
      if (!entry.closed) {
        if (entry.direction === "to-us") row.expectedToUs += entry.amount;
        else row.expectedFromUs += entry.amount;
      }
    } else {
      row[entry.kind] += entry.amount;
      row.balance += signedAmount(entry);
    }
    map.set(person, row);
  }
  return [...map.values()]
    .map((row) => ({
      ...row,
      lent: round(row.lent),
      got: round(row.got),
      borrowed: round(row.borrowed),
      repaid: round(row.repaid),
      balance: round(row.balance),
      expectedToUs: round(row.expectedToUs),
      expectedFromUs: round(row.expectedFromUs),
    }))
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance) || a.person.localeCompare(b.person, "he"));
}

export type LoanTotals = { owedToUs: number; weOwe: number; expectedToUs: number; expectedFromUs: number; open: number };

export function loanTotals(entries: LoanEntry[]): LoanTotals {
  const totals: LoanTotals = { owedToUs: 0, weOwe: 0, expectedToUs: 0, expectedFromUs: 0, open: 0 };
  for (const row of personBalances(entries)) {
    if (row.balance > 0) totals.owedToUs += row.balance;
    if (row.balance < 0) totals.weOwe -= row.balance;
    if (row.balance !== 0) totals.open += 1;
    totals.expectedToUs += row.expectedToUs;
    totals.expectedFromUs += row.expectedFromUs;
  }
  return {
    owedToUs: round(totals.owedToUs),
    weOwe: round(totals.weOwe),
    expectedToUs: round(totals.expectedToUs),
    expectedFromUs: round(totals.expectedFromUs),
    open: totals.open,
  };
}

export type TopicBalance = { topic: string; out: number; back: number; balance: number };

/** Per person: what is still open on each thing the money was for. */
export function topicBalances(entries: LoanEntry[], person: string): TopicBalance[] {
  const map = new Map<string, TopicBalance>();
  for (const entry of entries) {
    if (entry.person.trim() !== person || entry.kind === "expected") continue;
    const row = map.get(entry.topic) ?? { topic: entry.topic, out: 0, back: 0, balance: 0 };
    if (entry.kind === "lent" || entry.kind === "borrowed") row.out += entry.amount;
    else row.back += entry.amount;
    row.balance += signedAmount(entry);
    map.set(entry.topic, row);
  }
  return [...map.values()].map((row) => ({ ...row, out: round(row.out), back: round(row.back), balance: round(row.balance) }));
}

/** Everyone the family already has a line with, most used first. */
export function knownPeople(entries: LoanEntry[]): string[] {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.person.trim(), (counts.get(entry.person.trim()) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

export function knownTopics(entries: LoanEntry[], person: string): string[] {
  const topics = new Set<string>();
  for (const entry of entries) if (entry.person.trim() === person && entry.topic.trim()) topics.add(entry.topic.trim());
  return [...topics];
}

export function knownMethods(entries: LoanEntry[]): string[] {
  const methods = new Set(DEFAULT_METHODS);
  for (const entry of entries) if (entry.method.trim()) methods.add(entry.method.trim());
  return [...methods];
}

/** A plain sentence for a line, as a person would say it. */
export function describeEntry(entry: Pick<LoanEntry, "kind" | "direction" | "person" | "amount">, money: (n: number) => string): string {
  const amount = money(entry.amount);
  switch (entry.kind) {
    case "lent":
      return `הלווינו ל${entry.person} ${amount}`;
    case "got":
      return `${entry.person} החזיר לנו ${amount}`;
    case "borrowed":
      return `לווינו מ${entry.person} ${amount}`;
    case "repaid":
      return `החזרנו ל${entry.person} ${amount}`;
    case "expected":
      return entry.direction === "to-us"
        ? `${entry.person} אמור להחזיר לנו ${amount}`
        : `אנחנו אמורים להחזיר ל${entry.person} ${amount}`;
  }
}

export function balanceSentence(person: string, balance: number, money: (n: number) => string): string {
  if (balance > 0) return `${person} חייב לנו ${money(balance)}`;
  if (balance < 0) return `אנחנו חייבים ל${person} ${money(-balance)}`;
  return `אין חוב פתוח עם ${person}`;
}

/** A line's date in full, both calendars: 18.01.2026 · כ"ט בטבת תשפ"ו. "" when unknown. */
export function formatLoanDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  // Noon, so no time zone moves the day.
  const day = new Date(`${iso}T12:00:00`);
  const gregorian = formatGregorianDate(day);
  const hebrew = formatHebrewDate(day);
  return hebrew ? `${gregorian} · ${hebrew}` : gregorian;
}

/** Shekels with agorot only when there are any (1,250.50 ₪, 250 ₪). */
export function formatShekels(value: number): string {
  const rounded = round(value);
  const whole = Number.isInteger(rounded);
  return `${rounded.toLocaleString("he-IL", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })} ₪`;
}

const NO_ENTRIES: LoanEntry[] = [];

export function useLoans() {
  const [entries] = usePersistentArrayState<LoanEntry>(storageKeys.loans, NO_ENTRIES, isLoanEntry);

  const save = useCallback((entry: LoanEntry) => {
    const now = new Date().toISOString();
    return mutate<LoanEntry>(storageKeys.loans, isLoanEntry, (current) => {
      const stamped: LoanEntry = { ...entry, person: entry.person.trim(), topic: entry.topic.trim(), updatedAt: now };
      return current.some((existing) => existing.id === entry.id)
        ? current.map((existing) => (existing.id === entry.id ? stamped : existing))
        : [{ ...stamped, createdAt: now }, ...current];
    });
  }, []);

  const remove = useCallback((id: string) => {
    return mutate<LoanEntry>(storageKeys.loans, isLoanEntry, (current) => current.filter((entry) => entry.id !== id));
  }, []);

  /** An expected repayment that came in: record the payment and close the reminder, together. */
  const markPaid = useCallback((expected: LoanEntry, date: string, method: string) => {
    const now = new Date().toISOString();
    return mutate<LoanEntry>(storageKeys.loans, isLoanEntry, (current) => [
      {
        id: createUuid(),
        kind: expected.direction === "from-us" ? "repaid" : "got",
        person: expected.person,
        topic: expected.topic,
        amount: expected.amount,
        date: date || todayIso(),
        method,
        note: expected.note,
        createdAt: now,
        updatedAt: now,
      },
      ...current.map((entry) => (entry.id === expected.id ? { ...entry, closed: true, updatedAt: now } : entry)),
    ]);
  }, []);

  return { entries, save, remove, markPaid };
}

export function newLoanId() {
  return createUuid();
}
