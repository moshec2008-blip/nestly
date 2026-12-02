"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { onDroppedFiles } from "@/components/simple/FileDrop";
import {
  EXPENSE_CATEGORIES,
  addExpenseNow,
  categoryLabel,
  archiveReceipt,
  findSimilarReceipt,
  rememberPurchase,
  useMoney,
  useReceipts,
} from "@/components/simple/data";
import { formatFriendlyDate, formatMoney, todayIso } from "@/components/simple/format";
import { findMatchingExpense } from "@/components/simple/statementImport";
import { Chips, Sheet } from "@/components/simple/ui";
import { getSupabase } from "@/lib/supabase/client";

type ScanItem = { name: string; quantity: number; price?: number; department?: string; unit?: "unit" | "kg" };

type ScanResult = {
  isReceipt: boolean;
  merchant: string;
  date?: string;
  total: number;
  category: string;
  items: ScanItem[];
};

type Phase = "idle" | "collect" | "reading" | "review" | "error" | "saved";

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

export default function ScanReceipt({
  label = "📷 סריקת קבלה",
  className = "s-big-action",
  dataTour,
  acceptDrops = false,
}: {
  label?: string;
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
  const [linkedOnSave, setLinkedOnSave] = useState(false);
  const { transactions } = useMoney();
  const receipts = useReceipts();
  const linkedIds = useMemo(
    () => new Set(receipts.map((receipt) => receipt.expenseId).filter((id): id is string => Boolean(id))),
    [receipts]
  );
  const [chosen, setChosen] = useState<boolean[]>([]);
  const [slow, setSlow] = useState(false);
  const [pages, setPages] = useState<Page[]>([]);
  const onShopping = usePathname() === "/shopping";

  function start() {
    setPages([]);
    setError("");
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

  async function read() {
    if (pages.length === 0) return;
    setPhase("reading");
    setError("");

    try {
      const images = pages.map(({ data, mimeType }) => ({ data, mimeType }));
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 62_000);
      const slowHint = window.setTimeout(() => setSlow(true), 12_000);
      const { data: response, error: invokeError } = await getSupabase()
        .functions.invoke("scan-receipt", { body: { images }, signal: controller.signal })
        .finally(() => {
          window.clearTimeout(timeout);
          window.clearTimeout(slowHint);
          setSlow(false);
        });

      if (controller.signal.aborted) {
        setError("הסריקה לקחה יותר מדי זמן. נסו שוב, או צלמו חלק קטן יותר של הקבלה.");
        setPhase("error");
        return;
      }

      if (invokeError || !response?.ok) {
        let message = "הסריקה לא הצליחה. נסו שוב.";
        try {
          const context = (invokeError as { context?: Response } | null)?.context;
          const payload = context ? await context.json() : response;
          if (payload?.message) message = payload.message;
        } catch {
          // keep the generic message
        }
        setError(message);
        setPhase("error");
        return;
      }

      const analysis = response.analysis as ScanResult;
      if (!analysis.isReceipt) {
        setError("זה לא נראה כמו קבלה או חשבון. נסו לצלם שוב, קרוב וישר.");
        setPhase("error");
        return;
      }

      setResult(analysis);
      setAmount(analysis.total ? String(analysis.total) : "");
      setTitle(analysis.merchant ?? "");
      setCategory(
        (EXPENSE_CATEGORIES as readonly string[]).includes(analysis.category) ? analysis.category : "אחר"
      );
      setDate(/^\d{4}-\d{2}-\d{2}$/.test(analysis.date ?? "") ? (analysis.date as string) : todayIso());
      setChosen((analysis.items ?? []).map(() => true));
      const reviewDate = /^\d{4}-\d{2}-\d{2}$/.test(analysis.date ?? "") ? (analysis.date as string) : todayIso();
      const seenBefore = Boolean(findSimilarReceipt(analysis.merchant ?? "", reviewDate, analysis.total ?? 0));
      setDuplicate(seenBefore);
      setSaveExpense(!seenBefore);
      setUseExisting(true);
      setPhase("review");
    } catch {
      setError("אין חיבור כרגע. בדקו את האינטרנט ונסו שוב.");
      setPhase("error");
    }
  }

  const value = Number(amount.replace(/[^\d.]/g, ""));
  const match =
    phase === "review" && saveExpense ? findMatchingExpense({ amount: value, date, title }, transactions, linkedIds) : undefined;
  const linking = Boolean(match) && useExisting;

  function save() {
    if (!result) return;

    let expenseId: string | undefined;
    if (saveExpense && value > 0) {
      expenseId =
        linking && match
          ? match.id
          : addExpenseNow({ type: "expense", amount: value, title: title || category, category, date });
    }
    setLinkedOnSave(Boolean(saveExpense && linking));

    archiveReceipt({
      merchant: title,
      date,
      total: value || 0,
      items: (result.items ?? []).filter((_, index) => chosen[index]),
      expenseId,
    });

    (result.items ?? []).forEach((item, index) => {
      if (chosen[index]) {
        rememberPurchase(
          item.name,
          item.unit === "kg"
            ? Math.max(0.1, Math.round((item.quantity || 1) * 100) / 100)
            : Math.max(1, Math.round(item.quantity || 1)),
          item.department,
          item.unit === "kg" ? "kg" : "unit",
          item.price ? { lineTotal: item.price, date, store: title } : undefined
        );
      }
    });

    setPhase("saved");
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
              : phase === "collect"
                ? `צילמת ${pages.length === 1 ? "חלק אחד" : `${pages.length} חלקים`}`
                : "סריקת קבלה"
        }
        onClose={() => setPhase("idle")}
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
                📷 עוד חלק של אותה קבלה
              </button>
            )}
            <button type="button" className="s-primary" onClick={() => void read()} disabled={pages.length === 0}>
              ✅ סיימתי — לקרוא את הקבלה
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
            <p>קוראים את הקבלה… זה לוקח כמה שניות.</p>
            {slow && <p className="s-hint">קבלה ארוכה לוקחת קצת יותר זמן. עוד רגע…</p>}
          </div>
        )}

        {phase === "error" && (
          <div className="s-form">
            <p className="s-detail">{error}</p>
            {pages.length > 0 && (
              <button type="button" className="s-primary" onClick={() => void read()}>
                לנסות שוב
              </button>
            )}
            <button type="button" className="s-big-action s-wide" onClick={start}>
              צילום מחדש
            </button>
          </div>
        )}

        {phase === "saved" && (
          <div className="s-form">
            {!saveExpense && chosenCount === 0 && <p className="s-detail">לא נבחר מה לשמור.</p>}
            {saveExpense && (
              <p className="s-saved-line">
                {linkedOnSave ? "✓ הקבלה צורפה להוצאה שכבר רשומה — לא נספרה פעמיים" : "✓ ההוצאה נרשמה בכספים"}
              </p>
            )}
            {chosenCount > 0 && (
              <div className="s-saved-regulars">
                <p className="s-saved-line">
                  ⭐ {chosenCount === 1 ? "מוצר אחד נשמר" : `${chosenCount} מוצרים נשמרו`} ב״הקבועים שלנו״
                </p>
                <p className="s-hint">
                  עם מחלקה וכמות{pricedCount > 0 ? " ומחיר" : ""}. בקנייה הבאה בוחרים אותם בלחיצה
                  {pricedCount > 0 ? ", ורואים מראש כמה הקנייה צפויה לעלות" : ""}.
                </p>
              </div>
            )}
            {chosenCount > 0 && !onShopping ? (
              <>
                <Link href="/shopping?view=regulars" className="s-primary s-link-button" onClick={() => setPhase("idle")}>
                  לפתוח את ״הקבועים שלנו״
                </Link>
                <button type="button" className="s-text-button" onClick={() => setPhase("idle")}>
                  סגירה
                </button>
              </>
            ) : (
              <button type="button" className="s-primary" onClick={() => setPhase("idle")}>
                סגירה
              </button>
            )}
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
                  <span aria-hidden="true">₪</span>
                  <input
                    id="scan-amount"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    aria-label="סכום"
                  />
                </label>
                <input
                  id="scan-title"
                  className="s-input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="שם החנות"
                  aria-label="שם החנות"
                />
                <Chips
                  options={EXPENSE_CATEGORIES.map((item) => ({ id: item, label: categoryLabel(item) }))}
                  value={category}
                  onChange={setCategory}
                />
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
              onClick={save}
              disabled={!saveExpense && chosenCount === 0}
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
