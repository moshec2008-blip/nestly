"use client";

/**
 * Sending receipt photos for reading, with the stage known at every moment:
 * "sending" (the photo is still going up — progress is real, from the upload) and then
 * "reading" (it arrived; the server is reading it). A weak signal that stalls with no error
 * is caught by stage, instead of one long wait that ends in a vague failure.
 *
 * Also: a time limit for any other step, and a content-free failure report (stage, how long,
 * what kind of error — never the photo, the receipt, the user or the family).
 */
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, getSupabase } from "@/lib/supabase/client";

export type ScanStage = "send" | "read" | "photo" | "sync";

/** No upload progress for this long while sending: the line is stuck. */
export const SEND_STALL_MS = 20_000;
/** After the photo arrived, how long the reading may take (the server gives up at ~50s). */
export const READ_LIMIT_MS = 58_000;

export class StageError extends Error {
  constructor(
    readonly stage: ScanStage,
    readonly kind: string,
    readonly ms: number,
    readonly payload?: { message?: string; error?: string }
  ) {
    super(`${stage}:${kind}`);
  }
}

type Progress = (stage: "sending" | "reading", sentShare: number) => void;

/** POST the photos to the reading function and resolve with its JSON answer (any status). */
export async function sendForReading(
  body: unknown,
  { signal, onProgress }: { signal: AbortSignal; onProgress?: Progress }
): Promise<{ status: number; json: Record<string, unknown> | null; ms: number }> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  const started = Date.now();
  const payload = JSON.stringify(body);
  // Cancelled while the session was being read: do not send a request nobody waits for any more.
  if (signal.aborted) throw new StageError("send", "cancelled", 0);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let stage: "sending" | "reading" = "sending";
    let lastProgress = Date.now();
    let sawProgress = false;
    let readingSince = 0;
    let settled = false;

    const finish = (run: () => void) => {
      if (settled) return;
      settled = true;
      window.clearInterval(watch);
      signal.removeEventListener("abort", onAbort);
      run();
    };
    const fail = (kind: string, stageNow: ScanStage = stage === "sending" ? "send" : "read") =>
      finish(() => {
        xhr.abort();
        reject(new StageError(stageNow, kind, Date.now() - started));
      });
    const onAbort = () => fail("cancelled");
    signal.addEventListener("abort", onAbort);

    // The watchdog: a stuck upload, or a reading that runs past its limit.
    // Without any progress report (some browsers / proxies), the whole request gets one limit:
    // the reading limit plus time for the upload at a slow 25KB/s.
    const overall = READ_LIMIT_MS + (payload.length / 25_000) * 1000;
    const watch = window.setInterval(() => {
      const now = Date.now();
      if (stage === "sending" && sawProgress && now - lastProgress > SEND_STALL_MS) fail("stall");
      else if (stage === "reading" && now - readingSince > READ_LIMIT_MS) fail("stall", "read");
      // No progress was ever reported: we cannot tell which stage stalled, so we do not guess.
      else if (now - started > overall) fail(sawProgress ? "stall" : "no-answer");
    }, 1000);

    xhr.upload.onprogress = (event) => {
      sawProgress = true;
      lastProgress = Date.now();
      if (event.lengthComputable) onProgress?.("sending", event.loaded / event.total);
    };
    xhr.upload.onload = () => {
      stage = "reading";
      readingSince = Date.now();
      onProgress?.("reading", 1);
    };
    xhr.onload = () =>
      finish(() => {
        let json: Record<string, unknown> | null = null;
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          json = null;
        }
        resolve({ status: xhr.status, json, ms: Date.now() - started });
      });
    xhr.onerror = () => fail(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "network");

    xhr.open("POST", `${SUPABASE_URL}/functions/v1/scan-receipt`);
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.setRequestHeader("apikey", SUPABASE_PUBLISHABLE_KEY);
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.send(payload);
  });
}

/** The step's own promise, or "stall" after `ms` (the step may still finish later). */
export function withLimit<T>(work: Promise<T>, ms: number, stage: ScanStage): Promise<T> {
  const started = Date.now();
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new StageError(stage, "stall", Date.now() - started)), ms);
    work.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * A content-free failure record: which stage, how long it took, what kind of error. Nothing about
 * the receipt, the user or the family. Fire and forget: a failed report never bothers anyone.
 */
export function reportScanFailure(stage: ScanStage, ms: number, kind: string) {
  const safeKind = kind.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40) || "unknown";
  void getSupabase()
    .from("client_failures")
    .insert({ area: "scan", stage, ms: Math.max(0, Math.min(3_599_999, Math.round(ms))), kind: safeKind })
    .then(
      () => undefined,
      () => undefined
    );
}
