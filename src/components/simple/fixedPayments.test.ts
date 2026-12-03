import { describe, expect, it } from "vitest";
import { actionMonth, dueIn, nextDueMonth, type FixedPayment } from "@/components/simple/fixedPayments";

const fixed = (p: Partial<FixedPayment>): FixedPayment => ({ id: "a", title: "ארנונה", day: 10, every: 1, startMonth: "2026-12", auto: true, category: "חשבונות", owner: "x", amount: 450, ...p });

describe("fixed payments", () => {
  it("every two months counts from the start month", () => {
    const item = fixed({ every: 2 });
    expect(dueIn(item, "2026-12")).toBe(true);
    expect(dueIn(item, "2027-01")).toBe(false);
    expect(nextDueMonth(item, "2027-01-05")).toBe("2027-02");
  });

  it("a standing order is recorded on its day, once", () => {
    expect(actionMonth(fixed({}), "2026-12-09")).toBeNull();
    expect(actionMonth(fixed({}), "2026-12-10")).toBe("2026-12");
    expect(actionMonth(fixed({ lastMonth: "2026-12" }), "2026-12-20")).toBeNull();
  });

  it("a reminder comes three days before, even across the month's end", () => {
    expect(actionMonth(fixed({ auto: false }), "2026-12-07")).toBe("2026-12");
    expect(actionMonth(fixed({ auto: false }), "2026-12-06")).toBeNull();
    expect(actionMonth(fixed({ auto: false, day: 1, lastMonth: "2026-12" }), "2026-12-29")).toBe("2027-01");
  });
});
