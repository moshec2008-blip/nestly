import { describe, expect, it } from "vitest";
import { ledgerPages, loanProgress, summarizeBalances } from "./balances";
import type { LoanEntry } from "./loans";
import type { Asset, Debt, Loan, WealthItem } from "./wealth";

const at = "2026-12-01T10:00:00.000Z";
const entry = (kind: LoanEntry["kind"], person: string, amount: number): LoanEntry => ({
  id: `${kind}-${person}-${amount}`, kind, person, topic: "", amount, date: "2026-12-01", method: "מזומן", createdAt: at, updatedAt: at,
});
const asset = (amount: number): Asset => ({ id: "a1", kind: "asset", title: "עו״ש", assetType: "bank", amount, updatedAt: at });
const loan = (amount: number): Loan => ({ id: "l1", kind: "loan", title: "משכנתא", amount, updatedAt: at });
const debt = (person: string, amount: number, extra: Partial<Debt> = {}): Debt => ({
  id: `d-${person}`, kind: "debt", direction: "owed-to-us", person, amount, since: "2026-11-01", payments: [], updatedAt: at, ...extra,
});

describe("summarizeBalances", () => {
  it("sums the three numbers: what we have, owed to us, what we owe", () => {
    const items: WealthItem[] = [asset(10000), loan(200000)];
    const result = summarizeBalances(items, [entry("lent", "דוד", 5000), entry("borrowed", "אבא", 3000)]);
    expect(result.assets).toBe(10000);
    expect(result.owedToUs).toBe(5000);
    expect(result.weOwe).toBe(203000);
    expect(result.net).toBe(10000 + 5000 - 203000);
  });

  it("a partial repayment lowers the balance once", () => {
    const entries = [entry("lent", "דוד", 5000)];
    expect(summarizeBalances([], entries).owedToUs).toBe(5000);
    expect(summarizeBalances([], [...entries, entry("got", "דוד", 2000)]).owedToUs).toBe(3000);
    expect(summarizeBalances([], [...entries, entry("got", "דוד", 5000)]).rows).toHaveLength(0);
  });

  it("an old private debt with the same name as a ledger person is not counted until the family decides", () => {
    const items: WealthItem[] = [debt("דוד", 1000)];
    const entries = [entry("lent", "דוד", 5000)];
    const undecided = summarizeBalances(items, entries);
    expect(undecided.owedToUs).toBe(5000);
    expect(undecided.maybeDuplicates).toHaveLength(1);
    expect(summarizeBalances([debt("דוד", 1000, { dup: "separate" })], entries).owedToUs).toBe(6000);
    const same = summarizeBalances([debt("דוד", 1000, { dup: "same" })], entries);
    expect(same.owedToUs).toBe(5000);
    expect(same.maybeDuplicates).toHaveLength(0);
  });

  it("an old private debt with a different name is counted, and its repayment lowers it", () => {
    const withPayment = debt("רונית", 1000, { payments: [{ date: "2026-12-02", amount: 400 }] });
    expect(summarizeBalances([withPayment], []).owedToUs).toBe(600);
  });

  it("a debt we owe counts as owed by us", () => {
    expect(summarizeBalances([debt("אמא", 800, { direction: "we-owe" })], []).weOwe).toBe(800);
  });
});

describe("the ledger's pages", () => {
  it("keeps people apart from the bank, by who owes whom", () => {
    const pages = ledgerPages(summarizeBalances([loan(200000)], [entry("lent", "דוד", 450), entry("borrowed", "גמ״ח", 3000)]).rows);
    expect(pages.toUs.map((row) => row.name)).toEqual(["דוד"]);
    expect(pages.fromUs.map((row) => row.name)).toEqual(["גמ״ח"]);
    expect(pages.bank.map((row) => row.name)).toEqual(["משכנתא"]);
  });

  it("a settled person with an expected repayment goes to the expected side", () => {
    const expected: LoanEntry = { ...entry("expected", "יוסף", 500), direction: "from-us" };
    const pages = ledgerPages(summarizeBalances([], [expected]).rows);
    expect(pages.fromUs).toHaveLength(1);
    expect(pages.toUs).toHaveLength(0);
  });

  it("shows how much of a loan was repaid only when it is known", () => {
    expect(loanProgress({ amount: 750, originalAmount: 1000 })).toEqual({ repaid: 250, original: 1000, percent: 25 });
    expect(loanProgress({ amount: 750 })).toBeNull();
    expect(loanProgress({ amount: 1000, originalAmount: 1000 })).toBeNull();
  });
});
