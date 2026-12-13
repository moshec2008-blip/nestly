import { describe, expect, it } from "vitest";
import { debtLeft, dueRepayments, isStale, isWealthItem, summarize, type Debt, type Loan, type WealthItem } from "./wealth";

const loan = (over: Partial<Loan> = {}): Loan => ({
  id: "l1", kind: "loan", title: "משכנתא", amount: 400000, monthlyPayment: 3200, paymentDay: 10, autoExpense: true, updatedAt: "2026-11-01", ...over,
});
const debt = (over: Partial<Debt> = {}): Debt => ({
  id: "d1", kind: "debt", direction: "owed-to-us", person: "דוד", amount: 1000, since: "2026-10-01", payments: [], updatedAt: "2026-10-01", ...over,
});

describe("the full picture", () => {
  it("adds up what we have and what we owe", () => {
    const items: WealthItem[] = [
      { id: "a", kind: "asset", title: "עו״ש", assetType: "bank", amount: 12000, updatedAt: "2026-12-01" },
      loan(),
      debt({ payments: [{ date: "2026-11-01", amount: 300 }] }),
      debt({ id: "d2", direction: "we-owe", amount: 500 }),
    ];
    expect(summarize(items, "2026-12-02")).toEqual({
      assets: 12000, loans: 400000, owedToUs: 700, weOwe: 500, net: 12000 + 700 - 400000 - 500, monthlyRepayments: 3200,
    });
  });

  it("a fully repaid debt is closed", () => {
    expect(debtLeft(debt({ payments: [{ date: "2026-11-01", amount: 600 }, { date: "2026-11-20", amount: 400 }] }))).toBe(0);
  });

  it("records a repayment once a month, after its day, with a stable id", () => {
    expect(dueRepayments([loan()], new Set(), "2026-12-09")).toHaveLength(0);
    const due = dueRepayments([loan()], new Set(), "2026-12-10");
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ id: "loan-l1-2026-12", amount: 3200, category: "הלוואות", date: "2026-12-10", type: "expense" });
    expect(dueRepayments([loan()], new Set(["loan-l1-2026-12"]), "2026-12-20")).toHaveLength(0);
  });

  it("stops after the last month and when turned off", () => {
    expect(dueRepayments([loan({ endMonth: "2026-11" })], new Set(), "2026-12-15")).toHaveLength(0);
    expect(dueRepayments([loan({ autoExpense: false })], new Set(), "2026-12-15")).toHaveLength(0);
  });

  it("validates stored items and spots old numbers", () => {
    expect(isWealthItem(loan())).toBe(true);
    expect(isWealthItem({ ...debt(), payments: undefined })).toBe(false);
    expect(isStale("2026-10-01T10:00:00Z", "2026-12-02")).toBe(true);
    expect(isStale("2026-11-20T10:00:00Z", "2026-12-02")).toBe(false);
  });
});

describe("editing keeps history (regression)", () => {
  // Family data lives under the active scope; without one nothing is written.
  const KEY = "nestly:test-family:nestly-wealth";
  const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as WealthItem[];

  it("editing a loan keeps its repayments", async () => {
    const { saveWealthItem } = await import("./wealth");
    window.localStorage.clear();
    window.localStorage.setItem("nestly-active-user-scope", "test-family");
    const paid = { id: "p1", amount: 500, date: "2026-11-15" };
    window.localStorage.setItem(KEY, JSON.stringify([loan({ amount: 9500, payments: [paid] })]));
    // What LoanForm sends on save: the fields it shows (no payments).
    saveWealthItem({ id: "l1", kind: "loan", title: "משכנתא חדשה", amount: 9500, monthlyPayment: 3200, paymentDay: 10, autoExpense: true, updatedAt: "" });
    const after = stored()[0] as Loan;
    expect(after.title).toBe("משכנתא חדשה");
    expect(after.amount).toBe(9500);
    expect(after.payments).toEqual([paid]);
  });

  it("editing a private debt keeps payments and the duplicate decision", async () => {
    const { saveWealthItem } = await import("./wealth");
    window.localStorage.clear();
    window.localStorage.setItem("nestly-active-user-scope", "test-family");
    const pay = { id: "x", amount: 200, date: "2026-11-01" };
    window.localStorage.setItem(KEY, JSON.stringify([debt({ payments: [pay], dup: "same" })]));
    saveWealthItem({ id: "d1", kind: "debt", direction: "owed-to-us", person: "דוד", amount: 1200, since: "2026-10-01", payments: [pay], updatedAt: "" } as Debt);
    const after = stored()[0] as Debt;
    expect(after.amount).toBe(1200);
    expect(after.dup).toBe("same");
    expect(after.payments).toEqual([pay]);
  });
});

describe("a form opened before a repayment (regression)", () => {
  const KEY = "nestly:test-family:nestly-wealth";
  const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as WealthItem[];
  const setup = (items: WealthItem[]) => {
    window.localStorage.clear();
    window.localStorage.setItem("nestly-active-user-scope", "test-family");
    window.localStorage.setItem(KEY, JSON.stringify(items));
  };

  it("keeps the newer balance and repayment when the user only renamed the loan", async () => {
    const { saveWealthItem } = await import("./wealth");
    const opened = loan({ amount: 1000, payments: [{ amount: 100, date: "2026-11-01" }] });
    // Meanwhile a repayment was recorded on another screen/device.
    const newer = { ...opened, amount: 900, payments: [...(opened.payments ?? []), { amount: 100, date: "2026-12-01" }] };
    setup([newer]);
    const result = saveWealthItem({ ...opened, title: "משכנתא — בנק", updatedAt: "" }, opened);
    expect(result).toBe("saved");
    const after = stored()[0] as Loan;
    expect(after.title).toBe("משכנתא — בנק");
    expect(after.amount).toBe(900);
    expect(after.payments).toHaveLength(2);
  });

  it("refuses to write a balance the user changed when it also changed meanwhile", async () => {
    const { saveWealthItem } = await import("./wealth");
    const opened = loan({ amount: 1000 });
    setup([{ ...opened, amount: 900 }]);
    expect(saveWealthItem({ ...opened, amount: 1200, updatedAt: "" }, opened)).toBe("conflict");
    expect((stored()[0] as Loan).amount).toBe(900);
  });

  it("a stale debt form does not drop a payment recorded meanwhile", async () => {
    const { saveWealthItem } = await import("./wealth");
    const opened = debt({ payments: [{ amount: 50, date: "2026-11-01" }] });
    setup([{ ...opened, payments: [...opened.payments, { amount: 70, date: "2026-12-01" }], dup: "separate" }]);
    expect(saveWealthItem({ ...opened, note: "על הרכב", updatedAt: "" }, opened)).toBe("saved");
    const after = stored()[0] as Debt;
    expect(after.payments).toHaveLength(2);
    expect(after.dup).toBe("separate");
    expect(after.note).toBe("על הרכב");
  });
});

describe("a form and a record that changed elsewhere (regression)", () => {
  const KEY = "nestly:test-family:nestly-wealth";
  const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as WealthItem[];
  const setup = (items: WealthItem[]) => {
    window.localStorage.clear();
    window.localStorage.setItem("nestly-active-user-scope", "test-family");
    window.localStorage.setItem(KEY, JSON.stringify(items));
  };

  it("does not bring back a record deleted on another device", async () => {
    const { saveWealthItem } = await import("./wealth");
    const opened = loan();
    setup([]);
    expect(saveWealthItem({ ...opened, title: "שם חדש", updatedAt: "" }, opened)).toBe("conflict");
    expect(stored()).toEqual([]);
  });

  it("a new record never overwrites an existing one with the same id", async () => {
    const { saveWealthItem } = await import("./wealth");
    setup([loan({ amount: 700 })]);
    expect(saveWealthItem(loan({ amount: 5 }), null)).toBe("conflict");
    expect((stored()[0] as Loan).amount).toBe(700);
  });

  it("a genuinely new record is created, and clearing a field on purpose still works", async () => {
    const { saveWealthItem } = await import("./wealth");
    setup([loan({ monthlyPayment: 3200, paymentDay: 10 })]);
    expect(saveWealthItem({ id: "l2", kind: "loan", title: "חדשה", amount: 100, updatedAt: "" }, null)).toBe("saved");
    expect(stored()).toHaveLength(2);
    const opened = loan({ monthlyPayment: 3200, paymentDay: 10 });
    const cleared = { ...opened, monthlyPayment: undefined, paymentDay: undefined, updatedAt: "" };
    expect(saveWealthItem(cleared, opened)).toBe("saved");
    const after = stored().find((item) => item.id === "l1") as Loan;
    expect(after.monthlyPayment).toBeUndefined();
    expect(after.title).toBe("משכנתא");
  });
});
