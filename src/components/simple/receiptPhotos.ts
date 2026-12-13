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
export class StaleContextError extends Error {}

export async function saveReceiptPhotos(
  receiptId: string,
  pages: PhotoPage[],
  familyId: string | null | undefined,
  /** False once the device left the family/space this upload started in: stop before the next step,
   *  so no page is encrypted with another family's key or stored under its mode. */
  stillCurrent: () => boolean = () => true
): Promise<string[]> {
  const paths: string[] = [];

  for (const [index, page] of pages.entries()) {
    if (!page.data) continue;
    if (!stillCurrent()) throw new StaleContextError("context changed");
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
        if (!stillCurrent()) throw new StaleContextError("context changed");
        try {
          // Prepare, then check; encrypt (with this family's key only), then check; then upload.
          const bytes = new Uint8Array(await blob.arrayBuffer());
          if (!stillCurrent()) throw new StaleContextError("context changed");
          const sealed = await encryptPhoto(path, bytes, familyId);
          if (!stillCurrent()) throw new StaleContextError("context changed");
          const { error } = await getSupabase()
            .storage.from(BUCKET)
            .upload(path + ".enc", new Blob([sealed], { type: "application/octet-stream" }), {
              contentType: "application/octet-stream",
              upsert: true,
            });
          if (error) throw error;
        } catch (problem) {
          // A changed context always stops the upload — never swallowed, also while moving.
          if (problem instanceof StaleContextError) throw problem;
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
  /** Photos whose recorded copy the server confirmed removed. */
  removed: number;
  /** The server answered without an error but did not list the recorded copy: not confirmed. */
  unverified: number;
  /** An error or no answer. */
  failed: number;
  /** Paths that do not belong to this family and receipt: never touched. */
  skipped: number;
  /** While the family is (or was) moving to encryption a second copy may exist; it was asked to be
   *  removed too, but whether it existed and went cannot be confirmed from the answer. */
  companionUnknown: number;
};

/**
 * Removes the original photos of a deleted receipt — only those that belong to the active family
 * and to this receipt. Storage lists only what it really removed: a file that did not exist and a
 * removal that was refused both come back without an error and without the file. So only the copy
 * the receipt recorded (it is known to exist) can be confirmed; anything else is reported as such.
 */
export async function deleteReceiptPhotos(
  paths: string[],
  owner: { receiptId: string; familyId: string | null | undefined }
): Promise<PhotoDeleteResult> {
  const result: PhotoDeleteResult = { removed: 0, unverified: 0, failed: 0, skipped: 0, companionUnknown: 0 };
  const mayHaveCompanion = keyMode("nestly-receipts") !== "plain";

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
    const base = path.replace(/\.enc$/, "");
    const companion = path.endsWith(".enc") ? base : base + ".enc";
    try {
      const { data, error } = await getSupabase().storage.from(BUCKET).remove([path, companion]);
      const listed = new Set((data ?? []).map((file) => file.name));
      if (error) result.failed += 1;
      else if (listed.has(path)) result.removed += 1;
      else result.unverified += 1;
      if (!error && mayHaveCompanion && !listed.has(companion)) result.companionUnknown += 1;
    } catch {
      result.failed += 1;
    }
  }

  return result;
}

/** Everything that was meant to go is confirmed gone. */
export function photoDeleteComplete(result: PhotoDeleteResult): boolean {
  return result.failed === 0 && result.unverified === 0 && result.skipped === 0 && result.companionUnknown === 0;
}

/** Plain words for what happened to a receipt's photos (nothing more than what is known). */
export function photoDeleteMessage(result: PhotoDeleteResult, had: number): string | null {
  if (had === 0) return null;
  if (result.failed > 0 || result.unverified > 0) {
    return "לא הצלחנו לאשר שהצילום המקורי נמחק מהשרת. ייתכן שהוא עדיין שמור שם בנפרד.";
  }
  if (result.skipped > 0) return "הצילום לא שייך למשפחה הפעילה או לקבלה הזו, ולכן לא נמחק.";
  if (result.companionUnknown > 0) {
    return "הצילום המקורי נמחק. לא ניתן היה לאשר אם היה ממנו גם עותק מוצפן נוסף ואם נמחק.";
  }
  return result.removed > 0 ? "הצילום המקורי נמחק." : null;
}
