import { beforeEach, describe, expect, it, vi } from "vitest";
import { storageKeys } from "@/lib/storageKeys";
import {
  createBackup,
  parseBackup,
  previewRestore,
  restoreBackup,
} from "@/lib/dataBackup";
import {
  clearActiveScopedStorageData,
  getScopedStorageKeyForScope,
  readStorageArray,
  setActiveStorageUserScope,
  writeStorage,
} from "@/utils/storage";

beforeEach(() => {
  window.localStorage.clear();
});

describe("backup and restore", () => {
  it("includes all scoped family data, including formerly-unscoped keys (regression)", () => {
    setActiveStorageUserScope("family-a");
    writeStorage(storageKeys.finance, [{ id: "tx-1" }]);
    writeStorage(storageKeys.vehicleProfiles, [{ id: "car-1" }]);
    writeStorage(storageKeys.familyLegacyArchive, [{ id: "archive-1" }]);

    const backup = createBackup();
    const backedUpKeys = Object.keys(backup.entries);

    expect(backedUpKeys).toContain(
      getScopedStorageKeyForScope("family-a", storageKeys.finance)
    );
    expect(backedUpKeys).toContain(
      getScopedStorageKeyForScope("family-a", storageKeys.vehicleProfiles)
    );
    expect(backedUpKeys).toContain(
      getScopedStorageKeyForScope("family-a", storageKeys.familyLegacyArchive)
    );
  });

  it("never exports another family's data", () => {
    setActiveStorageUserScope("family-b");
    writeStorage(storageKeys.finance, [{ id: "other-family-tx" }]);
    setActiveStorageUserScope("family-a");
    writeStorage(storageKeys.finance, [{ id: "my-tx" }]);

    const backup = createBackup();
    const serialized = JSON.stringify(backup.entries);

    expect(serialized).toContain("my-tx");
    expect(serialized).not.toContain("other-family-tx");
  });

  it("round-trips: backup, wipe, restore restores the data", () => {
    setActiveStorageUserScope("family-a");
    writeStorage(storageKeys.vehicleProfiles, [{ id: "car-1" }]);
    writeStorage(storageKeys.tasks, [{ id: "task-1" }]);

    const backup = createBackup();
    clearActiveScopedStorageData();
    expect(readStorageArray(storageKeys.vehicleProfiles, [])).toEqual([]);

    const result = restoreBackup(backup);

    expect(result.ok && result.written).toBeGreaterThanOrEqual(2);
    expect(readStorageArray(storageKeys.vehicleProfiles, [])).toEqual([
      { id: "car-1" },
    ]);
    expect(readStorageArray(storageKeys.tasks, [])).toEqual([{ id: "task-1" }]);
  });

  it("restores a backup taken under another scope into the active scope", () => {
    setActiveStorageUserScope("family-a");
    writeStorage(storageKeys.tasks, [{ id: "task-1" }]);
    const backup = createBackup();

    window.localStorage.clear();
    setActiveStorageUserScope("family-b");
    restoreBackup(backup);

    expect(readStorageArray(storageKeys.tasks, [])).toEqual([{ id: "task-1" }]);
  });

  it("maps legacy unscoped keys from old backups into the active scope", () => {
    // גיבויים מלפני תיקון הבידוד שמרו מפתחות כמו nestly-vehicle-profiles גלובלית.
    const legacyBackup = parseBackup(
      JSON.stringify({
        app: "nestly",
        version: 1,
        exportedAt: "2026-01-01T00:00:00.000Z",
        entries: {
          [storageKeys.vehicleProfiles]: JSON.stringify([{ id: "old-car" }]),
        },
      })
    );

    expect(legacyBackup).not.toBeNull();

    setActiveStorageUserScope("family-a");
    restoreBackup(legacyBackup as NonNullable<typeof legacyBackup>);

    expect(readStorageArray(storageKeys.vehicleProfiles, [])).toEqual([
      { id: "old-car" },
    ]);
    expect(window.localStorage.getItem(storageKeys.vehicleProfiles)).toBeNull();
  });

  it("rejects malformed backup payloads", () => {
    expect(parseBackup("not-json")).toBeNull();
    expect(parseBackup(JSON.stringify({ app: "other", version: 1 }))).toBeNull();
    expect(
      parseBackup(JSON.stringify({ app: "nestly", version: 99, entries: {} }))
    ).toBeNull();
  });

});

const SCOPE = "family-a";
const key = (base: string) => `nestly:${SCOPE}:${base}`;
const fileWith = (entries: Record<string, unknown>, scope?: string) => ({
  app: "nestly" as const,
  version: 1 as const,
  exportedAt: "2026-12-01T00:00:00.000Z",
  scope,
  entries: Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)])),
});
const read = (base: string) => JSON.parse(window.localStorage.getItem(key(base)) ?? "null");
const tx = (id: string, amount: number, title = "סופר") => ({ id, title, category: "סופר", amount, type: "expense", date: "2026-12-01", status: "done" });

describe("restore: verified review findings", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setActiveStorageUserScope(SCOPE);
  });

  it("a. duplicate ids in the file are kept once, also when the area is empty here", () => {
    const file = fileWith({ [storageKeys.tasks]: [{ id: "t1", title: "x" }, { id: "t1", title: "x" }, { id: "t2", title: "y" }] });
    expect(previewRestore(file).areas[0].duplicatesInFile).toBe(1);
    restoreBackup(file, "merge");
    expect(read(storageKeys.tasks).map((t: { id: string }) => t.id)).toEqual(["t1", "t2"]);
  });

  it("b. records without id compare by content, whatever the key order", () => {
    window.localStorage.setItem(key("nestly-universal-inbox"), JSON.stringify([{ a: 1, b: 2 }]));
    const file = fileWith({ "nestly-universal-inbox": [{ b: 2, a: 1 }] });
    expect(previewRestore(file).added).toBe(0);
    expect(previewRestore(file).same).toBe(1);
  });

  it("c. a record that differs (120 here, 5 in the file) is shown as changed and never overwritten by merge", () => {
    window.localStorage.setItem(key(storageKeys.finance), JSON.stringify([tx("e1", 120)]));
    const file = fileWith({ [storageKeys.finance]: [tx("e1", 5), tx("e2", 30)] });
    const preview = previewRestore(file);
    expect(preview).toMatchObject({ added: 1, changed: 1, removed: 0, same: 0 });
    restoreBackup(file, "merge");
    expect(read(storageKeys.finance).map((t: { amount: number }) => t.amount)).toEqual([120, 30]);
  });

  it("c. replace counts what it removes and what it overwrites", () => {
    window.localStorage.setItem(key(storageKeys.finance), JSON.stringify([tx("e1", 120), tx("e3", 7)]));
    const preview = previewRestore(fileWith({ [storageKeys.finance]: [tx("e1", 5)] }));
    expect(preview).toMatchObject({ changed: 1, removed: 1 });
  });

  it("d. a damaged area rejects the whole file and changes nothing", () => {
    const good = [tx("e1", 120)];
    window.localStorage.setItem(key(storageKeys.finance), JSON.stringify(good));
    window.localStorage.setItem(key(storageKeys.tasks), JSON.stringify([{ id: "t1" }]));
    for (const bad of [
      { [storageKeys.finance]: [{ id: "e9", amount: "lots" }], [storageKeys.tasks]: [{ id: "t2" }] },
      { [storageKeys.finance]: { not: "a list" } },
      { [storageKeys.tasks]: [{ id: "t2" }, "loose text"] },
    ]) {
      const file = fileWith(bad);
      expect(previewRestore(file).invalid.length).toBeGreaterThan(0);
      expect(restoreBackup(file, "replace")).toEqual({ ok: false, reason: "invalid", rolledBack: true });
    }
    const raw = fileWith({});
    raw.entries[storageKeys.finance] = "{not json";
    expect(restoreBackup(raw, "merge").ok).toBe(false);
    expect(read(storageKeys.finance)).toEqual(good);
    expect(read(storageKeys.tasks)).toEqual([{ id: "t1" }]);
  });

  it("e. only family data areas are restored — never system, sync or permission keys", () => {
    const file = fileWith({
      "nestly-active-user-scope": "someone-else",
      "nestly-sync-shadow:abc": { x: 1 },
      [storageKeys.permissions]: [{ id: "p", role: "owner" }],
      [`nestly:other:${storageKeys.tasks}`]: [{ id: "t1" }],
    });
    const preview = previewRestore(file);
    expect(preview.ignored).toBe(3);
    restoreBackup(file, "merge");
    expect(window.localStorage.getItem("nestly-active-user-scope")).toBe(SCOPE);
    expect(window.localStorage.getItem("nestly-sync-shadow:abc")).toBeNull();
    expect(window.localStorage.getItem(key("beit-cohen-shor-permissions"))).toBeNull();
    expect(read(storageKeys.tasks)).toEqual([{ id: "t1" }]);
  });

  it("e. a file from another family space is marked as such", () => {
    expect(previewRestore(fileWith({ [storageKeys.tasks]: [] }, "family-b")).otherSpace).toBe(true);
    expect(previewRestore(fileWith({ [storageKeys.tasks]: [] }, SCOPE)).otherSpace).toBe(false);
  });

  it("f. a write that fails midway frees space first and verifiably puts everything back", () => {
    window.localStorage.setItem(key(storageKeys.tasks), JSON.stringify([{ id: "old" }]));
    const file = fileWith({
      [storageKeys.tasks]: [{ id: "new" }],
      [storageKeys.shopping]: [{ id: "s" }],
      [storageKeys.receipts]: [{ id: "r", merchant: "מכולת", date: "2026-12-01", total: 1, items: [] }],
    });
    const original = Storage.prototype.setItem;
    let calls = 0;
    // The third write fails, and so would any write that needs more space than was there.
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      calls += 1;
      if (calls === 3) throw new Error("quota");
      return original.call(this, k, v);
    });
    const result = restoreBackup(file, "replace");
    spy.mockRestore();
    expect(result).toEqual({ ok: false, reason: "storage", rolledBack: true });
    expect(read(storageKeys.tasks)).toEqual([{ id: "old" }]);
    expect(window.localStorage.getItem(key(storageKeys.shopping))).toBeNull();
  });

  it("f. reports honestly when the old values could not be put back", () => {
    window.localStorage.setItem(key(storageKeys.tasks), JSON.stringify([{ id: "old" }]));
    const file = fileWith({ [storageKeys.tasks]: [{ id: "new" }], [storageKeys.shopping]: [{ id: "s" }] });
    const original = Storage.prototype.setItem;
    let calls = 0;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      calls += 1;
      if (calls >= 2) throw new Error("quota"); // the second write and every restore write fail
      return original.call(this, k, v);
    });
    const result = restoreBackup(file, "replace");
    spy.mockRestore();
    expect(result).toEqual({ ok: false, reason: "storage", rolledBack: false });
  });

  it("merge adds only what is missing and is idempotent; a setting that exists stays", () => {
    window.localStorage.setItem(key(storageKeys.tasks), JSON.stringify([{ id: "a", v: "local-edit" }, { id: "b" }]));
    const budget = (amount: number) => [{ id: "monthly", amount, updatedAt: "2026-12-01T00:00:00Z" }];
    window.localStorage.setItem(key(storageKeys.financeBudget), JSON.stringify(budget(5000)));
    const file = fileWith({ [storageKeys.tasks]: [{ id: "a", v: "old" }, { id: "c" }], [storageKeys.financeBudget]: budget(100) });
    const first = restoreBackup(file, "merge");
    expect(first).toEqual({ ok: true, written: 1, added: 1 });
    expect(read(storageKeys.tasks)).toEqual([{ id: "a", v: "local-edit" }, { id: "b" }, { id: "c" }]);
    expect(read(storageKeys.financeBudget)).toEqual(budget(5000));
    expect(restoreBackup(file, "merge")).toEqual({ ok: true, written: 0, added: 0 });
  });

  it("replace takes the file's areas as they are", () => {
    window.localStorage.setItem(key(storageKeys.tasks), JSON.stringify([{ id: "a" }, { id: "b" }]));
    restoreBackup(fileWith({ [storageKeys.tasks]: [{ id: "c" }] }), "replace");
    expect(read(storageKeys.tasks)).toEqual([{ id: "c" }]);
  });

  it("round 3: list areas are checked on an empty device too", () => {
    for (const bad of [{ [storageKeys.finance]: { not: "a list" } }, { [storageKeys.finance]: [{ title: "no id", amount: 5 }] }]) {
      expect(previewRestore(fileWith(bad)).invalid).toEqual([storageKeys.finance]);
      expect(restoreBackup(fileWith(bad), "merge").ok).toBe(false);
    }
    expect(window.localStorage.getItem(key(storageKeys.finance))).toBeNull();
  });

  it("round 3: a receipt without a valid date or merchant is rejected", () => {
    const receipt = { id: "r1", merchant: "מכולת", date: "2026-12-01", total: 10, items: [{ name: "חלב", quantity: 1 }] };
    expect(previewRestore(fileWith({ [storageKeys.receipts]: [receipt] })).invalid).toEqual([]);
    for (const broken of [{ ...receipt, date: "אתמול" }, { ...receipt, date: "2026-13-45" }, { ...receipt, merchant: undefined }, { ...receipt, items: [{}] }]) {
      expect(previewRestore(fileWith({ [storageKeys.receipts]: [broken] })).invalid).toEqual([storageKeys.receipts]);
    }
  });

  it("round 3: the same id with different content in one file is a conflict, not silently dropped", () => {
    const file = fileWith({ [storageKeys.finance]: [tx("e1", 120), tx("e1", 5)] });
    expect(previewRestore(file).conflicting).toEqual([storageKeys.finance]);
    expect(restoreBackup(file, "merge")).toEqual({ ok: false, reason: "invalid", rolledBack: true });
    expect(window.localStorage.getItem(key(storageKeys.finance))).toBeNull();
  });

  it("round 4: keys of another space than the file's, or of two spaces, are never mixed in", () => {
    const mixed = fileWith(
      { [`nestly:family-x:${storageKeys.tasks}`]: [{ id: "x" }], [`nestly:family-y:${storageKeys.shopping}`]: [{ id: "y" }] },
      "family-x"
    );
    expect(previewRestore(mixed).mixedSpaces).toBe(true);
    expect(restoreBackup(mixed, "merge")).toEqual({ ok: false, reason: "invalid", rolledBack: true });
    const noScope = fileWith({ [`nestly:family-x:${storageKeys.tasks}`]: [{ id: "x" }], [`nestly:family-y:${storageKeys.shopping}`]: [{ id: "y" }] });
    expect(previewRestore(noScope).mixedSpaces).toBe(true);
    expect(window.localStorage.length).toBe(1); // only the active-scope marker
  });

  it("round 4: a file with no scope but keys of another family is marked as another space", () => {
    const file = fileWith({ [`nestly:family-x:${storageKeys.tasks}`]: [{ id: "x" }] });
    const preview = previewRestore(file);
    expect(preview.otherSpace).toBe(true);
    expect(preview.mixedSpaces).toBe(false);
  });

  it("round 4: old backups still restore (no scope, global keys; matching scope)", () => {
    const old = fileWith({ [storageKeys.tasks]: [{ id: "t1" }], [storageKeys.shopping]: [{ id: "s1" }] });
    expect(previewRestore(old)).toMatchObject({ added: 2, otherSpace: false, mixedSpaces: false, invalid: [] });
    const same = fileWith({ [`nestly:${SCOPE}:${storageKeys.tasks}`]: [{ id: "t1" }] }, SCOPE);
    expect(previewRestore(same)).toMatchObject({ added: 1, otherSpace: false, mixedSpaces: false });
    expect(restoreBackup(old, "merge")).toMatchObject({ ok: true, added: 2 });
  });

  it("round 4: impossible calendar dates are rejected, ordinary ones pass", () => {
    const receipt = { id: "r1", merchant: "מכולת", date: "2026-02-31", total: 10, items: [{ name: "חלב", quantity: 1 }] };
    expect(previewRestore(fileWith({ [storageKeys.receipts]: [receipt] })).invalid).toEqual([storageKeys.receipts]);
    expect(previewRestore(fileWith({ [storageKeys.receipts]: [{ ...receipt, date: "2028-02-29" }] })).invalid).toEqual([]);
    expect(previewRestore(fileWith({ [storageKeys.receipts]: [{ ...receipt, date: "2027-02-29" }] })).invalid).toEqual([storageKeys.receipts]);
    expect(previewRestore(fileWith({ [storageKeys.finance]: [{ ...tx("e1", 5), date: "2026-04-31" }] })).invalid).toEqual([storageKeys.finance]);
    expect(previewRestore(fileWith({ [storageKeys.finance]: [tx("e1", 5)] })).invalid).toEqual([]);
  });

  it("round 6: an approval made in family A does not write after a switch to family B", () => {
    const file = fileWith({ [storageKeys.tasks]: [{ id: "t1" }] });
    const preview = previewRestore(file);
    setActiveStorageUserScope("family-b");
    expect(restoreBackup(file, "merge", preview.context)).toEqual({ ok: false, reason: "changed", rolledBack: true });
    expect(window.localStorage.getItem(`nestly:family-b:${storageKeys.tasks}`)).toBeNull();
  });

  it("round 6: a write from another tab after the preview needs a new approval", () => {
    const file = fileWith({ [storageKeys.tasks]: [{ id: "t1" }] });
    const preview = previewRestore(file);
    window.localStorage.setItem(key(storageKeys.tasks), JSON.stringify([{ id: "other-tab" }]));
    expect(restoreBackup(file, "merge", preview.context)).toEqual({ ok: false, reason: "changed", rolledBack: true });
    expect(read(storageKeys.tasks)).toEqual([{ id: "other-tab" }]);
    // Unchanged context: the approved restore goes ahead.
    const fresh = previewRestore(file);
    expect(restoreBackup(file, "merge", fresh.context)).toMatchObject({ ok: true, added: 1 });
  });

  const receiptWith = (photos: string[]) => ({
    id: "r1", merchant: "מכולת", date: "2026-12-01", total: 10, items: [{ name: "חלב", quantity: 1 }], photos,
  });

  it("round 7: photo links of another family are not restored; own and device links stay", () => {
    setActiveStorageUserScope("family-mine");
    const file = fileWith({
      [storageKeys.receipts]: [receiptWith(["family-other/r1-1.jpg", "other/r1-1.jpg"]), { ...receiptWith(["mine/r2-1.jpg", "local:r2-1"]), id: "r2" }],
    });
    expect(previewRestore(file).photoLinksDropped).toBe(2);
    restoreBackup(file, "merge");
    const stored = JSON.parse(window.localStorage.getItem("nestly:family-mine:" + storageKeys.receipts) as string);
    expect(stored.find((r: { id: string }) => r.id === "r1").photos).toBeUndefined();
    expect(stored.find((r: { id: string }) => r.id === "r2").photos).toEqual(["mine/r2-1.jpg", "local:r2-1"]);
  });

  it("round 7: budget and set-aside are lists — an object is rejected on an empty device, a real list passes", () => {
    for (const area of [storageKeys.financeBudget, storageKeys.financeSetAside]) {
      expect(previewRestore(fileWith({ [area]: { amount: 5000 } })).invalid).toEqual([area]);
    }
    const budget = [{ id: "monthly", amount: 5000, updatedAt: "2026-12-01T00:00:00Z" }];
    expect(previewRestore(fileWith({ [storageKeys.financeBudget]: budget })).invalid).toEqual([]);
    expect(previewRestore(fileWith({ [storageKeys.financeBudget]: [{ id: "monthly", amount: -3, updatedAt: "x" }] })).invalid).toEqual([storageKeys.financeBudget]);
    const maaser = [{ id: "maaser", kind: "maaser", percent: 10, startMonth: "2026-12" }];
    expect(previewRestore(fileWith({ [storageKeys.financeSetAside]: maaser })).invalid).toEqual([]);
    expect(restoreBackup(fileWith({ [storageKeys.financeBudget]: budget }), "merge")).toMatchObject({ ok: true });
    expect(read(storageKeys.financeBudget)).toEqual(budget);
  });

  it("round 8: a failed first write never touches the original value", () => {
    window.localStorage.setItem(key(storageKeys.tasks), JSON.stringify([{ id: "old" }]));
    const original = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.endsWith(storageKeys.tasks) && v.includes("new")) throw new Error("quota");
      return original.call(this, k, v);
    });
    const result = restoreBackup(fileWith({ [storageKeys.tasks]: [{ id: "new" }] }), "replace");
    spy.mockRestore();
    expect(result).toEqual({ ok: false, reason: "storage", rolledBack: true });
    expect(read(storageKeys.tasks)).toEqual([{ id: "old" }]);
  });

  it("round 8: when every write fails, every original value is kept", () => {
    window.localStorage.setItem(key(storageKeys.tasks), JSON.stringify([{ id: "t-old" }]));
    window.localStorage.setItem(key(storageKeys.shopping), JSON.stringify([{ id: "s-old" }]));
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const result = restoreBackup(fileWith({ [storageKeys.tasks]: [{ id: "t" }], [storageKeys.shopping]: [{ id: "s" }] }), "replace");
    spy.mockRestore();
    expect(result).toEqual({ ok: false, reason: "storage", rolledBack: true });
    expect(read(storageKeys.tasks)).toEqual([{ id: "t-old" }]);
    expect(read(storageKeys.shopping)).toEqual([{ id: "s-old" }]);
  });

  it("round 8: a failure midway puts back what was written and keeps what was not touched", () => {
    window.localStorage.setItem(key(storageKeys.tasks), JSON.stringify([{ id: "t-old" }]));
    window.localStorage.setItem(key(storageKeys.shopping), JSON.stringify([{ id: "s-old" }]));
    const original = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.endsWith(storageKeys.shopping) && v.includes('"s"')) throw new Error("quota");
      return original.call(this, k, v);
    });
    const result = restoreBackup(fileWith({ [storageKeys.tasks]: [{ id: "t" }], [storageKeys.shopping]: [{ id: "s" }] }), "replace");
    spy.mockRestore();
    expect(result).toEqual({ ok: false, reason: "storage", rolledBack: true });
    expect(read(storageKeys.tasks)).toEqual([{ id: "t-old" }]);
    expect(read(storageKeys.shopping)).toEqual([{ id: "s-old" }]);
  });
});

