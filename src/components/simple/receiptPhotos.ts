"use client";

import { getSupabase } from "@/lib/supabase/client";
import { decryptPhoto, encryptPhoto, keyMode } from "@/lib/e2ee/familyKeys";

/**
 * Original receipt photos.
 * Family members: private Supabase Storage bucket `receipt-photos`,
 * path `<familyId>/<receiptId>-<n>.jpg`, readable per the finance permission.
 * End-to-end encrypted families: the file is encrypted on this device first and stored as
 * `<path>.enc` (while moving, both are kept until the family verified the encrypted copy).
 * Without a family (guest/preview): kept on this device in IndexedDB,
 * path `local:<receiptId>-<n>`.
 */

const BUCKET = "receipt-photos";
const DB_NAME = "nestly-receipt-photos";
const STORE = "photos";

type PhotoPage = { data: string; mimeType: string };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

function toBlob(page: PhotoPage): Blob {
  const binary = atob(page.data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: page.mimeType });
}

/** Stores the photos and returns their paths. Throws when nothing could be stored. */
export async function saveReceiptPhotos(
  receiptId: string,
  pages: PhotoPage[],
  familyId: string | null | undefined
): Promise<string[]> {
  const paths: string[] = [];

  for (const [index, page] of pages.entries()) {
    if (!page.data) continue;
    const blob = toBlob(page);
    const extension = page.mimeType === "application/pdf" ? "pdf" : "jpg";

    if (familyId) {
      const path = `${familyId}/${receiptId}-${index + 1}.${extension}`;
      const mode = keyMode("nestly-receipts");
      if (mode !== "encrypted") {
        const { error } = await getSupabase()
          .storage.from(BUCKET)
          .upload(path, blob, { contentType: page.mimeType, upsert: true });
        if (error) throw error;
      }
      if (mode !== "plain") {
        try {
          const sealed = await encryptPhoto(path, new Uint8Array(await blob.arrayBuffer()));
          const { error } = await getSupabase()
            .storage.from(BUCKET)
            .upload(path + ".enc", new Blob([sealed], { type: "application/octet-stream" }), {
              contentType: "application/octet-stream",
              upsert: true,
            });
          if (error) throw error;
        } catch (problem) {
          // While moving, the readable copy is enough (the check step adds the encrypted one).
          if (mode === "encrypted") throw problem;
        }
      }
      paths.push(mode === "encrypted" ? path + ".enc" : path);
    } else {
      const path = `local:${receiptId}-${index + 1}`;
      await withStore("readwrite", (store) => store.put(blob, path));
      paths.push(path);
    }
  }

  return paths;
}

/** A URL that shows the photo (short-lived for family photos). */
export async function receiptPhotoUrl(path: string): Promise<string> {
  if (path.startsWith("local:")) {
    const blob = await withStore<Blob | undefined>("readonly", (store) => store.get(path) as IDBRequest<Blob | undefined>);
    if (!blob) throw new Error("missing");
    return URL.createObjectURL(blob);
  }

  if (path.endsWith(".enc")) {
    // Downloaded as ciphertext and opened here; the server never sees the photo.
    const { data, error } = await getSupabase().storage.from(BUCKET).download(path);
    if (error || !data) throw error ?? new Error("missing");
    const plain = await decryptPhoto(path, new Uint8Array(await data.arrayBuffer()));
    const type = /\.pdf\.enc$/.test(path) ? "application/pdf" : "image/jpeg";
    return URL.createObjectURL(new Blob([plain], { type }));
  }

  const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrl(path, 300);
  if (error || !data) throw error ?? new Error("missing");
  return data.signedUrl;
}

export type PhotoDeleteResult = {
  /** Photos confirmed removed. */
  removed: number;
  /** Photos that could not be removed or whose removal could not be confirmed. */
  failed: number;
  /** Paths that do not belong to this family and receipt: never touched. */
  skipped: number;
};

/**
 * Removes the original photos of a deleted receipt — only those that belong to the active family
 * and to this receipt. The result says what really happened: removal is counted only when the
 * server (or the device store) confirmed it, including the encrypted `.enc` copy.
 */
export async function deleteReceiptPhotos(
  paths: string[],
  owner: { receiptId: string; familyId: string | null | undefined }
): Promise<PhotoDeleteResult> {
  const result: PhotoDeleteResult = { removed: 0, failed: 0, skipped: 0 };

  for (const path of paths) {
    if (path.startsWith("local:")) {
      if (!path.startsWith(`local:${owner.receiptId}-`)) {
        result.skipped += 1;
        continue;
      }
      try {
        await withStore("readwrite", (store) => store.delete(path));
        result.removed += 1;
      } catch {
        result.failed += 1;
      }
      continue;
    }

    // <familyId>/<receiptId>-<n>.<ext>[.enc] — the family and the receipt must both match.
    if (!owner.familyId || !path.startsWith(`${owner.familyId}/${owner.receiptId}-`)) {
      result.skipped += 1;
      continue;
    }
    // While moving to encryption both the readable and the encrypted copy can exist.
    const base = path.replace(/\.enc$/, "");
    try {
      const { data, error } = await getSupabase().storage.from(BUCKET).remove([base, base + ".enc"]);
      // A refused removal can come back without an error but without the file in the answer.
      const confirmed = (data ?? []).some((file) => file.name === base || file.name === base + ".enc");
      if (error || !confirmed) result.failed += 1;
      else result.removed += 1;
    } catch {
      result.failed += 1;
    }
  }

  return result;
}

/** Plain words for what happened to a receipt's photos, or null when there is nothing to tell. */
export function photoDeleteMessage(result: PhotoDeleteResult, had: number): string | null {
  if (had === 0) return null;
  if (result.failed === 0 && result.skipped === 0) return result.removed > 0 ? "הצילום המקורי נמחק." : null;
  if (result.failed > 0) return "הצילום המקורי לא נמחק מהשרת (לא אושר). הוא נשאר שמור בנפרד, ואפשר לנסות שוב מאוחר יותר או לפנות לבעל החשבון.";
  return "הצילום לא שייך למשפחה הפעילה או לקבלה הזו, ולכן לא נמחק.";
}
