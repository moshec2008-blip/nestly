"use client";

import { useCallback } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { mutate } from "@/components/simple/data";
import { isCategoryRefund } from "@/components/simple/moneyMath";
import { usePersistentArrayState } from "@/hooks/usePersistentArrayState";
import { storageKeys } from "@/lib/storageKeys";
import { createUuid } from "@/utils/ids";

/**
 * "להפריש החודש": money the family puts aside — maaser from income, and
 * savings toward holidays and simchas on the Hebrew calendar. Setting money
 * aside is not an expense; giving (category "צדקה") is.
 */

export const GIVING_CATEGORY = "צדקה";

export type HebrewDay = { month: string; day: number };

export const HOLIDAYS: Array<{ name: string; date: HebrewDay }> = [
  { name: "ראש השנה", date: { month: "Tishri", day: 1 } },
  { name: "סוכות", date: { month: "Tishri", day: 15 } },
  { name: "חנוכה", date: { month: "Kislev", day: 25 } },
  { name: "פורים", date: { month: "Adar", day: 14 } },
  { name: "פסח", date: { month: "Nisan", day: 15 } },
  { name: "שבועות", date: { month: "Sivan", day: 6 } },
];

export type Maaser = {
  id: "maaser";
  kind: "maaser";
  /** Percent the family chose. */
  percent: number;
  /** First month counted (YYYY-MM). */
  startMonth: string;
  /** Income categories left out by the family (e.g. refunds). */
  excluded?: string[];
};

/** A line in an event's budget: what it should cost and what was already paid. */
export type EventLine = { id: string; name: string; planned: number; paid: number };

/** Suggested lines for a simcha; the family picks, edits, or writes its own. */
export const LINE_SUGGESTIONS = ["אולם", "קייטרינג", "מוזיקה", "צילום", "ביגוד", "הזמנות", "לינה ונסיעות"];

export function linesTotals(lines: EventLine[]) {
  const planned = lines.reduce((sum, line) => sum + line.planned, 0);
  const paid = lines.reduce((sum, line) => sum + line.paid, 0);
  return { planned, paid, left: Math.max(0, planned - paid), over: Math.max(0, paid - planned) };
}

export type SavingGoal = {
  id: string;
  kind: "event";
  name: string;
  /** A holiday: the same Hebrew date every year. */
  hebrew?: HebrewDay;
  /** A simcha: one Gregorian date (YYYY-MM-DD). */
  date?: string;
  target?: number;
  /** Budget lines (hall, catering...). When present, `target` is their planned total. */
  lines?: EventLine[];
  /** Payments entered on the lines are also recorded as ordinary expenses. */
  flow?: boolean;
  saved: number;
  /** The occurrence `saved` belongs to (YYYY-MM-DD); a later one starts from 0. */
  cycle: string;
  /** YYYY-MM of the last "הפרשנו החודש". */
  lastMonth?: string;
};

export type SetAsideItem = Maaser | SavingGoal;

export function isSetAsideItem(value: unknown): value is SetAsideItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Maaser> & Partial<SavingGoal>;
  if (item.kind === "maaser") {
    return item.id === "maaser" && typeof item.percent === "number" && item.percent > 0 && typeof item.startMonth === "string";
  }
  return (
    item.kind === "event" &&
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.saved === "number" &&
    typeof item.cycle === "string" &&
    (item.flow === undefined || typeof item.flow === "boolean") &&
    (item.lines === undefined ||
      (Array.isArray(item.lines) &&
        item.lines.every(
          (line) =>
            line &&
            typeof line.id === "string" &&
            typeof line.name === "string" &&
            typeof line.planned === "number" &&
            typeof line.paid === "number"
        ))) &&
    (item.date === undefined || typeof item.date === "string") &&
    (item.hebrew === undefined || (typeof item.hebrew.month === "string" && typeof item.hebrew.day === "number"))
  );
}

// ---------- Hebrew calendar (Intl, no library) ----------

const hebrewFormatter = new Intl.DateTimeFormat("en-u-ca-hebrew", { month: "long", day: "numeric" });

function hebrewOf(iso: string): HebrewDay {
  const parts = hebrewFormatter.formatToParts(new Date(`${iso}T12:00:00`));
  return {
    month: parts.find((part) => part.type === "month")?.value ?? "",
    day: Number(parts.find((part) => part.type === "day")?.value ?? 0),
  };
}

function shiftIso(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Adar holidays fall in Adar II in a leap year. */
function sameDay(found: HebrewDay, wanted: HebrewDay): boolean {
  if (found.day !== wanted.day) return false;
  if (wanted.month === "Adar") return found.month === "Adar" || found.month === "Adar II";
  return found.month === wanted.month;
}

/** The next time this Hebrew date comes (today counts). */
export function nextHebrewDate(wanted: HebrewDay, from: string): string {
  for (let offset = 0; offset < 400; offset += 1) {
    const iso = shiftIso(from, offset);
    if (sameDay(hebrewOf(iso), wanted)) return iso;
  }
  return from;
}

/** The last time this Hebrew date came, strictly before `before`. */
export function previousHebrewDate(wanted: HebrewDay, before: string): string | null {
  for (let offset = 1; offset < 400; offset += 1) {
    const iso = shiftIso(before, -offset);
    if (sameDay(hebrewOf(iso), wanted)) return iso;
  }
  return null;
}

/** The date a goal is saving for now: the next holiday, or the simcha's date. */
export function goalDate(goal: SavingGoal, today: string): string {
  return goal.hebrew ? nextHebrewDate(goal.hebrew, today) : (goal.date ?? today);
}

/** Months left to save, counting a part month as one (at least 1). */
export function monthsUntil(date: string, today: string): number {
  const days = (Date.parse(`${date}T12:00:00`) - Date.parse(`${today}T12:00:00`)) / 86_400_000;
  return Math.max(1, Math.ceil(days / 30.44));
}

export type GoalStatus = {
  date: string;
  /** Saved toward this occurrence (resets after the previous one passed). */
  saved: number;
  months: number;
  /** Suggested amount for this month; 0 when there is no target or it is met. */
  monthly: number;
  passed: boolean;
  doneThisMonth: boolean;
};

export function goalStatus(goal: SavingGoal, today: string): GoalStatus {
  const date = goalDate(goal, today);
  const passed = !goal.hebrew && date < today;
  const saved = goal.cycle === date ? goal.saved : 0;
  const months = monthsUntil(date, today);
  const left = Math.max(0, (goal.target ?? 0) - saved);
  return {
    date,
    saved,
    months,
    monthly: passed || !goal.target ? 0 : Math.ceil(left / months / 10) * 10,
    passed,
    doneThisMonth: goal.cycle === date && goal.lastMonth === today.slice(0, 7),
  };
}

/**
 * How much more than usual went out around last year's holiday: the 45 days
 * before it (and the week of it) compared with the family's ordinary daily
 * spending before that. Null when there is not enough history to say.
 */
export function lastYearExtra(hebrew: HebrewDay, transactions: FinanceTransaction[], today: string): number | null {
  const last = previousHebrewDate(hebrew, shiftIso(today, -30));
  if (!last) return null;
  const from = shiftIso(last, -45);
  const to = shiftIso(last, 7);
  const baseFrom = shiftIso(from, -120);
  const expenses = transactions.filter((item) => item.type === "expense");
  const earliest = expenses.reduce((min, item) => (item.date < min ? item.date : min), "9999-12-31");
  if (earliest > baseFrom) return null;
  const sum = (start: string, end: string) =>
    expenses.filter((item) => item.date >= start && item.date < end).reduce((total, item) => total + item.amount, 0);
  const windowDays = 52;
  const usual = (sum(baseFrom, from) / 120) * windowDays;
  const extra = sum(from, to) - usual;
  return extra > 0 ? Math.round(extra / 10) * 10 : null;
}

// ---------- Maaser ----------

export type MaaserStatus = { income: number; due: number; given: number; left: number; ahead: number };

export function maaserStatus(maaser: Maaser, transactions: FinanceTransaction[]): MaaserStatus {
  const since = (item: FinanceTransaction) => item.date.slice(0, 7) >= maaser.startMonth;
  const excluded = new Set(maaser.excluded ?? []);
  const income = transactions
    .filter((item) => item.type === "income" && !isCategoryRefund(item) && since(item) && !excluded.has(item.category))
    .reduce((sum, item) => sum + item.amount, 0);
  const given = transactions
    .filter((item) => item.type === "expense" && item.category === GIVING_CATEGORY && since(item))
    .reduce((sum, item) => sum + item.amount, 0);
  const due = Math.round((income * maaser.percent) / 100);
  return { income, due, given, left: Math.max(0, due - given), ahead: Math.max(0, given - due) };
}

// ---------- Storage ----------

const NO_ITEMS: SetAsideItem[] = [];

export function useSetAside() {
  const [items] = usePersistentArrayState<SetAsideItem>(storageKeys.financeSetAside, NO_ITEMS, isSetAsideItem);
  const maaser = items.find((item): item is Maaser => item.kind === "maaser") ?? null;
  const goals = items.filter((item): item is SavingGoal => item.kind === "event");

  const saveMaaser = useCallback((next: Omit<Maaser, "id" | "kind"> | null) => {
    mutate<SetAsideItem>(storageKeys.financeSetAside, isSetAsideItem, (current) => [
      ...(next ? [{ id: "maaser" as const, kind: "maaser" as const, ...next }] : []),
      ...current.filter((item) => item.kind !== "maaser"),
    ]);
  }, []);

  const saveGoal = useCallback((goal: Omit<SavingGoal, "id" | "kind"> & { id?: string }) => {
    mutate<SetAsideItem>(storageKeys.financeSetAside, isSetAsideItem, (current) => {
      const id = goal.id ?? createUuid();
      const next: SavingGoal = { ...goal, id, kind: "event" };
      return current.some((item) => item.id === id)
        ? current.map((item) => (item.id === id ? next : item))
        : [...current, next];
    });
  }, []);

  /** "הפרשנו החודש": add this month's amount to the goal. */
  const putAside = useCallback((goal: SavingGoal, amount: number, today: string) => {
    const status = goalStatus(goal, today);
    mutate<SetAsideItem>(storageKeys.financeSetAside, isSetAsideItem, (current) =>
      current.map((item) =>
        item.id === goal.id && item.kind === "event"
          ? { ...item, saved: status.saved + amount, cycle: status.date, lastMonth: today.slice(0, 7) }
          : item
      )
    );
  }, []);

  const removeGoal = useCallback((id: string) => {
    mutate<SetAsideItem>(storageKeys.financeSetAside, isSetAsideItem, (current) => current.filter((item) => item.id !== id));
  }, []);

  return { maaser, goals, saveMaaser, saveGoal, putAside, removeGoal };
}
