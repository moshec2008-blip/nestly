import { describe, expect, it } from "vitest";
import type { ShoppingRegular } from "@/components/simple/data";
import { priceSourceFor, splitStuckPrice } from "@/components/simple/productMatch";

const reg = (title: string, price?: number, date = "2026-12-01"): ShoppingRegular => ({ id: title, title, timesBought: 1, usualQuantity: 1, ...(price ? { prices: [{ price, date }] } : {}) });
const regulars = [reg("קטשופ", 10.9), reg("שמפו לשיער", 5.8), reg("שמפו ומרכן", 7.9), reg("מרק בטעם עוף", 11.9), reg("קורנפלקס"), reg("פתיבר אסם", 6.5)];

describe("matching a list item to a scanned price", () => {
  it("finds the price under a slightly different name", () => {
    expect(priceSourceFor("קטשופ אסם", regulars)?.title).toBe("קטשופ");
    expect(priceSourceFor("פתיבר אסם 500", regulars)?.title).toBe("פתיבר אסם");
    expect(priceSourceFor("מרק בטעם עוף 400 גרם", regulars)?.title).toBe("מרק בטעם עוף");
  });
  it("does not guess between different products", () => {
    expect(priceSourceFor("שמפו", regulars)).toBeDefined(); // both are shampoo: the newest price
    expect(priceSourceFor("מרכך שיער", regulars)).toBeUndefined();
    expect(priceSourceFor("קורנפלקס של אלוף", regulars)).toBeUndefined(); // learned without a price
    expect(priceSourceFor("עגבניות", regulars)).toBeUndefined();
  });
  it("takes a price stuck to the name", () => {
    expect(splitStuckPrice("ציפס אמריקאי ת 24.90")).toEqual({ name: "ציפס אמריקאי ת", price: 24.9 });
    expect(splitStuckPrice("פתיבר אסם 500")).toEqual({ name: "פתיבר אסם 500" });
  });
});
