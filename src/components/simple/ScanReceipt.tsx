"use client";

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
import { getSupabase } from "@/lib/supabase/client";
import { Icon } from "@/components/simple/icons";
import { saveReceiptPhotos } from "@/components/simple/receiptPhotos";
import { flushFamilySync, getSyncedFamilyId } from "@/lib/familySync/syncEngine";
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

/** Say what went wrong, as far as it is known: no connection, the server's own words, or a general failure. */
async function scanErrorMessage(invokeError: unknown, response: { message?: string } | null): Promise<string> {
  const name = (invokeError as { name?: string } | null)?.name ?? "";
  if (name === "FunctionsFetchError") {
    return offline()
      ? "החיבור לאינטרנט נותק באמצע הסריקה."
      : "לא הצלחנו להגיע לשרת. ייתכן שהחיבור חלש או נותק.";
  }
  try {
    const context = (invokeError as { context?: Response } | null)?.context;
    if (context && typeof context.json === "function") {
      if (context.status === 401) return "צריך להתחבר מחדש כדי לסרוק.";
      const payload = await context.json();
      if (payload?.message) return String(payload.message);
    } else if (response?.message) {
      return String(response.message);
    }
  } catch {
    // keep the general message
  }
  return "הסריקה לא הצליחה. נסו שוב.";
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
  currency: tripCurrency,
  onSaved,
}: {
  /** The trip's currency: amounts on receipts from there are in it. */
  currency?: string;
  /** Called once the receipt (and its expense) were saved. */
  onSaved?: () => void;
  /** Scanned from inside a trip: the expense belongs to it from the start. */
  tripId?: string;
  label?: ReactNode;
  className?: string;
  dataTour?: string;
  /** Receive files dragged onto the screen (computer). */
  acceptDrops?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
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
  const [pages, setPages] = useState<Page[]>([]);
  const pathname = usePathname();
  const onShopping = pathname === "/shopping";
  /** What this scan already wrote, so "try again" never adds a second expense. */
  const savedRef = useRef<{ receiptId: string; expenseId?: string; photos?: string[] } | null>(null);
  const [photoNote, setPhotoNote] = useState("");
  const [savedInfo, setSavedInfo] = useState<{ receiptId: string; hasPhoto: boolean } | null>(null);
  const [syncNote, setSyncNote] = useState("");

  // Each reading gets a number; closing the sheet (or a newer reading) makes an older answer stale,
  // so a late answer never reopens the sheet or replaces what is on screen.
  const runRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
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
    inputRef.current?.click();
  }

  // Each photo (or several picked at once) is added to the current receipt.
  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    await addFiles(files, false);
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
    let timedOut = false;
    setSample(false);
    setPhase("reading");
    setError("");

    const fail = (message: string) => {
      if (runRef.current !== run) return;
      setError(message);
      setPhase("error");
    };

    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 62_000);
    const slowHint = window.setTimeout(() => setSlow(true), 12_000);
    try {
      const images = pages.map(({ data, mimeType }) => ({ data, mimeType }));
      const { data: response, error: invokeError } = await getSupabase().functions.invoke("scan-receipt", {
        body: { images },
        signal: controller.signal,
      });
      if (runRef.current !== run) return;

      if (timedOut) {
        fail("לא קיבלנו תשובה תוך דקה. כנראה החיבור איטי או שהשירות עמוס.");
        return;
      }

      if (invokeError || !response?.ok) {
        fail(await scanErrorMessage(invokeError, response));
        return;
      }

      const analysis = response.analysis as ScanResult;
      if (!analysis.isReceipt) {
        fail("זה לא נראה כמו קבלה או חשבון. נסו לצלם שוב, קרוב וישר.");
        return;
      }

      applyResult(analysis);
    } catch {
      fail(offline() ? "החיבור לאינטרנט נותק באמצע הסריקה." : "הסריקה לא הצליחה. נסו שוב.");
    } finally {
      window.clearTimeout(timeout);
      window.clearTimeout(slowHint);
      setSlow(false);
    }
  }

  const value = Number(amount.replace(/[^\d.]/g, ""));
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

  async function save() {
    if (!result) return;
    setPhase("saving");
    setPhotoNote("");
    setSyncNote("");

    const saved = savedRef.current ?? { receiptId: createUuid() };
    savedRef.current = saved;

    let expenseId = saved.expenseId && expenseExists(saved.expenseId) ? saved.expenseId : undefined;
    if (!expenseId && saveExpense && value > 0) {
      if (linking && match) {
        expenseId = match.id;
        if (tripId && !match.tripId) update(match.id, { tripId, tripCategory });
      } else {
        const { shekels, foreign } = fx.convert(value);
        expenseId = addExpenseNow({
          type: "expense",
          amount: shekels,
          ...(foreign ? { foreign } : {}),
          title: title || (tripId ? tripCategory : category),
          category: tripId ? TRIP_MONTH_CATEGORY : category,
          date,
          ...(tripId ? { tripId, tripCategory } : {}),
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
      expenseId,
      ...(saved.photos ? { photos: saved.photos } : {}),
    };

    if (!archiveReceipt(receipt) || !isSavedOnDevice(saved.receiptId, expenseId)) {
      setError("השמירה לא הצליחה — הקבלה לא נשמרה במכשיר. נסו שוב.");
      setPhase("saveError");
      return;
    }

    // The original photo: stored privately and linked to the receipt.
    if (!saved.photos && pages.length > 0) {
      try {
        saved.photos = await saveReceiptPhotos(saved.receiptId, pages, getSyncedFamilyId());
        archiveReceipt({ ...receipt, photos: saved.photos });
      } catch {
        setPhotoNote("הקבלה וההוצאה נשמרו, אבל צילום הקבלה לא עלה.");
      }
    }

    const sync = await flushFamilySync([storageKeys.finance, storageKeys.receipts]);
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

  async function retryPhoto() {
    const saved = savedRef.current;
    if (!saved) return;
    try {
      saved.photos = await saveReceiptPhotos(saved.receiptId, pages, getSyncedFamilyId());
      const current = receipts.find((receipt) => receipt.id === saved.receiptId);
      if (current) archiveReceipt({ ...current, photos: saved.photos });
      setPhotoNote("");
      setSavedInfo({ receiptId: saved.receiptId, hasPhoto: true });
    } catch {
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
              <button type="button" className="s-big-action s-wide" onClick={() => inputRef.current?.click()}>
                <Icon name="camera" /> עוד חלק של אותה קבלה
              </button>
            )}
            <p className="s-hint s-ai-note">
              <Icon name="lock" size={14} /> ״לקרוא את הקבלה״ שולח את הצילום לקריאה אוטומטית (AI) אצל Google, רק כדי למלא
              את הפרטים. בשירות החינמי של Google, היא רשאית להשתמש בצילום לשיפור השירות שלה. שום דבר לא נשמר עד שתאשרו. אפשר גם בלי AI: למלא בעצמכם, והצילום יישמר עם הקבלה.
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
              <button type="button" className="s-text-button" onClick={() => galleryRef.current?.click()}>
                או לבחור תמונה מהגלריה
              </button>
            )}
          </div>
        )}

        {phase === "reading" && (
          <div className="s-scan-wait">
            <div className="s-spinner" aria-hidden="true" />
            <p>{sample ? "טוענים קבלה לדוגמה…" : "קוראים את הקבלה… זה לוקח כמה שניות."}</p>
            {slow && <p className="s-hint">זה לוקח יותר מהרגיל (קבלה ארוכה או חיבור איטי). ממתינים לתשובה…</p>}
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
            <button type="button" className="s-big-action s-wide" onClick={start}>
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
            {chosenCount > 0 && !onShopping && (
              <Link href="/shopping?view=regulars" className="s-secondary-button s-link-button" onClick={() => setPhase("idle")}>
                לפתוח את ״הקבועים שלנו״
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
                  />
                </label>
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
              disabled={(!saveExpense && chosenCount === 0) || (saveExpense && !linking && !fx.ready)}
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
