import { beforeEach, describe, expect, it } from "vitest";
import { archiveReceipt, attachReceiptPhotos, deleteReceipt, updateReceipt } from "./data";
import { getStorageContext, setActiveStorageUserScope } from "@/utils/storage";

const KEY = (scope: string) => `nestly:${scope}:nestly-receipts`;
const read = (scope: string) => JSON.parse(window.localStorage.getItem(KEY(scope)) ?? "[]");
const receipt = { id: "r1", merchant: "מכולת", date: "2026-12-01", total: 10, items: [] };

describe("late photo link after a scan (regression)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setActiveStorageUserScope("family-a");
  });

  it("does not bring back a receipt deleted while the photo was uploading", () => {
    archiveReceipt(receipt);
    deleteReceipt("r1"); // deleted on this or another device meanwhile
    expect(attachReceiptPhotos("r1", ["fam-a/r1-1.jpg"])).toBe(false);
    expect(read("family-a")).toEqual([]);
  });

  it("keeps an edit made while the photo was uploading (only photos change)", () => {
    archiveReceipt(receipt);
    updateReceipt("r1", { merchant: "מכולת השכונה", total: 12 });
    expect(attachReceiptPhotos("r1", ["fam-a/r1-1.jpg"])).toBe(true);
    expect(read("family-a")[0]).toMatchObject({ merchant: "מכולת השכונה", total: 12, photos: ["fam-a/r1-1.jpg"] });
  });

  it("the work context changes on A → B and stays different after coming back to A", () => {
    const started = getStorageContext("g1");
    setActiveStorageUserScope("family-b");
    expect(getStorageContext("g1")).not.toBe(started);
    setActiveStorageUserScope("family-a");
    expect(getStorageContext("g1")).not.toBe(started);
  });

  it("a link attempted after switching to B never writes into B", () => {
    archiveReceipt(receipt);
    const started = getStorageContext("g1");
    setActiveStorageUserScope("family-b");
    // ScanReceipt checks the context before linking; without the check the write would go to B.
    if (getStorageContext("g1") === started) attachReceiptPhotos("r1", ["fam-a/r1-1.jpg"]);
    expect(read("family-b")).toEqual([]);
    expect(attachReceiptPhotos("r1", ["fam-a/r1-1.jpg"])).toBe(false); // and B has no such receipt anyway
    expect(read("family-a")[0].photos).toBeUndefined();
  });
});
