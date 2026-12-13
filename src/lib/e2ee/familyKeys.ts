"use client";

/**
 * The family's encryption keys on this device, and every server step around them
 * (set up, add a device, approve, recover, revoke + rotate, move existing data).
 *
 * What the server holds: device public keys, family keys wrapped for those public keys or for
 * the recovery code, an encrypted vault (all key versions), and ciphertext. Never a usable key.
 */
import { getSupabase } from "@/lib/supabase/client";
import {
  type DeviceKeys,
  type Envelope,
  type FamilyKey,
  type Wrapped,
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
  isEnvelope,
  newDeviceKeys,
  newFamilyKey,
  newRecoveryCode,
  openVault,
  pairingCode,
  recoveryKeys,
  sealVault,
  sha256,
  unwrapWith,
  wrapFor,
} from "@/lib/e2ee/crypto";

export const ENC_SUFFIX = "@enc";
const PHOTO_BUCKET = "receipt-photos";

type CryptoRow = {
  family_id: string;
  key_version: number;
  vault: Envelope;
  encrypted_keys: string[];
  // copying: readable + encrypted copy · switching: encrypted-only writes, conversion under way
  // (resumable) · done: the server confirmed nothing readable is left.
  phase: "copying" | "switching" | "done";
  setup_device: string | null;
  verified_device: string | null;
  verified_at: string | null;
};
type DeviceRow = {
  id: string;
  user_id: string;
  label: string;
  public_key: JsonWebKey;
  status: "pending" | "active" | "revoked";
  created_at: string;
};
type LocalDevice = { id: string; privateKey: CryptoKey; publicJwk: JsonWebKey };

export type E2EEState =
  | { kind: "off" } // not in the pilot
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "available" } // pilot family, not set up yet
  | { kind: "no-device"; row: CryptoRow }
  | { kind: "pending"; row: CryptoRow; deviceId: string }
  | { kind: "ready"; row: CryptoRow; deviceId: string };

let state: E2EEState = { kind: "off" };
let familyId: string | null = null;
let userId: string | null = null;
let keys = new Map<number, FamilyKey>();
let latest: FamilyKey | null = null;
let recoveryPublic: JsonWebKey | null = null;
const listeners = new Set<(s: E2EEState) => void>();

function set(next: E2EEState) {
  state = next;
  listeners.forEach((listener) => listener(next));
}
export function getE2EEState() {
  return state;
}
export function subscribeE2EE(listener: (s: E2EEState) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function row(): CryptoRow | null {
  return state.kind === "no-device" || state.kind === "pending" || state.kind === "ready" ? state.row : null;
}

// ---- this device's private key (IndexedDB; non-extractable CryptoKey) ----------------------
function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("nestly-e2ee", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("devices");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = run(db.transaction("devices", mode).objectStore("devices"));
      request.onsuccess = () => {
        resolve(request.result);
        db.close();
      };
      request.onerror = () => {
        reject(request.error);
        db.close();
      };
    };
  });
}
const localSlot = () => `${userId}:${familyId}`;
const loadLocalDevice = () => idb<LocalDevice | undefined>("readonly", (s) => s.get(localSlot()) as IDBRequest<LocalDevice | undefined>);
const saveLocalDevice = (device: LocalDevice) => idb("readwrite", (s) => s.put(device, localSlot()));
const forgetLocalDevice = () => idb("readwrite", (s) => s.delete(localSlot()));

export function deviceLabel() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/iPhone/.test(ua)) return "אייפון";
  if (/iPad/.test(ua)) return "אייפד";
  if (/Android/.test(ua)) return "אנדרואיד";
  if (/Mac/.test(ua)) return "מחשב Mac";
  if (/Windows/.test(ua)) return "מחשב Windows";
  return "מכשיר";
}

const deviceSlot = (id: string) => `device:${id}`;
const wrapInfo = (slot: string) => `${familyId}|${slot}`;

// ---- loading ---------------------------------------------------------------------------------
// Each load gets a number; a load that a newer one replaced (another family, or a reload) stops
// after its next await and never sets state, keys or the family of the newer one.
let loadToken = 0;

export async function loadE2EE(nextFamilyId: string): Promise<E2EEState> {
  const supabase = getSupabase();
  const token = ++loadToken;
  const fid = nextFamilyId;
  const stale = () => token !== loadToken;
  familyId = fid;
  keys = new Map();
  latest = null;
  set({ kind: "loading" });
  try {
    const { data: session } = await supabase.auth.getSession();
    if (stale()) return state;
    userId = session.session?.user.id ?? null;
    if (!userId) return set({ kind: "off" }), state;

    const { data: cryptoRow, error } = await supabase.from("family_crypto").select("*").eq("family_id", fid).maybeSingle();
    if (stale()) return state;
    if (error) throw error;
    if (!cryptoRow) {
      const { data: pilot } = await supabase.from("e2ee_pilot").select("family_id").eq("family_id", fid).maybeSingle();
      if (stale()) return state;
      set(pilot ? { kind: "available" } : { kind: "off" });
      return state;
    }
    const current = cryptoRow as CryptoRow;
    const local = await loadLocalDevice().catch(() => undefined);
    if (stale()) return state;
    if (!local) return set({ kind: "no-device", row: current }), state;

    const { data: device } = await supabase.from("family_devices").select("id,status").eq("id", local.id).maybeSingle();
    if (stale()) return state;
    if (!device || device.status === "revoked") {
      await forgetLocalDevice().catch(() => {});
      if (stale()) return state;
      return set({ kind: "no-device", row: current }), state;
    }
    const opened = await unlockWithDevice(local, current, stale);
    if (stale()) return state;
    set(opened ? { kind: "ready", row: current, deviceId: local.id } : { kind: "pending", row: current, deviceId: local.id });
    return state;
  } catch {
    if (!stale()) set({ kind: "error" });
    return state;
  }
}

async function unlockWithDevice(local: LocalDevice, current: CryptoRow, stale: () => boolean = () => false) {
  const { data } = await getSupabase()
    .from("family_key_wraps")
    .select("wrapped")
    .eq("family_id", familyId!)
    .eq("slot", deviceSlot(local.id))
    .eq("key_version", current.key_version)
    .maybeSingle();
  if (!data) return false;
  if (stale()) return false;
  const fk = await unwrapWith(local.privateKey, data.wrapped as Wrapped, wrapInfo(deviceSlot(local.id)), current.key_version);
  if (stale()) return false; // never adopt a key into a newer family's context
  await adoptKey(fk, current);
  return true;
}

async function adoptKey(fk: FamilyKey, current: CryptoRow) {
  const opened = await openVault(fk, familyId!, current.vault);
  keys = opened.keys;
  latest = fk;
  recoveryPublic = opened.recoveryPublic;
}

// ---- what sync and photos ask ----------------------------------------------------------------
/** plain: not encrypted · dual: moving (plain row stays, encrypted copy too) · encrypted: ciphertext only */
export function keyMode(key: string): "plain" | "dual" | "encrypted" {
  const current = row();
  if (!current || !current.encrypted_keys.includes(key)) return "plain";
  return current.phase === "copying" ? "dual" : "encrypted";
}
export function e2eeBlocked() {
  return state.kind === "loading" || state.kind === "error";
}
export function e2eeReady() {
  return state.kind === "ready" && latest !== null;
}

/** `forFamily`: the family the caller is writing for — the key in use must be that family's. */
export async function encodeValue(key: string, value: unknown, forFamily?: string | null): Promise<Envelope> {
  if (!latest || !familyId) throw new Error("e2ee-locked");
  if (forFamily !== undefined && forFamily !== familyId) throw new Error("e2ee-family-mismatch");
  return encryptJson(latest, familyId, key, value);
}
export async function decodeValue(key: string, value: unknown): Promise<unknown> {
  if (!isEnvelope(value)) return value;
  if (!familyId || keys.size === 0) throw new Error("e2ee-locked");
  return decryptJson(keys, familyId, key, value);
}

const photoSlot = (path: string) => path.replace(/\.enc$/, "");
export async function encryptPhoto(path: string, bytes: Uint8Array<ArrayBuffer>, forFamily?: string | null) {
  if (!latest || !familyId) throw new Error("e2ee-locked");
  if (forFamily !== undefined && forFamily !== familyId) throw new Error("e2ee-family-mismatch");
  return encryptBytes(latest, familyId, photoSlot(path), bytes);
}
export async function decryptPhoto(path: string, bytes: Uint8Array<ArrayBuffer>) {
  if (!familyId || keys.size === 0) throw new Error("e2ee-locked");
  return decryptBytes(keys, familyId, photoSlot(path), bytes);
}

// ---- set up (owner, pilot family) --------------------------------------------------------------
async function registerDevice(): Promise<LocalDevice> {
  const fresh: DeviceKeys = await newDeviceKeys();
  const { data, error } = await getSupabase()
    .from("family_devices")
    .insert({ family_id: familyId, public_key: fresh.publicJwk, label: deviceLabel() })
    .select("id")
    .single();
  if (error || !data) throw error ?? new Error("device");
  const local = { id: data.id as string, privateKey: fresh.privateKey, publicJwk: fresh.publicJwk };
  await saveLocalDevice(local);
  return local;
}

async function putWrap(slot: string, fk: FamilyKey, recipient: JsonWebKey, strict = false) {
  const wrapped = await wrapFor(recipient, fk, wrapInfo(slot));
  const { error } = await getSupabase()
    .from("family_key_wraps")
    .insert({ family_id: familyId, slot, key_version: fk.version, wrapped });
  // A wrap already there for a NEW version holds another key: during a key change that is an error.
  if (error && (strict || error.code !== "23505")) throw error;
}

async function activate(id: string) {
  const { error } = await getSupabase()
    .from("family_devices")
    .update({ status: "active", approved_by: userId, approved_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

/** Creates the family key, this device, and the recovery code (returned once, to show). */
export async function setupEncryption(): Promise<string> {
  if (state.kind !== "available" || !familyId) throw new Error("e2ee-state");
  const device = await registerDevice();
  const fk = await newFamilyKey(1);
  const code = newRecoveryCode();
  const recovery = await recoveryKeys(code, familyId);
  const vault = await sealVault(fk, familyId, new Map([[1, fk]]), recovery.publicJwk);
  const { error } = await getSupabase()
    .from("family_crypto")
    .insert({ family_id: familyId, key_version: 1, vault, setup_device: device.id });
  if (error) throw error;
  await putWrap(deviceSlot(device.id), fk, device.publicJwk);
  await putWrap("recovery", fk, recovery.publicJwk);
  await activate(device.id);
  await loadE2EE(familyId);
  return code;
}

// ---- a new device ---------------------------------------------------------------------------
/** Ask to join: the device waits until a device that already has the key approves it. */
export async function requestAccess() {
  if (state.kind !== "no-device" || !familyId) throw new Error("e2ee-state");
  await registerDevice();
  return loadE2EE(familyId);
}

/** On the new device, while it waits: the code the approving device must see too. */
export async function myPairingCode() {
  if ((state.kind !== "pending" && state.kind !== "ready") || !familyId) return null;
  const local = await loadLocalDevice().catch(() => undefined);
  return local ? pairingCode(familyId, local.publicJwk) : null;
}

export async function listDevices(): Promise<DeviceRow[]> {
  const { data } = await getSupabase()
    .from("family_devices")
    .select("id,user_id,label,public_key,status,created_at")
    .eq("family_id", familyId!)
    .order("created_at");
  return (data ?? []) as DeviceRow[];
}

/**
 * Give the family key to a waiting device. Call it ONLY after the person confirmed that the new
 * device shows the same pairing code (`pairingCodeFor`): until then nothing about the key moves.
 */
export async function approveDevice(device: DeviceRow) {
  if (!latest) throw new Error("e2ee-locked");
  if (device.status !== "pending") throw new Error("e2ee-state");
  await putWrap(deviceSlot(device.id), latest, device.public_key);
  await activate(device.id);
}

/** A waiting device whose code did not match: cancel it (it never got a key, so no key change). */
export async function rejectDevice(device: DeviceRow) {
  if (device.status !== "pending") throw new Error("e2ee-state");
  // Only a device that is STILL waiting: a stale list on screen must never revoke an approved one.
  const { data, error } = await getSupabase()
    .from("family_devices")
    .update({ status: "revoked", revoked_at: new Date().toISOString() })
    .eq("id", device.id)
    .eq("status", "pending")
    .select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("e2ee-state");
}

/** The code to compare with what the waiting device shows, before approving it. */
export async function pairingCodeFor(device: DeviceRow) {
  return familyId ? pairingCode(familyId, device.public_key) : null;
}

/** With the recovery code: open the key, and give it to this device. */
export async function recoverWithCode(code: string) {
  const current = row();
  if (!current || !familyId) throw new Error("e2ee-state");
  const recovery = await recoveryKeys(code, familyId);
  const { data } = await getSupabase()
    .from("family_key_wraps")
    .select("wrapped")
    .eq("family_id", familyId)
    .eq("slot", "recovery")
    .eq("key_version", current.key_version)
    .maybeSingle();
  if (!data) throw new Error("e2ee-no-recovery");
  const fk = await unwrapWith(recovery.privateKey, data.wrapped as Wrapped, wrapInfo("recovery"), current.key_version).catch(() => {
    throw new Error("e2ee-bad-code");
  });
  await adoptKey(fk, current);
  let local = await loadLocalDevice().catch(() => undefined);
  if (!local) local = await registerDevice();
  await putWrap(deviceSlot(local.id), fk, local.publicJwk);
  await activate(local.id);
  return loadE2EE(familyId);
}

// ---- revoke + rotate ----------------------------------------------------------------------------
/**
 * Revoke a device (owner, or the device's own user). The owner then moves the family to a new key
 * version, so the revoked device keeps nothing new. If that key change fails (or the revoker is not
 * the owner), the revoke still stands and `rotationPending()` says the change is still to be done.
 */
export async function revokeDevice(id: string, canRotate: boolean): Promise<{ rotated: boolean }> {
  const { error: revokeError } = await getSupabase()
    .from("family_devices")
    .update({ status: "revoked", revoked_at: new Date().toISOString() })
    .eq("id", id);
  if (revokeError) throw revokeError;
  // The revoked device's wraps are deleted by the server when it is marked revoked (trigger).
  if (!canRotate) return { rotated: false };
  try {
    await rotateFamilyKey();
    return { rotated: true };
  } catch {
    return { rotated: false };
  }
}

/**
 * Owner: a new family key, wrapped for every active device and the recovery code; the vault keeps
 * the old versions so older content still opens. Safe to run again after a failure.
 */
export async function rotateFamilyKey() {
  const current = row();
  if (!current || !latest || !familyId || !recoveryPublic) throw new Error("e2ee-locked");
  const supabase = getSupabase();
  // Wraps left by an interrupted change hold a key nobody uses: remove them first.
  // (A server function: the owner cannot read, so cannot delete, other devices' wraps directly.)
  const { error: cleanError } = await supabase.rpc("e2ee_clear_future_wraps", { p_family: familyId });
  if (cleanError) throw cleanError;
  const next = await newFamilyKey(current.key_version + 1);
  const all = new Map(keys);
  all.set(next.version, next);
  const remaining = (await listDevices()).filter((device) => device.status === "active");
  for (const device of remaining) await putWrap(deviceSlot(device.id), next, device.public_key, true);
  await putWrap("recovery", next, recoveryPublic, true);
  const vault = await sealVault(next, familyId, all, recoveryPublic);
  const { error } = await supabase
    .from("family_crypto")
    .update({ key_version: next.version, vault })
    .eq("family_id", familyId);
  if (error) throw error;
  return loadE2EE(familyId);
}

/** A device that had the key was revoked after the current key was made: the key change is still owed. */
export async function rotationPending(): Promise<boolean> {
  const current = row();
  if (!current || !familyId) return false;
  const supabase = getSupabase();
  const [{ data: wrap }, { data: revoked }] = await Promise.all([
    supabase
      .from("family_key_wraps")
      .select("created_at")
      .eq("family_id", familyId)
      .eq("slot", "recovery")
      .eq("key_version", current.key_version)
      .maybeSingle(),
    supabase
      .from("family_devices")
      .select("revoked_at")
      .eq("family_id", familyId)
      .eq("status", "revoked")
      .not("approved_at", "is", null)
      .not("revoked_at", "is", null)
      .order("revoked_at", { ascending: false })
      .limit(1),
  ]);
  const last = revoked?.[0]?.revoked_at as string | undefined;
  const made = wrap?.created_at as string | undefined;
  return Boolean(last && made && Date.parse(last) > Date.parse(made));
}

// ---- moving existing data -------------------------------------------------------------------------
type Report = { keys: number; photos: number; problems: string[] };

async function listPhotos() {
  const out: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await getSupabase().storage.from(PHOTO_BUCKET).list(familyId!, { limit: 100, offset });
    if (error) throw error;
    (data ?? []).forEach((item) => item.name && out.push(`${familyId}/${item.name}`));
    if (!data || data.length < 100) return out;
  }
}
async function download(path: string) {
  const { data, error } = await getSupabase().storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) throw error ?? new Error("download");
  return new Uint8Array(await data.arrayBuffer());
}
async function upload(path: string, bytes: Uint8Array<ArrayBuffer>) {
  const { error } = await getSupabase()
    .storage.from(PHOTO_BUCKET)
    .upload(path, new Blob([bytes], { type: "application/octet-stream" }), { upsert: true, contentType: "application/octet-stream" });
  if (error) throw error;
}
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v
  );

/** Step 1 (resumable): an encrypted copy of every chosen key and photo, next to the readable one. */
export async function copyToEncrypted(onProgress?: (text: string) => void): Promise<Report> {
  const current = row();
  if (!current || !e2eeReady()) throw new Error("e2ee-locked");
  const supabase = getSupabase();
  const report: Report = { keys: 0, photos: 0, problems: [] };
  const { data: rows } = await supabase.from("family_state").select("key,value").eq("family_id", familyId!).in("key", current.encrypted_keys);
  for (const item of rows ?? []) {
    if (isEnvelope(item.value)) continue;
    onProgress?.(`מצפינים: ${item.key}`);
    const { error } = await supabase
      .from("family_state")
      .upsert({ family_id: familyId, key: item.key + ENC_SUFFIX, value: await encodeValue(item.key, item.value) }, { onConflict: "family_id,key" });
    if (error) report.problems.push(item.key);
    else report.keys++;
  }
  const photos = await listPhotos();
  const existing = new Set(photos.filter((p) => p.endsWith(".enc")));
  for (const path of photos.filter((p) => !p.endsWith(".enc"))) {
    if (existing.has(path + ".enc")) continue;
    onProgress?.(`מצפינים צילום ${report.photos + 1}`);
    try {
      await upload(path + ".enc", await encryptPhoto(path, await download(path)));
      report.photos++;
    } catch {
      report.problems.push(path);
    }
  }
  return report;
}

/**
 * Step 2, on a DIFFERENT device than the one that set it up: open every encrypted copy and
 * compare it with the readable one. Fixes stale copies, then records the check.
 */
export async function verifyFromThisDevice(onProgress?: (text: string) => void): Promise<Report> {
  const current = row();
  if (!current || state.kind !== "ready") throw new Error("e2ee-locked");
  if (current.setup_device === state.deviceId) throw new Error("e2ee-same-device");
  const supabase = getSupabase();
  const report: Report = { keys: 0, photos: 0, problems: [] };
  const wanted = current.encrypted_keys.flatMap((key) => [key, key + ENC_SUFFIX]);
  const { data: rows } = await supabase.from("family_state").select("key,value").eq("family_id", familyId!).in("key", wanted);
  const byKey = new Map((rows ?? []).map((item) => [item.key as string, item.value]));
  for (const key of current.encrypted_keys) {
    if (!byKey.has(key)) continue;
    onProgress?.(`בודקים: ${key}`);
    let ok = false;
    try {
      ok = canonical(await decodeValue(key, byKey.get(key + ENC_SUFFIX))) === canonical(byKey.get(key));
    } catch {
      ok = false;
    }
    if (!ok) {
      // Changed since the copy (or never copied): copy again from here, then check again.
      const envelope = await encodeValue(key, byKey.get(key));
      await supabase.from("family_state").upsert({ family_id: familyId, key: key + ENC_SUFFIX, value: envelope }, { onConflict: "family_id,key" });
      const { data: again } = await supabase.from("family_state").select("value").eq("family_id", familyId!).eq("key", key + ENC_SUFFIX).single();
      ok = canonical(await decodeValue(key, again?.value)) === canonical(byKey.get(key));
    }
    if (ok) report.keys++;
    else report.problems.push(key);
  }
  const photos = await listPhotos();
  const encrypted = new Set(photos.filter((p) => p.endsWith(".enc")));
  for (const path of photos.filter((p) => !p.endsWith(".enc"))) {
    onProgress?.(`בודקים צילום ${report.photos + 1}`);
    try {
      const plain = await download(path);
      if (!encrypted.has(path + ".enc")) await upload(path + ".enc", await encryptPhoto(path, plain));
      const opened = await decryptPhoto(path + ".enc", await download(path + ".enc"));
      if ((await sha256(opened)) !== (await sha256(plain))) throw new Error("mismatch");
      report.photos++;
    } catch {
      report.problems.push(path);
    }
  }
  if (report.problems.length === 0) {
    const { error } = await supabase
      .from("family_crypto")
      .update({ verified_device: state.deviceId, verified_at: new Date().toISOString() })
      .eq("family_id", familyId!);
    if (error) report.problems.push("verify-mark");
  }
  await loadE2EE(familyId!);
  return report;
}

/**
 * Step 3 (owner, after step 2). Resumable at every point, and nothing readable is deleted before
 * its encrypted replacement exists and opens:
 *  1. phase "switching": from now on every device writes ciphertext only (the server refuses plain);
 *  2. every readable photo gets its encrypted copy (made now if it was missing);
 *  3. each chosen key becomes ciphertext, receipt links point at the encrypted photos, and each
 *     value is read back from the server and opened before going on;
 *  4. only then the readable copies (`@enc` twins, plain photos) are deleted;
 *  5. "done" — the server itself refuses it while anything readable is left, or if the device that
 *     ran the check from another device no longer holds the current key.
 * If something fails, the report lists it, the phase stays "switching", and pressing again continues.
 */
export async function switchToEncryptedOnly(onProgress?: (text: string) => void): Promise<Report> {
  let current = row();
  if (!current || !e2eeReady()) throw new Error("e2ee-locked");
  const supabase = getSupabase();
  const report: Report = { keys: 0, photos: 0, problems: [] };
  if (current.phase === "copying") {
    if (!current.verified_at) throw new Error("e2ee-not-verified");
    const { error } = await supabase.from("family_crypto").update({ phase: "switching" }).eq("family_id", familyId!);
    if (error) throw error;
    await loadE2EE(familyId!);
    current = row();
    if (!current) throw new Error("e2ee-state");
  }

  // 2. An encrypted copy of every readable photo.
  const photos = await listPhotos();
  const encryptedPhotos = new Set(photos.filter((p) => p.endsWith(".enc")));
  const plainPhotos = photos.filter((p) => !p.endsWith(".enc"));
  for (const path of plainPhotos.filter((p) => !encryptedPhotos.has(p + ".enc"))) {
    onProgress?.("מצפינים צילום שעוד לא הוצפן");
    try {
      await upload(path + ".enc", await encryptPhoto(path, await download(path)));
      encryptedPhotos.add(path + ".enc");
    } catch {
      report.problems.push(path);
    }
  }

  // 3. Ciphertext only, read back and opened.
  const { data: rows, error: readError } = await supabase
    .from("family_state")
    .select("key,value")
    .eq("family_id", familyId!)
    .in("key", current.encrypted_keys);
  if (readError) throw readError;
  for (const item of rows ?? []) {
    onProgress?.(`עוברים להצפנה: ${item.key}`);
    try {
      let value = await decodeValue(item.key, item.value);
      if (item.key === "nestly-receipts" && Array.isArray(value)) {
        value = value.map((receipt: { photos?: string[] }) => ({
          ...receipt,
          photos: (receipt.photos ?? []).map((p) => (!p.endsWith(".enc") && encryptedPhotos.has(p + ".enc") ? p + ".enc" : p)),
        }));
      }
      if (!isEnvelope(item.value) || item.key === "nestly-receipts") {
        const { error } = await supabase
          .from("family_state")
          .upsert({ family_id: familyId, key: item.key, value: await encodeValue(item.key, value) }, { onConflict: "family_id,key" });
        if (error) throw error;
      }
      const { data: back } = await supabase.from("family_state").select("value").eq("family_id", familyId!).eq("key", item.key).single();
      if (!isEnvelope(back?.value) || canonical(await decodeValue(item.key, back?.value)) !== canonical(value)) throw new Error("readback");
      report.keys++;
    } catch {
      report.problems.push(item.key);
    }
  }
  if (report.problems.length) return report;

  // 4. The readable copies.
  onProgress?.("מוחקים את העותקים הקריאים");
  const { error: copiesError } = await supabase
    .from("family_state")
    .delete()
    .eq("family_id", familyId!)
    .in("key", current.encrypted_keys.map((k) => k + ENC_SUFFIX));
  if (copiesError) report.problems.push("copies-remove");
  const removable = plainPhotos.filter((p) => encryptedPhotos.has(p + ".enc"));
  for (let i = 0; i < removable.length; i += 50) {
    const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(removable.slice(i, i + 50));
    if (error) report.problems.push("photos-remove");
    else report.photos += removable.slice(i, i + 50).length;
  }
  if (report.problems.length) return report;

  // 5. Done — checked again by the server.
  if (current.phase !== "done") {
    const { error } = await supabase.from("family_crypto").update({ phase: "done" }).eq("family_id", familyId!);
    if (error) report.problems.push("done-check");
    await loadE2EE(familyId!);
  }
  return report;
}
