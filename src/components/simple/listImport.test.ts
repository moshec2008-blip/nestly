import { describe, expect, it } from "vitest";
import { parseShoppingList } from "@/components/simple/listImport";

const names = (text: string) => parseShoppingList(text).map((i) => `${i.name}|${i.quantity}|${i.unit}`);

describe("parseShoppingList", () => {
  it("one product per line, with counts", () => {
    expect(names("חלב 2\n3 לחם\nביצים")).toEqual(["חלב|2|unit", "לחם|3|unit", "ביצים|1|unit"]);
  });
  it("strips bullets, numbering and emoji", () => {
    expect(names("- חלב\n• לחם\n1. ביצים\n✅ גבינה 🧀")).toEqual(["חלב|1|unit", "לחם|1|unit", "ביצים|1|unit", "גבינה|1|unit"]);
  });
  it("splits a single line by commas", () => {
    expect(names("חלב, לחם, 2 ביצים")).toEqual(["חלב|1|unit", "לחם|1|unit", "ביצים|2|unit"]);
  });
  it("weight units and decimals", () => {
    expect(names("עגבניות 1.5 ק״ג\n2 ק\"ג תפוחים")).toEqual(["עגבניות|1.5|kg", "תפוחים|2|kg"]);
  });
  it("keeps percentages in names", () => {
    expect(names("חלב 3%")).toEqual(["חלב 3%|1|unit"]);
  });
  it("reads an exported WhatsApp chat and skips noise", () => {
    const chat = "[1/2/2026, 12:30] שרה: חלב 2\n1/2/26, 12:31 - שרה: לחם\n<מדיה הושמטה>\nסופר:";
    expect(names(chat)).toEqual(["חלב|2|unit", "לחם|1|unit"]);
  });
  it("merges a repeated product", () => {
    expect(names("חלב\nחלב 2")).toEqual(["חלב|3|unit"]);
  });
  it("empty text gives nothing", () => {
    expect(parseShoppingList("  \n\n")).toEqual([]);
  });
  it("understands every way of writing kilos and grams", () => {
    const kg = (t: string) => names(t)[0];
    for (const t of ["עגבניות 2 ק''ג", "עגבניות 2 ק.ג", "עגבניות 2 ק”ג", '2 ק"ג עגבניות', "עגבניות 2 קילו", "עגבניות - 2 קילוגרם", "עגבניות 2kg", "2 קג עגבניות"]) {
      expect(kg(t), t).toBe("עגבניות|2|kg");
    }
    expect(kg("קילו עגבניות")).toBe("עגבניות|1|kg");
    expect(kg("חצי קילו גבינה")).toBe("גבינה|0.5|kg");
    expect(kg("רבע קילו שקדים")).toBe("שקדים|0.25|kg");
    expect(kg("קילו וחצי בשר")).toBe("בשר|1.5|kg");
    expect(kg("עגבניות 500 גרם")).toBe("עגבניות|0.5|kg");
    expect(kg("עגבניות 1/2 ק\"ג")).toBe("עגבניות|0.5|kg");
  });
});
