import { describe, expect, it } from "vitest";
import type { ScannedReceipt } from "@/components/simple/data";
import { cleanTime, compareReceipts, findTwin, type ReceiptFacts } from "@/components/simple/receiptIdentity";

const facts: ReceiptFacts = { merchant: "Example Cable Car S.A.", date: "2027-01-10", total: 110, currency: "PLN", number: "W 00123/2027", time: "10:15" };
const old = (over: Partial<ScannedReceipt> = {}): ScannedReceipt => ({ id: "r", items: [], scannedAt: "", ...facts, merchant: "Example Cable Car", ...over });
const level = (over: Partial<ScannedReceipt>, next: Partial<ReceiptFacts> = {}) => compareReceipts({ ...facts, ...next }, old(over))?.level ?? null;

describe("is it the same receipt", () => {
  it("is sure by the number, or by shop, day, minute and total", () => {
    expect(level({ number: "W-123/2027".replace("123", "00123") })).toBe("same");
    expect(level({ number: undefined })).toBe("same");
    expect(level({}, { number: undefined })).toBe("same");
  });
  it("knows two receipts of the same price apart", () => {
    expect(level({ number: "W 00124/2027", time: undefined })).toBeNull();
    expect(level({ number: undefined, time: "10:16" })).toBeNull();
    expect(level({ total: 111, number: undefined })).toBeNull();
    expect(level({ currency: undefined, number: undefined })).toBeNull();
    expect(level({ date: "2027-01-11", number: undefined })).toBeNull();
    expect(level({ number: "12", date: "2027-01-12" }, { number: "13" })).toBeNull();
  });
  it("asks when it cannot be sure", () => {
    expect(level({ number: undefined, time: undefined })).toBe("maybe");
    expect(level({ number: "W 00128/2027" })).toBe("maybe");
    expect(level({ total: 11 })).toBe("maybe");
  });
  it("prefers the surest one", () => {
    expect(findTwin(facts, [old({ id: "a", number: undefined, time: undefined }), old({ id: "b" })])?.receipt.id).toBe("b");
    expect(findTwin(facts, [])).toBeUndefined();
  });
  it("reads a time", () => {
    expect([cleanTime("9:05"), cleanTime("21:14:33"), cleanTime("25:10"), cleanTime("10:75"), cleanTime("")]).toEqual(["09:05", "21:14", undefined, undefined, undefined]);
  });
});
