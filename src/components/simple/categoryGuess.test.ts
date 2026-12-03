import { describe, expect, it } from "vitest";
import type { FinanceTransaction } from "@/data/finance";
import { guessExpenseCategory } from "./categoryGuess";

const tx = (title: string, category: string, date = "2026-11-01"): FinanceTransaction =>
  ({ id: title + date, title, category, amount: 10, type: "expense", date, status: "done" }) as FinanceTransaction;

describe("guessExpenseCategory", () => {
  it("prefers what the family chose before for the same business", () => {
    expect(guessExpenseCategory("פז 123", [tx("פז", "אחר", "2026-10-01"), tx("פז", "חשבונות", "2026-11-01")])).toBe("חשבונות");
  });
  it("falls back to common words", () => {
    expect(guessExpenseCategory("דלק", [])).toBe("רכב");
    expect(guessExpenseCategory("חשבון חשמל", [])).toBe("חשבונות");
    expect(guessExpenseCategory("פלאפל", [])).toBe("סופר");
    expect(guessExpenseCategory("תרופות", [])).toBe("בריאות");
  });
  it("returns null when unsure or empty", () => {
    expect(guessExpenseCategory("", [])).toBeNull();
    expect(guessExpenseCategory("משהו", [])).toBeNull();
  });
});
