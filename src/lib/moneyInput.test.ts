import { describe, expect, it } from "vitest";
import { parseMoneyInput } from "@/lib/moneyInput";

describe("parseMoneyInput", () => {
  it.each([
    ["24,50", 24.5],
    ["24.50", 24.5],
    ["24,5", 24.5],
    ["120", 120],
    ["₪ 35", 35],
    ["1,200", 1200],
    ["1,200.50", 1200.5],
    ["1.200,50", 1200.5],
    ["12,345,678", 12345678],
    ["24,505", 24505],
    ["0.1", 0.1],
    [" 99.90 ", 99.9],
    ["35 ₪", 35],
    ["35₪", 35],
    ["\u200f120.50 \u200f₪", 120.5],
    ["0,12", 0.12],
  ])("%s → %s", (text, expected) => {
    expect(parseMoneyInput(text)).toBe(expected);
  });

  it.each(["", "-24", "−5", "1.200", "1,2,3", "5,", "abc", "12a", "1,20,000", "1.200.50", ",5", "0,125", "2₪4", "1 2", "12\n34", "1 200", "₪₪5"])(
    "rejects %s",
    (text) => {
      expect(parseMoneyInput(text)).toBeNaN();
    }
  );

  it("regression: 24,50 is never 2450", () => {
    expect(parseMoneyInput("24,50")).not.toBe(2450);
  });
});

describe("parseMoneyField", () => {
  it("treats an empty optional field as 0 and still rejects bad input", async () => {
    const { parseMoneyField } = await import("@/lib/moneyInput");
    expect(parseMoneyField("")).toBe(0);
    expect(parseMoneyField("  ")).toBe(0);
    expect(parseMoneyField("24,50")).toBe(24.5);
    expect(parseMoneyField("-3")).toBeNaN();
  });
});
