import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storageKeys } from "@/lib/storageKeys";

// A fake server: what it holds, and which keys it refuses (row-level security).
const server = {
  rows: [] as Array<{ key: string; value: unknown }>,
  refuse: new Set<string>(),
  // Runs while a write is "in flight" (before the answer comes back), like a person typing meanwhile.
  duringWrite: undefined as undefined | ((key: string) => void),
  fail: undefined as undefined | ((key: string) => boolean),
};
const e2ee = vi.hoisted(() => ({ mode: "plain" as "plain" | "dual", ready: false }));

vi.mock("@/lib/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => undefined };
  return {
    getSupabase: () => ({
      from: () => ({
        select: () => ({ eq: async () => ({ data: server.rows, error: null }) }),
        upsert: async (row: { key: string; value: unknown }) => {
          server.duringWrite?.(row.key);
          if (server.fail?.(row.key)) return { error: { code: "08006", message: "network" } };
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
  e2eeReady: () => e2ee.ready,
  getE2EEState: () => ({ kind: "off" }),
  keyMode: () => e2ee.mode,
  loadE2EE: async () => undefined,
}));

const FAMILY = "fam-test";
const local = (key: string) => `nestly:family-${FAMILY}:${key}`;

describe("restore readiness and refused writes (mock server, test data only)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    server.rows = [];
    server.refuse.clear();
    server.duringWrite = undefined;
    server.fail = undefined;
    e2ee.mode = "plain";
    e2ee.ready = false;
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

  it("a newer edit made while a refused write was in flight is kept (no earlier server copy)", async () => {
    const { startFamilySync, flushFamilySync } = await import("./syncEngine");
    server.refuse.add(storageKeys.finance);
    await startFamilySync(FAMILY);
    const first = [{ id: "e1", amount: 5 }];
    const second = [...first, { id: "e2", amount: 7 }];
    window.localStorage.setItem(local(storageKeys.finance), JSON.stringify(first));
    server.duringWrite = (key) => {
      if (key === storageKeys.finance) window.localStorage.setItem(local(storageKeys.finance), JSON.stringify(second));
    };
    expect(await flushFamilySync([storageKeys.finance])).toBe("read-only");
    expect(JSON.parse(window.localStorage.getItem(local(storageKeys.finance)) as string)).toEqual(second);
  });

  it("a newer edit made while a refused write was in flight is kept (with an earlier server copy)", async () => {
    const { startFamilySync, flushFamilySync } = await import("./syncEngine");
    server.rows = [{ key: storageKeys.finance, value: [{ id: "e0", amount: 9 }] }];
    server.refuse.add(storageKeys.finance);
    await startFamilySync(FAMILY);
    const first = [{ id: "e0", amount: 9 }, { id: "e1", amount: 5 }];
    const second = [...first, { id: "e2", amount: 7 }];
    window.localStorage.setItem(local(storageKeys.finance), JSON.stringify(first));
    server.duringWrite = (key) => {
      if (key === storageKeys.finance) window.localStorage.setItem(local(storageKeys.finance), JSON.stringify(second));
    };
    expect(await flushFamilySync([storageKeys.finance])).toBe("read-only");
    expect(JSON.parse(window.localStorage.getItem(local(storageKeys.finance)) as string)).toEqual(second);
  });

  it("while moving to encryption, a failed encrypted copy is not reported as synced", async () => {
    const { startFamilySync, flushFamilySync } = await import("./syncEngine");
    await startFamilySync(FAMILY);
    e2ee.mode = "dual";
    e2ee.ready = true;
    // The readable copy is accepted, the encrypted copy is not (network/server error).
    server.fail = (key) => key.endsWith(":enc");
    window.localStorage.setItem(local(storageKeys.tasks), JSON.stringify([{ id: "t1" }]));
    expect(await flushFamilySync([storageKeys.tasks])).toBe("pending");
    // Once the encrypted copy can be saved, the same value is sent again and it counts as synced.
    server.fail = undefined;
    await new Promise((resolve) => setTimeout(resolve, 20)); // the error time must be before this attempt
    expect(await flushFamilySync([storageKeys.tasks])).toBe("saved");
    expect(server.rows.some((row) => row.key === storageKeys.tasks + ":enc")).toBe(true);
  });
});

