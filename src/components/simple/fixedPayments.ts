"use client";

import { useCallback } from "react";
import { mutate } from "@/components/simple/data";
import { isFinanceTransaction, type FinanceTransaction } from "@/data/finance";
import { isFamilyTask, type FamilyTask } from "@/data/tasks";
import { usePersistentArrayState } from "@/hooks/usePersistentArrayState";
import { storageKeys } from "@/lib/storageKeys";
import { createUuid } from "@/utils/ids";
import { readStorageArray } from "@/utils/storage";

/**
 * תשלומים קבועים — arnona, va'ad bayit, insurance… A bill charged by itself
 * (standing order / card) is recorded as an expense on its day. A bill the
 * family pays by hand becomes a task "לשלם …" a few days before; ticking it
 * off asks the usual "כמה שולם?". Each happens once per due month: deleting
 * the expense or the task does not bring it back.
 */

export type FixedPayment = {
  id: string;
  title: string;
  /** The usual amount (required when it is charged by itself). */
  amount?: number;
  /** Day of the month (1–28). */
  day: number;
  /** Every 1 or 2 months, counted from startMonth. */
  every: 1 | 2;
  startMonth: string;
  /** Charged by itself → recorded as an expense. Otherwise → a reminder task. */
  auto: boolean;
  category: string;
  /** Who gets the reminder. */
  owner: string;
  /** YYYY-MM of the last month handled (recorded or reminded). */
  lastMonth?: string;
};

export const REMIND_DAYS_BEFORE = 3;

export function isFixedPayment(value: unknown): value is FixedPayment {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<FixedPayment>;
  return (
    typeof item.id === "string" &&
    typeof item.title === "string" &&
    typeof item.day === "number" &&
    (item.every === 1 || item.every === 2) &&
    typeof item.startMonth === "string" &&
    typeof item.auto === "boolean" &&
    typeof item.category === "string" &&
    typeof item.owner === "string" &&
    (item.amount === undefined || typeof item.amount === "number") &&
    (item.lastMonth === undefined || typeof item.lastMonth === "string")
  );
}

function monthIndex(month: string): number {
  const [year, number] = month.split("-").map(Number);
  return year * 12 + number - 1;
}

function monthOf(index: number): string {
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Is this payment due in that month (YYYY-MM)? */
export function dueIn(item: FixedPayment, month: string): boolean {
  const diff = monthIndex(month) - monthIndex(item.startMonth);
  return diff >= 0 && diff % item.every === 0;
}

export function dueDate(item: FixedPayment, month: string): string {
  return `${month}-${String(Math.min(28, Math.max(1, item.day))).padStart(2, "0")}`;
}

/** The next due month from this month on (this month counts). */
export function nextDueMonth(item: FixedPayment, today: string): string {
  let index = Math.max(monthIndex(today.slice(0, 7)), monthIndex(item.startMonth));
  while (!dueIn(item, monthOf(index))) index += 1;
  return monthOf(index);
}

/** The id of what this payment created in a month — the same on every phone. */
export function fixedId(item: FixedPayment, month: string): string {
  return `fixed-${item.id}-${month}`;
}

/** Is it time to act on this payment in today's month? Returns that month or null. */
export function actionMonth(item: FixedPayment, today: string): string | null {
  const month = today.slice(0, 7);
  // A reminder for early next month comes at the end of this one.
  const next = monthOf(monthIndex(month) + 1);
  for (const candidate of [month, next]) {
    if (!dueIn(item, candidate) || (item.lastMonth && item.lastMonth >= candidate)) continue;
    const due = dueDate(item, candidate);
    const start = item.auto ? due : shift(due, -REMIND_DAYS_BEFORE);
    if (today >= start && candidate >= month) return candidate;
  }
  return null;
}

function shift(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function paymentTaskTitle(item: FixedPayment): string {
  return `לשלם ${item.title}`;
}

/** Record due standing orders and create due reminders, once each. Returns how many. */
export function handleDueFixed(today: string): number {
  const items = readStorageArray<FixedPayment>(storageKeys.financeFixed, [], isFixedPayment);
  const due = items
    .map((item) => ({ item, month: actionMonth(item, today) }))
    .filter((entry): entry is { item: FixedPayment; month: string } => entry.month !== null)
    .filter(({ item }) => !item.auto || (item.amount ?? 0) > 0);
  if (due.length === 0) return 0;

  const expenses: FinanceTransaction[] = due
    .filter(({ item }) => item.auto)
    .map(({ item, month }) => ({
      id: fixedId(item, month),
      title: item.title,
      category: item.category,
      amount: item.amount as number,
      type: "expense",
      date: dueDate(item, month),
      status: "done",
      source: "manual",
    }));
  const tasks: FamilyTask[] = due
    .filter(({ item }) => !item.auto)
    .map(({ item, month }) => ({
      id: fixedId(item, month),
      title: paymentTaskTitle(item),
      description: "",
      owner: item.owner,
      category: "כספים",
      priority: "medium",
      status: "open",
      dueDate: dueDate(item, month),
      kind: "task",
      createdBy: item.owner,
    }));

  if (expenses.length) {
    mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) => [
      ...expenses.filter((expense) => !current.some((item) => item.id === expense.id)),
      ...current,
    ]);
  }
  if (tasks.length) {
    mutate<FamilyTask>(storageKeys.tasks, isFamilyTask, (current) => [
      ...tasks.filter((task) => !current.some((item) => item.id === task.id)),
      ...current,
    ]);
  }
  const handled = new Map(due.map(({ item, month }) => [item.id, month]));
  mutate<FixedPayment>(storageKeys.financeFixed, isFixedPayment, (current) =>
    current.map((item) => (handled.has(item.id) ? { ...item, lastMonth: handled.get(item.id) } : item))
  );
  return due.length;
}

/** The fixed payment a "לשלם …" task came from, if any. */
export function fixedOfTask(taskId: string, items: FixedPayment[]): FixedPayment | undefined {
  return items.find((item) => taskId.startsWith(`fixed-${item.id}-`));
}

const NO_FIXED: FixedPayment[] = [];

export function useFixedPayments() {
  const [items] = usePersistentArrayState<FixedPayment>(storageKeys.financeFixed, NO_FIXED, isFixedPayment);

  const save = useCallback((item: Omit<FixedPayment, "id"> & { id?: string }) => {
    mutate<FixedPayment>(storageKeys.financeFixed, isFixedPayment, (current) => {
      const id = item.id ?? createUuid();
      const next = { ...item, id };
      return current.some((existing) => existing.id === id)
        ? current.map((existing) => (existing.id === id ? { ...existing, ...next } : existing))
        : [...current, next];
    });
  }, []);

  const remove = useCallback((id: string) => {
    mutate<FixedPayment>(storageKeys.financeFixed, isFixedPayment, (current) => current.filter((item) => item.id !== id));
  }, []);

  return { items, save, remove };
}
