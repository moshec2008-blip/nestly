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
  // The family moved to encrypted files after this link was saved: only the encrypted copy is left.
  if (error && keyMode("nestly-receipts") === "encrypted") return receiptPhotoUrl(path + ".enc");
  if (error || !data) throw error ?? new Error("missing");
  return data.signedUrl;
}

/** The link, and whether it is a PDF (which cannot be shown as a picture). */
export async function openReceiptPhoto(path: string): Promise<{ url: string; pdf: boolean }> {
  const url = await receiptPhotoUrl(path);
  // A file kept on the device has no extension: its own type tells.
  const pdf = path.startsWith("local:") ? (await (await fetch(url)).blob()).type === "application/pdf" : /\.pdf(\.enc)?$/.test(path);
  return { url, pdf };
}

/** A stored original, ready to be read again. */
export async function loadReceiptPhoto(path: string): Promise<PhotoPage> {
  const response = await fetch(await receiptPhotoUrl(path));
  if (!response.ok) throw new Error("missing");
  const blob = await response.blob();
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return { data: url.split(",")[1] ?? "", mimeType: blob.type || (/\.pdf(\.enc)?$/.test(path) ? "application/pdf" : "image/jpeg") };
}

export type LostPhoto = { id: string; date: string; paths: string[] };

/** Stored receipt photos that no receipt points to. Travel documents are kept by their trip and are left out. */
export function groupLostPhotos(files: Array<{ name: string; created_at?: string | null }>, familyId: string, known: string[], now: number): LostPhoto[] {
  const receipts = new Set(known);
  const found = new Map<string, LostPhoto>();
  for (const file of files) {
    const match = /^(.+)-\d+\.(?:jpg|pdf)(\.enc)?$/.exec(file.name);
    const at = Date.parse(file.created_at ?? "");
    // A photo from the last minutes may belong to a receipt that is still being saved.
    if (!match || match[1].startsWith("trip-") || receipts.has(match[1]) || !(now - at > 10 * 60_000)) continue;
    const photo = found.get(match[1]) ?? { id: match[1], date: new Date(at).toLocaleDateString("en-CA"), paths: [] };
    photo.paths.push(`${familyId}/${file.name}`);
    found.set(match[1], photo);
  }
  return [...found.values()]
    // Kept both readable and encrypted: one picture, not two.
    .map((photo) => ({ ...photo, paths: photo.paths.filter((path) => !path.endsWith(".enc") || !photo.paths.includes(path.slice(0, -4))).sort() }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function findPhotosWithoutReceipt(familyId: string, known: string[]): Promise<LostPhoto[]> {
  const files: Array<{ name: string; created_at?: string | null }> = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await getSupabase().storage.from(BUCKET).list(familyId, { limit: 1000, offset });
    if (error || !data) throw error ?? new Error("list");
    files.push(...data);
    if (data.length < 1000) break;
  }
  return groupLostPhotos(files, familyId, known, Date.now());
}

/** Delete stored originals (a travel document the family removed). */
export async function removeReceiptPhotos(paths: string[]): Promise<void> {
  const local = paths.filter((path) => path.startsWith("local:"));
  for (const path of local) await withStore("readwrite", (store) => store.delete(path));
  const remote = paths.filter((path) => !path.startsWith("local:")).flatMap((path) => (path.endsWith(".enc") ? [path] : [path, path + ".enc"]));
  if (remote.length) {
    const { error } = await getSupabase().storage.from(BUCKET).remove(remote);
    if (error) throw error;
  }
}
