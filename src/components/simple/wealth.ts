"use client";

import { useCallback, useEffect, useState } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { mutate } from "@/components/simple/data";
import { todayIso } from "@/components/simple/format";
import { isFinanceTransaction, type FinanceTransaction } from "@/data/finance";
import { isFamilyTask, type FamilyTask } from "@/data/tasks";
import { usePersistentArrayState } from "@/hooks/usePersistentArrayState";
import { getSupabase } from "@/lib/supabase/client";
import { storageKeys } from "@/lib/storageKeys";
import { createUuid } from "@/utils/ids";
import { readStorageArray } from "@/utils/storage";

/** What the family has: a number updated by hand from time to time. */
export type Asset = {
  id: string;
  kind: "asset";
  title: string;
  assetType: "bank" | "savings" | "investment" | "property" | "other";
  amount: number;
  updatedAt: string;
};

/** A loan or mortgage: what is left, and the monthly repayment. */
export type Loan = {
  id: string;
  kind: "loan";
  title: string;
  /** What is still owed, as last updated. */
  amount: number;
  originalAmount?: number;
  monthlyPayment?: number;
  /** Day of the month the repayment is charged (1–28). */
  paymentDay?: number;
  /** YYYY-MM of the last repayment. */
  endMonth?: string;
  /** Record the repayment as an expense every month. */
  autoExpense?: boolean;
  /** Extra repayments recorded by hand; each one lowered `amount`. */
  payments?: DebtPayment[];
  updatedAt: string;
};

export type DebtPayment = { date: string; amount: number };

/** Money between the family and a private person. */
export type Debt = {
  id: string;
  kind: "debt";
  direction: "owed-to-us" | "we-owe";
  person: string;
  amount: number;
  since: string;
  note?: string;
  payments: DebtPayment[];
  /**
   * The same person may also appear in the loans ledger. Until the family says
   * whether this is the same debt, it is not counted in the totals:
   * "separate" = another debt, count it; "same" = already in the ledger, leave it out.
   */
  dup?: "separate" | "same";
  updatedAt: string;
};

export type WealthItem = Asset | Loan | Debt;

export const ASSET_TYPES: Array<{ id: Asset["assetType"]; label: string; icon: string }> = [
  { id: "bank", label: "עו״ש", icon: "🏦" },
  { id: "savings", label: "חיסכון", icon: "🐷" },
  { id: "investment", label: "השקעות", icon: "📈" },
  { id: "property", label: "דירה או נכס", icon: "🏡" },
  { id: "other", label: "אחר", icon: "💼" },
];

const positive = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const text = (value: unknown) => typeof value === "string";

export function isWealthItem(value: unknown): value is WealthItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<WealthItem> & Record<string, unknown>;
  if (!text(item.id) || !positive(item.amount) || !text(item.updatedAt)) return false;
  if (item.kind === "asset") return text(item.title) && ["bank", "savings", "investment", "property", "other"].includes(item.assetType as string);
  if (item.kind === "loan") return text(item.title);
  if (item.kind === "debt") {
    return (
      (item.direction === "owed-to-us" || item.direction === "we-owe") &&
      text(item.person) &&
      text(item.since) &&
      Array.isArray(item.payments)
    );
  }
  return false;
}

/** What is still open on a private debt. */
export function debtLeft(debt: Debt): number {
  const paid = debt.payments.reduce((sum, payment) => sum + payment.amount, 0);
  return Math.max(0, Math.round((debt.amount - paid) * 100) / 100);
}

export type WealthSummary = {
  assets: number;
  loans: number;
  owedToUs: number;
  weOwe: number;
  net: number;
  monthlyRepayments: number;
};

export function summarize(items: WealthItem[], today = todayIso()): WealthSummary {
  let assets = 0;
  let loans = 0;
  let owedToUs = 0;
  let weOwe = 0;
  let monthlyRepayments = 0;
  for (const item of items) {
    if (item.kind === "asset") assets += item.amount;
    if (item.kind === "loan") {
      loans += item.amount;
      if (item.monthlyPayment && (!item.endMonth || item.endMonth >= today.slice(0, 7))) {
        monthlyRepayments += item.monthlyPayment;
      }
    }
    if (item.kind === "debt") {
      const left = debtLeft(item);
      if (item.direction === "owed-to-us") owedToUs += left;
      else weOwe += left;
    }
  }
  return { assets, loans, owedToUs, weOwe, net: assets + owedToUs - loans - weOwe, monthlyRepayments };
}

/** Months since a number was last updated (for the gentle "time to update" nudge). */
export function isStale(updatedAt: string, today = todayIso()): boolean {
  return Date.parse(today) - Date.parse(updatedAt.slice(0, 10)) > 31 * 86_400_000;
}

/**
 * The repayments that should already be recorded as expenses: from the month
 * the loan was added (or turned on), until its last month. One id per loan and
 * month, so two phones never record the same repayment twice.
 */
export function dueRepayments(
  loans: Loan[],
  existingIds: Set<string>,
  today = todayIso()
): FinanceTransaction[] {
  const month = today.slice(0, 7);
  const day = Number(today.slice(8, 10));
  const due: FinanceTransaction[] = [];
  for (const loan of loans) {
    if (!loan.autoExpense || !loan.monthlyPayment || loan.monthlyPayment <= 0) continue;
    if (loan.endMonth && month > loan.endMonth) continue;
    const paymentDay = Math.min(28, Math.max(1, loan.paymentDay ?? 1));
    if (day < paymentDay) continue;
    const id = `loan-${loan.id}-${month}`;
    if (existingIds.has(id)) continue;
    due.push({
      id,
      title: `החזר ${loan.title}`,
      category: "הלוואות",
      amount: loan.monthlyPayment,
      type: "expense",
      date: `${month}-${String(paymentDay).padStart(2, "0")}`,
      status: "done",
      source: "manual",
    });
  }
  return due;
}

const NO_WEALTH: WealthItem[] = [];

export type WealthSaveResult = "saved" | "conflict" | "failed";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Saves a new or edited item. With `opened` (the item as the form first showed it), only the
 * fields the user changed are written, on top of what is stored now — so a repayment recorded
 * meanwhile (new `payments`, lower `amount`) and `dup` are never put back to an older copy.
 * A field the user changed that also changed meanwhile is a conflict: nothing is written.
 */
export function saveWealthItem(item: WealthItem, opened?: WealthItem | null): WealthSaveResult {
  let result: WealthSaveResult = "saved";
  const ok = mutate<WealthItem>(storageKeys.wealth, isWealthItem, (current) => {
    const existing = current.find((entry) => entry.id === item.id);
    const now = new Date().toISOString();
    if (!existing) {
      // The form was opened on an existing record that is gone now (deleted on another device):
      // it is not quietly created again. A new record is created only from a form opened on nothing.
      if (opened && opened.id === item.id) {
        result = "conflict";
        return current;
      }
      return [{ ...item, updatedAt: now } as WealthItem, ...current];
    }
    if (opened === null) {
      // A form opened on nothing ("new") whose id is already taken must not overwrite what is stored.
      result = "conflict";
      return current;
    }
    if (existing.kind !== item.kind) {
      result = "conflict";
      return current;
    }
    const base = (opened && opened.id === item.id ? opened : existing) as Record<string, unknown>;
    const stored = existing as Record<string, unknown>;
    const edited = item as Record<string, unknown>;
    // Without the opened copy, a field the caller did not send is kept as stored.
    const keys = opened && opened.id === item.id ? Object.keys({ ...base, ...edited }) : Object.keys(edited);
    const changed = keys.filter(
      (key) => key !== "updatedAt" && key !== "id" && key !== "kind" && !same(edited[key], base[key])
    );
    if (changed.some((key) => !same(stored[key], base[key]))) {
      result = "conflict";
      return current;
    }
    const merged = { ...existing } as Record<string, unknown>;
    for (const key of changed) {
      if (edited[key] === undefined) delete merged[key];
      else merged[key] = edited[key];
    }
    merged.updatedAt = now;
    return current.map((entry) => (entry.id === item.id ? (merged as WealthItem) : entry));
  });
  return ok ? result : "failed";
}

export function useWealth() {
  const [items] = usePersistentArrayState<WealthItem>(storageKeys.wealth, NO_WEALTH, isWealthItem);

  const save = useCallback((item: WealthItem, opened?: WealthItem | null) => saveWealthItem(item, opened), []);

  const remove = useCallback((id: string) => {
    mutate<WealthItem>(storageKeys.wealth, isWealthItem, (current) => current.filter((item) => item.id !== id));
  }, []);

  const addPayment = useCallback((id: string, payment: DebtPayment) => {
    mutate<WealthItem>(storageKeys.wealth, isWealthItem, (current) =>
      current.map((item) =>
        item.id === id && item.kind === "debt"
          ? { ...item, payments: [...item.payments, payment], updatedAt: new Date().toISOString() }
          : item
      )
    );
  }, []);

  /** A repayment on a loan: lowers what is left and keeps the line for the history. */
  const addLoanPayment = useCallback((id: string, payment: DebtPayment) => {
    mutate<WealthItem>(storageKeys.wealth, isWealthItem, (current) =>
      current.map((item) =>
        item.id === id && item.kind === "loan"
          ? {
              ...item,
              amount: Math.max(0, Math.round((item.amount - payment.amount) * 100) / 100),
              payments: [...(item.payments ?? []), payment],
              updatedAt: new Date().toISOString(),
            }
          : item
      )
    );
  }, []);

  return { items, save, remove, addPayment, addLoanPayment };
}

/** Record this month's loan repayments as expenses (runs quietly when the area is open). */
export function recordDueRepayments(items: WealthItem[]) {
  const loans = items.filter((item): item is Loan => item.kind === "loan");
  if (!loans.some((loan) => loan.autoExpense)) return 0;
  const existing = readStorageArray<FinanceTransaction>(storageKeys.finance, [], isFinanceTransaction);
  const due = dueRepayments(loans, new Set(existing.map((item) => item.id)));
  if (due.length) {
    mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) => [...due, ...current]);
  }
  return due.length;
}

/** A reminder about a private debt, as a task (so it reaches the phone too). */
export function addDebtReminder(debt: Debt, dueDate: string, me: string) {
  const title =
    debt.direction === "owed-to-us" ? `להזכיר ל${debt.person} על הכסף שהוא חייב` : `להחזיר ל${debt.person}`;
  mutate<FamilyTask>(storageKeys.tasks, isFamilyTask, (current) => [
    {
      id: createUuid(),
      title,
      description: "",
      owner: me,
      category: "בית",
      priority: "medium",
      status: "open",
      dueDate,
      kind: "task",
      createdBy: me,
    } as FamilyTask,
    ...current,
  ]);
}

export type Access = "edit" | "view" | "none";

/** What this person may do in an area. The owner may do everything. */
export function useModuleAccess(moduleId: string, defaultAccess: Access): Access | null {
  const { membership, session } = useFamily();
  const [access, setAccess] = useState<Access | null>(null);
  const familyId = membership?.familyId;
  const isOwner = membership?.role === "owner";
  const userId = session?.user.id;

  useEffect(() => {
    if (!familyId) return;
    if (isOwner || process.env.NEXT_PUBLIC_NESTLY_PREVIEW === "1") {
      const timer = window.setTimeout(() => setAccess("edit"), 0);
      return () => window.clearTimeout(timer);
    }
    let active = true;
    void getSupabase()
      .from("family_members")
      .select("permissions")
      .eq("family_id", familyId)
      .eq("user_id", userId ?? "")
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        const value = (data?.permissions as Record<string, Access> | undefined)?.[moduleId];
        setAccess(value === "edit" || value === "view" || value === "none" ? value : defaultAccess);
      });
    return () => {
      active = false;
    };
  }, [defaultAccess, familyId, isOwner, moduleId, userId]);

  return access;
}

export function newId() {
  return createUuid();
}
