"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { useMoney } from "@/components/simple/data";
import { decodeText } from "@/components/simple/ImportStatement";
import { parseCsv, htmlTableToRows, type Cell } from "@/components/simple/statementImport";
import { alreadyInTrip, linesToAdd, readTripSheet, type TripSheetLine } from "@/components/simple/tripSheet";
import { TRIP_MONTH_CATEGORY, type Trip } from "@/components/simple/trips";
import { currencyName, formatForeign, toShekels, useRates } from "@/components/simple/currency";
import { formatFriendlyDate, formatMoney, todayIso } from "@/components/simple/format";
import { Sheet } from "@/components/simple/ui";
import { Icon } from "@/components/simple/icons";
import { toJpegBase64 } from "@/components/simple/ScanReceipt";
import { savedProtectionNote, useE2EE } from "@/components/simple/EncryptionSheet";
import { getSupabase } from "@/lib/supabase/client";
import { TRIP_CATEGORIES } from "@/components/simple/trips";

type Phase = "idle" | "consent" | "reading" | "review" | "error" | "saved";

const isPicture = (file: File) => file.type.startsWith("image/") || file.type === "application/pdf" || /\.(jpe?g|png|heic|webp|pdf)$/i.test(file.name);

type ReadLine = { description?: string; amount?: number; currency?: string; date?: string; tripCategory?: string; notes?: string; credit?: boolean };

/** What the AI read from a photo of the list → the same lines a spreadsheet gives. */
export function linesFromReading(read: ReadLine[], fallbackCurrency: string): TripSheetLine[] {
  return read
    .filter((line) => Number(line.amount) !== 0 && Number.isFinite(Number(line.amount)))
    .map((line) => ({
      title: (line.description ?? "").trim() || "הוצאה",
      amount: Math.round(Math.abs(Number(line.amount)) * 100) / 100,
      ...(Number(line.amount) < 0 || line.credit ? { credit: true } : {}),
      currency: line.currency || fallbackCurrency,
      ...(line.date ? { date: line.date } : {}),
      tripCategory: (TRIP_CATEGORIES as readonly string[]).includes(line.tripCategory ?? "") ? (line.tripCategory as string) : "אחר",
      ...(line.notes?.trim() ? { notes: line.notes.trim() } : {}),
    }));
}

/** All rows of a spreadsheet the family made (Excel or CSV) — read here, nothing is sent. */
async function readRows(file: File): Promise<Cell[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx")) {
    const { default: readXlsxFile } = await import("read-excel-file/browser");
    const sheets = await readXlsxFile(file);
    return sheets.flatMap((sheet) => sheet.data as Cell[][]);
  }
  if (name.endsWith(".csv")) return parseCsv(await decodeText(file));
  if (name.endsWith(".xls")) {
    const text = await decodeText(file);
    if (/<table/i.test(text)) return htmlTableToRows(text);
    throw new Error("old-xls");
  }
  throw new Error("type");
}

/** A trip's expenses from the family's own spreadsheet, each in its currency. */
export default function TripImport({ trip }: { trip: Trip }) {
  const { transactions, add } = useMoney();
  const e2ee = useE2EE();
  const pictureRef = useRef<File[]>([]);
  const [pictures, setPictures] = useState(0);
  const [byAi, setByAi] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [lines, setLines] = useState<TripSheetLine[]>([]);
  const [chosen, setChosen] = useState<boolean[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const foreign = lines.some((line) => line.currency !== "ILS");
  const { table, loading } = useRates(foreign);
  const fallbackDate = trip.startDate ?? todayIso();

  const rateOf = (currency: string) => (currency === "ILS" ? 1 : (table?.rates[currency] ?? 0));
  const known = useMemo(() => lines.map((line) => alreadyInTrip(line, trip.id, transactions)), [lines, trip.id, transactions]);

  function showLines(found: TripSheetLine[], read = false) {
    setByAi(read);
    if (found.length === 0) {
      setError("לא מצאנו כאן שורות עם סכום. צריך רשימה של הוצאות — תיאור וסכום, ורצוי גם תאריך ומטבע.");
      setPhase("error");
      return;
    }
    setLines(found);
    setChosen(found.map((line) => !alreadyInTrip(line, trip.id, transactions)));
    setPhase("review");
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const file = files[0];
    if (!file) return;
    // A photo or PDF of the list: read by AI, only once the family chooses so.
    if (isPicture(file)) {
      pictureRef.current = files.filter(isPicture).slice(0, 6);
      setPictures(pictureRef.current.length);
      setPhase("consent");
      return;
    }
    setPhase("reading");
    try {
      showLines(readTripSheet(await readRows(file), trip.currency ?? "ILS"));
    } catch (problem) {
      setError(
        (problem as Error).message === "old-xls"
          ? "זה קובץ Excel בפורמט ישן. אפשר לשמור אותו מחדש כ־xlsx או כ־CSV ולנסות שוב."
          : "את הקובץ הזה לא הצלחנו לפתוח. אפשר לייבא קובץ Excel ‏(xlsx), ‏CSV, תמונה או PDF."
      );
      setPhase("error");
    }
  }

  async function readPicture() {
    const files = pictureRef.current;
    if (files.length === 0) return;
    setPhase("reading");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 120_000);
    try {
      const uploads = await Promise.all(files.map((file) => toJpegBase64(file)));
      const { data: response, error: invokeError } = await getSupabase()
        .functions.invoke("import-statement", {
          body: { kind: "trip", files: uploads.map(({ data, mimeType }) => ({ data, mimeType })) },
          signal: controller.signal,
        })
        .finally(() => window.clearTimeout(timeout));
      if (controller.signal.aborted) throw new Error("timeout");
      if (invokeError || !response?.ok) {
        let message = "הקריאה לא הצליחה. נסו שוב, או קובץ Excel.";
        try {
          const context = (invokeError as { context?: Response } | null)?.context;
          const body = context ? await context.json() : response;
          if (body?.error === "quota" || body?.reason === "quota" || body?.error === "auth" || body?.error === "family-limit") message = body.message ?? message;
        } catch {
          // keep the general message
        }
        setError(message);
        setPhase("error");
        return;
      }
      const analysis = response.analysis as { isList?: boolean; lines?: ReadLine[] };
      showLines(analysis.isList === false ? [] : linesFromReading(analysis.lines ?? [], trip.currency ?? "ILS"), true);
    } catch (problem) {
      setError(
        (problem as Error).message === "timeout"
          ? "הקריאה לקחה יותר מדי זמן. נסו תמונה אחת בכל פעם."
          : "אין חיבור כרגע. בדקו את האינטרנט ונסו שוב."
      );
      setPhase("error");
    }
  }

  // A credit is never added as an expense; a line with no rate can't be converted yet.
  const ready = lines.map((line) => !line.credit && rateOf(line.currency) > 0);
  const picked = linesToAdd(lines, chosen).filter((line) => rateOf(line.currency) > 0);
  const total = picked.reduce((sum, line) => sum + toShekels(line.amount, rateOf(line.currency)), 0);

  function save() {
    picked.forEach((line) => {
      const rate = rateOf(line.currency);
      add({
        type: "expense",
        amount: line.currency === "ILS" ? line.amount : toShekels(line.amount, rate),
        ...(line.currency === "ILS" ? {} : { foreign: { currency: line.currency, amount: line.amount, rate } }),
        title: line.title,
        ...(line.notes ? { notes: line.notes } : {}),
        category: TRIP_MONTH_CATEGORY,
        date: line.date ?? fallbackDate,
        tripId: trip.id,
        tripCategory: line.tripCategory,
        outsideMonth: trip.apart,
      });
    });
    setSavedCount(picked.length);
    setPhase("saved");
  }

  const close = () => setPhase("idle");

  return (
    <>
      <button type="button" className="s-link-row" onClick={() => inputRef.current?.click()}>
        <Icon name="file" />
        רשימת הוצאות מקובץ Excel או מתמונה
        <span aria-hidden="true">‹</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.csv,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,image/*,application/pdf"
        multiple
        hidden
        onChange={(event) => void onFile(event)}
      />
      <Sheet
        open={phase !== "idle"}
        title={phase === "saved" ? "נוסף לטיול" : phase === "error" ? "לא הצלחנו לקרוא" : "הוצאות מהקובץ"}
        onClose={close}
      >
        {phase === "reading" && <p role="status">קוראים את הרשימה… זה יכול לקחת כמה שניות.</p>}
        {phase === "consent" && (
          <div className="s-form">
            <p className="s-detail">
              {pictures === 1 ? "תמונה אחת" : `${pictures} תמונות`} של רשימת הוצאות
            </p>
            <p className="s-hint s-ai-note">
              <Icon name="lock" size={14} /> קובץ Excel או CSV נקרא כאן במכשיר ולא נשלח לשום מקום. צילום או PDF נשלחים רק
              אם תלחצו ״לקרוא את הרשימה״ — דרך השרת של Nestly ל־Google Gemini, שקורא אותם וממלא את השורות. השרת לא שומר
              אותם. בשירות החינמי, Google רשאית להשתמש בהם לשיפור השירותים שלה.{savedProtectionNote(e2ee)} שום דבר לא נשמר
              עד שתאשרו. במקום זה אפשר להוסיף כל הוצאה בעצמכם ב״הוצאה בטיול״.
            </p>
            <button type="button" className="s-primary" onClick={() => void readPicture()}>
              לקרוא את הרשימה
            </button>
            <button type="button" className="s-secondary-button" onClick={close}>
              לא עכשיו
            </button>
          </div>
        )}
        {phase === "error" && (
          <div className="s-form">
            <p className="s-detail">{error}</p>
            <button type="button" className="s-primary" onClick={() => inputRef.current?.click()}>
              לבחור קובץ אחר
            </button>
          </div>
        )}
        {phase === "review" && (
          <div className="s-form">
            <p className="s-hint">
              {byAi ? "בדקו שהשורות נקראו נכון לפני ההוספה." : "הקובץ נקרא כאן במכשיר — שום דבר לא נשלח."}
              {savedProtectionNote(e2ee, byAi)} סכום במטבע זר מומר לשקלים לפי השער היציג של היום
              {table?.date ? ` (${formatFriendlyDate(table.date)})` : ""}, וכל הוצאה אפשר לערוך אחר כך.
            </p>
            {foreign && loading && <p role="status">מביאים את שערי המטבע…</p>}
            <ul className="s-list s-import-list">
              {lines.map((line, index) => (
                <li key={index} className="s-import-row" data-off={!chosen[index] || !ready[index] ? "true" : undefined}>
                  <label className="s-import-check">
                    <input
                      type="checkbox"
                      checked={Boolean(chosen[index] && ready[index])}
                      disabled={!ready[index]}
                      onChange={(event) =>
                        setChosen((current) => current.map((value, at) => (at === index ? event.target.checked : value)))
                      }
                    />
                    <span className="s-import-main">
                      <span className="s-row-title">{line.title}</span>
                      <span className="s-row-sub">
                        {line.tripCategory}
                        {line.date ? ` · ${formatFriendlyDate(line.date)}` : ""}
                        {line.notes ? ` · ${line.notes}` : ""}
                        {known[index] ? " · כבר בטיול" : ""}
                        {line.credit ? " · זיכוי — לא נוסף לטיול" : ""}
                        {!line.credit && !ready[index] && !loading ? ` · אין שער ל${currencyName(line.currency)}` : ""}
                      </span>
                    </span>
                    <span className={line.credit ? "s-import-amount" : "s-import-amount s-import-out"}>
                      {line.credit ? "+" : ""}
                      {line.currency === "ILS" ? formatMoney(line.amount) : formatForeign(line.amount, line.currency)}
                      {line.currency !== "ILS" && ready[index] && (
                        <span className="s-row-sub"> ≈ {formatMoney(toShekels(line.amount, rateOf(line.currency)))}</span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {lines.some((line) => line.credit) && (
              <p className="s-hint" role="note">
                שורות זיכוי (סכום שלילי או ״זיכוי״/״החזר״) לא נוספות לטיול, כדי שלא ייספרו כהוצאה. זיכוי אפשר לרשום
                בכספים כ״הכנסה״ מסוג ״החזר״.
              </p>
            )}
            {lines.some((line) => !line.date) && (
              <p className="s-hint">
                שורות בלי תאריך יירשמו {trip.startDate ? `ב־${formatFriendlyDate(trip.startDate)}, תחילת הטיול` : "בתאריך של היום"}.
              </p>
            )}
            <button type="button" className="s-primary" disabled={picked.length === 0} onClick={save}>
              {picked.length === 0
                ? "לא נבחרו הוצאות"
                : `הוספה לטיול — ${picked.length === 1 ? "הוצאה אחת" : `${picked.length} הוצאות`} · ${formatMoney(total)}`}
            </button>
          </div>
        )}
        {phase === "saved" && (
          <div className="s-form">
            <p className="s-detail">
              {savedCount === 1 ? "הוצאה אחת נוספה" : `${savedCount} הוצאות נוספו`} לטיול ״{trip.name}״.
              {trip.apart ? " הן לא נספרות בתקציב החודשי." : " הן נספרות גם בהוצאות החודש."}
            </p>
            <button type="button" className="s-primary" onClick={close}>
              סיום
            </button>
          </div>
        )}
      </Sheet>
    </>
  );
}
