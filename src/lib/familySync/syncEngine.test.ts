import { describe, expect, it } from "vitest";
import { canonicalJson, mergeArrays, SYNCED_KEYS } from "./syncEngine";
import { storageKeys } from "@/lib/storageKeys";

describe("canonicalJson", () => {
  it("ignores object key order so jsonb round-trips compare equal", () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] })).toBe(
      canonicalJson({ a: [{ c: 3, d: 2 }], b: 1 })
    );
  });

  it("drops undefined fields like JSON.stringify", () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
  });
});

describe("mergeArrays", () => {
  const milk = { id: "1", name: "חלב", done: false };
  const bread = { id: "2", name: "לחם", done: false };

  it("keeps additions from both sides", () => {
    const merged = mergeArrays(
      [milk],
      [milk, bread],
      [milk, { id: "3", name: "ביצים" }]
    );
    expect(merged.map((item) => (item as { id: string }).id).sort()).toEqual([
      "1",
      "2",
      "3",
    ]);
  });

  it("applies a remote deletion of an item the local side did not touch", () => {
    expect(mergeArrays([milk, bread], [milk, bread], [bread])).toEqual([bread]);
  });

  it("keeps a local edit over the remote copy of the same item", () => {
    const localMilk = { ...milk, done: true };
    expect(mergeArrays([milk], [localMilk], [milk])).toEqual([localMilk]);
  });

  it("takes the remote edit when the local item is unchanged", () => {
    const remoteMilk = { ...milk, name: "חלב 3%" };
    expect(mergeArrays([milk], [milk], [remoteMilk])).toEqual([remoteMilk]);
  });
});

describe("SYNCED_KEYS", () => {
  it("shares family data but keeps device preferences private", () => {
    expect(SYNCED_KEYS).toContain(storageKeys.shopping);
    expect(SYNCED_KEYS).toContain(storageKeys.finance);
    expect(SYNCED_KEYS).not.toContain(storageKeys.appSettings);
    expect(SYNCED_KEYS).not.toContain(storageKeys.personalization);
  });
});
