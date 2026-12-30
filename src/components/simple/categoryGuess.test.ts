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
    expect(guessExpenseCategory("שופרסל", [])).toBe("סופר");
    expect(guessExpenseCategory("תרופות", [])).toBe("בריאות");
    expect(guessExpenseCategory("תרומה לישיבה", [])).toBe("צדקה");
  });
  it("returns null when unsure or empty", () => {
    expect(guessExpenseCategory("", [])).toBeNull();
    expect(guessExpenseCategory("משהו", [])).toBeNull();
  });
  it("files eating out under אוכל בחוץ, not the supermarket", () => {
    for (const meal of ["פיצה", "פלאפל", "שווארמה", "מסעדה", "בית קפה"]) {
      expect(guessExpenseCategory(meal, [])).toBe("אוכל בחוץ");
    }
    expect(guessExpenseCategory("שופרסל", [])).toBe("סופר");
  });
});

import { splitAmountLine } from "./categoryGuess";

describe("splitAmountLine", () => {
  it("takes the amount out of a short line", () => {
    expect(splitAmountLine("דלק 120")).toEqual({ amount: "120", title: "דלק" });
    expect(splitAmountLine("35 פלאפל")).toEqual({ amount: "35", title: "פלאפל" });
    expect(splitAmountLine("שופרסל 350.5 ש\"ח")).toEqual({ amount: "350.5", title: "שופרסל" });
  });
  it("leaves lines without a number alone", () => {
    expect(splitAmountLine("חשמל")).toBeNull();
  });
});

import { paymentFromTask } from "./categoryGuess";

describe("paymentFromTask", () => {
  it("recognises payment tasks and keeps what was paid for", () => {
    expect(paymentFromTask("לשלם ארנונה")).toBe("ארנונה");
    expect(paymentFromTask("לשלם את חשבון החשמל")).toBe("חשבון החשמל");
    expect(paymentFromTask("לחדש ביטוח רכב")).toBe("ביטוח רכב");
  });
  it("ignores ordinary tasks", () => {
    expect(paymentFromTask("לקנות מתנה לסבתא")).toBeNull();
    expect(paymentFromTask("רופא שיניים")).toBeNull();
  });
});

import { refineImportedCategory } from "./categoryGuess";

describe("refineImportedCategory", () => {
  it("follows the family's earlier choice for the business", () => {
    expect(refineImportedCategory("פז 123", "רכב", [tx("פז", "חשבונות")])).toBe("חשבונות");
  });
  it("recognises giving even when the reader guessed otherwise", () => {
    expect(refineImportedCategory("תרומה קופת העיר", "אחר", [])).toBe("צדקה");
    expect(refineImportedCategory("קופת רבי מאיר בעל הנס", "חשבונות", [])).toBe("צדקה");
  });
  it("keeps the reader's category unless it was אחר", () => {
    expect(refineImportedCategory("סופר פארם", "בריאות", [])).toBe("בריאות");
    expect(refineImportedCategory("דלק סונול", "אחר", [])).toBe("רכב");
  });
});

describe("expenses of a trip do not teach the everyday category", () => {
  const onTrip = (title: string, date: string) => ({ ...tx(title, "טיולים", date), tripId: "t1", tripCategory: "תחבורה" }) as FinanceTransaction;
  it("fuel bought on a trip is still fuel afterwards", () => {
    expect(guessExpenseCategory("דלק", [onTrip("דלק", "2026-12-20")])).toBe("רכב");
  });
  it("goes back to the last ordinary choice", () => {
    expect(guessExpenseCategory("פז", [tx("פז", "חשבונות", "2026-11-01"), onTrip("פז", "2026-12-20")])).toBe("חשבונות");
  });
  it("keeps a trips category the family chose itself", () => {
    expect(guessExpenseCategory("צימר", [tx("צימר", "טיולים")])).toBe("טיולים");
  });
  it("is not learned by a refund's or a statement's line either", () => {
    expect(refineImportedCategory("דלק סונול", "רכב", [onTrip("דלק סונול", "2026-12-20")])).toBe("רכב");
  });
});
