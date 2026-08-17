import { beforeEach, describe, expect, it } from "vitest";
import { createScopedStorageService } from "@/lib/scopedStorageService";
import { setActiveStorageUserScope } from "@/utils/storage";

describe("scopedStorageService", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("stores and reads values in the active scope", () => {
    const storage = createScopedStorageService();
    setActiveStorageUserScope("family-a");

    expect(storage.write("demo-key", [{ id: "one" }])).toBe(true);
    expect(storage.readArray("demo-key", [])).toEqual([{ id: "one" }]);
  });

  it("keeps values isolated across scopes", () => {
    const storage = createScopedStorageService();
    setActiveStorageUserScope("family-a");
    storage.write("demo-key", [{ id: "one" }]);

    setActiveStorageUserScope("family-b");

    expect(storage.readArray("demo-key", [])).toEqual([]);
  });

  it("removes values from the active scoped storage key", () => {
    const storage = createScopedStorageService();
    setActiveStorageUserScope("family-a");
    storage.write("demo-key", [{ id: "one" }]);

    expect(storage.remove("demo-key")).toBe(true);
    expect(storage.readArray("demo-key", [])).toEqual([]);
  });
});
