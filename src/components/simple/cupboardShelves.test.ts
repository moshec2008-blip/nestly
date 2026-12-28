import { describe, expect, it } from "vitest";
import { buildShelves, packRows, sideBySide } from "@/components/simple/cupboardShelves";
import { existsSync } from "node:fs";
import { photoFor } from "@/components/simple/productPhoto";

const item = (title: string, purchased = false) => ({ id: title, title, purchased });

describe("kitchen cupboard", () => {
  it("puts products on shelves in store order, and keeps a bought product in its place", () => {
    const { shelves } = buildShelves([item("קפה"), item("חלב", true), item("ביצים"), item("עגבניות")], []);
    expect(shelves.map((shelf) => shelf.department)).toEqual(["ירקות ופירות", "מוצרי חלב וביצים", "שתייה"]);
    expect(shelves[1].items.map((one) => one.title)).toEqual(["חלב", "ביצים"]);
  });

  it("keeps suggestions out of the shelves, and never suggests what is on the list", () => {
    const { shelves, more } = buildShelves([item("חלב")], [{ title: "חלב" }, { title: "גבינה" }, { title: "אורז" }]);
    expect(shelves).toHaveLength(1);
    expect(shelves[0].suggested).toEqual([]);
    expect(more).toEqual(["גבינה", "אורז"]);
  });

  it("offers suggestions on shelves when the list is empty", () => {
    const { shelves, more } = buildShelves([], [{ title: "חלב" }, { title: "לחם" }]);
    expect(shelves.map((shelf) => shelf.suggested)).toEqual([["לחם"], ["חלב"]]);
    expect(more).toEqual([]);
  });
});

describe("rows on a shelf", () => {
  const long = (one: string) => one.length > 3;
  it("gives a long name a row of its own, and lets the next short ones close the gap", () => {
    expect(packRows(["א", "ארוך מאוד", "ב", "ג"], 2, long)).toEqual([["א", "ב"], ["ארוך מאוד"], ["ג"]]);
  });
  it("loses no product", () => {
    expect(packRows(["א", "ב", "ג", "ד", "ה"], 3, long).flat()).toHaveLength(5);
    expect(packRows([], 2, long)).toEqual([]);
  });
  it("leaves no single product alone in the last row of four", () => {
    expect([1, 2, 3, 4, 5].map((count) => sideBySide(count, 3))).toEqual([1, 2, 3, 2, 3]);
    expect(sideBySide(1, 2)).toBe(2);
  });
});

describe("product photos", () => {
  it.each([
    ["חלב תנובה 3%", "milk"],
    ["לחם לבן", "bread"],
    ["עגבניות שרי", "tomato"],
    ["מלפפונים", "cucumber"],
    ["ביצים L", "eggs"],
    ["חלה לשבת", null],
    ["רסק עגבניות", null],
    ["מלפפון חמוץ", null],
    ["פירורי לחם", null],
    ["שוקולד חלב", null],
    ["עגבניות קפואות", null],
    ["משהו לא מוכר", null],
  ])("%s", (title, photo) => {
    expect(photoFor(title)).toBe(photo);
    if (photo) expect(existsSync(`public/shopping/${photo}.webp`)).toBe(true);
  });
});
