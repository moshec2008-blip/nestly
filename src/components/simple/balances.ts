import { debtLeft, summarize, type Asset, type Debt, type Loan, type WealthItem } from "@/components/simple/wealth";
import { personBalances, type LoanEntry } from "@/components/simple/loans";

/**
 * One list of what the family owes and is owed, from the three places it can be
 * written down today: the loans ledger (one line per movement), private debts
 * in the old balances area, and bank loans. Each open balance is counted once.
 * An old private debt that carries the same name as someone in the ledger might
 * be the same debt; it is not counted until the family says so (`Debt.dup`).
 */
export type BalanceRow = {
  key: string;
  source: "ledger" | "debt" | "loan";
  /** Person or body. */
  name: string;
  /** Positive: owes us. Negative: we owe. */
  balance: number;
  expected: number;
  /** Might be the same debt as a ledger person; shown, not counted. */
  maybeDuplicate: boolean;
  debt?: Debt;
  loan?: Loan;
};

export type BalancesSummary = {
  assets: number;
  owedToUs: number;
  weOwe: number;
  /** What we have, plus what we are owed, minus what we owe. */
  net: number;
  monthlyRepayments: number;
  rows: BalanceRow[];
  maybeDuplicates: BalanceRow[];
};

export const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, " ") === b.trim().replace(/\s+/g, " ");
const round = (value: number) => Math.round(value * 100) / 100;

export function summarizeBalances(items: WealthItem[], entries: LoanEntry[]): BalancesSummary {
  const assets = items.filter((item): item is Asset => item.kind === "asset").reduce((sum, item) => sum + item.amount, 0);
  const ledger = personBalances(entries);
  const ledgerNames = ledger.map((row) => row.person);

  const rows: BalanceRow[] = [];
  const maybeDuplicates: BalanceRow[] = [];

  for (const row of ledger) {
    if (row.balance === 0 && row.expectedToUs === 0 && row.expectedFromUs === 0) continue;
    rows.push({ key: `ledger:${row.person}`, source: "ledger", name: row.person, balance: row.balance, expected: row.expectedToUs - row.expectedFromUs, maybeDuplicate: false });
  }

  for (const item of items) {
    if (item.kind === "debt") {
      const left = debtLeft(item);
      if (left <= 0 || item.dup === "same") continue;
      const row: BalanceRow = {
        key: `debt:${item.id}`,
        source: "debt",
        name: item.person,
        balance: item.direction === "owed-to-us" ? left : -left,
        expected: 0,
        maybeDuplicate: item.dup === undefined && ledgerNames.some((name) => sameName(name, item.person)),
        debt: item,
      };
      (row.maybeDuplicate ? maybeDuplicates : rows).push(row);
    }
    if (item.kind === "loan" && item.amount > 0) {
      rows.push({ key: `loan:${item.id}`, source: "loan", name: item.title, balance: -item.amount, expected: 0, maybeDuplicate: false, loan: item });
    }
  }

  rows.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance) || a.name.localeCompare(b.name, "he"));

  const owedToUs = round(rows.filter((row) => row.balance > 0).reduce((sum, row) => sum + row.balance, 0));
  const weOwe = round(rows.filter((row) => row.balance < 0).reduce((sum, row) => sum - row.balance, 0));
  return {
    assets: round(assets),
    owedToUs,
    weOwe,
    net: round(assets + owedToUs - weOwe),
    monthlyRepayments: summarize(items).monthlyRepayments,
    rows,
    maybeDuplicates,
  };
}

/** The pages of the family ledger: people apart from the bank, so a mortgage does not bury a friend. */
export function ledgerPages(rows: BalanceRow[]) {
  const people = rows.filter((row) => row.source !== "loan");
  // A row can be settled and still have a repayment expected; it goes to the side that is expected.
  const side = (row: BalanceRow) => row.balance || row.expected;
  return {
    toUs: people.filter((row) => side(row) >= 0),
    fromUs: people.filter((row) => side(row) < 0),
    bank: rows.filter((row) => row.source === "loan"),
  };
}

/** How much of a loan was repaid. Null when the original amount is not known, or nothing was repaid yet. */
export function loanProgress(loan: Pick<Loan, "amount" | "originalAmount">): { repaid: number; original: number; percent: number } | null {
  const original = loan.originalAmount ?? 0;
  const repaid = round(original - loan.amount);
  if (repaid <= 0) return null;
  return { repaid, original, percent: (repaid / original) * 100 };
}
