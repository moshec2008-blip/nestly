import { describe, expect, it } from "vitest";
import { balanceSentence, formatLoanDate, formatShekels, loanTotals, personBalances, topicBalances, type LoanEntry } from "@/components/simple/loans";
import { buildLoansReport } from "@/components/simple/loansReport";

let n = 0;
function line(kind: LoanEntry["kind"], person: string, amount: number, extra: Partial<LoanEntry> = {}): LoanEntry {
  n += 1;
  return { id: `l${n}`, kind, person, topic: "", amount, date: "2026-01-01", method: "מזומן", createdAt: `2026-01-01T00:00:${String(n).padStart(2, "0")}Z`, updatedAt: "", ...extra };
}

// Fictional sample only (see CLAUDE.md): משפחת ישראלי.
const sample: LoanEntry[] = [
  line("lent", "דני", 4000, { topic: "רכב" }),
  line("got", "דני", 1600, { topic: "רכב" }),
  line("lent", "דני", 250.5, { topic: "טלפון", date: "" }),
  line("got", "דני", 500, { topic: "רכב", method: "קיזוז", via: "רותי" }),
  line("borrowed", "רותי", 1000),
  line("repaid", "רותי", 300),
  line("expected", "דני", 800, { direction: "to-us", topic: "רכב" }),
  line("expected", "רותי", 700, { direction: "from-us", closed: true }),
];

describe("loans ledger", () => {
  it("keeps a balance per person in both directions, with agorot", () => {
    const rows = personBalances(sample);
    const dani = rows.find((row) => row.person === "דני")!;
    const ruti = rows.find((row) => row.person === "רותי")!;
    expect(dani.balance).toBe(2150.5);
    expect(dani.expectedToUs).toBe(800);
    expect(ruti.balance).toBe(-700);
    expect(ruti.expectedFromUs).toBe(0); // closed reminders don't count
  });

  it("sums what is owed to us and what we owe", () => {
    expect(loanTotals(sample)).toEqual({ owedToUs: 2150.5, weOwe: 700, expectedToUs: 800, expectedFromUs: 0, open: 2 });
  });

  it("splits a person's balance by topic", () => {
    const topics = topicBalances(sample, "דני");
    expect(topics.find((row) => row.topic === "רכב")!.balance).toBe(1900);
    expect(topics.find((row) => row.topic === "טלפון")!.balance).toBe(250.5);
  });

  it("says the balance in plain words", () => {
    expect(balanceSentence("דני", 2150.5, formatShekels)).toContain("דני חייב לנו");
    expect(balanceSentence("רותי", -700, formatShekels)).toContain("אנחנו חייבים לרותי");
    expect(balanceSentence("דני", 0, formatShekels)).toContain("אין חוב פתוח");
    expect(formatShekels(250)).not.toContain(".");
  });

  it("exports a summary and every line", () => {
    const [summary, lines] = buildLoansReport(sample);
    expect(summary.data).toHaveLength(3);
    expect(lines.data).toHaveLength(sample.length + 1);
    expect(lines.data[lines.data.length - 1]?.[0]).toEqual({ value: "אין תאריך", type: String });
  });
});

describe("loan dates", () => {
  it("shows the full year and the Hebrew date", () => {
    expect(formatLoanDate("2026-01-18")).toBe('18.01.2026 · כ"ט בטבת תשפ"ו');
    expect(formatLoanDate("2026-01-20")).toBe("20.01.2026 · ב' בשבט תשפ\"ו");
    expect(formatLoanDate("2025-11-28")).toBe("28.11.2025 · ח' בכסלו תשפ\"ו");
    expect(formatLoanDate("")).toBe("");
  });
});
