import { describe, expect, it } from "vitest";
import { findOrAdd, isNotBoughtLately } from "@/components/simple/regulars";

const regulars = [{ title: "חלב" }, { title: "גבינה צהובה" }, { title: "גבינה לבנה" }];
const titles = (list: Array<{ title: string }>) => list.map((one) => one.title);

describe("findOrAdd", () => {
  it("shows everything and offers nothing while the field is empty", () => {
    expect(findOrAdd("  , ", regulars)).toEqual({ found: regulars, missing: [] });
  });
  it("offers to add a name that is only part of others", () => {
    const { found, missing } = findOrAdd(" גבינה ", regulars);
    expect(titles(found)).toEqual(["גבינה צהובה", "גבינה לבנה"]);
    expect(missing).toEqual(["גבינה"]);
  });
  it("does not offer a product that is already there", () => {
    expect(findOrAdd("חלב", regulars).missing).toEqual([]);
  });
  it("takes several names with a comma, each once", () => {
    const { found, missing } = findOrAdd("טחינה, חלב, במבה, טחינה", regulars);
    expect(titles(found)).toEqual(["חלב"]);
    expect(missing).toEqual(["טחינה", "במבה"]);
  });
});

describe("isNotBoughtLately", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  it("is about products bought more than two months ago", () => {
    expect(isNotBoughtLately({ timesBought: 2, lastBoughtAt: "2026-10-01T10:00:00Z" }, now)).toBe(true);
    expect(isNotBoughtLately({ timesBought: 2, lastBoughtAt: "2026-12-01T10:00:00Z" }, now)).toBe(false);
    expect(isNotBoughtLately({ timesBought: 0 }, now)).toBe(false);
  });
});
