import { beforeEach, describe, expect, it } from "vitest";
import { archiveReceipt, addExpenseNow, removeReceipt, updateReceipt } from "@/components/simple/data";
import { guestStorageScope, readStorageArray, setActiveStorageUserScope } from "@/utils/storage";
import { storageKeys } from "@/lib/storageKeys";

const receipts = () => readStorageArray<{ id: string; total: number; merchant: string }>(storageKeys.receipts, []);
const expenses = () => readStorageArray<{ id: string }>(storageKeys.finance, []);

function seed() {
  const expenseId = addExpenseNow({ type: "expense", amount: 50, title: "שופרסל", category: "מזון", date: "2026-12-01" });
  archiveReceipt({ id: "r1", merchant: "שופרסל", date: "2026-12-01", total: 50, items: [], expenseId });
  return expenseId;
}

describe("receipt edit and delete", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setActiveStorageUserScope(guestStorageScope);
  });

  it("updates a receipt", () => {
    seed();
    expect(updateReceipt("r1", { total: 60, merchant: "רמי לוי" })).toBe(true);
    expect(receipts()[0]).toMatchObject({ total: 60, merchant: "רמי לוי" });
  });

  it("deletes the receipt and keeps the expense", () => {
    const expenseId = seed();
    removeReceipt("r1", false);
    expect(receipts()).toHaveLength(0);
    expect(expenses().some((item) => item.id === expenseId)).toBe(true);
  });

  it("deletes the receipt and its expense", () => {
    const expenseId = seed();
    removeReceipt("r1", true);
    expect(receipts()).toHaveLength(0);
    expect(expenses().some((item) => item.id === expenseId)).toBe(false);
  });
});
