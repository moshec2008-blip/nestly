import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { readQuickLine } from "./quickRead";

// 30.12.2026 is a Wednesday.
const read = (text: string, known: string[] = [], history: FinanceTransaction[] = []) =>
  readQuickLine(text, { today: "2026-12-30", known, history });

describe("readQuickLine", () => {
  it.each([
    ["חלב", "shopping"], ["חלב, לחם, ביצים", "shopping"], ["לחם", "shopping"], ["לקנות נורה", "shopping"],
    ["דלק 120", "expense"], ["120 פלאפל", "expense"], ["שופרסל 350.5", "expense"],
    ["משכורת 9000", "income"], ["החזר שופרסל 40", "income"],
    ["להחליף נורה במטבח", "task"], ["לשלם 200 ליוסי", "task"], ["להתקשר לבנק מחר 10:00", "task"], ["ביטוח רכב מחר", "task"],
    ["רופא שיניים מחר 17:00", "appointment"], ["תור לרופא", "appointment"], ["אסיפת הורים ביום ראשון 20:00", "appointment"],
  ])("%s → %s", (text, kind) => expect(read(text).kind).toBe(kind));

  it.each([
    ["יוסי 200", ["expense", "income"]], ["חלב 3", ["shopping", "expense"]], ["משהו", ["shopping", "task"]],
    ["דלק", ["expense", "task"]], ["חשמל 300 מחר", ["expense", "task"]],
  ])("asks about %s", (text, maybe) => {
    expect(read(text).kind).toBeNull();
    expect(read(text).maybe).toEqual(maybe);
    expect(read(text).question).not.toBe("");
  });

  it("takes the day and the hour out of the words", () => {
    expect(read("רופא שיניים מחר ב-17:00")).toMatchObject({ title: "רופא שיניים", day: "2026-12-31", time: "17:00" });
    expect(read("רופא ביום שלישי בשעה 5")).toMatchObject({ title: "רופא", day: "2027-01-05", time: "17:00" });
    expect(read("אסיפה ב-5.1")).toMatchObject({ title: "אסיפה", day: "2027-01-05" });
    expect(read("תור 31/2")).toMatchObject({ day: "" });
    expect(read("להכין עוגה ליום הולדת")).toMatchObject({ title: "להכין עוגה ליום הולדת", day: "" });
  });

  it("reads amounts", () => {
    expect(read("דלק 120")).toMatchObject({ amount: 120, moneyTitle: "דלק", special: false });
    expect(read("דלק 120 אתמול")).toMatchObject({ kind: "expense", amount: 120, day: "2026-12-29" });
    expect(read("משכורת 7,500")).toMatchObject({ kind: "income", amount: 7500 });
    expect(read("דלק 24.5")).toMatchObject({ amount: 24.5, day: "" });
  });

  it("sends another currency and installments to the full form", () => {
    expect(read("פיצה 20 דולר")).toMatchObject({ amount: 20, moneyTitle: "פיצה", special: true });
    expect(read("פיצה $20")).toMatchObject({ amount: 20, special: true });
    expect(read("ספה 3000 ב-3 תשלומים").special).toBe(true);
  });

  it("reads quantities of products", () => {
    expect(read("3 חלב, לחם 2, קולה 1.5").products).toEqual([
      { title: "חלב", quantity: 3 }, { title: "לחם", quantity: 2 }, { title: "קולה 1.5", quantity: 1 },
    ]);
    expect(read("חלב 3%").products).toEqual([{ title: "חלב 3%", quantity: 1 }]);
  });

  it("knows the family's own products", () => {
    expect(read("קרמבו", ["קרמבו"]).kind).toBe("shopping");
  });
});

it("a name paid for only on a trip is still known as an expense", () => {
  const past = { id: "a", title: "קרמבו", category: "טיולים", amount: 20, type: "expense", date: "2026-12-20", status: "done", tripId: "t1" } as FinanceTransaction;
  expect(read("קרמבו 20", [], [past]).kind).toBe("expense");
});
