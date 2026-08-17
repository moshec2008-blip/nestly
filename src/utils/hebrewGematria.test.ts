import { describe, expect, it } from "vitest";
import { toHebrewGematria } from "@/utils/hebrewGematria";

describe("toHebrewGematria", () => {
  it("returns an empty string for non-positive or non-finite input", () => {
    expect(toHebrewGematria(0)).toBe("");
    expect(toHebrewGematria(-5)).toBe("");
    expect(toHebrewGematria(Number.NaN)).toBe("");
    expect(toHebrewGematria(Number.POSITIVE_INFINITY)).toBe("");
  });

  it("truncates non-integer input before converting", () => {
    expect(toHebrewGematria(15.9)).toBe(toHebrewGematria(15));
  });

  it("renders single-letter values with a geresh", () => {
    expect(toHebrewGematria(1)).toBe("א'");
    expect(toHebrewGematria(5)).toBe("ה'");
    expect(toHebrewGematria(10)).toBe("י'");
    expect(toHebrewGematria(20)).toBe("כ'");
    expect(toHebrewGematria(30)).toBe("ל'");
  });

  it("renders multi-letter values with a gershayim before the last letter", () => {
    expect(toHebrewGematria(11)).toBe('י"א');
    expect(toHebrewGematria(12)).toBe('י"ב');
    expect(toHebrewGematria(21)).toBe('כ"א');
  });

  it("avoids spelling out God's name for 15 and 16", () => {
    expect(toHebrewGematria(15)).toBe('ט"ו');
    expect(toHebrewGematria(16)).toBe('ט"ז');
  });

  it("renders a full Hebrew year correctly (5786 without the thousands digit)", () => {
    expect(toHebrewGematria(5786 % 1000)).toBe('תשפ"ו');
  });

  it("greedily combines letter values largest-first", () => {
    expect(toHebrewGematria(400)).toBe("ת'");
    expect(toHebrewGematria(499)).toBe('תצ"ט');
    expect(toHebrewGematria(500)).toBe('ת"ק');
  });
});
