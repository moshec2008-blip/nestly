import { describe, expect, it } from "vitest";
import {
  balance, changeResidents, coverage, debtors, dueThrough, findResidents, floors, fund, fundKnown, lateMonth, numbersOf, openParts, overview, parseResidents, paymentParts, projectStatus, SHARE_ALL, total, undoChange, withNumbers, withRate,
  type Account, type Books, type Payment,
} from "@/lib/vaad/model";
import { readingBalance, readingChanges, sampleReading } from "@/lib/vaad/importFile";
import { dialNumber, isMadeUp, isMobile, noticeText, partLines, report, statement, whatsappNumber } from "@/lib/vaad/texts";

const NOW = "2026-12";
const account = (num: string, extra: Partial<Account> = {}): Account => ({ id: `u${num}`, unit: `u${num}`, num, name: `דייר ${num}`, start: "2026-07", ...extra });
const paid = (num: string, amounts: number[]): Payment[] =>
  amounts.map((amount, i) => ({ id: `p${num}-${i}`, account: `u${num}`, amount, date: `2026-${String(7 + i).padStart(2, "0")}-01`, how: "מזומן" }));
const books = (accounts: Account[], payments: Payment[], extra: Partial<Books> = {}): Books => ({
  building: { id: "b", name: "האלון 1", perFloor: 4, start: "2026-07", fees: [{ from: "2026-07", amount: 250 }], opening: 1000, payInfo: "", dueDay: 10, share: SHARE_ALL },
  accounts, payments, expenses: [], projects: [], projectPayments: [], faults: [], faultNotes: [], updates: [], messages: [], claims: [], ...extra,
});
const apply = (b: Books, a: Account, date: string, sharedMonth: "days" | "leaver" | "newcomer", movePayments = true) => {
  const r = changeResidents(b, a, { date, newcomer: { name: "חדש", tenure: "renter", landlord: "בעלים" }, sharedMonth, movePayments }, "2026-12-21");
  if ("error" in r) throw new Error(r.error);
  const moved = new Set(r.moved.map((p) => p.id));
  return { r, after: { ...b, accounts: [...b.accounts.filter((x) => x.id !== a.id), r.closed, r.opened], payments: [...b.payments.filter((p) => !moved.has(p.id)), ...r.moved] } };
};

describe("vaad books", () => {
  it("covers the oldest month first", () => {
    const b = books([account("1")], paid("1", [250, 250, 5]));
    expect(balance(b, b.accounts[0], NOW)).toBe(995);
    expect(coverage(b, b.accounts[0], NOW).months.map((m) => m.paid)).toEqual([250, 250, 5, 0, 0, 0]);
    expect(dueThrough(b, b.accounts[0], "2026-10")).toBe(495);
  });

  it("counts an opening debt and a credit", () => {
    const b = books([account("1", { opening: 100 }), account("2")], [...paid("1", [250]), ...paid("2", [1750])]);
    expect(coverage(b, b.accounts[0], "2026-07").months[0].paid).toBe(250);
    expect(coverage(b, b.accounts[0], NOW).openingDebt).toBe(100);
    expect(debtors(b, NOW)[0]).toMatchObject({ old: true, months: expect.arrayContaining(["2026-08"]) });
    expect(balance(b, b.accounts[0], NOW)).toBe(1350);
    expect(balance(b, b.accounts[1], NOW)).toBe(-250);
    expect(debtors(b, NOW).map((d) => d.account.num)).toEqual(["1"]);
  });

  it("says what a debt is made of, and where a payment goes", () => {
    const b = books([account("1", { opening: 500 })], paid("1", [250, 250, 100]));
    const lines = (parts: ReturnType<typeof openParts>, late?: string) => partLines(parts, b.building.start, late).map((l) => [l.label, l.amount, l.pending]);
    expect(lines(openParts(b, b.accounts[0], NOW), "2026-11")).toEqual([
      ["חוב מלפני יולי 2026", 500, false], ["יתרת ספטמבר 2026", 150, false], ["אוקטובר–נובמבר 2026", 500, false], ["דצמבר 2026", 250, true],
    ]);
    const pay = (amount: number, old?: boolean) => lines(paymentParts(b, b.accounts[0], NOW, { amount, date: "2026-12-22", how: "מזומן", ...(old ? { old } : {}) }));
    expect(pay(500)).toEqual([["יתרת ספטמבר 2026", 150, false], ["אוקטובר 2026", 250, false], ["חלק מנובמבר 2026", 100, false]]);
    expect(pay(400, true)).toEqual([["חוב מלפני יולי 2026", 400, false]]);
    expect(total(paymentParts(b, b.accounts[0], NOW, { amount: 2000, date: "2026-12-22", how: "מזומן" }).months, (m) => m.amount)).toBe(900);
    // Whatever was paid, the parts add up to the debt.
    for (const sum of [0, 1, 249.5, 250, 600.25, 1499, 1500, 1800, 2000]) {
      const c = books([account("1", { opening: 500 })], sum ? paid("1", [sum]) : []);
      const parts = openParts(c, c.accounts[0], NOW);
      expect(Math.abs(partLines(parts, "2026-07").reduce((n, l) => n + l.amount, 0) - balance(c, c.accounts[0], NOW))).toBeLessThanOrEqual(0.5);
    }
  });

  it("keeps the older debt apart from the months", () => {
    const old = (amount: number): Payment => ({ id: `o${amount}`, account: "u1", amount, date: "2026-08-01", how: "מזומן", old: true });
    const at = (payments: Payment[]) => { const b = books([account("1", { opening: 600 })], payments); const c = coverage(b, b.accounts[0], NOW); return [c.openingDebt, ...c.months.map((m) => m.paid), balance(b, b.accounts[0], NOW)]; };
    expect(at(paid("1", [250, 250]))).toEqual([600, 250, 250, 0, 0, 0, 0, 1600]);
    expect(at([...paid("1", [250, 250]), old(400)])).toEqual([200, 250, 250, 0, 0, 0, 0, 1200]);
    expect(at([old(700)])).toEqual([0, 100, 0, 0, 0, 0, 0, 1400]);
    expect(at(paid("1", [2100]))).toEqual([0, 250, 250, 250, 250, 250, 250, 0]);
  });

  it("keeps past months when the dues change", () => {
    const b = books([account("1")], []);
    b.building.fees = withRate(b.building.fees, { from: "2026-12", amount: 300 });
    expect(balance(b, b.accounts[0], NOW)).toBe(1550);
    b.accounts[0].fees = [{ from: "2026-11", amount: 100 }, { from: "2026-12", amount: null }];
    expect(balance(b, b.accounts[0], NOW)).toBe(1000 + 100 + 300);
  });

  it("splits the month of a change by days, without changing the total", () => {
    const a = account("4");
    const b = books([a], paid("4", [250, 250, 250, 250]));
    const { r, after } = apply(b, a, "2026-11-16", "days");
    expect(balance(after, r.closed, NOW)).toBe(125);
    expect(balance(after, r.opened, NOW)).toBe(375);
    expect(r.closed.movedOut).toBe("2026-11-15");
    expect(undoChange(after, r.opened)?.reopened).toEqual({ ...a, access: false });
    expect([r.closed.access, r.opened.access]).toEqual([false, false]);
  });

  it("moves payments made from the entry day on, and gives them back on undo", () => {
    const a = account("2");
    const b = books([a], paid("2", [250, 250, 250, 250, 250, 250]));
    const { r, after } = apply(b, a, "2026-12-01", "days");
    expect(r.closed.end).toBe("2026-11");
    expect([balance(after, r.closed, NOW), balance(after, r.opened, NOW)]).toEqual([0, 0]);
    expect(undoChange(after, r.opened)?.moved).toHaveLength(1);
    const kept = apply(b, a, "2026-12-01", "days", false);
    expect([balance(kept.after, kept.r.closed, NOW), balance(kept.after, kept.r.opened, NOW)]).toEqual([-250, 250]);
  });

  it("charges the whole month to one side when asked", () => {
    const a = account("3");
    const b = books([a], []);
    const leaver = apply(b, a, "2026-11-16", "leaver");
    expect([balance(leaver.after, leaver.r.closed, NOW), balance(leaver.after, leaver.r.opened, NOW)]).toEqual([1250, 250]);
    const newcomer = apply(b, a, "2026-11-16", "newcomer");
    expect([balance(newcomer.after, newcomer.r.closed, NOW), balance(newcomer.after, newcomer.r.opened, NOW)]).toEqual([1000, 500]);
  });

  it("handles two changes in the same month", () => {
    const a = account("5");
    const first = apply(books([a], []), a, "2026-11-11", "days");
    const second = apply(first.after, first.r.opened, "2026-11-21", "days");
    expect(total(second.after.accounts, (x) => balance(second.after, x, NOW))).toBe(1500);
    expect(undoChange(second.after, second.r.opened)?.reopened).toEqual({ ...first.r.opened, access: false });
  });

  it("refuses impossible change dates", () => {
    const a = account("1");
    const change = { newcomer: { name: "x" }, sharedMonth: "days" as const, movePayments: true };
    expect(changeResidents(books([a], []), a, { ...change, date: "2027-01-01" }, "2026-12-21")).toEqual({ error: "future" });
    expect(changeResidents(books([a], []), a, { ...change, date: "2026-07-01" }, "2026-12-21")).toEqual({ error: "too-early" });
  });

  it("keeps a special collection apart, on whoever held the apartment when it opened", () => {
    const a = account("4");
    const b = books([a, account("5")], paid("4", [250]), {
      projects: [{ id: "roof", name: "זיפות", amount: 600, date: "2026-11-01", payer: "landlord" }],
      projectPayments: [
        { id: "x", project: "roof", unit: "u4", amount: 200, date: "2026-11-05", how: "מזומן" },
        { id: "y", project: "roof", unit: "u5", amount: 0, date: "2026-11-05", how: "פטור" },
      ],
      expenses: [
        { id: "e", amount: 150, date: "2026-12-02", category: "תיקונים", note: "", project: "roof" },
        { id: "f", amount: 40, date: "2026-12-02", category: "ניקיון", note: "" },
      ],
    });
    const { after } = apply(b, a, "2026-11-16", "days");
    const status = projectStatus(after, after.projects[0]);
    expect(status.rows).toHaveLength(2);
    expect(status.rows[0]).toMatchObject({ name: "דייר 4", missing: 400 });
    expect(status).toMatchObject({ goal: 600, collected: 200, spent: 150, left: 50 });
    expect(fund(after)).toEqual({ collected: 250, spent: 40, left: 1210 });
  });

  it("names nobody in the report or the plain notice", () => {
    const b = books([account("1")], []);
    const options = { title: "ועד", names: false, message: "תודה" };
    expect(report(b, NOW)).not.toContain("דייר 1");
    expect(noticeText(b, NOW, options)).not.toContain("דייר 1");
    expect(noticeText(b, NOW, { ...options, names: true })).toContain("דייר 1");
    expect(statement(b, b.accounts[0], NOW)).toContain("יתרה לתשלום: 1,500 ₪");
  });

  it("sums up the building for the neighbours", () => {
    const b = books([account("1"), account("2"), account("3")], [...paid("1", [1500]), ...paid("2", [1350])]);
    expect(overview(b, NOW, NOW)).toEqual({ apartments: 3, clear: 1, due: 750, covered: 350, debt: 150 + 1500 });
  });

  it("counts a month as debt only after its due day", () => {
    const b = books([account("1")], paid("1", [250, 250, 250, 250, 250, 250]));
    expect([lateMonth(b.building, "2027-01-01"), lateMonth(b.building, "2027-01-10"), lateMonth(b.building, "2027-01-11")]).toEqual(["2026-12", "2026-12", "2027-01"]);
    expect(balance(b, b.accounts[0], "2026-12")).toBe(0);
    expect(debtors(b, lateMonth(b.building, "2027-01-11"))).toHaveLength(1);
    // Opened this month: nothing is late yet.
    expect(debtors(books([account("2", { start: "2026-12" })], []), "2026-11")).toHaveLength(0);
  });

  it("keeps the place of a missing apartment number", () => {
    const row = (list: string[], per = 4) => floors(list.map((num) => account(num)), per).map((f) => f.map((a) => a?.num ?? "-").join(" "));
    expect(row(["1", "2", "4", "5", "6"])).toEqual(["5 6", "1 2 - 4"]);
    expect(row(["101", "102", "201"], 2)).toEqual(["201", "101 102"]);
  });

  it("does not call collected money the fund when expenses are unknown", () => {
    const b = books([account("1")], paid("1", [250]));
    expect(fundKnown(b)).toBe(true);
    b.building.opening = 0;
    expect(fundKnown(b)).toBe(false);
    expect(report(b, NOW)).not.toContain("יתרה בקופה");
  });

  it("finds a resident and knows which number can do what", () => {
    const list = [account("1", { name: "משפחת אלון" }), account("11", { name: "משפחת ברוש" })];
    expect([findResidents(list, "1"), findResidents(list, "דירה 11"), findResidents(list, "ברו"), findResidents(list, " ")].map((r) => r.map((a) => a.num).join())).toEqual(["1", "11", "11", "1,11"]);
    expect([isMobile("052-1234567"), isMobile("02-1234567"), isMobile("+1 212 555 0100")]).toEqual([true, false, true]);
    expect([dialNumber("02-123 4567"), dialNumber("+972 52-1234567")]).toEqual(["021234567", "+972521234567"]);
    expect([isMadeUp("050-000-0011"), isMadeUp("050-1234567")]).toEqual([true, false]);
  });

  it("does not hand a phone consent over to the newcomer", () => {
    const a = account("1", { phone: "x", listed: true });
    const r = changeResidents(books([a], []), a, { date: "2026-10-05", newcomer: { name: "חדש", tenure: "owner" }, sharedMonth: "days", movePayments: true }, "2026-12-21");
    expect("opened" in r && [r.opened.listed, r.opened.phone]).toEqual([undefined, undefined]);
  });

  it("keeps several numbers, and moves the next one up when the first goes", () => {
    const a = withNumbers(account("1", {}), [{ phone: " 1 ", of: "husband", listed: true }, { phone: "" }, { phone: "2", of: "wife" }]);
    expect(numbersOf(a)).toEqual([{ phone: "1", of: "husband", listed: true }, { phone: "2", of: "wife" }]);
    expect(withNumbers(a, numbersOf(a).slice(1))).toMatchObject({ phone: "2", phoneOf: "wife", listed: false, phones: undefined });
  });

  it("reads pasted residents and phone numbers", () => {
    expect(parseResidents("1, כהן, 050-1234567, 100\n2\tלוי\n1, כפול\n\n")).toEqual([
      { num: "1", name: "כהן", phone: "050-1234567", opening: 100 },
      { num: "2", name: "לוי", phone: "", opening: 0 },
    ]);
    expect(whatsappNumber("050-1234567")).toBe("972501234567");
    expect(whatsappNumber("123")).toBe("");
  });

  it("turns a file reading into the same debts it showed", () => {
    const reading = sampleReading(NOW);
    let n = 0;
    const { data, changes } = readingChanges(reading, () => `id${n++}`);
    const rows = (kind: string) => changes.filter((c) => c.kind === kind).map((c) => ({ ...c.data, id: c.id }));
    const b = books(rows("account") as unknown as Account[], rows("payment") as unknown as Payment[]);
    b.building.fees = data.fees!;
    expect(b.accounts.map((a) => balance(b, a, NOW))).toEqual(reading.residents.map((r) => readingBalance(reading, r, NOW)));
    expect(b.accounts.map((a) => balance(b, a, NOW))).toEqual([0, 200, 0, 600, 0, 150]);
  });
});
