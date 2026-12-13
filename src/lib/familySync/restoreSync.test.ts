import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storageKeys } from "@/lib/storageKeys";

// A fake server: what it holds, and which keys it refuses (row-level security).
const server = { rows: [] as Array<{ key: string; value: unknown }>, refuse: new Set<string>() };

vi.mock("@/lib/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => undefined };
  return {
    getSupabase: () => ({
      from: () => ({
        select: () => ({ eq: async () => ({ data: server.rows, error: null }) }),
        upsert: async (row: { key: string; value: unknown }) => {
          if (server.refuse.has(row.key)) return { error: { code: "42501", message: "row-level security" } };
          server.rows = [...server.rows.filter((r) => r.key !== row.key), { key: row.key, value: row.value }];
          return { error: null };
        },
      }),
      channel: () => channel,
      removeChannel: () => undefined,
    }),
  };
});

vi.mock("@/lib/e2ee/familyKeys", () => ({
  ENC_SUFFIX: ":enc",
  decodeValue: async (_key: string, value: unknown) => value,
  encodeValue: async (_key: string, value: unknown) => value,
  e2eeBlocked: () => false,
  e2eeReady: () => false,
  getE2EEState: () => ({ kind: "off" }),
  keyMode: () => "plain",
  loadE2EE: async () => undefined,
}));

const FAMILY = "fam-test";
const local = (key: string) => `nestly:family-${FAMILY}:${key}`;

describe("restore readiness and refused writes (mock server, test data only)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    server.rows = [];
    server.refuse.clear();
  });
  afterEach(async () => {
    const { stopFamilySync } = await import("./syncEngine");
    stopFamilySync();
  });

  it("personal settings in a backup do not leave the restore 'pending'", async () => {
    const { startFamilySync, prepareRestore, flushFamilySync, SYNCED_KEYS } = await import("./syncEngine");
    const personal = "nestly-personalization-preferences";
    expect(SYNCED_KEYS).not.toContain(personal);
    await startFamilySync(FAMILY);
    window.localStorage.setItem(local(personal), JSON.stringify({ pinned: ["x"] }));
    expect(await prepareRestore([storageKeys.tasks, personal])).toBe("ready");
    expect(await flushFamilySync([storageKeys.tasks, personal])).toBe("saved");
  });

  it("a refused addition with no earlier server copy does not stay on the device", async () => {
    const { startFamilySync, flushFamilySync } = await import("./syncEngine");
    server.refuse.add(storageKeys.finance);
    await startFamilySync(FAMILY);
    window.localStorage.setItem(local(storageKeys.finance), JSON.stringify([{ id: "e1", amount: 5 }]));
    window.localStorage.setItem(local(storageKeys.tasks), JSON.stringify([{ id: "t1" }]));
    expect(await flushFamilySync([storageKeys.finance])).toBe("read-only");
    expect(window.localStorage.getItem(local(storageKeys.finance))).toBeNull();
    // Another area's new edit is untouched and reaches the server.
    expect(JSON.parse(window.localStorage.getItem(local(storageKeys.tasks)) as string)).toEqual([{ id: "t1" }]);
    expect(server.rows.find((r) => r.key === storageKeys.tasks)?.value).toEqual([{ id: "t1" }]);
  });

  it("a refused edit with an earlier server copy goes back to that copy", async () => {
    const { startFamilySync, flushFamilySync } = await import("./syncEngine");
    server.rows = [{ key: storageKeys.finance, value: [{ id: "e0", amount: 9 }] }];
    server.refuse.add(storageKeys.finance);
    await startFamilySync(FAMILY);
    window.localStorage.setItem(local(storageKeys.finance), JSON.stringify([{ id: "e0", amount: 9 }, { id: "e1", amount: 5 }]));
    expect(await flushFamilySync([storageKeys.finance])).toBe("read-only");
    expect(JSON.parse(window.localStorage.getItem(local(storageKeys.finance)) as string)).toEqual([{ id: "e0", amount: 9 }]);
  });
});
