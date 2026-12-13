"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import { storageKeys } from "@/lib/storageKeys";
import {
  ENC_SUFFIX,
  decodeValue,
  e2eeBlocked,
  e2eeReady,
  encodeValue,
  getE2EEState,
  keyMode,
  loadE2EE,
} from "@/lib/e2ee/familyKeys";
import {
  getScopedStorageKey,
  getScopedStorageKeyForScope,
  getStorageDataChangeEventName,
  getStorageScopeEventName,
  setActiveStorageUserScope,
  writeStorage,
} from "@/utils/storage";

/**
 * Family sync engine.
 *
 * The app keeps every module's data in scoped localStorage keys. This engine
 * mirrors those keys to the `family_state` table so that every signed-in
 * family member sees the same data, with realtime updates between devices.
 *
 * Model: one row per storage key. Each device keeps a "shadow" (the last value
 * it agreed on with the server). A local value that differs from the shadow is
 * a pending local edit and gets pushed; a remote value that differs from the
 * shadow is applied locally unless there is a pending local edit, in which case
 * array items are merged by id so neither side loses additions.
 */

// Device-only preferences: never shared between family members.
const PERSONAL_KEYS = new Set<string>([
  storageKeys.appSettings,
  storageKeys.commandCenterPreferences,
  storageKeys.homeAttentionPreferences,
  storageKeys.personalization,
  storageKeys.authSession,
  storageKeys.firstRunWelcome,
  storageKeys.smartNudge,
]);

export const SYNCED_KEYS: string[] = Object.values(storageKeys).filter(
  (key) => !PERSONAL_KEYS.has(key)
);

export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "error";

type Shadow = Record<string, string>;

type StateRow = { key: string; value: unknown };

const PUSH_INTERVAL_MS = 1500;

let familyId: string | null = null;
let scope: string | null = null;
let shadow: Shadow = {};
let channel: RealtimeChannel | null = null;
let pushTimer: number | null = null;
let pushing = false;
// Nothing is pushed until this device has read the server at least once for
// the current family: otherwise a fresh device (new install, cleared data,
// failed first pull) would push the screens' empty defaults over real data.
let pulled = false;
let pulling = false;
let lastPullAttempt = 0;
// When the last full read of the server succeeded (0 = never for this family).
let lastPullAt = 0;
// Bumped whenever the device starts or stops syncing a family. A request that began under one
// generation never touches storage, shadow or the server on behalf of a later one (A → B → A too).
let generation = 0;
// Keys whose encrypted copy (while moving to encryption) was not saved: still owed to the server,
// even if a later read makes the readable copy look settled. Kept with the shadow (survives reload).
let encPending = new Set<string>();
let status: SyncStatus = "idle";
const statusListeners = new Set<(value: SyncStatus) => void>();
const readOnlyKeys = new Set<string>();
// End-to-end encrypted keys this device cannot open yet (waiting for approval): never applied
// locally and never pushed, so a device without the key cannot overwrite the family's data.
const lockedKeys = new Set<string>();

function setStatus(next: SyncStatus) {
  if (status === next) {
    return;
  }

  status = next;
  statusListeners.forEach((listener) => listener(next));
}

/** The family this device is syncing with, or null (guest / preview). */
/** Changes whenever this device starts or stops syncing a family (part of a work context). */
export function getSyncGeneration() {
  return generation;
}

export function getSyncedFamilyId() {
  return familyId;
}

export function getSyncStatus() {
  return status;
}

export function subscribeSyncStatus(listener: (value: SyncStatus) => void) {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

/** JSON with object keys sorted, so jsonb round-trips compare equal. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .map(
        (key) =>
          `${JSON.stringify(key)}:${canonicalJson(
            (value as Record<string, unknown>)[key]
          )}`
      );
    return `{${entries.join(",")}}`;
  }

  return JSON.stringify(value ?? null);
}

function canonicalFromRaw(raw: string | null): string | null {
  if (raw === null) {
    return null;
  }

  try {
    return canonicalJson(JSON.parse(raw));
  } catch {
    return null;
  }
}

function itemId(item: unknown): string | null {
  if (item && typeof item === "object" && "id" in item) {
    const id = (item as { id?: unknown }).id;
    return id === undefined || id === null ? null : String(id);
  }

  return null;
}

/**
 * Three-way merge for arrays of records with ids. Local edits win for items
 * changed locally; items added on either side are kept; items deleted on one
 * side (present in base, missing there) are dropped.
 */
export function mergeArrays(
  base: unknown[],
  local: unknown[],
  remote: unknown[]
): unknown[] {
  const baseIds = new Set(base.map(itemId).filter(Boolean) as string[]);
  const localIds = new Set(local.map(itemId).filter(Boolean) as string[]);
  const remoteById = new Map<string, unknown>();
  remote.forEach((item) => {
    const id = itemId(item);
    if (id) {
      remoteById.set(id, item);
    }
  });

  const baseById = new Map<string, string>();
  base.forEach((item) => {
    const id = itemId(item);
    if (id) {
      baseById.set(id, canonicalJson(item));
    }
  });

  const result: unknown[] = [];

  local.forEach((item) => {
    const id = itemId(item);

    if (!id) {
      result.push(item);
      return;
    }

    const remoteItem = remoteById.get(id);
    const localChanged = baseById.get(id) !== canonicalJson(item);

    if (remoteItem === undefined) {
      // Missing remotely: keep if it is new locally, drop if remote deleted it.
      if (!baseIds.has(id) || localChanged) {
        result.push(item);
      }
      return;
    }

    result.push(localChanged ? item : remoteItem);
  });

  remote.forEach((item) => {
    const id = itemId(item);

    if (id && !localIds.has(id) && !baseIds.has(id)) {
      result.push(item);
    }
  });

  return result;
}

function shadowStorageKey(id: string) {
  return `nestly-sync-shadow:${id}`;
}

function loadShadow(id: string): Shadow {
  try {
    const raw = window.localStorage.getItem(shadowStorageKey(id));
    return raw ? (JSON.parse(raw) as Shadow) : {};
  } catch {
    return {};
  }
}

function encPendingStorageKey(id: string) {
  return `nestly-sync-enc-pending:${id}`;
}

function loadEncPending(id: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(encPendingStorageKey(id));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((key): key is string => typeof key === "string") : []);
  } catch {
    return new Set();
  }
}

/** Still owes the server something for this key: an unsent edit, or a missing encrypted copy. */
function owesServer(key: string) {
  const local = canonicalFromRaw(readLocal(key));
  if (encPending.has(key) && keyMode(key) === "dual") return true;
  return local !== null && local !== shadow[key] && !(shadow[key] === undefined && isEmptyDefault(local));
}

function saveShadow() {
  if (!familyId) {
    return;
  }

  try {
    window.localStorage.setItem(shadowStorageKey(familyId), JSON.stringify(shadow));
    if (encPending.size > 0) {
      window.localStorage.setItem(encPendingStorageKey(familyId), JSON.stringify([...encPending]));
    } else {
      window.localStorage.removeItem(encPendingStorageKey(familyId));
    }
  } catch {
    // Storage full: sync still works for this session.
  }
}

function scopedKey(key: string) {
  return scope ? getScopedStorageKeyForScope(scope, key) : null;
}

function readLocal(key: string): string | null {
  const storageKey = scopedKey(key);
  return storageKey ? window.localStorage.getItem(storageKey) : null;
}

function writeLocal(key: string, canonical: string) {
  const storageKey = scopedKey(key);

  if (!storageKey) {
    return;
  }

  window.localStorage.setItem(storageKey, canonical);
  window.dispatchEvent(
    new CustomEvent(getStorageDataChangeEventName(), {
      detail: { key, source: "family-sync" },
    })
  );
}

function applyRemote(key: string, value: unknown) {
  const remote = canonicalJson(value);
  const localRaw = readLocal(key);
  const local = canonicalFromRaw(localRaw);
  const base = shadow[key] ?? null;

  if (local === remote) {
    shadow[key] = remote;
    return;
  }

  // An empty default written by a screen before any sync is not a real edit.
  const onlyEmptyDefault = base === null && isEmptyDefault(local);
  const hasLocalEdit = local !== null && local !== base && !onlyEmptyDefault;

  if (!hasLocalEdit) {
    shadow[key] = remote;
    writeLocal(key, remote);
    return;
  }

  // Both sides changed. Merge record arrays; for anything else the local edit
  // wins and will be pushed on the next tick.
  if (Array.isArray(value) && localRaw) {
    try {
      const merged = mergeArrays(
        base ? (JSON.parse(base) as unknown[]) : [],
        JSON.parse(localRaw) as unknown[],
        value
      );
      shadow[key] = remote;
      writeLocal(key, canonicalJson(merged));
    } catch {
      shadow[key] = remote;
    }
  } else {
    shadow[key] = remote;
  }
}

/**
 * A device without the family key (never approved, or revoked) keeps no readable copy of
 * encrypted data: a lost or revoked phone stops showing it on its next sync.
 */
function forgetLocalCopy(key: string) {
  const kind = getE2EEState().kind;
  if (kind !== "no-device" && kind !== "pending") return;
  const storageKey = scopedKey(key);
  if (!storageKey || window.localStorage.getItem(storageKey) === null) return;
  window.localStorage.removeItem(storageKey);
  delete shadow[key];
  window.dispatchEvent(new CustomEvent(getStorageDataChangeEventName(), { detail: { key, source: "family-sync" } }));
}

async function pullAll() {
  if (!familyId) {
    return;
  }

  if (pulling) {
    return;
  }

  pulling = true;
  const pullGeneration = generation;
  setStatus("syncing");
  if (getE2EEState().kind === "error") await loadE2EE(familyId);
  let data: StateRow[] | null = null;
  let error: unknown = null;
  try {
    const response = await getSupabase()
      .from("family_state")
      .select("key,value")
      .eq("family_id", familyId);
    data = response.data as StateRow[] | null;
    error = response.error;
  } catch (reason) {
    error = reason;
  } finally {
    pulling = false;
  }

  if (pullGeneration !== generation) {
    // Another family (or none) is active now: these rows are not for this device's current space.
    return;
  }

  if (error || !data) {
    setStatus(navigator.onLine ? "error" : "offline");
    return;
  }

  const remoteKeys = new Set<string>();
  for (const row of data) {
    if (!SYNCED_KEYS.includes(row.key)) {
      continue;
    }

    remoteKeys.add(row.key);
    let value: unknown;
    try {
      value = await decodeValue(row.key, row.value);
      if (pullGeneration !== generation) return;
    } catch {
      if (pullGeneration !== generation) return;
      lockedKeys.add(row.key);
      forgetLocalCopy(row.key);
      continue;
    }
    lockedKeys.delete(row.key);
    applyRemote(row.key, value);
  }

  // A key we synced before that the server no longer returns was deleted or
  // is no longer visible to this member (permissions changed): drop the
  // local copy so hidden areas really disappear from this device.
  Object.keys(shadow).forEach((key) => {
    if (remoteKeys.has(key)) {
      return;
    }

    delete shadow[key];
    const storageKey = scopedKey(key);
    if (storageKey) {
      window.localStorage.removeItem(storageKey);
      window.dispatchEvent(
        new CustomEvent(getStorageDataChangeEventName(), {
          detail: { key, source: "family-sync" },
        })
      );
    }
  });

  readOnlyKeys.clear();
  pulled = true;
  lastPullAt = Date.now();
  saveShadow();
  await pushDirty();
}

/** An empty array/object/null: what a screen writes before it has data. */
export function isEmptyDefault(canonical: string | null) {
  return canonical === "[]" || canonical === "{}" || canonical === "null";
}

async function pushDirty() {
  if (!familyId || pushing) {
    return;
  }

  if (!pulled) {
    // Never push before we know what the server holds; retry the read.
    if (Date.now() - lastPullAttempt > 5000) {
      lastPullAttempt = Date.now();
      void pullAll();
    }
    return;
  }

  if (e2eeBlocked()) {
    // Until this device knows which keys are encrypted, it pushes nothing.
    return;
  }

  pushing = true;
  let hadError = false;
  // The family and sync context this whole pass belongs to.
  const passGeneration = generation;
  const passFamily = familyId;

  try {
    for (const key of SYNCED_KEYS) {
      if (readOnlyKeys.has(key) || lockedKeys.has(key)) {
        continue;
      }
      const mode = keyMode(key);
      if (mode === "encrypted" && !e2eeReady()) {
        continue;
      }

      if (passGeneration !== generation) {
        break;
      }

      const local = canonicalFromRaw(readLocal(key));
      // A readable copy already agreed with the server but its encrypted copy still owed.
      const owesSealed = mode === "dual" && encPending.has(key) && local !== null && local === shadow[key];

      if (local === null || (local === shadow[key] && !owesSealed)) {
        continue;
      }

      // A key we never agreed on with the server that is only an empty
      // default is not an edit: pushing it could erase another device's data.
      if (shadow[key] === undefined && isEmptyDefault(local)) {
        continue;
      }

      setStatus("syncing");
      const parsed = JSON.parse(local);
      // What this request is about: the family and the exact value sent. Anything that happened
      // while it was in flight (another edit, another family) is checked against these.
      // Encrypted keys leave this device only as ciphertext — sealed first, with this family's key,
      // and the context checked again before anything is sent.
      let outgoing: unknown = parsed;
      if (!owesSealed && mode === "encrypted") {
        try {
          outgoing = await encodeValue(key, parsed, passFamily);
        } catch {
          if (passGeneration !== generation) break;
          hadError = true;
          continue;
        }
        if (passGeneration !== generation) break;
      }
      let { error }: { error: { code?: string; message: string } | null } = owesSealed
        ? { error: null }
        : await getSupabase()
            .from("family_state")
            .upsert({ family_id: passFamily, key, value: outgoing }, { onConflict: "family_id,key" });

      if (passGeneration !== generation) {
        // The device moved to another family meanwhile (even if it came back): stop here, so no
        // second write, key, shadow or status of another context is touched by this request.
        break;
      }

      if (!error && mode === "dual" && e2eeReady()) {
        // While moving: keep the encrypted copy current too (checked before the readable one goes).
        // If that copy was not saved the key is not "synced": it stays pending and is sent again.
        let sealedValue: unknown;
        try {
          sealedValue = await encodeValue(key, parsed, passFamily);
        } catch {
          if (passGeneration !== generation) break;
          encPending.add(key);
          shadow[key] = local;
          hadError = true;
          continue;
        }
        if (passGeneration !== generation) break;
        const sealed = await getSupabase()
          .from("family_state")
          .upsert({ family_id: passFamily, key: key + ENC_SUFFIX, value: sealedValue }, { onConflict: "family_id,key" });
        if (passGeneration !== generation) break;
        error = sealed.error;
        if (error) {
          // The readable copy is saved; the encrypted one is still owed — remember it.
          encPending.add(key);
          shadow[key] = local;
        } else {
          encPending.delete(key);
        }
      }

      if (!error) {
        shadow[key] = local;
        continue;
      }

      if (encPending.has(key) && mode === "dual" && !(error.code === "42501" || /row-level security/i.test(error.message))) {
        hadError = true;
        lastPushError = Date.now();
        continue;
      }

      // Row Level Security refused: this member may only view this area.
      // Roll the local copy back so the screen matches what is really saved.
      if (error.code === "42501" || /row-level security/i.test(error.message)) {
        readOnlyKeys.add(key);
        if (canonicalFromRaw(readLocal(key)) !== local) {
          // A newer edit was made while the refused write was in flight. It is not erased and
          // not shown as saved: it stays on this device and the person is told this area is
          // read-only; the next read of the server settles it.
          window.dispatchEvent(new CustomEvent("nestly-sync-read-only", { detail: { key } }));
          continue;
        }
        const base = shadow[key];
        if (base) {
          writeLocal(key, base);
        } else {
          // Never accepted by the server (nothing to go back to): the refused value must not
          // stay on this device as if saved. Only this key is touched.
          const storageKey = scopedKey(key);
          if (storageKey) {
            window.localStorage.removeItem(storageKey);
            window.dispatchEvent(
              new CustomEvent(getStorageDataChangeEventName(), { detail: { key, source: "family-sync" } })
            );
          }
        }
        window.dispatchEvent(
          new CustomEvent("nestly-sync-read-only", { detail: { key } })
        );
        continue;
      }

      hadError = true;
      lastPushError = Date.now();
    }
  } finally {
    pushing = false;
    // Only the context this pass belonged to may have its shadow saved.
    if (passGeneration === generation) saveShadow();
  }

  if (passGeneration !== generation) {
    return;
  }

  if (hadError) {
    setStatus(navigator.onLine ? "error" : "offline");
  } else {
    setStatus("synced");
  }
}

let lastPushError = 0;

export type FlushResult = "saved" | "read-only" | "pending" | "local";

/**
 * Push pending edits now and report what happened to the given keys, so a
 * screen can tell the user whether a save really reached the family.
 * "local": no family sync on this device (guest/preview) — saved on device.
 * "pending": kept on the device and will be sent when the connection allows.
 */
export async function flushFamilySync(requested: string[]): Promise<FlushResult> {
  if (!familyId) {
    return "local";
  }

  // Personal settings are never sent to the family, so they never count as waiting.
  const keys = requested.filter((key) => SYNCED_KEYS.includes(key));
  const flushGeneration = generation;

  for (let attempt = 0; attempt < 20 && pushing; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 150));
  }

  const startedAt = Date.now();
  await pushDirty();

  if (flushGeneration !== generation) {
    // Another family is active now: what happened to these keys cannot be claimed as saved.
    return "pending";
  }

  if (keys.some((key) => readOnlyKeys.has(key))) {
    return "read-only";
  }

  const unsent = keys.some(owesServer);

  return unsent || lastPushError >= startedAt ? "pending" : "saved";
}

export type RestoreReadiness = "ready" | "local" | "offline" | "locked" | "pending" | "changed";

/**
 * Before a backup is merged into a synced family: read the server now and send this
 * device's waiting edits, so the restore is compared with the family's current data
 * and cannot bring back an older copy over a newer one.
 * "local": no family sync here. "offline": the server could not be read now.
 * "locked": encrypted areas this device cannot open yet. "pending": edits could not be sent.
 */
export async function prepareRestore(requested: string[]): Promise<RestoreReadiness> {
  if (!familyId) {
    return "local";
  }

  const keys = requested.filter((key) => SYNCED_KEYS.includes(key));
  const readyGeneration = generation;

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return "offline";
  }

  if (e2eeBlocked() || keys.some((key) => lockedKeys.has(key))) {
    return "locked";
  }

  for (let attempt = 0; attempt < 40 && (pulling || pushing); attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 150));
  }

  const startedAt = Date.now();
  await pullAll();

  if (readyGeneration !== generation) {
    return "changed"; // the active family changed while checking
  }

  if (lastPullAt < startedAt) {
    return "offline";
  }

  if (e2eeBlocked() || keys.some((key) => lockedKeys.has(key))) {
    return "locked";
  }

  const unsent = keys.some(owesServer);

  return unsent ? "pending" : "ready";
}

function schedulePush() {
  window.setTimeout(() => {
    void pushDirty();
  }, 250);
}

function handleDataChange(event: Event) {
  const detail = (event as CustomEvent<{ source?: string }>).detail;

  if (detail?.source === "family-sync") {
    return;
  }

  schedulePush();
}

function handleResume() {
  if (document.visibilityState === "visible") {
    void pullAll();
  }
}

function handleOnline() {
  void pullAll();
}

export async function startFamilySync(nextFamilyId: string) {
  if (familyId === nextFamilyId) {
    return;
  }

  stopFamilySync();
  familyId = nextFamilyId;
  scope = `family-${nextFamilyId}`;
  generation += 1;
  const startGeneration = generation;
  shadow = loadShadow(nextFamilyId);
  encPending = loadEncPending(nextFamilyId);
  pulled = false;
  lastPullAt = 0;
  readOnlyKeys.clear();

  // Pull into the family scope before activating it, so screens open on the
  // shared data instead of momentarily writing empty defaults over it.
  // First learn which keys are end-to-end encrypted, and open them if this device can.
  await loadE2EE(nextFamilyId);
  if (startGeneration !== generation) return; // replaced by another start/stop meanwhile
  await pullAll();
  if (startGeneration !== generation) return;
  setActiveStorageUserScope(scope);
  window.dispatchEvent(new CustomEvent(getStorageScopeEventName()));

  channel = getSupabase()
    .channel(`family-state-${nextFamilyId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "family_state",
        filter: `family_id=eq.${nextFamilyId}`,
      },
      (payload) => {
        const row = (payload.new ?? {}) as Partial<StateRow> & { family_id?: string };

        // Only events of the family this channel was opened for, while it is still the active one.
        if (startGeneration !== generation || (row.family_id && row.family_id !== nextFamilyId)) {
          return;
        }
        if (!row.key || !SYNCED_KEYS.includes(row.key)) {
          return;
        }
        const key = row.key;

        void decodeValue(key, row.value)
          .then((value) => {
            if (startGeneration !== generation) return; // switched family while decoding
            lockedKeys.delete(key);
            applyRemote(key, value);
            saveShadow();
          })
          .catch(() => {
            if (startGeneration !== generation) return;
            lockedKeys.add(key);
            forgetLocalCopy(key);
          });
      }
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "family_members",
        filter: `family_id=eq.${nextFamilyId}`,
      },
      () => {
        // Roles or permissions changed: re-read what this member may see.
        if (startGeneration === generation) void pullAll();
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "family_crypto", filter: `family_id=eq.${nextFamilyId}` },
      () => {
        if (startGeneration === generation) void refreshE2EE();
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "family_devices", filter: `family_id=eq.${nextFamilyId}` },
      () => {
        if (startGeneration === generation) void refreshE2EE();
      }
    )
    .subscribe();

  window.addEventListener(getStorageDataChangeEventName(), handleDataChange);
  document.addEventListener("visibilitychange", handleResume);
  window.addEventListener("online", handleOnline);
  pushTimer = window.setInterval(() => {
    void pushDirty();
  }, PUSH_INTERVAL_MS);
}

/** Keys changed (approved, rotated, moved to encrypted-only): reload them and re-read the data. */
export async function refreshE2EE() {
  if (!familyId) return;
  const refreshGeneration = generation;
  await loadE2EE(familyId);
  if (refreshGeneration !== generation) return; // another family is active now
  lockedKeys.clear();
  await pullAll();
}

export function stopFamilySync() {
  if (channel) {
    void getSupabase().removeChannel(channel);
    channel = null;
  }

  if (pushTimer !== null) {
    window.clearInterval(pushTimer);
    pushTimer = null;
  }

  window.removeEventListener(getStorageDataChangeEventName(), handleDataChange);
  document.removeEventListener("visibilitychange", handleResume);
  window.removeEventListener("online", handleOnline);
  generation += 1;
  encPending = new Set();
  familyId = null;
  scope = null;
  pulled = false;
  lastPullAt = 0;
  setStatus("idle");
}

/**
 * "Reset": empty every shared area (shopping, tasks, money, receipts, trips...) for the whole family.
 * The server does it, and only for the family's owner; then this device follows. Personal device settings stay.
 * "read-only": not the owner. "pending": no connection, nothing was deleted.
 */
export async function resetFamilyData(): Promise<FlushResult> {
  if (familyId) {
    const { error } = await getSupabase().rpc("nestly_reset_family", { p_family: familyId });
    if (error) {
      return error.code === "42501" ? "read-only" : "pending";
    }
  }
  // Without family sync (guest / preview) the data sits in the device's active scope.
  const read = (key: string) => {
    if (familyId) return readLocal(key);
    const storageKey = getScopedStorageKey(key);
    return storageKey ? window.localStorage.getItem(storageKey) : null;
  };
  for (const key of SYNCED_KEYS) {
    const current = read(key) ?? shadow[key] ?? null;
    if (current === null) continue;
    let empty: string | null = null;
    try {
      const parsed = JSON.parse(current);
      empty = Array.isArray(parsed) ? "[]" : parsed && typeof parsed === "object" ? "{}" : null;
    } catch {
      empty = null;
    }
    if (empty === null) continue;
    // Already emptied on the server: agree on it here, so nothing old is pushed back.
    if (familyId) shadow[key] = empty;
    if (current === empty) continue;
    if (familyId) writeLocal(key, empty);
    else writeStorage(key, JSON.parse(empty));
  }
  saveShadow();
  return familyId ? "saved" : "local";
}
