import { describe, expect, it } from "vitest";
import {
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
  newDeviceKeys,
  newFamilyKey,
  newRecoveryCode,
  normalizeRecoveryCode,
  openVault,
  pairingCode,
  recoveryKeys,
  sealVault,
  unwrapWith,
  wrapFor,
} from "./crypto";

const FAM = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const sample = [{ id: "e1", type: "expense", title: "סופר לדוגמה", amount: 123.4 }];

describe("e2ee crypto", () => {
  it("encrypts content that only the family key opens, bound to family and slot", async () => {
    const fk = await newFamilyKey(1);
    const env = await encryptJson(fk, FAM, "finance", sample);
    expect(JSON.stringify(env)).not.toContain("סופר");
    expect(await decryptJson(new Map([[1, fk]]), FAM, "finance", env)).toEqual(sample);
    await expect(decryptJson(new Map([[1, fk]]), OTHER, "finance", env)).rejects.toThrow();
    await expect(decryptJson(new Map([[1, fk]]), FAM, "receipts", env)).rejects.toThrow();
    const otherKey = await newFamilyKey(1);
    await expect(decryptJson(new Map([[1, otherKey]]), FAM, "finance", env)).rejects.toThrow();
    const tampered = { ...env, ct: env.ct.slice(0, -4) + (env.ct.endsWith("AAAA") ? "BBBB" : "AAAA") };
    await expect(decryptJson(new Map([[1, fk]]), FAM, "finance", tampered)).rejects.toThrow();
  });

  it("gives the family key to a second device; the pairing code needs no key and tells devices apart", async () => {
    const fk = await newFamilyKey(1);
    const phone = await newDeviceKeys();
    // Both sides can show the code before any key moves: it comes from the public key alone.
    const code = await pairingCode(FAM, phone.publicJwk);
    expect(code).toMatch(/^\d{4} \d{4} \d{4}$/);
    expect(await pairingCode(FAM, { ...phone.publicJwk })).toBe(code);
    const wrapped = await wrapFor(phone.publicJwk, fk, `${FAM}|device:p`);
    const got = await unwrapWith(phone.privateKey, wrapped, `${FAM}|device:p`, 1);
    expect(Array.from(got.raw)).toEqual(Array.from(fk.raw));
    // Another device cannot open it, and a swapped device (or another family) shows a different code.
    const stranger = await newDeviceKeys();
    await expect(unwrapWith(stranger.privateKey, wrapped, `${FAM}|device:p`, 1)).rejects.toThrow();
    expect(await pairingCode(FAM, stranger.publicJwk)).not.toBe(code);
    expect(await pairingCode("another-family", phone.publicJwk)).not.toBe(code);
  });

  it("recovers with the code (also typed loosely), not with a wrong one", async () => {
    const fk = await newFamilyKey(1);
    const code = newRecoveryCode();
    expect(code).toMatch(/^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);
    const rec = await recoveryKeys(code, FAM);
    const wrapped = await wrapFor(rec.publicJwk, fk, `${FAM}|recovery`);
    const again = await recoveryKeys(code.toLowerCase().replace(/-/g, " "), FAM);
    expect(again.publicJwk).toEqual(rec.publicJwk);
    const got = await unwrapWith(again.privateKey, wrapped, `${FAM}|recovery`, 1);
    expect(Array.from(got.raw)).toEqual(Array.from(fk.raw));
    const wrong = await recoveryKeys(newRecoveryCode(), FAM);
    await expect(unwrapWith(wrong.privateKey, wrapped, `${FAM}|recovery`, 1)).rejects.toThrow();
    expect(normalizeRecoveryCode("short")).toBeNull();
  });

  it("rotation: the new key opens old and new content; the old key alone does not open new content", async () => {
    const v1 = await newFamilyKey(1);
    const rec = await recoveryKeys(newRecoveryCode(), FAM);
    const oldEnv = await encryptJson(v1, FAM, "finance", sample);
    const v2 = await newFamilyKey(2);
    const keys = new Map([[1, v1], [2, v2]]);
    const sealed = await sealVault(v2, FAM, keys, rec.publicJwk);
    const newEnv = await encryptJson(v2, FAM, "finance", [{ id: "e2" }]);
    const opened = await openVault(v2, FAM, sealed);
    expect(await decryptJson(opened.keys, FAM, "finance", oldEnv)).toEqual(sample);
    expect(await decryptJson(opened.keys, FAM, "finance", newEnv)).toEqual([{ id: "e2" }]);
    expect(opened.recoveryPublic).toEqual(rec.publicJwk);
    await expect(decryptJson(new Map([[1, v1]]), FAM, "finance", newEnv)).rejects.toThrow();
    await expect(openVault(v1, FAM, sealed)).rejects.toThrow();
  });

  it("encrypts photo bytes", async () => {
    const fk = await newFamilyKey(3);
    const photo = new Uint8Array([0xff, 0xd8, 1, 2, 3, 4, 5]);
    const enc = await encryptBytes(fk, FAM, "fam/r-1.jpg", photo);
    expect(Array.from(enc.slice(0, 5))).toEqual(Array.from(new TextEncoder().encode("NENC1")));
    expect(Array.from(await decryptBytes(new Map([[3, fk]]), FAM, "fam/r-1.jpg", enc))).toEqual(Array.from(photo));
    await expect(decryptBytes(new Map([[3, fk]]), FAM, "fam/r-2.jpg", enc)).rejects.toThrow();
  });
});
