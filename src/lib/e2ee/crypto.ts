/**
 * End-to-end encryption primitives for family data (no network, no storage).
 *
 * - Family key: AES-256-GCM, one per key version. Content is encrypted with it in the browser.
 * - Devices: an ECDH P-256 key pair per device; the private key is created non-extractable
 *   (the browser can use it but never hand it out). The family key reaches a device "wrapped"
 *   for its public key (ephemeral ECDH + HKDF-SHA-256 + AES-GCM).
 * - Recovery: a random code the family keeps (about 120 bits). It deterministically yields a
 *   P-256 key pair, so any device can wrap new key versions for it without knowing the code.
 *
 * Everything here uses the browser's WebCrypto; @noble/curves only computes the recovery
 * public key from its private scalar (WebCrypto cannot do that).
 */
import { p256 } from "@noble/curves/nist.js";

const subtle = () => globalThis.crypto.subtle;
const te = new TextEncoder();
const td = new TextDecoder();

// ---- bytes ----------------------------------------------------------------
export function toB64(bytes: Uint8Array | ArrayBuffer): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(binary);
}
export function fromB64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
function b64url(bytes: Uint8Array) {
  return toB64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function random(n: number) {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

// ---- family key --------------------------------------------------------------
export type FamilyKey = { version: number; key: CryptoKey; raw: Uint8Array<ArrayBuffer> };

export async function newFamilyKey(version: number): Promise<FamilyKey> {
  const raw = random(32);
  return importFamilyKey(version, raw);
}
export async function importFamilyKey(version: number, raw: Uint8Array<ArrayBuffer>): Promise<FamilyKey> {
  const key = await subtle().importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  return { version, key, raw };
}

// ---- content (JSON values) ------------------------------------------------
export type Envelope = { nestly_enc: 1; v: number; iv: string; ct: string };

export function isEnvelope(value: unknown): value is Envelope {
  return Boolean(value && typeof value === "object" && (value as Envelope).nestly_enc === 1 && typeof (value as Envelope).ct === "string");
}

/** The family and the slot are bound in (AAD): a ciphertext cannot be moved to another family or key. */
function aad(familyId: string, slot: string) {
  return te.encode(`nestly|${familyId}|${slot}`);
}

export async function encryptJson(fk: FamilyKey, familyId: string, slot: string, value: unknown): Promise<Envelope> {
  const iv = random(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aad(familyId, slot) }, fk.key, te.encode(JSON.stringify(value)));
  return { nestly_enc: 1, v: fk.version, iv: toB64(iv), ct: toB64(ct) };
}

export async function decryptJson(keys: Map<number, FamilyKey>, familyId: string, slot: string, envelope: Envelope): Promise<unknown> {
  const fk = keys.get(envelope.v);
  if (!fk) throw new Error("e2ee-missing-key");
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: fromB64(envelope.iv), additionalData: aad(familyId, slot) },
    fk.key,
    fromB64(envelope.ct)
  );
  return JSON.parse(td.decode(plain));
}

// ---- files (receipt photos) ------------------------------------------------
const MAGIC = te.encode("NENC1");

export async function encryptBytes(fk: FamilyKey, familyId: string, slot: string, plain: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const iv = random(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aad(familyId, slot) }, fk.key, plain));
  const out = new Uint8Array(MAGIC.length + 4 + 12 + ct.length);
  out.set(MAGIC, 0);
  new DataView(out.buffer).setUint32(MAGIC.length, fk.version);
  out.set(iv, MAGIC.length + 4);
  out.set(ct, MAGIC.length + 16);
  return out;
}

export async function decryptBytes(keys: Map<number, FamilyKey>, familyId: string, slot: string, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (!MAGIC.every((byte, i) => data[i] === byte)) throw new Error("e2ee-not-encrypted");
  const version = new DataView(data.buffer, data.byteOffset).getUint32(MAGIC.length);
  const fk = keys.get(version);
  if (!fk) throw new Error("e2ee-missing-key");
  const iv = data.slice(MAGIC.length + 4, MAGIC.length + 16);
  const plain = await subtle().decrypt({ name: "AES-GCM", iv, additionalData: aad(familyId, slot) }, fk.key, data.slice(MAGIC.length + 16));
  return new Uint8Array(plain);
}

// ---- device keys and wrapping -----------------------------------------------
export type DeviceKeys = { privateKey: CryptoKey; publicJwk: JsonWebKey };

export async function newDeviceKeys(): Promise<DeviceKeys> {
  // extractable = false: the private key can be used by this browser but never exported.
  const pair = (await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])) as CryptoKeyPair;
  const jwk = await subtle().exportKey("jwk", pair.publicKey);
  return { privateKey: pair.privateKey, publicJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } };
}

export type Wrapped = { epk: JsonWebKey; iv: string; ct: string };

async function kek(privateKey: CryptoKey, publicJwk: JsonWebKey, salt: Uint8Array<ArrayBuffer>, info: string) {
  const pub = await subtle().importKey("jwk", publicJwk, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = await subtle().deriveBits({ name: "ECDH", public: pub }, privateKey, 256);
  const base = await subtle().importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: te.encode(info) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/** Wrap a family key for one recipient public key (a device, or the recovery code). */
export async function wrapFor(recipient: JsonWebKey, fk: FamilyKey, info: string): Promise<Wrapped> {
  const eph = (await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const epk = await subtle().exportKey("jwk", eph.publicKey);
  const salt = te.encode(`${epk.x}.${epk.y}`);
  const key = await kek(eph.privateKey, recipient, salt, `nestly-wrap|${info}|v${fk.version}`);
  const iv = random(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv }, key, fk.raw);
  return { epk: { kty: epk.kty, crv: epk.crv, x: epk.x, y: epk.y }, iv: toB64(iv), ct: toB64(ct) };
}

export async function unwrapWith(privateKey: CryptoKey, wrapped: Wrapped, info: string, version: number): Promise<FamilyKey> {
  const salt = te.encode(`${wrapped.epk.x}.${wrapped.epk.y}`);
  const key = await kek(privateKey, wrapped.epk, salt, `nestly-wrap|${info}|v${version}`);
  const raw = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: fromB64(wrapped.iv) }, key, fromB64(wrapped.ct)));
  return importFamilyKey(version, raw);
}

// ---- recovery code ------------------------------------------------------------
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

/** 24 characters from 32 symbols = 120 random bits, shown as 6 groups of 4. */
export function newRecoveryCode(): string {
  const bytes = random(24);
  const chars = Array.from(bytes, (b) => ALPHABET[b % 32]);
  return chars.join("").match(/.{4}/g)!.join("-");
}

export function normalizeRecoveryCode(input: string): string | null {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/0/g, "O").replace(/1/g, "I");
  if (clean.length !== 24 || [...clean].some((c) => !ALPHABET.includes(c))) return null;
  return clean;
}

/** The recovery key pair, derived from the code (never stored). */
export async function recoveryKeys(code: string, familyId: string): Promise<DeviceKeys> {
  const normalized = normalizeRecoveryCode(code);
  if (!normalized) throw new Error("e2ee-bad-code");
  const base = await subtle().importKey("raw", te.encode(normalized), "HKDF", false, ["deriveBits"]);
  for (let counter = 0; counter < 8; counter++) {
    const d = new Uint8Array(
      await subtle().deriveBits(
        { name: "HKDF", hash: "SHA-256", salt: te.encode("nestly-recovery-v1"), info: te.encode(`${familyId}|${counter}`) },
        base,
        256
      )
    );
    if (!p256.utils.isValidSecretKey(d)) continue;
    const pub = p256.getPublicKey(d, false); // 0x04 || x || y
    const x = b64url(pub.slice(1, 33));
    const y = b64url(pub.slice(33, 65));
    const privateKey = await subtle().importKey(
      "jwk",
      { kty: "EC", crv: "P-256", x, y, d: b64url(d), ext: false },
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveBits"]
    );
    return { privateKey, publicJwk: { kty: "EC", crv: "P-256", x, y } };
  }
  throw new Error("e2ee-bad-code");
}

// ---- comparing devices ---------------------------------------------------------
/**
 * A 6-digit code from the family key and a device's public key. The approving device and the
 * new device both show it: if they match, the new device got the real family key and the
 * approver wrapped it for the real device (no one swapped keys on the way).
 */
/**
 * The pairing code: what the approving device and the new device both show BEFORE the family key
 * is handed over, so a device slipped in by the server (its public key swapped) is caught in time.
 * Made from the new device's public key only, so it needs no secret. 12 digits (~40 bits): too many
 * for anyone to generate a fake device key that happens to show the same code.
 */
export async function pairingCode(familyId: string, devicePublic: JsonWebKey): Promise<string> {
  const data = te.encode(`nestly-pair|${familyId}|${devicePublic.x}.${devicePublic.y}`);
  const hash = new Uint8Array(await subtle().digest("SHA-256", data));
  let n = 0;
  for (let i = 0; i < 6; i++) n = n * 256 + hash[i]; // 48 bits, exact in a JS number
  const digits = String(n % 1_000_000_000_000).padStart(12, "0");
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
}

// ---- the vault: all key versions + the recovery public key, under the newest key ----
export type Vault = { keyring: Record<string, string>; recoveryPublic: JsonWebKey };

export async function sealVault(latest: FamilyKey, familyId: string, keys: Map<number, FamilyKey>, recoveryPublic: JsonWebKey) {
  const keyring: Record<string, string> = {};
  keys.forEach((fk, version) => (keyring[String(version)] = toB64(fk.raw)));
  return encryptJson(latest, familyId, "vault", { keyring, recoveryPublic } satisfies Vault);
}

export async function openVault(latest: FamilyKey, familyId: string, sealed: Envelope) {
  const vault = (await decryptJson(new Map([[latest.version, latest]]), familyId, "vault", sealed)) as Vault;
  const keys = new Map<number, FamilyKey>();
  for (const [version, raw] of Object.entries(vault.keyring)) {
    keys.set(Number(version), await importFamilyKey(Number(version), fromB64(raw)));
  }
  keys.set(latest.version, latest);
  return { keys, recoveryPublic: vault.recoveryPublic };
}

export async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  return toB64(await subtle().digest("SHA-256", bytes));
}
