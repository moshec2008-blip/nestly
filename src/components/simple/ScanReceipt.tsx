"use client";

import { PEEK_RECEIPT, isPeeking } from "@/lib/peekMode";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { onDroppedFiles } from "@/components/simple/FileDrop";
import {
  EXPENSE_CATEGORIES,
  addExpenseNow,
  type ScannedReceipt,
  categoryLabel,
  archiveReceipt,
  attachReceiptPhotos,
  expenseExists,
  isSavedOnDevice,
  settleBoughtItems,
  rememberPurchase,
  useMoney,
  useReceipts,
} from "@/components/simple/data";
import { formatFriendlyDate, formatMoney, formatMonth, todayIso } from "@/components/simple/format";
import { findMatchingExpense } from "@/components/simple/statementImport";
import { splitInstallments } from "@/components/simple/installments";
import { splitStuckPrice } from "@/components/simple/productMatch";
import InstallmentsPicker from "@/components/simple/InstallmentsPicker";
import { AmountField, RateLine, useCurrencyChoice } from "@/components/simple/CurrencyChoice";
import { TRIP_CATEGORIES, TRIP_MONTH_CATEGORY, guessTripCategory, tripOn, useTrips } from "@/components/simple/trips";
import { Chips, Sheet, leavingSheet, handOverSheet } from "@/components/simple/ui";
import { Icon } from "@/components/simple/icons";
import { savedProtectionNote, useE2EE } from "@/components/simple/EncryptionSheet";
import { MAIN_CURRENCIES, OTHER_CURRENCIES } from "@/components/simple/currency";
import { cleanTime, findTwin } from "@/components/simple/receiptIdentity";
import { receiptMoney } from "@/components/simple/ReceiptView";
import { priceOf, samePaymentIn, samePriceOtherCurrency } from "@/components/simple/samePayment";
import { saveReceiptPhotos } from "@/components/simple/receiptPhotos";
import { flushFamilySync, getSyncedFamilyId } from "@/lib/familySync/syncEngine";
import { StageError, reportScanFailure, sendForReading, withLimit } from "@/components/simple/scanTransport";
import { storageKeys } from "@/lib/storageKeys";
import { createUuid } from "@/utils/ids";

type ScanItem = { name: string; quantity: number; price?: number; department?: string; unit?: "unit" | "kg" };

type ScanResult = {
  isReceipt: boolean;
  merchant: string;
  date?: string;
  total: number;
  /** ISO code printed on the receipt, empty when none was found. */
  currency?: string;
  receiptNumber?: string;
  time?: string;
  category: string;
  items: ScanItem[];
};

type Phase = "idle" | "collect" | "reading" | "review" | "error" | "saving" | "saveError" | "saved";

export type Page = { data: string; mimeType: string; preview: string };

const MAX_PAGES = 6;
/** Sending the saved receipt to the family: past this, it stays queued on the device (and is said so). */
const SYNC_LIMIT_MS = 15_000;
/** The photo upload: 20s plus time for its size at a slow 25KB/s. */
function photoLimitMs(pages: Page[]) {
  return 20_000 + (pages.reduce((sum, page) => sum + page.data.length * 0.75, 0) / 25_000) * 1000;
}

/** Shrink a photo to a sensible size before upload (faster, cheaper, private). */
export async function toJpegBase64(file: File): Promise<Page> {
  if (file.type === "application/pdf") {
    const buffer = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    buffer.forEach((byte) => (binary += String.fromCharCode(byte)));
    return { data: btoa(binary), mimeType: "application/pdf", preview: "" };
  }

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = reject;
      element.src = url;
    });
    const scale = Math.min(1, 1500 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    return { data: dataUrl.split(",")[1] ?? "", mimeType: "image/jpeg", preview: dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The receipt is filed under the month of its date. A misread date (future, or
 * more than a year back — usually a wrong year) would hide it in a far month,
 * so it falls back to today; the date stays editable in the review.
 */
function formatMonthOf(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number);
  return year && month ? formatMonth(year, month - 1) : "";
}

export function plausibleReceiptDate(raw: string | undefined, today = todayIso()): string {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) return today;
  const days = (Date.parse(today) - Date.parse(raw)) / 86_400_000;
  return days < -1 || days > 366 ? today : raw;
}

function offline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** What to say when the photo did not come back read: by stage, as far as it is known. */
function readFailureMessage(problem: StageError): string {
  if (problem.kind === "offline") {
    return problem.stage === "send" ? "החיבור לאינטרנט נותק בזמן שליחת הצילום." : "החיבור לאינטרנט נותק באמצע הסריקה.";
  }
  if (problem.kind === "no-answer") return "לא קיבלנו תשובה בזמן — כנראה הקליטה חלשה. הצילום שמור כאן.";
  if (problem.stage === "send") {
    return problem.kind === "stall"
      ? "שליחת הצילום נתקעה — כנראה הקליטה חלשה. הצילום שמור כאן."
      : "לא הצלחנו לשלוח את הצילום. ייתכן שהחיבור חלש או נותק.";
  }
  return problem.kind === "stall"
    ? "הצילום נשלח, אבל קריאת הקבלה לא הסתיימה בזמן."
    : "הצילום נשלח, אבל התשובה לא הגיעה. ייתכן שהחיבור נותק.";
}

export default function ScanReceipt({
  label = (
    <>
      <Icon name="camera" /> סריקת קבלה
    </>
  ),
  className = "s-big-action",
  dataTour,
  acceptDrops = false,
  tripId: givenTripId,
  tripApart: givenApart,
  source = "camera",
  listen = false,
  currency: tripCurrency,
  onSaved,
}: {
  /** The trip's currency: amounts on receipts from there are in it. */
  currency?: string;
  /** Called once the receipt (and its expense) were saved. */
  onSaved?: () => void;
  /** Scanned from inside a trip: the expense belongs to it from the start. */
  tripId?: string;
  /** One instance in the app shell: starts when the central + chooses "סריקת קבלה". */
  listen?: boolean;
  /** Start from the camera, or from a photo or file already on the device. */
  source?: "camera" | "files";
  /** That trip is a separate account (not counted in the month). */
  tripApart?: boolean;
  label?: ReactNode;
  className?: string;
  dataTour?: string;
  /** Receive files dragged onto the screen (computer). */
  acceptDrops?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  // A family in the encryption pilot: say plainly that the AI reading itself is not end-to-end encrypted.
  const e2ee = useE2EE();
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("סופר");
  const [date, setDate] = useState(todayIso());
  const [saveExpense, setSaveExpense] = useState(true);
  /** What the family said about a receipt that looks already scanned; null = not decided. */
  const [twinChoice, setTwinChoice] = useState<"same" | "other" | null>(null);
  const [updatedOld, setUpdatedOld] = useState(false);
  /** When the expense is already recorded: attach the receipt to it (default) or add a new one. */
  const [useExisting, setUseExisting] = useState(true);
  const [installments, setInstallments] = useState(1);
  const [askInstallments, setAskInstallments] = useState(false);
  const fx = useCurrencyChoice(tripCurrency ?? "ILS");
  // Scanned from "+" or from money while on a trip: part of the trip, unless switched off in the review.
  const { trips } = useTrips();
  const currentTrip = givenTripId ? undefined : tripOn(trips, date);
  const [joinTrip, setJoinTrip] = useState(true);
  const tripId = givenTripId ?? (joinTrip ? currentTrip?.id : undefined);
  const tripApart = givenTripId ? givenApart : currentTrip?.apart;
  const [linkedOnSave, setLinkedOnSave] = useState(false);
  const { transactions, update } = useMoney();
  const [tripCategory, setTripCategory] = useState("אחר");
  const receipts = useReceipts();
  const linkedIds = useMemo(
    () => new Set(receipts.map((receipt) => receipt.expenseId).filter((id): id is string => Boolean(id))),
    [receipts]
  );
  const [chosen, setChosen] = useState<boolean[]>([]);
  const [slow, setSlow] = useState(false);
  /** While reading: is the photo still going up (and how much went), or is it being read. */
  const [sending, setSending] = useState<number | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const pathname = usePathname();
  const onShopping = pathname === "/shopping";
  /** What this scan already wrote, so "try again" never adds a second expense. */
  const savedRef = useRef<{ receiptId: string; expenseId?: string; photos?: string[]; old?: ScannedReceipt } | null>(null);
  const [photoNote, setPhotoNote] = useState("");
  const [savedInfo, setSavedInfo] = useState<{ receiptId: string; hasPhoto: boolean } | null>(null);
  const [syncNote, setSyncNote] = useState("");

  // Each reading gets a number; closing the sheet (or a newer reading) makes an older answer stale,
  // so a late answer never reopens the sheet or replaces what is on screen.
  const runRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  /** The next picked photo(s) replace the current ones ("צילום מחדש") instead of joining them. */
  const replaceRef = useRef(false);
  const [sample, setSample] = useState(false);

  function close() {
    runRef.current += 1;
    abortRef.current?.abort();
    setPhase("idle");
  }

  function start() {
    setPages([]);
    setError("");
    if (isPeeking()) {
      // Peeking: a ready sample receipt shows what the AI finds — no camera, nothing sent anywhere.
      const run = ++runRef.current;
      setSample(true);
      setPhase("reading");
      window.setTimeout(() => {
        if (runRef.current === run) applyResult(PEEK_RECEIPT);
      }, 900);
      return;
    }
    pick(source === "files" ? "files" : "camera", false);
  }

  /** Open the camera or the file picker. Nothing is touched until a photo is actually chosen and read in. */
  function pick(input: "camera" | "files", replace: boolean) {
    replaceRef.current = replace;
    (input === "files" ? galleryRef : inputRef).current?.click();
  }

  /** After a failed reading: the old photo stays (for "לנסות שוב" and filling by hand) until a new one is in. */
  function retake() {
    pick(source === "files" ? "files" : "camera", true);
  }

  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  useEffect(() => {
    if (!listen) return;
    const run = () => startRef.current();
    window.addEventListener("nestly:scan", run);
    return () => window.removeEventListener("nestly:scan", run);
  }, [listen]);

  // Each photo (or several picked at once) is added to the current receipt.
  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const replace = replaceRef.current;
    replaceRef.current = false;
    await addFiles(files, replace);
  }

  // Photos, PDFs, or files dragged in on a computer, all join the current receipt.
  async function addFiles(files: File[], fresh: boolean) {
    if (files.length === 0) return;

    try {
      const added = await Promise.all(files.map((file) => toJpegBase64(file)));
      setPages((current) => [...(fresh ? [] : current), ...added].slice(0, MAX_PAGES));
      setPhase("collect");
    } catch {
      setError("לא הצלחנו לפתוח את התמונה. נסו שוב.");
      setPhase("error");
    }
  }

  const addFilesRef = useRef(addFiles);
  const phaseRef = useRef(phase);
  useEffect(() => {
    addFilesRef.current = addFiles;
    phaseRef.current = phase;
  });
  useEffect(() => {
    if (!acceptDrops) return;
    return onDroppedFiles("receipt", (files) => {
      setError("");
      void addFilesRef.current(files, phaseRef.current !== "collect");
    });
  }, [acceptDrops]);

  /** No AI: the same review form, empty, with the photos kept on the receipt. */
  function fillByHand() {
    applyResult({ isReceipt: true, merchant: "", total: 0, category: "אחר", items: [] });
  }

  /** Show what was read, for review (nothing is saved yet). */
  function applyResult(analysis: ScanResult) {
    setResult(analysis);
    setJoinTrip(true);
    const printed = (analysis.currency ?? "").toUpperCase();
    // What is printed on the receipt decides; the trip's currency only fills in when nothing is.
    if ([...MAIN_CURRENCIES, ...OTHER_CURRENCIES].includes(printed)) fx.setCurrency(printed);
    setAmount(analysis.total ? String(analysis.total) : "");
    setTitle(analysis.merchant ?? "");
    setCategory(
      (EXPENSE_CATEGORIES as readonly string[]).includes(analysis.category) ? analysis.category : "אחר"
    );
    setDate(plausibleReceiptDate(analysis.date));
    setChosen((analysis.items ?? []).map(() => true));
    setTwinChoice(null);
    setUpdatedOld(false);
    setSaveExpense(true);
    setUseExisting(true);
    setTripCategory(guessTripCategory(analysis.category ?? "", analysis.merchant ?? ""));
    savedRef.current = null;
    setPhase("review");
  }

  /**
   * Send the photos for reading. Nothing is saved here: the answer only fills the review,
   * so trying again can never create a second receipt or expense. The photos stay until
   * the sheet closes, so "לנסות שוב" does not need a new photo.
   */
  async function read() {
    if (pages.length === 0) return;
    const run = ++runRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSample(false);
    setPhase("reading");
    setError("");

    const fail = (message: string) => {
      if (runRef.current !== run) return;
      setError(message);
      setPhase("error");
    };

    const slowHint = window.setTimeout(() => {
      if (runRef.current === run) setSlow(true);
    }, 12_000);
    setSlow(false);
    setSending(null);
    try {
      const images = pages.map(({ data, mimeType }) => ({ data, mimeType }));
      const answer = await sendForReading(
        { images },
        {
          signal: controller.signal,
          onProgress: (stage, share) => runRef.current === run && setSending(stage === "sending" ? share : null),
        }
      );
      if (runRef.current !== run) return;
      const response = answer.json as { ok?: boolean; analysis?: ScanResult; message?: string; error?: string } | null;

      if (answer.status === 401) {
        fail("צריך להתחבר מחדש כדי לסרוק.");
        return;
      }
      if (!response?.ok) {
        reportScanFailure("read", answer.ms, `server-${response?.error ?? answer.status}`);
        fail(response?.message ? String(response.message) : "הסריקה לא הצליחה. נסו שוב.");
        return;
      }

      const analysis = response.analysis as ScanResult;
      if (!analysis.isReceipt) {
        fail("זה לא נראה כמו קבלה או חשבון. נסו לצלם שוב, קרוב וישר.");
        return;
      }

      applyResult(analysis);
    } catch (problem) {
      if (runRef.current !== run) return;
      if (problem instanceof StageError) {
        if (problem.kind !== "cancelled") reportScanFailure(problem.stage, problem.ms, problem.kind);
        fail(readFailureMessage(problem));
      } else {
        fail(offline() ? "החיבור לאינטרנט נותק באמצע הסריקה." : "הסריקה לא הצליחה. נסו שוב.");
      }
    } finally {
      window.clearTimeout(slowHint);
      // A late end of an older attempt must not wipe the progress of a newer one.
      if (runRef.current === run) {
        setSlow(false);
        setSending(null);
      }
    }
  }

  const value = Number(amount.replace(/[^\d.]/g, ""));
  const number = result?.receiptNumber?.trim() || undefined;
  const time = cleanTime(result?.time);
  // Was this very receipt scanned before? By its number, time, day, shop and total, also after a correction here.
  const twin = phase === "review" && result ? findTwin({ merchant: title, date, total: value, currency: fx.foreign ? fx.currency : undefined, number, time }, receipts) : undefined;
  const twinAnswer = twin ? (twinChoice ?? (twin.level === "same" ? "same" : null)) : null;
  const isSame = twinAnswer === "same";
  const oldExpense = isSame && twin?.receipt.expenseId ? transactions.find((item) => item.id === twin.receipt.expenseId) : undefined;
  const inTrip =
    phase === "review" && saveExpense && tripId && value > 0
      ? transactions.find((item) => item.type === "expense" && item.tripId === tripId && item.tripCategory === tripCategory && !linkedIds.has(item.id) &&
          samePriceOtherCurrency(priceOf(item), { amount: value, currency: fx.currency, shekels: fx.convert(value).shekels }))
      : undefined;
  const match =
    inTrip ??
    // In another currency only an expense written in that currency can be the same one, never a shekel line.
    (phase === "review" && saveExpense && fx.foreign
      ? transactions.find((item) => item.type === "expense" && !linkedIds.has(item.id) && (!item.tripId || item.tripId === tripId) && value > 0 && samePaymentIn({ amount: value, currency: fx.currency }, date, item))
      : phase === "review" && saveExpense
      ? findMatchingExpense(
          // In installments the card charges the first payment, not the total.
          { amount: installments > 1 && value > 0 ? splitInstallments(value, installments, date)[0].amount : value, date, title },
          transactions,
          linkedIds
        )
      : undefined);
  const linking = Boolean(oldExpense) || (Boolean(match) && useExisting);

  async function save() {
    if (!result) return;
    setPhase("saving");
    setPhotoNote("");
    setSyncNote("");

    // The same receipt again: the saved one is completed, and no second receipt or expense is added.
    const saved =
      savedRef.current ??
      (isSame && twin
        ? { receiptId: twin.receipt.id, expenseId: twin.receipt.expenseId, photos: twin.receipt.photos?.length ? twin.receipt.photos : undefined, old: twin.receipt }
        : { receiptId: createUuid() });
    savedRef.current = saved;
    const old = saved.old;
    if (old && tripId && saved.expenseId) {
      const before = transactions.find((item) => item.id === saved.expenseId);
      if (before && !before.tripId) update(before.id, { tripId, tripCategory, outsideMonth: tripApart || undefined });
    }
    setUpdatedOld(Boolean(old));

    let expenseId = saved.expenseId && expenseExists(saved.expenseId) ? saved.expenseId : undefined;
    if (!expenseId && saveExpense && value > 0) {
      if (linking && match) {
        expenseId = match.id;
        if (tripId && !match.tripId) update(match.id, { tripId, tripCategory, outsideMonth: tripApart || undefined });
      } else {
        const { shekels, foreign } = fx.convert(value);
        expenseId = addExpenseNow({
          type: "expense",
          amount: shekels,
          ...(foreign ? { foreign } : {}),
          title: title || (tripId ? tripCategory : category),
          category: tripId ? TRIP_MONTH_CATEGORY : category,
          date,
          ...(tripId ? { tripId, tripCategory, outsideMonth: tripApart } : {}),
          ...(installments > 1 ? { installments } : {}),
        });
      }
    }
    saved.expenseId = expenseId;
    setLinkedOnSave(Boolean(saveExpense && linking));

    const receipt = {
      id: saved.receiptId,
      merchant: title,
      date,
      total: value || 0,
      ...(fx.foreign ? { currency: fx.currency } : {}),
      items: (result.items ?? []).filter((_, index) => chosen[index]),
      ...(number ? { number } : {}),
      ...(time ? { time } : {}),
      ...(tripId ? { tripId } : {}),
      // What was saved, and maybe corrected by hand, stays; only what was missing is added.
      ...(old ? { merchant: old.merchant || title, date: old.date, total: old.total || value || 0, currency: old.currency, ...(old.items.length ? { items: old.items } : {}), ...(old.number ? { number: old.number } : {}), ...(old.time ? { time: old.time } : {}), ...(old.tripId ? { tripId: old.tripId } : {}) } : {}),
      expenseId,
      ...(saved.photos ? { photos: saved.photos } : {}),
    };

    if (!archiveReceipt(receipt) || !isSavedOnDevice(saved.receiptId, expenseId)) {
      setError("השמירה לא הצליחה — הקבלה לא נשמרה במכשיר. נסו שוב.");
      setPhase("saveError");
      return;
    }

    // The original photo: stored privately and linked to the receipt. The receipt and the expense
    // are already saved; on a stuck line the photo gets a time limit (it may still finish later,
    // and is linked then), so the screen never hangs on it.
    if (!saved.photos && pages.length > 0) {
      const started = Date.now();
      const upload = saveReceiptPhotos(saved.receiptId, pages, getSyncedFamilyId());
      try {
        saved.photos = await withLimit(upload, photoLimitMs(pages), "photo");
        archiveReceipt({ ...receipt, photos: saved.photos });
      } catch (problem) {
        const stalled = problem instanceof StageError;
        reportScanFailure("photo", Date.now() - started, stalled ? "stall" : offline() ? "offline" : "error");
        setPhotoNote(
          stalled
            ? "הקבלה וההוצאה נשמרו. הצילום עוד לא עלה — החיבור איטי מדי כרגע."
            : "הקבלה וההוצאה נשמרו, אבל צילום הקבלה לא עלה."
        );
        if (stalled) {
          // Finished after all: link it, quietly.
          void upload.then((photos) => {
            if (savedRef.current?.receiptId !== saved.receiptId || saved.photos) return;
            saved.photos = photos;
            linkPhotos(saved.receiptId, photos);
          }, () => undefined);
        }
      }
    }

    const syncStarted = Date.now();
    const sync = await withLimit(flushFamilySync([storageKeys.finance, storageKeys.receipts]), SYNC_LIMIT_MS, "sync").catch(() => {
      reportScanFailure("sync", Date.now() - syncStarted, "stall");
      return "pending" as const;
    });
    if (sync === "read-only") {
      savedRef.current = null;
      setError("אין לך הרשאה לשמור בכספים, ולכן הקבלה לא נשמרה. אפשר לבקש ממנהל המשפחה הרשאת עריכה.");
      setPhase("saveError");
      return;
    }
    if (sync === "pending") {
      setSyncNote("נשמר במכשיר. אין כרגע חיבור, והקבלה תישלח למשפחה כשהחיבור יחזור.");
    }

    (result.items ?? []).forEach((item, index) => {
      // Its products were already remembered the first time.
      if (chosen[index] && !old) {
        // A price the reader left stuck to the name ("ציפס 24.90") is the price.
        const stuck = splitStuckPrice(item.name);
        const price = item.price || stuck.price;
        rememberPurchase(
          stuck.name,
          item.unit === "kg"
            ? Math.max(0.1, Math.round((item.quantity || 1) * 100) / 100)
            : Math.max(1, Math.round(item.quantity || 1)),
          item.department,
          item.unit === "kg" ? "kg" : "unit",
          price ? { lineTotal: price, date, store: title } : undefined
        );
      }
    });

    if (saveExpense && value > 0 && !tripId && !old) settleBoughtItems();
    setSavedInfo({ receiptId: saved.receiptId, hasPhoto: Boolean(saved.photos?.length) });
    setPhase("saved");
    onSaved?.();
  }

  /** Put the uploaded photos on the saved receipt, and say so. */
  function linkPhotos(receiptId: string, photos: string[]) {
    attachReceiptPhotos(receiptId, photos);
    setPhotoNote("");
    setSavedInfo({ receiptId, hasPhoto: true });
    void flushFamilySync([storageKeys.receipts]);
  }

  async function retryPhoto() {
    const saved = savedRef.current;
    if (!saved) return;
    const started = Date.now();
    try {
      saved.photos = await withLimit(saveReceiptPhotos(saved.receiptId, pages, getSyncedFamilyId()), photoLimitMs(pages), "photo");
      linkPhotos(saved.receiptId, saved.photos);
    } catch (problem) {
      reportScanFailure("photo", Date.now() - started, problem instanceof StageError ? "stall" : "error");
      setPhotoNote("הצילום עדיין לא עלה. בדקו את החיבור ונסו שוב.");
    }
  }

  const items = result?.items ?? [];
  const chosenCount = chosen.filter(Boolean).length;
  const pricedCount = items.filter((item, index) => chosen[index] && item.price).length;

  return (
    <>
      <button type="button" className={className} onClick={start} data-tour={dataTour}>
        {label}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        hidden
        capture="environment"
        onChange={(event) => void onFile(event)}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        hidden
        onChange={(event) => void onFile(event)}
      />

      <Sheet
        open={phase !== "idle"}
        title={
          phase === "review"
            ? "מה זיהינו בקבלה"
            : phase === "saved"
              ? "נשמר"
              : phase === "saveError"
                ? "השמירה לא הצליחה"
              : phase === "collect"
                ? `צילמת ${pages.length === 1 ? "חלק אחד" : `${pages.length} חלקים`}`
                : "סריקת קבלה"
        }
        onClose={close}
      >
        {phase === "collect" && (
          <div className="s-form">
            <div className="s-pages">
              {pages.map((page, index) => (
                <div key={index} className="s-page">
                  {page.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={page.preview} alt={`חלק ${index + 1} של הקבלה`} />
                  ) : (
                    <span className="s-page-pdf">PDF</span>
                  )}
                  <span className="s-page-number">{index + 1}</span>
                  <button
                    type="button"
                    className="s-page-remove"
                    onClick={() => setPages((current) => current.filter((_, i) => i !== index))}
                    aria-label={`מחיקת חלק ${index + 1}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <p className="s-hint">
              קבלה ארוכה? צלמו אותה בחלקים מלמעלה למטה, עם קצת חפיפה בין התמונות. מוצר שמופיע בשתי
              תמונות ייספר פעם אחת.
            </p>
            {pages.length < MAX_PAGES && (
              <button type="button" className="s-big-action s-wide" onClick={() => pick("camera", false)}>
                <Icon name="camera" /> עוד חלק של אותה קבלה
              </button>
            )}
            <p className="s-hint s-ai-note">
              <Icon name="lock" size={14} /> ״לקרוא את הקבלה״ שולח את הצילום דרך השרת של Nestly ל־Google Gemini, שקורא
              אותו וממלא את הפרטים. השרת לא שומר את הצילום בגלל הקריאה. בשירות החינמי, Google רשאית להשתמש בו לשיפור
              השירותים שלה.{savedProtectionNote(e2ee)} שום דבר
              לא נשמר עד שתאשרו. במקום זה אפשר למלא בעצמכם, והצילום יישמר עם הקבלה.
            </p>
            <button type="button" className="s-primary" onClick={() => void read()} disabled={pages.length === 0}>
              סיימתי — לקרוא את הקבלה
            </button>
            <button
              type="button"
              className="s-secondary-button"
              disabled={pages.length === 0}
              onClick={fillByHand}
            >
              למלא בעצמי, בלי AI
            </button>
            {pages.length < MAX_PAGES && (
              <button type="button" className="s-text-button" onClick={() => pick("files", false)}>
                או לבחור תמונה מהגלריה
              </button>
            )}
          </div>
        )}

        {phase === "reading" && (
          <div className="s-scan-wait">
            <div className="s-spinner" aria-hidden="true" />
            <p role="status">
              {sample
                ? "טוענים קבלה לדוגמה…"
                : sending !== null && sending < 1
                  ? `שולחים את הצילום… ${Math.round(sending * 100)}%`
                  : "קוראים את הקבלה… זה לוקח כמה שניות."}
            </p>
            {slow && (
              <p className="s-hint">
                {sending !== null && sending < 1
                  ? "החיבור איטי, והצילום עדיין נשלח. ממתינים…"
                  : "זה לוקח יותר מהרגיל (קבלה ארוכה או חיבור איטי). ממתינים לתשובה…"}
              </p>
            )}
          </div>
        )}

        {phase === "error" && (
          <div className="s-form">
            <p className="s-detail" role="alert">{error}</p>
            {pages.length > 0 && (
              <>
                <p className="s-hint">
                  {pages.length === 1 ? "הצילום נשמר" : `${pages.length} הצילומים נשמרו`} — אפשר לנסות שוב בלי לצלם
                  מחדש. שום דבר עוד לא נרשם בכספים.
                </p>
                <button type="button" className="s-primary" onClick={() => void read()}>
                  לנסות שוב
                </button>
                <button type="button" className="s-secondary-button" onClick={fillByHand}>
                  למלא בעצמי, בלי AI
                </button>
              </>
            )}
            <button type="button" className="s-big-action s-wide" onClick={retake}>
              צילום מחדש
            </button>
          </div>
        )}

        {phase === "saving" && (
          <div className="s-form" role="status">
            <p className="s-detail">שומרים את הקבלה…</p>
          </div>
        )}

        {phase === "saveError" && (
          <div className="s-form" role="alert">
            <p className="s-detail">{error}</p>
            <button type="button" className="s-primary" onClick={() => void save()}>
              לנסות לשמור שוב
            </button>
            <button type="button" className="s-text-button" onClick={() => setPhase("review")}>
              חזרה לפרטי הקבלה
            </button>
          </div>
        )}

        {phase === "saved" && (
          <div className="s-form">
            <ul className="s-outcomes" aria-label="מה נשמר">
              <li data-ok="true">
                <strong>{updatedOld ? "זו קבלה שכבר צולמה, והיא עודכנה" : "הקבלה נשמרה"}</strong> {updatedOld ? "בלי לרשום אותה שוב" : tripId ? "בקבלות של הטיול" : "ב״הקבלות שלנו״"} · {formatMonthOf(date)}
                {savedInfo?.hasPhoto ? ", עם הצילום המקורי" : ""}
              </li>
              <li data-ok={saveExpense && value > 0 ? "true" : "skip"}>
                {saveExpense && value > 0 ? (
                  linkedOnSave ? (
                    <>
                      <strong>צורפה להוצאה שכבר רשומה</strong> — {formatMoney(value)}, לא נספרה פעמיים
                    </>
                  ) : (
                    <>
                      <strong>הוצאה של {formatMoney(value)}</strong> {tripId ? (tripApart ? "נרשמה בטיול" : "נרשמה בטיול ובתקציב החודש") : `נרשמה בכספים · ${categoryLabel(category)}`}
                    </>
                  )
                ) : (
                  "לא נרשמה הוצאה — בחרת לא לשמור אותה"
                )}
              </li>
              <li data-ok={chosenCount > 0 ? "true" : "skip"}>
                {chosenCount > 0 ? (
                  <>
                    <strong>{chosenCount === 1 ? "מוצר אחד" : `${chosenCount} מוצרים`}</strong> ב״הקבועים שלנו״
                    {pricedCount > 0 ? ", עם מחירים לקנייה הבאה" : ""}
                  </>
                ) : (
                  "לא נוספו מוצרים ל״הקבועים שלנו״"
                )}
              </li>
            </ul>
            {photoNote && (
              <div className="s-warn" role="alert">
                <p>{photoNote}</p>
                <button type="button" className="s-text-button" onClick={() => void retryPhoto()}>
                  לנסות להעלות את הצילום שוב
                </button>
              </div>
            )}
            {syncNote && <p className="s-hint" role="status">{syncNote}</p>}
            {savedInfo && (
              <Link
                href={tripId ? `/trips?id=${tripId}&receipt=${savedInfo.receiptId}` : `/finance?receipt=${savedInfo.receiptId}`}
                className="s-primary s-link-button"
                onClick={(event) => {
                  // A trip's receipt opens in its trip, any other one on the money screen.
                  const here = tripId ? Boolean(givenTripId) && pathname === "/trips" : pathname === "/finance";
                  if (here) handOverSheet();
                  else leavingSheet();
                  setPhase("idle");
                  if (here) {
                    // Already on that screen: open the receipt in place.
                    event.preventDefault();
                    window.dispatchEvent(new CustomEvent("nestly-open-receipt", { detail: savedInfo.receiptId }));
                  }
                }}
              >
                לראות את הקבלה
              </Link>
            )}
            {chosenCount > 0 && (
              <Link
                href="/shopping?view=regulars"
                className="s-secondary-button s-link-button"
                onClick={(event) => {
                  if (!onShopping) leavingSheet();
                  setPhase("idle");
                  if (onShopping) {
                    // Already on the shopping screen: switch its view in place.
                    event.preventDefault();
                    window.dispatchEvent(new Event("nestly:open-regulars"));
                  }
                }}
              >
                לראות את {chosenCount === 1 ? "המוצר שנשמר" : "המוצרים שנשמרו"} ב״הקבועים שלנו״
              </Link>
            )}
            <button type="button" className="s-text-button" onClick={() => setPhase("idle")}>
              סגירה
            </button>
          </div>
        )}

        {phase === "review" && result && (
          <div className="s-form">
            {twin && (
              <div className="s-match" role="group" aria-labelledby="scan-twin-title">
                <p id="scan-twin-title" className="s-match-title" role="alert">
                  {twin.level === "same" ? "הקבלה הזו כבר צולמה" : "ייתכן שהקבלה הזו כבר צולמה"}
                </p>
                <p className="s-match-item">
                  {twin.receipt.merchant || "קבלה"} · <bdi>{receiptMoney(twin.receipt.total, twin.receipt.currency)}</bdi> · {formatFriendlyDate(twin.receipt.date)}
                  {twin.receipt.time ? ` ${twin.receipt.time}` : ""}
                  <br />
                  זהה: {twin.equal.join(", ")}
                  {twin.differ.length > 0 && <><br />שונה: {twin.differ.join(", ")}</>}
                  {twin.level === "maybe" && !(number && twin.receipt.number) && <><br />{number ? "לקבלה השמורה" : "לקבלה הזו"} אין מספר קבלה, ולכן אי אפשר לדעת בוודאות.</>}
                </p>
                <label className="s-match-choice">
                  <input type="radio" name="scan-twin" checked={twinAnswer === "same"} onChange={() => setTwinChoice("same")} />
                  <span>זו אותה קבלה — לא לרשום שוב{tripId ? ", רק לוודא שהיא בטיול" : ""}</span>
                </label>
                <label className="s-match-choice">
                  <input type="radio" name="scan-twin" checked={twinAnswer === "other"} onChange={() => setTwinChoice("other")} />
                  <span>זו קבלה אחרת — לשמור גם אותה</span>
                </label>
              </div>
            )}
            {(number || time) && (
              <p className="s-hint">
                {number && <>מספר קבלה <bdi>{number}</bdi></>}
                {number && time && " · "}
                {time && `שעה ${time}`}
              </p>
            )}
            {!oldExpense && (
            <label className="s-toggle">
              <input
                type="checkbox"
                checked={saveExpense}
                onChange={(event) => setSaveExpense(event.target.checked)}
              />
              <span>{tripId ? "לשמור כהוצאה בטיול" : "לשמור כהוצאה בכספים"}</span>
            </label>
            )}
            {currentTrip && (
              <label className="s-toggle">
                <input type="checkbox" checked={joinTrip} onChange={(event) => setJoinTrip(event.target.checked)} />
                <span>חלק מהטיול: {currentTrip.name}</span>
              </label>
            )}

            {saveExpense && !oldExpense &&
              (askInstallments ? (
                <InstallmentsPicker
                  id="scan-installments-label"
                  value={installments}
                  onChange={setInstallments}
                  total={value}
                  date={date}
                />
              ) : (
                <button type="button" className="s-text-button" onClick={() => setAskInstallments(true)}>
                  שולם בתשלומים?
                </button>
              ))}

            {match && !oldExpense && !(twin && twinAnswer === null) && (
              <div className="s-match" role="group" aria-labelledby="scan-match-title">
                <p id="scan-match-title" className="s-match-title">נראה שההוצאה הזו כבר רשומה</p>
                <p className="s-match-item">
                  {match.title} · {formatMoney(match.amount)} · {formatFriendlyDate(match.date)}
                  {" · "}
                  {match.source === "statement" ? "מהתדפיס" : match.source === "receipt_scan" ? "מקבלה" : "נרשמה ידנית"}
                </p>
                <label className="s-match-choice">
                  <input type="radio" name="scan-match" checked={useExisting} onChange={() => setUseExisting(true)} />
                  <span>זו אותה קנייה — לצרף את הקבלה להוצאה הקיימת</span>
                </label>
                <label className="s-match-choice">
                  <input type="radio" name="scan-match" checked={!useExisting} onChange={() => setUseExisting(false)} />
                  <span>זו קנייה אחרת — לרשום הוצאה חדשה</span>
                </label>
              </div>
            )}

            {saveExpense && !linking && (
              <>
                <AmountField choice={fx} id="scan-amount" value={amount} onChange={(event) => setAmount(event.target.value)} />
                <RateLine choice={fx} amount={value} date={date} />
                <input
                  id="scan-title"
                  className="s-input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="שם החנות"
                  aria-label="שם החנות"
                />
                {tripId ? (
                  <Chips
                    options={TRIP_CATEGORIES.map((item) => ({ id: item as string, label: item }))}
                    value={tripCategory}
                    onChange={setTripCategory}
                  />
                ) : (
                  <Chips
                    options={EXPENSE_CATEGORIES.map((item) => ({ id: item, label: categoryLabel(item) }))}
                    value={category}
                    onChange={setCategory}
                  />
                )}
                <input
                  id="scan-date"
                  type="date"
                  aria-label="תאריך"
                  className="s-input"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </>
            )}

            {items.length > 0 && !isSame && (
              <>
                <p className="s-label">
                  מוצרים שזיהינו — המסומנים ייכנסו ל״הקבועים שלנו״
                </p>
                <ul className="s-list s-scan-items">
                  {items.map((item, index) => (
                    <li key={`${item.name}-${index}`}>
                      <label className="s-toggle">
                        <input
                          type="checkbox"
                          checked={chosen[index] ?? false}
                          onChange={(event) =>
                            setChosen((current) =>
                              current.map((value, i) => (i === index ? event.target.checked : value))
                            )
                          }
                        />
                        <span className="s-row-title">{item.name}</span>
                        <span className="s-row-sub">
                          {item.unit === "kg"
                            ? `${item.quantity} ק״ג`
                            : item.quantity > 1
                              ? `×${item.quantity}`
                              : ""}
                          {item.price ? ` · ${formatMoney(item.price)}` : ""}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <button
              type="button"
              className="s-primary"
              onClick={() => void save()}
              disabled={(twin && twinAnswer === null) || (!saveExpense && chosenCount === 0 && !isSame) || (saveExpense && !linking && !fx.ready)}
            >
              {twin && twinAnswer === null ? "קודם בחרו: אותה קבלה או אחרת" : isSame ? "אישור — בלי לרשום שוב" : "אישור ושמירה"}
            </button>
            <p className="s-hint s-center">שום דבר לא נשמר עד שתאשרו.</p>
          </div>
        )}
      </Sheet>
    </>
  );
}
