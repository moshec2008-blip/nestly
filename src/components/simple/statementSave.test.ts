import { afterEach, describe, expect, it, vi } from "vitest";
import { addStatementLines } from "./data";

const KEY = "nestly:test-family:beit-cohen-shor-finance-transactions";
const line = { type: "expense" as const, amount: 42, title: "פז", category: "רכב", date: "2026-12-01" };

describe("statement import save (regression)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reports failure (null), saves nothing, and a retry saves each line once", () => {
    window.localStorage.clear();
    window.localStorage.setItem("nestly-active-user-scope", "test-family");
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(addStatementLines([line])).toBeNull();
    spy.mockRestore();
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(addStatementLines([line])).toBe(1);
    expect(JSON.parse(window.localStorage.getItem(KEY) as string)).toHaveLength(1);
  });
});
