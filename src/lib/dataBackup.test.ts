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

    const restoredCount = restoreBackup(backup);

    expect(restoredCount).toBeGreaterThanOrEqual(2);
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

  it("leaves no partial restore when a write fails midway", () => {
    window.localStorage.setItem("nestly-a", "old-a");
    const backup = {
      app: "nestly" as const,
      version: 1 as const,
      exportedAt: "",
      entries: { "nestly-a": "new-a", "nestly-b": "new-b", "nestly-c": "new-c" },
    };
    const original = Storage.prototype.setItem;
    let calls = 0;
    const spy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function (this: Storage, k: string, v: string) {
        calls += 1;
        if (calls === 3) throw new Error("quota");
        return original.call(this, k, v);
      });

    expect(restoreBackup(backup)).toBeNull();
    spy.mockRestore();
    expect(window.localStorage.getItem("nestly-a")).toBe("old-a");
    expect(window.localStorage.getItem("nestly-b")).toBeNull();
    expect(window.localStorage.getItem("nestly-c")).toBeNull();
  });
});

describe("restore preview and merge mode", () => {
  const backupWith = (entries: Record<string, string>) => ({
    app: "nestly" as const,
    version: 1 as const,
    exportedAt: "2026-12-01T00:00:00.000Z",
    entries,
  });

  it("merge adds only missing records, keeps existing ones, and is idempotent", () => {
    window.localStorage.setItem(
      "nestly-x",
      JSON.stringify([{ id: "a", v: "local-edit" }, { id: "b" }])
    );
    const backup = backupWith({
      "nestly-x": JSON.stringify([{ id: "a", v: "old" }, { id: "c" }, { id: "d" }]),
    });

    expect(previewRestore(backup).totalAddedInMerge).toBe(2);
    expect(previewRestore(backup).totalLostInReplace).toBe(1);

    restoreBackup(backup, "merge");
    const after = JSON.parse(window.localStorage.getItem("nestly-x") as string);
    expect(after.map((i: { id: string }) => i.id)).toEqual(["a", "b", "c", "d"]);
    expect(after[0].v).toBe("local-edit");

    // שחזור שני של אותו קובץ לא מכפיל כלום ולא כותב
    expect(previewRestore(backup).totalAddedInMerge).toBe(0);
    expect(restoreBackup(backup, "merge")).toBe(0);
    expect(JSON.parse(window.localStorage.getItem("nestly-x") as string)).toHaveLength(4);
  });

  it("merge dedupes id-less items by content and keeps non-list settings", () => {
    window.localStorage.setItem("nestly-list", JSON.stringify(["x", "y"]));
    window.localStorage.setItem("nestly-setting", JSON.stringify({ on: true }));
    const backup = backupWith({
      "nestly-list": JSON.stringify(["y", "z"]),
      "nestly-setting": JSON.stringify({ on: false }),
      "nestly-new": JSON.stringify([{ id: "n1" }]),
    });

    restoreBackup(backup, "merge");
    expect(JSON.parse(window.localStorage.getItem("nestly-list") as string)).toEqual(["x", "y", "z"]);
    expect(window.localStorage.getItem("nestly-setting")).toBe(JSON.stringify({ on: true }));
    expect(JSON.parse(window.localStorage.getItem("nestly-new") as string)).toEqual([{ id: "n1" }]);
  });

  it("replace still replaces whole keys", () => {
    window.localStorage.setItem("nestly-x", JSON.stringify([{ id: "a" }, { id: "b" }]));
    restoreBackup(backupWith({ "nestly-x": JSON.stringify([{ id: "c" }]) }), "replace");
    expect(JSON.parse(window.localStorage.getItem("nestly-x") as string)).toEqual([{ id: "c" }]);
  });
});
