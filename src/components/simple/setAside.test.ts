import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { goalStatus, maaserStatus, monthsUntil, nextHebrewDate, previousHebrewDate, type SavingGoal } from "./setAside";

const tx = (type: "income" | "expense", amount: number, category: string, date: string): FinanceTransaction =>
  ({ id: `${type}${amount}${date}`, title: category, category, amount, type, date, status: "done" }) as FinanceTransaction;

describe("Hebrew dates", () => {
  it("finds the next holiday", () => {
    expect(nextHebrewDate({ month: "Nisan", day: 15 }, "2026-12-03")).toBe("2027-04-22");
    expect(nextHebrewDate({ month: "Kislev", day: 25 }, "2026-12-03")).toBe("2026-12-05");
  });
  it("puts Purim in Adar II in a leap year", () => {
    expect(nextHebrewDate({ month: "Adar", day: 14 }, "2026-12-03")).toBe("2027-03-23");
  });
  it("finds last year's date", () => {
    expect(previousHebrewDate({ month: "Nisan", day: 15 }, "2026-12-03")).toBe("2026-04-02");
  });
});

describe("saving goals", () => {
  const pesach: SavingGoal = { id: "p", kind: "event", name: "פסח", hebrew: { month: "Nisan", day: 15 }, target: 2700, saved: 900, cycle: "2027-04-22" };
  it("suggests a monthly amount until the date", () => {
    expect(monthsUntil("2027-04-22", "2026-12-03")).toBe(5);
    const status = goalStatus(pesach, "2026-12-03");
    expect(status.saved).toBe(900);
    expect(status.monthly).toBe(360);
  });
  it("starts again from 0 after the holiday passed", () => {
    expect(goalStatus({ ...pesach, cycle: "2026-04-02" }, "2026-12-03").saved).toBe(0);
  });
  it("marks a simcha date that passed", () => {
    const status = goalStatus({ id: "s", kind: "event", name: "חתונה", date: "2026-11-01", target: 5000, saved: 0, cycle: "2026-11-01" }, "2026-12-03");
    expect(status.passed).toBe(true);
    expect(status.monthly).toBe(0);
  });
});

describe("maaser", () => {
  it("compares the chosen percent of income with what was given", () => {
    const status = maaserStatus({ id: "maaser", kind: "maaser", percent: 10, startMonth: "2026-11", excluded: ["החזר"] }, [
      tx("income", 10000, "משכורת", "2026-11-01"),
      tx("income", 2000, "משכורת", "2026-12-01"),
      tx("income", 500, "החזר", "2026-12-02"),
      tx("income", 9000, "משכורת", "2026-10-01"),
      tx("expense", 700, "צדקה", "2026-11-15"),
      tx("expense", 300, "סופר", "2026-11-15"),
    ]);
    expect(status).toEqual({ income: 12000, due: 1200, given: 700, left: 500, ahead: 0 });
  });
});
