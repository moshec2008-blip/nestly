"use client";

import { useCallback } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { isFinanceTransaction, type FinanceTransaction } from "@/data/finance";
import { isFamilyTask, type FamilyTask } from "@/data/tasks";
import { usePersistentArrayState } from "@/hooks/usePersistentArrayState";
import { storageKeys } from "@/lib/storageKeys";
import { isShoppingItem, type ShoppingItem } from "@/types/shopping";
import { createUuid } from "@/utils/ids";
import { readStorageArray, writeStorage, type StorageValidator } from "@/utils/storage";
import { todayIso } from "@/components/simple/format";
import { guessDepartment, normalizeDepartment } from "@/components/simple/departments";
import { splitInstallments } from "@/components/simple/installments";

/**
 * Read-modify-write straight to storage. Forms live in sheets that close
 * (unmount) right after saving, so relying on component state would drop the
 * change. Writing here notifies every screen, which then reloads.
 */
/** Returns false when the device could not keep the change (no scope, storage full). */
export function mutate<T>(key: string, validator: StorageValidator<T>, change: (current: T[]) => T[]): boolean {
  return writeStorage(key, change(readStorageArray<T>(key, [], validator)));
}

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

export type ShoppingRegular = {
  id: string;
  title: string;
  /** How many times it was bought (marked as bought). */
  timesBought: number;
  /** Usual quantity, learned from the last purchase. */
  usualQuantity: number;
  lastBoughtAt?: string;
  department?: string;
  usualUnit?: Unit;
  /** Latest known price per unit (or per kg), newest last. */
  prices?: Array<{ price: number; date: string; store?: string }>;
};

export type PriceTrend = { price: number; change: number | null };

/** Latest price and its change (%) against the previous purchase. */
export function priceTrend(regular: Pick<ShoppingRegular, "prices"> | undefined): PriceTrend | null {
  const prices = regular?.prices ?? [];
  const last = prices[prices.length - 1];
  if (!last) return null;
  const previous = prices[prices.length - 2];
  if (!previous || previous.price <= 0) return { price: last.price, change: null };
  return { price: last.price, change: Math.round(((last.price - previous.price) / previous.price) * 1000) / 10 };
}

/** "unit" = count (5 cucumbers), "kg" = weight (1.5 kg cucumbers). */
export type Unit = "unit" | "kg";

export function unitOf(item: { unit?: string }): Unit {
  return item.unit === "kg" ? "kg" : "unit";
}

export function formatQuantity(quantity: number, unit: Unit): string {
  if (unit === "kg") {
    return `${quantity.toLocaleString("he-IL", { maximumFractionDigits: 2 })} ק״ג`;
  }
  return String(quantity);
}

function isShoppingRegular(value: unknown): value is ShoppingRegular {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<ShoppingRegular>;
  return typeof item.id === "string" && typeof item.title === "string" && typeof item.timesBought === "number";
}

const NO_REGULARS: ShoppingRegular[] = [];

export function quantityOf(item: { quantity?: string; unit?: string }): number {
  const value = Number.parseFloat(item.quantity ?? "");
  if (Number.isFinite(value) && value > 0) return value;
  return item.unit === "kg" ? 1 : 1;
}

export function rememberPurchase(
  title: string,
  quantity: number,
  department?: string,
  unit?: Unit,
  price?: { lineTotal: number; date?: string; store?: string }
) {
  const clean = title.trim();
  if (!clean) return;
  const unitPrice =
    price && price.lineTotal > 0 && quantity > 0 ? Math.round((price.lineTotal / quantity) * 100) / 100 : null;
  const addPrice = (list: ShoppingRegular["prices"]) =>
    unitPrice === null
      ? list
      : [...(list ?? []), { price: unitPrice, date: price?.date || todayIso(), store: price?.store }].slice(-8);
  mutate<ShoppingRegular>(storageKeys.shoppingRegulars, isShoppingRegular, (current) => {
    const existing = current.find((item) => item.title === clean);
    const now = new Date().toISOString();
    if (existing) {
      return current.map((item) =>
        item.id === existing.id
          ? {
              ...item,
              timesBought: item.timesBought + 1,
              usualQuantity: quantity,
              usualUnit: unit ?? item.usualUnit,
              lastBoughtAt: now,
              department: item.department ?? normalizeDepartment(department, clean),
              prices: addPrice(item.prices),
            }
          : item
      );
    }
    return [
      ...current,
      {
        id: createUuid(),
        title: clean,
        timesBought: 1,
        usualQuantity: quantity,
        usualUnit: unit,
        lastBoughtAt: now,
        department: normalizeDepartment(department, clean),
        prices: addPrice(undefined),
      },
    ];
  });
}

/** The department we already know for a product, or a guess from its name. */
export function departmentFor(title: string): string {
  const clean = title.trim();
  const known = readStorageArray<ShoppingRegular>(storageKeys.shoppingRegulars, [], isShoppingRegular).find(
    (item) => item.title === clean
  );
  return known?.department ?? guessDepartment(clean);
}

/** Move a product to another department everywhere (regulars and the list). */
export function setDepartment(title: string, department: string) {
  const clean = title.trim();
  mutate<ShoppingRegular>(storageKeys.shoppingRegulars, isShoppingRegular, (current) =>
    current.map((item) => (item.title === clean ? { ...item, department } : item))
  );
  mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, (current) =>
    current.map((item) => (item.title.trim() === clean ? { ...item, department } : item))
  );
}

export function useRegulars() {
  const [regulars] = usePersistentArrayState<ShoppingRegular>(
    storageKeys.shoppingRegulars,
    NO_REGULARS,
    isShoppingRegular
  );

  const addRegular = useCallback((title: string) => {
    const clean = title.trim();
    if (!clean) return;
    mutate<ShoppingRegular>(storageKeys.shoppingRegulars, isShoppingRegular, (current) =>
      current.some((item) => item.title === clean)
        ? current
        : [
            ...current,
            { id: createUuid(), title: clean, timesBought: 0, usualQuantity: 1, department: guessDepartment(clean) },
          ]
    );
  }, []);

  const removeRegular = useCallback(
    (id: string) =>
      mutate<ShoppingRegular>(storageKeys.shoppingRegulars, isShoppingRegular, (current) =>
        current.filter((item) => item.id !== id)
      ),
    []
  );

  const sorted = [...regulars].sort(
    (a, b) => b.timesBought - a.timesBought || a.title.localeCompare(b.title, "he")
  );

  /** Put back a product that was just removed (undo). */
  const restoreRegular = useCallback(
    (regular: ShoppingRegular) =>
      mutate<ShoppingRegular>(storageKeys.shoppingRegulars, isShoppingRegular, (current) =>
        current.some((item) => item.id === regular.id || item.title === regular.title) ? current : [...current, regular]
      ),
    []
  );

  return { regulars: sorted, addRegular, removeRegular, restoreRegular };
}

export function useShopping() {
  const [items] = usePersistentArrayState<ShoppingItem>(
    storageKeys.shopping,
    NO_SHOPPING,
    isShoppingItem
  );
  const me = useMyName();

  const add = useCallback(
    (title: string, quantity = 1, unit: Unit = "unit") => {
      const clean = title.trim();
      if (!clean) return;
      mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, (current) => {
        // Re-adding something already on the list just brings it back.
        const existing = current.find(
          (item) => item.title.trim() === clean
        );
        if (existing) {
          return current.map((item) =>
            item.id === existing.id
              ? {
                  ...item,
                  quantity: String(existing.purchased ? quantity : quantityOf(existing) + quantity),
                  unit: existing.purchased ? unit : existing.unit,
                  purchased: false,
                  purchasedAt: undefined,
                }
              : item
          );
        }
        return [
          {
            id: createUuid(),
            listName: "סופר",
            title: clean,
            quantity: String(quantity),
            unit,
            department: departmentFor(clean),
            estimatedPrice: 0,
            buyer: me,
            notes: "",
            purchased: false,
          },
          ...current,
        ];
      });
    },
    [me]
  );

  const toggle = useCallback(
    (id: string) =>
      mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, (current) => {
        const target = current.find((item) => item.id === id);
        if (target && !target.purchased) {
          rememberPurchase(target.title, quantityOf(target), target.department, unitOf(target));
        }
        return current.map((item) =>
          item.id === id
            ? {
                ...item,
                purchased: !item.purchased,
                purchasedAt: item.purchased ? undefined : new Date().toISOString(),
                settled: undefined,
              }
            : item
        );
      }),
    []
  );

  const setQuantity = useCallback(
    (id: string, quantity: number) =>
      mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, (current) =>
        quantity <= 0
          ? current.filter((item) => item.id !== id)
          : current.map((item) =>
              item.id === id ? { ...item, quantity: String(Math.round(quantity * 100) / 100) } : item
            )
      ),
    []
  );

  /** The bought items were accounted for: the "כמה יצא?" prompt is done with them. */
  const settle = useCallback(
    (ids: string[]) =>
      mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, (current) =>
        current.map((item) => (ids.includes(item.id) ? { ...item, settled: true } : item))
      ),
    []
  );

  /** Switch between count and weight; starts again at 1 of the new unit. */
  const setUnit = useCallback(
    (id: string, unit: Unit) =>
      mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, (current) =>
        current.map((item) => (item.id === id ? { ...item, unit, quantity: "1" } : item))
      ),
    []
  );

  const remove = useCallback(
    (id: string) => mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, (current) => current.filter((item) => item.id !== id)),
    []
  );

  const clearBought = useCallback(
    () => mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, (current) => current.filter((item) => !item.purchased)),
    []
  );

  /** Start a new week's list. Regulars are never touched. */
  const clearAll = useCallback(() => mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, () => []), []);

  return { items, add, toggle, setQuantity, setUnit, remove, clearBought, clearAll, settle };
}

export type MoneyInput = {
  type: "income" | "expense";
  amount: number;
  title: string;
  category: string;
  date: string;
  tripId?: string;
  tripCategory?: string;
  /** The trip is a separate account (see FinanceTransaction.outsideMonth). */
  outsideMonth?: boolean;
  /** Free details, e.g. who the tickets are for. */
  notes?: string;
  /** A refund: the expense category it returns money to. */
  refundOf?: string;
  /** Split this purchase into this many monthly payments (amount = the whole purchase). */
  installments?: number;
  /** Already one payment (a statement line "2 מתוך 6"). */
  installment?: { index: number; count: number };
  /** Paid in another currency (`amount` is already in shekels). */
  foreign?: { currency: string; amount: number; rate: number };
};

/**
 * The one place a MoneyInput becomes stored transactions — by hand, from a
 * receipt or from a statement. A purchase in installments becomes one
 * expense per month.
 */
function toTransactions(input: MoneyInput, source: NonNullable<FinanceTransaction["source"]>): FinanceTransaction[] {
  const base = {
    title: input.title.trim() || input.category,
    category: input.category,
    type: input.type,
    status: "done" as const,
    source,
    ...(input.tripId ? { tripId: input.tripId, tripCategory: input.tripCategory, ...(input.outsideMonth ? { outsideMonth: true } : {}) } : {}),
    ...(input.refundOf ? { refundOf: input.refundOf } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
  };
  const date = input.date || todayIso();
  // The original currency belongs to one payment; installments are shekels only.
  const foreign = input.foreign && !((input.installments ?? 1) > 1) ? { foreign: input.foreign } : {};
  const count = input.type === "expense" ? (input.installments ?? 1) : 1;
  if (count > 1) {
    const group = createUuid();
    return splitInstallments(input.amount, count, date).map((part, index) => ({
      ...base,
      id: createUuid(),
      amount: part.amount,
      date: part.date,
      installment: { group, index: index + 1, count, total: input.amount },
    }));
  }
  const note = input.installment;
  return [
    {
      ...base,
      id: createUuid(),
      amount: input.amount,
      date,
      ...foreign,
      ...(note
        ? {
            installment: {
              group: `statement:${base.title}:${note.count}:${Math.round(input.amount)}`,
              index: note.index,
              count: note.count,
              total: input.amount * note.count,
            },
          }
        : {}),
    },
  ];
}

export function useMoney() {
  const [transactions] = usePersistentArrayState<FinanceTransaction>(
    storageKeys.finance,
    NO_MONEY,
    isFinanceTransaction
  );

  /** Adds a transaction (or all payments of a purchase). False when nothing was saved — one
   *  write, all or nothing, so trying again cannot add it twice. */
  const add = useCallback(
    (input: MoneyInput): boolean => {
      if (!(input.amount > 0)) return false;
      return mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) => [
        ...toTransactions(input, "manual"),
        ...current,
      ]);
    },
    []
  );

  /** Removes one transaction; a purchase split here into installments goes with all its payments. */
  const remove = useCallback(
    (id: string) =>
      mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) => {
        const group = current.find((item) => item.id === id)?.installment?.group;
        const whole = group && !group.startsWith("statement:");
        return current.filter((item) => item.id !== id && !(whole && item.installment?.group === group));
      }),
    []
  );

  /** Change a few fields of one transaction (category, trip, …). */
  const update = useCallback(
    (id: string, patch: Partial<FinanceTransaction>) =>
      mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) =>
        current.map((item) => (item.id === id ? { ...item, ...patch } : item))
      ),
    []
  );

  const setCategory = useCallback(
    (id: string, category: string) =>
      mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) =>
        current.map((item) => (item.id === id ? { ...item, category } : item))
      ),
    []
  );

  return { transactions, add, remove, setCategory, update };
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
  const [tasks] = usePersistentArrayState<FamilyTask>(
    storageKeys.tasks,
    NO_TASKS,
    isFamilyTask
  );
  const me = useMyName();

  const add = useCallback(
    (input: TaskInput) => {
      const clean = input.title.trim();
      if (!clean) return;
      mutate<FamilyTask>(storageKeys.tasks, isFamilyTask, (current) => [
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
    [me]
  );

  const toggle = useCallback(
    (id: string) =>
      mutate<FamilyTask>(storageKeys.tasks, isFamilyTask, (current) =>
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
    []
  );

  const remove = useCallback(
    (id: string) => mutate<FamilyTask>(storageKeys.tasks, isFamilyTask, (current) => current.filter((task) => task.id !== id)),
    []
  );

  return { tasks, add, toggle, remove };
}

export const EXPENSE_CATEGORIES = [
  "סופר",
  "חשבונות",
  "דירה",
  "הלוואות",
  "רכב",
  "בריאות",
  "ילדים",
  "ביגוד",
  "מתנות",
  "צדקה",
  "טיולים",
  "אחר",
] as const;

export const INCOME_CATEGORIES = ["משכורת", "קצבה", "החזר", "מתנה", "אחר"] as const;

/** How a category is shown. The stored value stays short and stable. */
export function categoryLabel(category: string): string {
  return category === "רכב" ? "רכב ותחבורה" : category;
}

export type ScannedReceipt = {
  id: string;
  merchant: string;
  date: string;
  total: number;
  items: Array<{ name: string; quantity: number; price?: number }>;
  scannedAt: string;
  expenseId?: string;
  /** Original photos in the private `receipt-photos` bucket (family/receipt-n.jpg). */
  photos?: string[];
  /** The receipt's currency when not shekels (total and prices are in it). */
  currency?: string;
};

function isScannedReceipt(value: unknown): value is ScannedReceipt {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<ScannedReceipt>;
  return typeof item.id === "string" && typeof item.total === "number" && Array.isArray(item.items);
}

export function findSimilarReceipt(merchant: string, date: string, total: number): ScannedReceipt | undefined {
  return readStorageArray<ScannedReceipt>(storageKeys.receipts, [], isScannedReceipt).find(
    (receipt) =>
      receipt.date === date &&
      Math.abs(receipt.total - total) < 0.01 &&
      receipt.merchant.trim() === merchant.trim()
  );
}

/** Saves (or re-saves, by id) a scanned receipt. False when the device refused the write. */
export function archiveReceipt(receipt: Omit<ScannedReceipt, "scannedAt">): boolean {
  return mutate<ScannedReceipt>(storageKeys.receipts, isScannedReceipt, (current) => [
    { ...receipt, scannedAt: new Date().toISOString() },
    ...current.filter((item) => item.id !== receipt.id),
  ]);
}

/** Change a few fields of a saved receipt (name, date, total). */
/** Change a few fields of a saved receipt. False when the receipt is not there (never re-created) or the write failed. */
export function updateReceipt(id: string, patch: Partial<Pick<ScannedReceipt, "merchant" | "date" | "total">>): boolean {
  const stored = () => readStorageArray<ScannedReceipt>(storageKeys.receipts, [], isScannedReceipt).find((item) => item.id === id);
  if (!stored()) return false;
  return mutate<ScannedReceipt>(storageKeys.receipts, isScannedReceipt, (current) =>
    current.map((item) => (item.id === id ? { ...item, ...patch } : item))
  );
}

type ReceiptEditFields = Pick<ScannedReceipt, "merchant" | "date" | "total">;
export type ReceiptEditCheck = { status: "ok"; changed: Partial<ReceiptEditFields> } | { status: "missing" | "conflict" };

/**
 * Like saveWealthItem: compare with the receipt as the form opened it. Only fields the person
 * changed are written; if one of them also changed meanwhile (another device) it is a conflict,
 * and a receipt deleted meanwhile is "missing" (never re-created). Writes nothing.
 */
export function checkReceiptEdit(opened: ScannedReceipt, next: ReceiptEditFields): ReceiptEditCheck {
  const stored = readStorageArray<ScannedReceipt>(storageKeys.receipts, [], isScannedReceipt).find((item) => item.id === opened.id);
  if (!stored) return { status: "missing" };
  const changed: Partial<ReceiptEditFields> = {};
  for (const field of ["merchant", "date", "total"] as const) {
    if (next[field] === opened[field]) continue;
    if (stored[field] !== opened[field] && stored[field] !== next[field]) return { status: "conflict" };
    (changed as Record<string, unknown>)[field] = next[field];
  }
  return { status: "ok", changed };
}

/** Remove a saved receipt. The linked expense is a separate record and is left to the caller. */
export function deleteReceipt(id: string): boolean {
  return mutate<ScannedReceipt>(storageKeys.receipts, isScannedReceipt, (current) =>
    current.filter((item) => item.id !== id)
  );
}

/** A deleted expense no longer backs its receipt: the receipt stays in the archive without the link. */
export function unlinkReceiptExpense(expenseIds: string[]): boolean {
  if (expenseIds.length === 0) return true;
  return mutate<ScannedReceipt>(storageKeys.receipts, isScannedReceipt, (current) =>
    current.some((item) => item.expenseId && expenseIds.includes(item.expenseId))
      ? current.map((item) => {
          if (!item.expenseId || !expenseIds.includes(item.expenseId)) return item;
          const rest = { ...item };
          delete rest.expenseId;
          return rest;
        })
      : current
  );
}

/**
 * Link uploaded photos to a receipt already saved (a late upload, or "try again"). Only the photos
 * field changes, so an edit made meanwhile stays; a receipt deleted meanwhile is not brought back.
 * True only when the receipt is there and now really holds these photos.
 */
export function attachReceiptPhotos(receiptId: string, photos: string[]): boolean {
  const exists = () =>
    readStorageArray<ScannedReceipt>(storageKeys.receipts, [], isScannedReceipt).find((item) => item.id === receiptId);
  if (!exists()) return false;
  const written = mutate<ScannedReceipt>(storageKeys.receipts, isScannedReceipt, (current) =>
    current.map((item) => (item.id === receiptId ? { ...item, photos } : item))
  );
  const after = exists();
  return written && Boolean(after) && JSON.stringify(after?.photos ?? []) === JSON.stringify(photos);
}

/** Add an expense and return its id (used to link a scanned receipt). */
/** Add an expense and return its id (used to link a scanned receipt), or null when it was not saved. */
export function addExpenseNow(input: MoneyInput): string | null {
  const created = toTransactions(input, "receipt_scan");
  const saved = mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) => [...created, ...current]);
  return saved && expenseExists(created[0].id) ? created[0].id : null;
}

/**
 * Save several reviewed statement lines in one write. Returns how many were saved, or null when
 * the write failed — then nothing was saved (one write, all or nothing), so trying again cannot
 * add any of them twice.
 */
export function addStatementLines(lines: MoneyInput[]): number | null {
  const valid = lines.filter((line) => line.amount > 0);
  if (valid.length === 0) return 0;
  const saved = mutate<FinanceTransaction>(storageKeys.finance, isFinanceTransaction, (current) => [
    ...valid.flatMap((input) => toTransactions(input, "statement")),
    ...current,
  ]);
  return saved ? valid.length : null;
}

/** A receipt was saved: the shopping it covers is accounted for, so the list
 *  will not ask "כמה יצא?" about it again. */
export function settleBoughtItems() {
  mutate<ShoppingItem>(storageKeys.shopping, isShoppingItem, (current) =>
    current.some((item) => item.purchased && !item.settled)
      ? current.map((item) => (item.purchased && !item.settled ? { ...item, settled: true } : item))
      : current
  );
}

/** Read back from the device: is this receipt (and its expense) really stored? */
export function isSavedOnDevice(receiptId: string, expenseId?: string): boolean {
  const receiptOk = readStorageArray<ScannedReceipt>(storageKeys.receipts, [], isScannedReceipt).some(
    (receipt) => receipt.id === receiptId
  );
  const expenseOk =
    !expenseId ||
    readStorageArray<FinanceTransaction>(storageKeys.finance, [], isFinanceTransaction).some((item) => item.id === expenseId);
  return receiptOk && expenseOk;
}

export function expenseExists(id: string): boolean {
  return readStorageArray<FinanceTransaction>(storageKeys.finance, [], isFinanceTransaction).some((item) => item.id === id);
}

const NO_RECEIPTS: ScannedReceipt[] = [];

export function useReceipts() {
  const [receipts] = usePersistentArrayState<ScannedReceipt>(storageKeys.receipts, NO_RECEIPTS, isScannedReceipt);
  return receipts;
}
