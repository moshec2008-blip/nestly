"use client";

import { getSupabase } from "@/lib/supabase/client";

/**
 * Original receipt photos.
 * Family members: private Supabase Storage bucket `receipt-photos`,
 * path `<familyId>/<receiptId>-<n>.jpg`, readable per the finance permission.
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
      const { error } = await getSupabase()
        .storage.from(BUCKET)
        .upload(path, blob, { contentType: page.mimeType, upsert: true });
      if (error) throw error;
      paths.push(path);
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

  const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrl(path, 300);
  if (error || !data) throw error ?? new Error("missing");
  return data.signedUrl;
}
