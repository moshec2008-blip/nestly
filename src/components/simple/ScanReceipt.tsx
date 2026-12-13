"use client";

import { UNCLEAR_AMOUNT, amountUnclear, parseMoneyField } from "@/lib/moneyInput";
import { PEEK_RECEIPT, isPeeking } from "@/lib/peekMode";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { onDroppedFiles } from "@/components/simple/FileDrop";
import {
  EXPENSE_CATEGORIES,
  addExpenseNow,
  categoryLabel,
  archiveReceipt,
  attachReceiptPhotos,
  expenseExists,
  findSimilarReceipt,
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
import { CurrencyChips, RateLine, useCurrencyChoice } from "@/components/simple/CurrencyChoice";
import { TRIP_CATEGORIES, TRIP_MONTH_CATEGORY, guessTripCategory } from "@/components/simple/trips";
import { Chips, Sheet, leavingSheet, handOverSheet } from "@/components/simple/ui";
import { Icon } from "@/components/simple/icons";
import { savedProtectionNote, useE2EE } from "@/components/simple/EncryptionSheet";
import { saveReceiptPhotos } from "@/components/simple/receiptPhotos";
import { flushFamilySync, getSyncGeneration, getSyncedFamilyId } from "@/lib/familySync/syncEngine";
import { getStorageContext } from "@/utils/storage";
import { StageError, reportScanFailure, sendForReading, withLimit } from "@/components/simple/scanTransport";
import { storageKeys } from "@/lib/storageKeys";
import { createUuid } from "@/utils/ids";

type ScanItem = { name: string; quantity: number; price?: number; department?: string; unit?: "unit" | "kg" };

type ScanResult = {
  isReceipt: boolean;
  merchant: string;
  date?: string;
  total: number;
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

/** The space and family-sync context work is in right now (compared before any late write). */
function workContext() {
  return getStorageContext(String(getSyncGeneration()));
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
  tripId,
  tripApart,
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
  const [duplicate, setDuplicate] = useState(false);
  /** When the expense is already recorded: attach the receipt to it (default) or add a new one. */
  const [useExisting, setUseExisting] = useState(true);
  const [installments, setInstallments] = useState(1);
  const [askInstallments, setAskInstallments] = useState(false);
  const fx = useCurrencyChoice(tripCurrency ?? "ILS");
  const [askCurrency, setAskCurrency] = useState(false);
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
  // `context`/`familyId`: the space and family the receipt was saved in. Every late step (photo
  // upload, linking, retry, sync, shopping) checks it first and never writes into another one.
  // `expenseInput`: what an expense created here was saved with, so a retry after edits does not
  // pretend the saved expense changed (it is never created twice, and never deleted to "fix" a failure).
  const savedRef = useRef<{ receiptId: string; expenseId?: string; expenseInput?: string; photos?: string[]; context?: string; familyId?: string | null } | null>(null);
  const [expenseNote, setExpenseNote] = useState("");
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
    setAmount(analysis.total ? String(analysis.total) : "");
    setTitle(analysis.merchant ?? "");
    setCategory(
      (EXPENSE_CATEGORIES as readonly string[]).includes(analysis.category) ? analysis.category : "אחר"
    );
    setDate(plausibleReceiptDate(analysis.date));
    setChosen((analysis.items ?? []).map(() => true));
    const reviewDate = /^\d{4}-\d{2}-\d{2}$/.test(analysis.date ?? "") ? (analysis.date as string) : todayIso();
    const seenBefore = Boolean(findSimilarReceipt(analysis.merchant ?? "", reviewDate, analysis.total ?? 0));
    setDuplicate(seenBefore);
    setSaveExpense(!seenBefore);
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

  const value = parseMoneyField(amount);
  const match =
    // A receipt in another currency never equals a shekel line, so no match is looked for.
    phase === "review" && saveExpense && !fx.foreign
      ? findMatchingExpense(
          // In installments the card charges the first payment, not the total.
          { amount: installments > 1 && value > 0 ? splitInstallments(value, installments, date)[0].amount : value, date, title },
          transactions,
          linkedIds
        )
      : undefined;
  const linking = Boolean(match) && useExisting;
  // An expense was chosen but there is no clear positive amount: it cannot be saved as zero.
  const amountMissing = saveExpense && !linking && !(value > 0);

  async function save() {
    if (!result) return;
    if (amountMissing) return;
    setPhase("saving");
    setPhotoNote("");
    setSyncNote("");

    const saved = savedRef.current ?? { receiptId: createUuid() };
    savedRef.current = saved;
    if (!saved.context) {
      saved.context = workContext();
      saved.familyId = getSyncedFamilyId();
    }
    const stillHere = () => workContext() === saved.context;
    if (!stillHere()) {
      // A retry after the family changed: the first save went to the other family; never mix.
      setError("עברתם משפחה מאז השמירה הקודמת, ולכן לא נשמר כאן דבר. פתחו את הסריקה מחדש.");
      setPhase("saveError");
      return;
    }

    setExpenseNote("");
    let expenseId = saved.expenseId && expenseExists(saved.expenseId) ? saved.expenseId : undefined;
    const wanted =
      saveExpense && value > 0 && !(linking && match)
        ? (() => {
            const { shekels, foreign } = fx.convert(value);
            return {
              type: "expense" as const,
              amount: shekels,
              ...(foreign ? { foreign } : {}),
              title: title || (tripId ? tripCategory : category),
              category: tripId ? TRIP_MONTH_CATEGORY : category,
              date,
              ...(tripId ? { tripId, tripCategory, outsideMonth: tripApart } : {}),
              ...(installments > 1 ? { installments } : {}),
            };
          })()
        : null;
    if (expenseId && saved.expenseInput && wanted && JSON.stringify(wanted) !== saved.expenseInput) {
      // A retry after the details were changed: the expense already saved stays as it was.
      setExpenseNote("ההוצאה כבר נשמרה בניסיון הקודם, עם הפרטים הקודמים. אפשר לערוך אותה בכספים.");
    }
    if (!expenseId && saveExpense && value > 0) {
      if (linking && match) {
        expenseId = match.id;
        if (tripId && !match.tripId) update(match.id, { tripId, tripCategory, outsideMonth: tripApart || undefined });
      } else if (wanted) {
        const created = addExpenseNow(wanted);
        if (!created) {
          // Nothing was saved: no receipt is written with a link to an expense that does not exist.
          setError("השמירה לא הצליחה — ההוצאה לא נשמרה, ולכן גם הקבלה לא נשמרה. נסו שוב.");
          setPhase("saveError");
          return;
        }
        expenseId = created;
        saved.expenseInput = JSON.stringify(wanted);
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
      expenseId,
      ...(saved.photos ? { photos: saved.photos } : {}),
    };

    if (!archiveReceipt(receipt) || !isSavedOnDevice(saved.receiptId, expenseId)) {
      setError(
        expenseId && saved.expenseInput
          ? "ההוצאה נשמרה, אבל הקבלה לא נשמרה במכשיר. לחצו ״לנסות לשמור שוב״ — ההוצאה לא תירשם פעמיים."
          : "השמירה לא הצליחה — הקבלה לא נשמרה במכשיר. נסו שוב."
      );
      setPhase("saveError");
      return;
    }

    // The original photo: stored privately and linked to the receipt. The receipt and the expense
    // are already saved; on a stuck line the photo gets a time limit (it may still finish later,
    // and is linked then), so the screen never hangs on it.
    if (!saved.photos && pages.length > 0) {
      const started = Date.now();
      const upload = saveReceiptPhotos(saved.receiptId, pages, saved.familyId, stillHere);
      try {
        const photos = await withLimit(upload, photoLimitMs(pages), "photo");
        // Only the photos field of the saved receipt, and only in the space it was saved in.
        if (stillHere() && attachReceiptPhotos(saved.receiptId, photos)) {
          saved.photos = photos;
        } else {
          setPhotoNote(
            stillHere()
              ? "הצילום עלה, אבל לא קושר לקבלה (ייתכן שנמחקה בינתיים)."
              : "עברתם משפחה בזמן ההעלאה, ולכן הצילום לא קושר לקבלה."
          );
        }
      } catch (problem) {
        const stalled = problem instanceof StageError;
        reportScanFailure("photo", Date.now() - started, stalled ? "stall" : offline() ? "offline" : "error");
        setPhotoNote(
          stalled
            ? "הקבלה וההוצאה נשמרו. הצילום עוד לא עלה — החיבור איטי מדי כרגע."
            : "הקבלה וההוצאה נשמרו, אבל צילום הקבלה לא עלה."
        );
        if (stalled) {
          // Finished after all: link it, quietly — only if still in the same space and receipt.
          void upload.then((photos) => {
            if (savedRef.current?.receiptId !== saved.receiptId || saved.photos || !stillHere()) return;
            linkPhotos(saved.receiptId, photos);
          }, () => undefined);
        }
      }
    }

    if (!stillHere()) {
      // Moved to another family while saving: what was saved stays in the family it was saved in;
      // nothing more (sending, shopping list) is done here.
      setSyncNote("עברתם משפחה בזמן השמירה. הקבלה נשמרה במכשיר במשפחה הקודמת, והסנכרון שלה עדיין לא הושלם.");
      setSavedInfo({ receiptId: saved.receiptId, hasPhoto: Boolean(saved.photos?.length) });
      setPhase("saved");
      return;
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
      setSyncNote("נשמר במכשיר. הסנכרון עם המשפחה עדיין לא הושלם.");
    }
    if (!stillHere()) {
      setSyncNote("עברתם משפחה בזמן השמירה. הקבלה נשמרה במכשיר במשפחה הקודמת, והסנכרון שלה עדיין לא הושלם.");
      setSavedInfo({ receiptId: saved.receiptId, hasPhoto: Boolean(saved.photos?.length) });
      setPhase("saved");
      return;
    }

    (result.items ?? []).forEach((item, index) => {
      if (chosen[index]) {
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

    if (saveExpense && value > 0 && !tripId) settleBoughtItems();
    setSavedInfo({ receiptId: saved.receiptId, hasPhoto: Boolean(saved.photos?.length) });
    setPhase("saved");
    onSaved?.();
  }

  /** Put the uploaded photos on the saved receipt, and say so — only once the link really holds. */
  function linkPhotos(receiptId: string, photos: string[]) {
    const saved = savedRef.current;
    if (!saved || saved.receiptId !== receiptId || workContext() !== saved.context) return;
    if (!attachReceiptPhotos(receiptId, photos)) {
      setPhotoNote("הצילום עלה, אבל לא קושר לקבלה (ייתכן שנמחקה בינתיים).");
      return;
    }
    saved.photos = photos;
    setPhotoNote("");
    setSavedInfo({ receiptId, hasPhoto: true });
    void flushFamilySync([storageKeys.receipts]);
  }

  async function retryPhoto() {
    const saved = savedRef.current;
    if (!saved) return;
    const stillHere = () => workContext() === saved.context;
    if (!stillHere()) {
      setPhotoNote("עברתם משפחה מאז השמירה, ולכן אי אפשר לקשר כאן את הצילום לקבלה.");
      return;
    }
    const started = Date.now();
    try {
      // The family the receipt was saved in, never the one active now.
      const photos = await withLimit(saveReceiptPhotos(saved.receiptId, pages, saved.familyId, stillHere), photoLimitMs(pages), "photo");
      linkPhotos(saved.receiptId, photos);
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
                <strong>הקבלה נשמרה</strong> ב״הקבלות שלנו״ · {formatMonthOf(date)}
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
                      <strong>הוצאה של {formatMoney(value)}</strong> נרשמה בכספים
                      {tripId ? " ובטיול" : ` · ${categoryLabel(category)}`}
                    </>
                  )
                ) : (
                  "לא נרשמה הוצאה — בחרת לא לשמור אותה"
                )}
                {expenseNote && <span className="s-hint"> {expenseNote}</span>}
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
                href={`/finance?receipt=${savedInfo.receiptId}`}
                className="s-primary s-link-button"
                onClick={(event) => {
                  if (pathname !== "/finance") leavingSheet();
                  else handOverSheet();
                  setPhase("idle");
                  if (pathname === "/finance") {
                    // Already on the money screen: open the receipt in place.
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
            {duplicate && (
              <p className="s-warn" role="alert">
                נראה שהקבלה הזו כבר נסרקה ונשמרה. כדי לא לרשום את ההוצאה פעמיים, ביטלנו את השמירה כהוצאה.
                אפשר לסמן שוב אם זו קבלה אחרת.
              </p>
            )}
            <label className="s-toggle">
              <input
                type="checkbox"
                checked={saveExpense}
                onChange={(event) => setSaveExpense(event.target.checked)}
              />
              <span>לשמור כהוצאה בכספים</span>
            </label>

            {saveExpense &&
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

            {match && (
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
                <label className="s-amount" data-type="expense">
                  <span aria-hidden="true">{fx.symbol}</span>
                  <input
                    id="scan-amount"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    aria-label="סכום"
                    aria-invalid={amountMissing || undefined}
                    aria-describedby={amountMissing ? "scan-amount-error" : undefined}
                  />
                </label>
                {amountMissing && (
                  <p id="scan-amount-error" className="s-hint" role="alert">
                    {amountUnclear(amount) ? UNCLEAR_AMOUNT : "כתבו סכום גדול מאפס, או בטלו את ״לשמור כהוצאה בכספים״ כדי לשמור רק את הקבלה."}
                  </p>
                )}
                <RateLine choice={fx} amount={value} date={date} />
                {fx.foreign || askCurrency ? (
                  <CurrencyChips id="scan-currency-label" choice={fx} />
                ) : (
                  <button type="button" className="s-text-button" onClick={() => setAskCurrency(true)}>
                    שולם במטבע אחר?
                  </button>
                )}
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

            {items.length > 0 && (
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
              disabled={(!saveExpense && chosenCount === 0) || (saveExpense && !linking && !fx.ready) || amountMissing}
            >
              אישור ושמירה
            </button>
            <p className="s-hint s-center">שום דבר לא נשמר עד שתאשרו.</p>
          </div>
        )}
      </Sheet>
    </>
  );
}
