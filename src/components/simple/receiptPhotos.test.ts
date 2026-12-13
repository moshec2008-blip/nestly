import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({ remove: vi.fn(), upload: vi.fn(), mode: "plain" as "plain" | "dual" | "encrypted" }));

vi.mock("@/lib/supabase/client", () => ({
  getSupabase: () => ({ storage: { from: () => ({ remove: storage.remove, upload: storage.upload }) } }),
}));
const keys = vi.hoisted(() => ({ encryptPhoto: vi.fn() }));
vi.mock("@/lib/e2ee/familyKeys", () => ({ decryptPhoto: vi.fn(), encryptPhoto: keys.encryptPhoto, keyMode: () => storage.mode }));

import { StaleContextError, deleteReceiptPhotos, photoDeleteComplete, photoDeleteMessage, saveReceiptPhotos } from "./receiptPhotos";

const owner = { receiptId: "r1", familyId: "fam-a" };

describe("deleteReceiptPhotos", () => {
  beforeEach(() => {
    storage.remove.mockReset();
    storage.mode = "plain";
  });

  it("the recorded copy confirmed removed (plain family) is a complete removal", async () => {
    storage.remove.mockResolvedValue({ data: [{ name: "fam-a/r1-1.jpg" }], error: null });
    const result = await deleteReceiptPhotos(["fam-a/r1-1.jpg"], owner);
    expect(storage.remove).toHaveBeenCalledWith(["fam-a/r1-1.jpg", "fam-a/r1-1.jpg.enc"]);
    expect(photoDeleteComplete(result)).toBe(true);
    expect(photoDeleteMessage(result, 1)).toBe("הצילום המקורי נמחק.");
  });

  it("regression: only the other copy listed is NOT a success for the recorded one", async () => {
    // The answer lists the encrypted companion but not the recorded readable copy.
    storage.remove.mockResolvedValue({ data: [{ name: "fam-a/r1-1.jpg.enc" }], error: null });
    const result = await deleteReceiptPhotos(["fam-a/r1-1.jpg"], owner);
    expect(result.removed).toBe(0);
    expect(result.unverified).toBe(1);
    expect(photoDeleteComplete(result)).toBe(false);
    expect(photoDeleteMessage(result, 1)).toMatch(/לא הצלחנו לאשר/);
  });

  it("while moving to encryption, an unlisted second copy is reported as unknown, not as removed", async () => {
    storage.mode = "dual";
    storage.remove.mockResolvedValue({ data: [{ name: "fam-a/r1-1.jpg" }], error: null });
    const result = await deleteReceiptPhotos(["fam-a/r1-1.jpg"], owner);
    expect(result).toMatchObject({ removed: 1, companionUnknown: 1 });
    expect(photoDeleteComplete(result)).toBe(false);
    expect(photoDeleteMessage(result, 1)).toMatch(/עותק מוצפן/);
  });

  it("an empty answer (missing file or refused removal) is unverified, an error or throw is a failure", async () => {
    storage.remove.mockResolvedValueOnce({ data: [], error: null });
    expect((await deleteReceiptPhotos(["fam-a/r1-1.jpg"], owner)).unverified).toBe(1);
    storage.remove.mockResolvedValueOnce({ data: null, error: { message: "x" } });
    expect((await deleteReceiptPhotos(["fam-a/r1-1.jpg"], owner)).failed).toBe(1);
    storage.remove.mockRejectedValueOnce(new Error("offline"));
    expect((await deleteReceiptPhotos(["fam-a/r1-1.jpg"], owner)).failed).toBe(1);
  });

  it("never touches a photo of another family, another receipt, or without a known family", async () => {
    const result = await deleteReceiptPhotos(["fam-b/r1-1.jpg", "fam-a/r2-1.jpg", "local:r2-1"], owner);
    expect(result.skipped).toBe(3);
    expect(storage.remove).not.toHaveBeenCalled();
    expect((await deleteReceiptPhotos(["fam-a/r1-1.jpg"], { receiptId: "r1", familyId: null })).skipped).toBe(1);
  });

  it("messages never promise a retry that does not exist", () => {
    const failed = { removed: 0, unverified: 0, failed: 1, skipped: 0, companionUnknown: 0 };
    expect(photoDeleteMessage(failed, 1)).not.toMatch(/לנסות שוב/);
    expect(photoDeleteMessage({ ...failed, failed: 0 }, 0)).toBeNull();
  });
});

describe("saveReceiptPhotos and a family switch (regression)", () => {
  it("stops before the next page once the family changed during a paused upload", async () => {
    let release!: () => void;
    storage.upload.mockReset();
    storage.upload.mockImplementationOnce(
      () => new Promise((resolve) => (release = () => resolve({ error: null })))
    );
    storage.upload.mockResolvedValue({ error: null });
    let current = true;
    const page = { data: btoa("x"), mimeType: "image/jpeg" };
    const run = saveReceiptPhotos("r1", [page, page], "fam-a", () => current);
    await Promise.resolve();
    current = false; // the person switched family while page 1 was uploading
    release();
    await expect(run).rejects.toBeInstanceOf(StaleContextError);
    expect(storage.upload).toHaveBeenCalledTimes(1);
    expect(storage.upload.mock.calls[0][0]).toBe("fam-a/r1-1.jpg");
  });
});

describe("encrypted photo upload and a family switch (regression)", () => {
  const page = { data: btoa("x"), mimeType: "image/jpeg" };
  const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => (resolve = res));
    return { promise, resolve };
  };

  beforeEach(() => {
    storage.upload.mockReset();
    storage.upload.mockResolvedValue({ error: null });
    keys.encryptPhoto.mockReset();
    storage.mode = "dual";
  });

  it("switch while the photo bytes are being prepared: no encryption, no encrypted upload, not swallowed", async () => {
    const bytes = deferred<ArrayBuffer>();
    const spy = vi.spyOn(Blob.prototype, "arrayBuffer").mockImplementation(() => bytes.promise);
    let current = true;
    const run = saveReceiptPhotos("r1", [page], "fam-a", () => current);
    await new Promise((resolve) => setTimeout(resolve, 0));
    current = false; // A → B (or A → B → A) while preparing
    bytes.resolve(new ArrayBuffer(1));
    await expect(run).rejects.toBeInstanceOf(StaleContextError);
    spy.mockRestore();
    expect(keys.encryptPhoto).not.toHaveBeenCalled();
    expect(storage.upload.mock.calls.map((call) => call[0])).toEqual(["fam-a/r1-1.jpg"]); // the readable copy only
  });

  it("switch while encrypting: the sealed copy is never uploaded, and the family is checked by the key", async () => {
    const sealed = deferred<Uint8Array>();
    keys.encryptPhoto.mockImplementation(() => sealed.promise);
    let current = true;
    const run = saveReceiptPhotos("r1", [page], "fam-a", () => current);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(keys.encryptPhoto).toHaveBeenCalledWith("fam-a/r1-1.jpg", expect.any(Uint8Array), "fam-a");
    current = false;
    sealed.resolve(new Uint8Array([1]));
    await expect(run).rejects.toBeInstanceOf(StaleContextError);
    expect(storage.upload.mock.calls.some((call) => String(call[0]).endsWith(".enc"))).toBe(false);
  });
});

