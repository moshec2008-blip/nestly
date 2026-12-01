"use client";

import { useCallback } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { isFinanceTransaction, type FinanceTransaction } from "@/data/finance";
import { isFamilyTask, type FamilyTask } from "@/data/tasks";
import { usePersistentArrayState } from "@/hooks/usePersistentArrayState";
import { storageKeys } from "@/lib/storageKeys";
import { isShoppingItem, type ShoppingItem } from "@/types/shopping";
import { createUuid } from "@/utils/ids";
import { todayIso } from "@/components/simple/format";

// Stable empty defaults: the family scope starts empty, never with demo data.
const NO_SHOPPING: ShoppingItem[] = [];
const NO_MONEY: FinanceTransaction[] = [];
const NO_TASKS: FamilyTask[] = [];

export function useMyName() {
  const { session } = useFamily();
  const metadata = session?.user.user_metadata ?? {};
  return (
    (metadata.full_name as string | undefined)?.split(" ")[0] ||
    session?.user.email?.split("@")[0] ||
    ""
  );
}

export function useShopping() {
  const [items, setItems] = usePersistentArrayState<ShoppingItem>(
    storageKeys.shopping,
    NO_SHOPPING,
    isShoppingItem
  );
  const me = useMyName();

  const add = useCallback(
    (title: string) => {
      const clean = title.trim();
      if (!clean) return;
      setItems((current) => {
        // Re-adding something already on the list just brings it back.
        const existing = current.find(
          (item) => item.title.trim() === clean
        );
        if (existing) {
          return current.map((item) =>
            item.id === existing.id ? { ...item, purchased: false, purchasedAt: undefined } : item
          );
        }
        return [
          {
            id: createUuid(),
            listName: "סופר",
            title: clean,
            quantity: "",
            department: "",
            estimatedPrice: 0,
            buyer: me,
            notes: "",
            purchased: false,
          },
          ...current,
        ];
      });
    },
    [me, setItems]
  );

  const toggle = useCallback(
    (id: string) =>
      setItems((current) =>
        current.map((item) =>
          item.id === id
            ? {
                ...item,
                purchased: !item.purchased,
                purchasedAt: item.purchased ? undefined : new Date().toISOString(),
              }
            : item
        )
      ),
    [setItems]
  );

  const remove = useCallback(
    (id: string) => setItems((current) => current.filter((item) => item.id !== id)),
    [setItems]
  );

  const clearBought = useCallback(
    () => setItems((current) => current.filter((item) => !item.purchased)),
    [setItems]
  );

  return { items, add, toggle, remove, clearBought };
}

export type MoneyInput = {
  type: "income" | "expense";
  amount: number;
  title: string;
  category: string;
  date: string;
};

export function useMoney() {
  const [transactions, setTransactions] = usePersistentArrayState<FinanceTransaction>(
    storageKeys.finance,
    NO_MONEY,
    isFinanceTransaction
  );

  const add = useCallback(
    (input: MoneyInput) => {
      if (!(input.amount > 0)) return;
      setTransactions((current) => [
        {
          id: createUuid(),
          title: input.title.trim() || input.category,
          category: input.category,
          amount: input.amount,
          type: input.type,
          date: input.date || todayIso(),
          status: "done",
          source: "manual",
        },
        ...current,
      ]);
    },
    [setTransactions]
  );

  const remove = useCallback(
    (id: string) => setTransactions((current) => current.filter((item) => item.id !== id)),
    [setTransactions]
  );

  return { transactions, add, remove };
}

export type TaskInput = {
  kind: "task" | "appointment";
  title: string;
  dueDate: string;
  time: string;
  place: string;
  owner: string;
};

export function useTasks() {
  const [tasks, setTasks] = usePersistentArrayState<FamilyTask>(
    storageKeys.tasks,
    NO_TASKS,
    isFamilyTask
  );
  const me = useMyName();

  const add = useCallback(
    (input: TaskInput) => {
      const clean = input.title.trim();
      if (!clean) return;
      setTasks((current) => [
        {
          id: createUuid(),
          title: clean,
          description: "",
          owner: input.owner,
          category: input.kind === "appointment" ? "תור" : "בית",
          priority: "medium",
          status: "open",
          dueDate: input.dueDate,
          kind: input.kind,
          time: input.time || undefined,
          place: input.place.trim() || undefined,
          createdBy: me,
        },
        ...current,
      ]);
    },
    [me, setTasks]
  );

  const toggle = useCallback(
    (id: string) =>
      setTasks((current) =>
        current.map((task) =>
          task.id === id
            ? {
                ...task,
                status: task.status === "done" ? "open" : "done",
                completedAt: task.status === "done" ? undefined : new Date().toISOString(),
              }
            : task
        )
      ),
    [setTasks]
  );

  const remove = useCallback(
    (id: string) => setTasks((current) => current.filter((task) => task.id !== id)),
    [setTasks]
  );

  return { tasks, add, toggle, remove };
}

export const EXPENSE_CATEGORIES = [
  "סופר",
  "חשבונות",
  "דירה",
  "רכב",
  "בריאות",
  "ילדים",
  "ביגוד",
  "מתנות",
  "אחר",
] as const;

export const INCOME_CATEGORIES = ["משכורת", "קצבה", "החזר", "מתנה", "אחר"] as const;
