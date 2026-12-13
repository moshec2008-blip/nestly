import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addExpenseNow, archiveReceipt, checkReceiptEdit, deleteReceipt, updateReceipt } from "./data";
import { setActiveStorageUserScope } from "@/utils/storage";

const FIN = "nestly:family-a:beit-cohen-shor-finance-transactions";
const REC = "nestly:family-a:nestly-receipts";
const receipt = { id: "r1", merchant: "מכולת", date: "2026-12-01", total: 10, items: [], scannedAt: "2026-12-01T00:00:00Z" };

beforeEach(() => {
  window.localStorage.clear();
  setActiveStorageUserScope("family-a");
});
afterEach(() => vi.restoreAllMocks());

describe("addExpenseNow (regression)", () => {
  it("returns null when the expense was not saved, so no receipt can link to it", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(addExpenseNow({ type: "expense", amount: 5, title: "x", category: "סופר", date: "2026-12-01" })).toBeNull();
    vi.restoreAllMocks();
    expect(window.localStorage.getItem(FIN)).toBeNull();
  });

  it("returns the id of a saved expense", () => {
    const id = addExpenseNow({ type: "expense", amount: 5, title: "x", category: "סופר", date: "2026-12-01" });
    expect(JSON.parse(window.localStorage.getItem(FIN) as string)[0].id).toBe(id);
  });
});

describe("receipt edit in an open window (regression)", () => {
  it("updateReceipt does not report success for a receipt that was deleted", () => {
    archiveReceipt(receipt);
    deleteReceipt("r1");
    expect(updateReceipt("r1", { merchant: "x" })).toBe(false);
    expect(JSON.parse(window.localStorage.getItem(REC) as string)).toEqual([]);
  });

  it("a name-only edit leaves a total changed meanwhile untouched", () => {
    archiveReceipt(receipt);
    updateReceipt("r1", { total: 15 }); // another device
    const check = checkReceiptEdit(receipt, { merchant: "מכולת השכונה", date: receipt.date, total: receipt.total });
    expect(check).toEqual({ status: "ok", changed: { merchant: "מכולת השכונה" } });
  });

  it("the same field changed meanwhile is a conflict; a deleted receipt is missing", () => {
    archiveReceipt(receipt);
    updateReceipt("r1", { total: 15 });
    expect(checkReceiptEdit(receipt, { ...receipt, total: 12 }).status).toBe("conflict");
    expect(checkReceiptEdit(receipt, { ...receipt, total: 15 }).status).toBe("ok");
    deleteReceipt("r1");
    expect(checkReceiptEdit(receipt, { ...receipt, total: 12 }).status).toBe("missing");
  });
});
