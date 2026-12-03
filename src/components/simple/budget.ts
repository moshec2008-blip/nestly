"use client";

import { useCallback } from "react";
import { mutate } from "@/components/simple/data";
import type { FinanceTransaction } from "@/data/finance";
import { moneyTotals } from "@/components/simple/moneyMath";
import { usePersistentArrayState } from "@/hooks/usePersistentArrayState";
import { storageKeys } from "@/lib/storageKeys";

/** One amount for all of the month's expenses. It applies to every month until changed. */
export type MonthlyBudget = { id: "monthly"; amount: number; updatedAt: string };

export function isMonthlyBudget(value: unknown): value is MonthlyBudget {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<MonthlyBudget>;
  return (
    item.id === "monthly" &&
    typeof item.amount === "number" &&
    Number.isFinite(item.amount) &&
    item.amount > 0 &&
    typeof item.updatedAt === "string"
  );
}

export type BudgetStatus = { spent: number; budget: number; left: number; over: number; share: number };

export function budgetStatus(budget: number, spent: number): BudgetStatus {
  const left = Math.max(0, budget - spent);
  const over = Math.max(0, spent - budget);
  return { spent, budget, left, over, share: budget > 0 ? Math.min(1, spent / budget) : 1 };
}

/** All spending recorded in a month (YYYY-MM), less refunds. */
export function monthExpenses(transactions: FinanceTransaction[], month: string): number {
  return moneyTotals(transactions.filter((item) => item.date.startsWith(month))).expense;
}

/** The month before a YYYY-MM month. */
export function previousMonth(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Days left in the month after today (today itself counts). */
export function daysLeftInMonth(today: string): number {
  const [year, month, day] = today.split("-").map(Number);
  const last = new Date(year, month, 0).getDate();
  return last - day + 1;
}

const NO_BUDGET: MonthlyBudget[] = [];

export function useBudget() {
  const [items] = usePersistentArrayState<MonthlyBudget>(storageKeys.financeBudget, NO_BUDGET, isMonthlyBudget);
  const budget = items[0]?.amount ?? null;

  const setBudget = useCallback((amount: number) => {
    mutate<MonthlyBudget>(storageKeys.financeBudget, isMonthlyBudget, () => [
      { id: "monthly", amount: Math.round(amount), updatedAt: new Date().toISOString() },
    ]);
  }, []);

  const clearBudget = useCallback(() => {
    mutate<MonthlyBudget>(storageKeys.financeBudget, isMonthlyBudget, () => []);
  }, []);

  return { budget, setBudget, clearBudget };
}
