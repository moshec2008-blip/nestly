import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storageKeys } from "@/lib/storageKeys";

// A fake server: what it holds, and which keys it refuses (row-level security).
const server = {
  // Rows without a family are visible to the test family only (set up directly by a test).
  rows: [] as Array<{ family?: unknown; key: string; value: unknown }>,
  refuse: new Set<string>(),
  // Runs while a write is "in flight" (before the answer comes back), like a person typing meanwhile.
  duringWrite: undefined as undefined | ((key: string) => void),
  fail: undefined as undefined | ((key: string) => boolean),
  // Every write the device sent: to which family, which key, what value.
  calls: [] as Array<{ family: unknown; key: string; value: unknown }>,
};
const e2ee = vi.hoisted(() => ({
  mode: "plain" as "plain" | "dual",
  ready: false,
  kind: "off",
  // When set, decoding a value waits on this (to switch family while a Realtime event is decoding).
  decode: undefined as undefined | ((key: string, value: unknown) => Promise<unknown>),
  encode: undefined as undefined | ((key: string, value: unknown) => Promise<unknown>),
}));
// The real suffix of encrypted copies (checked against familyKeys below).
const ENC = vi.hoisted(() => "@enc");
// Realtime handlers registered by each startFamilySync, in order.
const realtime = vi.hoisted(() => ({ handlers: [] as Array<{ table: string; filter: string; handler: (payload: unknown) => void }> }));

vi.mock("@/lib/supabase/client", () => {
  const channel: Record<string, unknown> = {
    on: (_event: string, options: { table: string; filter: string }, handler: (payload: unknown) => void) => {
      realtime.handlers.push({ table: options.table, filter: options.filter, handler });
      return channel;
    },
    subscribe: () => channel,
    unsubscribe: () => undefined,
  };
  return {
    getSupabase: () => ({
      from: () => ({
        select: () => ({
          eq: async (_column: string, family: unknown) => ({
            data: server.rows.filter((row) => (row.family ?? "fam-test") === family),
            error: null,
          }),
        }),
        upsert: async (row: { family_id?: unknown; key: string; value: unknown }) => {
          server.calls.push({ family: row.family_id, key: row.key, value: row.value });
          server.duringWrite?.(row.key);
          if (server.fail?.(row.key)) return { error: { code: "08006", message: "network" } };
          if (server.refuse.has(row.key)) return { error: { code: "42501", message: "row-level security" } };
          const family = row.family_id ?? "fam-test";
          server.rows = [
            ...server.rows.filter((r) => !(r.key === row.key && (r.family ?? "fam-test") === family)),
            { family, key: row.key, value: row.value },
          ];
          return { error: null };
        },
      }),
      channel: () => channel,
      removeChannel: () => undefined,
    }),
  };
});

vi.mock("@/lib/e2ee/familyKeys", () => ({
  ENC_SUFFIX: ENC,
  decodeValue: async (key: string, value: unknown) => (e2ee.decode ? e2ee.decode(key, value) : value),
  encodeValue: async (key: string, value: unknown) => (e2ee.encode ? e2ee.encode(key, value) : value),
  e2eeBlocked: () => false,
  e2eeReady: () => e2ee.ready,
  getE2EEState: () => ({ kind: e2ee.kind }),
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
    server.calls = [];
    e2ee.mode = "plain";
    e2ee.ready = false;
    e2ee.kind = "off";
    e2ee.decode = undefined;
    e2ee.encode = undefined;
    realtime.handlers = [];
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
    server.fail = (key) => key.endsWith(ENC);
    window.localStorage.setItem(local(storageKeys.tasks), JSON.stringify([{ id: "t1" }]));
    expect(await flushFamilySync([storageKeys.tasks])).toBe("pending");
    // Once the encrypted copy can be saved, the same value is sent again and it counts as synced.
    server.fail = undefined;
    await new Promise((resolve) => setTimeout(resolve, 20)); // the error time must be before this attempt
    expect(await flushFamilySync([storageKeys.tasks])).toBe("saved");
    expect(server.rows.some((row) => row.key === storageKeys.tasks + ENC)).toBe(true);
  });

  it("switching family between the readable and the encrypted write never writes to the other family", async () => {
    const { startFamilySync, flushFamilySync } = await import("./syncEngine");
    await startFamilySync("fam-a");
    e2ee.mode = "dual";
    e2ee.ready = true;
    const aKey = `nestly:family-fam-a:${storageKeys.tasks}`;
    window.localStorage.setItem(aKey, JSON.stringify([{ id: "from-a" }]));
    server.duringWrite = (key) => {
      if (key === storageKeys.tasks) {
        server.duringWrite = undefined;
        void startFamilySync("fam-b"); // the person switches family while A's write is in flight
      }
    };
    await flushFamilySync([storageKeys.tasks]);
    await new Promise((resolve) => setTimeout(resolve, 30));
    const leaked = server.calls.filter((call) => call.family !== "fam-a" && JSON.stringify(call.value).includes("from-a"));
    expect(leaked).toEqual([]);
    expect(server.calls.some((call) => call.key === storageKeys.tasks + ENC && call.family === "fam-b")).toBe(false);
    expect(window.localStorage.getItem(`nestly:family-fam-b:${storageKeys.tasks}`)).toBeNull();
  });

  it("A → B → A while an old write is in flight: the old request stops and A's state is not touched by it", async () => {
    const { startFamilySync, flushFamilySync } = await import("./syncEngine");
    await startFamilySync("fam-a");
    e2ee.mode = "dual";
    e2ee.ready = true;
    window.localStorage.setItem(`nestly:family-fam-a:${storageKeys.tasks}`, JSON.stringify([{ id: "a1" }]));
    server.duringWrite = (key) => {
      if (key === storageKeys.tasks) {
        server.duringWrite = undefined;
        void startFamilySync("fam-b");
        void startFamilySync("fam-a");
      }
    };
    await flushFamilySync([storageKeys.tasks]);
    // The old pass must not have written the encrypted copy or saved A's shadow on its own.
    const encFromOldPass = server.calls.filter((call) => call.key === storageKeys.tasks + ENC);
    expect(encFromOldPass.every((call) => call.family === "fam-a")).toBe(true);
    expect(server.calls.every((call) => call.family === "fam-a" || call.family === "fam-b")).toBe(true);
    expect(server.calls.filter((call) => call.family === "fam-b")).toEqual([]);
  });

  it("a missing encrypted copy is not forgotten after a read from the server or a restart", async () => {
    const { startFamilySync, stopFamilySync, flushFamilySync, prepareRestore } = await import("./syncEngine");
    await startFamilySync(FAMILY);
    e2ee.mode = "dual";
    e2ee.ready = true;
    server.fail = (key) => key.endsWith(ENC);
    window.localStorage.setItem(local(storageKeys.tasks), JSON.stringify([{ id: "t1" }]));
    expect(await flushFamilySync([storageKeys.tasks])).toBe("pending");
    // A fresh read makes the readable copy look agreed — the encrypted copy is still owed.
    expect(await prepareRestore([storageKeys.tasks])).toBe("pending");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await flushFamilySync([storageKeys.tasks])).toBe("pending");
    // Restart (the app reloads): still owed.
    stopFamilySync();
    await startFamilySync(FAMILY);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await flushFamilySync([storageKeys.tasks])).toBe("pending");
    // Once the server accepts it, both copies are there and it counts as saved.
    server.fail = undefined;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await flushFamilySync([storageKeys.tasks])).toBe("saved");
    expect(server.rows.some((row) => row.key === storageKeys.tasks + ENC)).toBe(true);
  });

  it("the test uses the real suffix of encrypted copies", async () => {
    const real = await vi.importActual<typeof import("@/lib/e2ee/familyKeys")>("@/lib/e2ee/familyKeys");
    expect(real.ENC_SUFFIX).toBe(ENC);
  });

  const stateHandler = (family: string) =>
    realtime.handlers.filter((entry) => entry.table === "family_state" && entry.filter === `family_id=eq.${family}`)[0].handler;
  const deferred = () => {
    let resolve!: (value: unknown) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<unknown>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

  it("Realtime A→B while decoding (success): A's record never lands in B", async () => {
    const { startFamilySync } = await import("./syncEngine");
    await startFamilySync("fam-a");
    const fromA = stateHandler("fam-a");
    const pending = deferred();
    e2ee.decode = () => pending.promise;
    fromA({ new: { family_id: "fam-a", key: storageKeys.tasks, value: [{ id: "from-a" }] } });
    e2ee.decode = undefined;
    await startFamilySync("fam-b");
    pending.resolve([{ id: "from-a" }]);
    await tick();
    expect(window.localStorage.getItem(`nestly:family-fam-b:${storageKeys.tasks}`)).toBeNull();
  });

  it("Realtime A→B while decoding (failure): B's data is not removed by A's failed event", async () => {
    const { startFamilySync } = await import("./syncEngine");
    await startFamilySync("fam-a");
    const fromA = stateHandler("fam-a");
    const pending = deferred();
    e2ee.decode = () => pending.promise;
    fromA({ new: { family_id: "fam-a", key: storageKeys.tasks, value: "sealed" } });
    e2ee.decode = undefined;
    await startFamilySync("fam-b");
    window.localStorage.setItem(`nestly:family-fam-b:${storageKeys.tasks}`, JSON.stringify([{ id: "b1" }]));
    e2ee.kind = "pending"; // the state in which a failed decode would forget the local copy
    pending.reject(new Error("cannot open"));
    await tick();
    expect(JSON.parse(window.localStorage.getItem(`nestly:family-fam-b:${storageKeys.tasks}`) as string)).toEqual([{ id: "b1" }]);
  });

  it("Realtime A→B→A while decoding: the old event is not applied to the new A context", async () => {
    const { startFamilySync } = await import("./syncEngine");
    await startFamilySync("fam-a");
    const oldFromA = stateHandler("fam-a");
    const pending = deferred();
    e2ee.decode = () => pending.promise;
    oldFromA({ new: { family_id: "fam-a", key: storageKeys.tasks, value: [{ id: "old-event" }] } });
    e2ee.decode = undefined;
    await startFamilySync("fam-b");
    await startFamilySync("fam-a");
    window.localStorage.setItem(`nestly:family-fam-a:${storageKeys.tasks}`, JSON.stringify([{ id: "current" }]));
    pending.resolve([{ id: "old-event" }]);
    await tick();
    expect(JSON.parse(window.localStorage.getItem(`nestly:family-fam-a:${storageKeys.tasks}`) as string)).toEqual([{ id: "current" }]);
  });

  it("an event of another family on this channel is ignored", async () => {
    const { startFamilySync } = await import("./syncEngine");
    await startFamilySync("fam-a");
    stateHandler("fam-a")({ new: { family_id: "fam-z", key: storageKeys.tasks, value: [{ id: "z" }] } });
    await tick();
    expect(window.localStorage.getItem(`nestly:family-fam-a:${storageKeys.tasks}`)).toBeNull();
  });

  it("encrypted area: a switch while sealing the value sends nothing for the old family", async () => {
    const { startFamilySync, flushFamilySync } = await import("./syncEngine");
    await startFamilySync("fam-a");
    e2ee.mode = "encrypted" as never;
    e2ee.ready = true;
    window.localStorage.setItem(`nestly:family-fam-a:${storageKeys.tasks}`, JSON.stringify([{ id: "a1" }]));
    let release!: (value: unknown) => void;
    e2ee.encode = () => new Promise((resolve) => (release = resolve));
    const pending = flushFamilySync([storageKeys.tasks]);
    await new Promise((resolve) => setTimeout(resolve, 10));
    e2ee.encode = undefined;
    await startFamilySync("fam-b"); // switched while sealing (as if B's key is now loaded)
    server.calls = [];
    release({ sealed: "with-whatever-key" });
    await pending;
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(server.calls.filter((call) => call.family === "fam-a" && call.key === storageKeys.tasks)).toEqual([]);
  });
});

