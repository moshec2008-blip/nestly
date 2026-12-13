import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({
  remove: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabase: () => ({ storage: { from: () => ({ remove: storage.remove }) } }),
}));
vi.mock("@/lib/e2ee/familyKeys", () => ({ decryptPhoto: vi.fn(), encryptPhoto: vi.fn(), keyMode: () => "plain" }));

import { deleteReceiptPhotos, photoDeleteMessage } from "./receiptPhotos";

const owner = { receiptId: "r1", familyId: "fam-a" };

describe("deleteReceiptPhotos", () => {
  beforeEach(() => storage.remove.mockReset());

  it("removes the readable and the encrypted copy, and counts it only when the server confirms", async () => {
    storage.remove.mockResolvedValue({ data: [{ name: "fam-a/r1-1.jpg" }], error: null });
    const result = await deleteReceiptPhotos(["fam-a/r1-1.jpg.enc"], owner);
    expect(storage.remove).toHaveBeenCalledWith(["fam-a/r1-1.jpg", "fam-a/r1-1.jpg.enc"]);
    expect(result).toEqual({ removed: 1, failed: 0, skipped: 0 });
  });

  it("a refused removal that comes back with no error and no file is a failure, not a success", async () => {
    storage.remove.mockResolvedValue({ data: [], error: null });
    const result = await deleteReceiptPhotos(["fam-a/r1-1.jpg"], owner);
    expect(result).toEqual({ removed: 0, failed: 1, skipped: 0 });
    expect(photoDeleteMessage(result, 1)).toMatch(/לא נמחק/);
  });

  it("an error or a thrown request is a failure", async () => {
    storage.remove.mockResolvedValueOnce({ data: null, error: { message: "x" } });
    expect((await deleteReceiptPhotos(["fam-a/r1-1.jpg"], owner)).failed).toBe(1);
    storage.remove.mockRejectedValueOnce(new Error("offline"));
    expect((await deleteReceiptPhotos(["fam-a/r1-1.jpg"], owner)).failed).toBe(1);
  });

  it("never touches a photo of another family, another receipt, or without a known family", async () => {
    const result = await deleteReceiptPhotos(["fam-b/r1-1.jpg", "fam-a/r2-1.jpg", "local:r2-1"], owner);
    expect(result).toEqual({ removed: 0, failed: 0, skipped: 3 });
    expect(storage.remove).not.toHaveBeenCalled();
    expect((await deleteReceiptPhotos(["fam-a/r1-1.jpg"], { receiptId: "r1", familyId: null })).skipped).toBe(1);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it("says nothing when there were no photos, and confirms only what was confirmed", () => {
    expect(photoDeleteMessage({ removed: 0, failed: 0, skipped: 0 }, 0)).toBeNull();
    expect(photoDeleteMessage({ removed: 1, failed: 0, skipped: 0 }, 1)).toBe("הצילום המקורי נמחק.");
  });
});
