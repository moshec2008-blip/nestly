"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { onDroppedFiles } from "@/components/simple/FileDrop";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, addStatementLines, categoryLabel, useMoney } from "@/components/simple/data";
import { guessExpenseCategory, guessIncomeCategory, refineImportedCategory } from "@/components/simple/categoryGuess";
import { REFUND_CATEGORY } from "@/components/simple/moneyMath";
import { installmentFromText } from "@/components/simple/installments";

/** The reader's installment fields, or "2 מתוך 6" in the description. */
function withInstallment(line: StatementLine): Pick<StatementLine, "installmentIndex" | "installmentCount"> {
  const index = Number(line.installmentIndex);
  const count = Number(line.installmentCount);
  if (index >= 1 && count > 1 && index <= count) return { installmentIndex: index, installmentCount: count };
  const found = installmentFromText(line.description);
  return found ? { installmentIndex: found.index, installmentCount: found.count } : { installmentIndex: undefined, installmentCount: undefined };
}
import { formatMoney } from "@/components/simple/format";
import { toJpegBase64 } from "@/components/simple/ScanReceipt";
import {
  dedupeLines,
  findExisting,
  htmlTableToRows,
  parseCsv,
  rowsToText,
  selectedByDefault,
  type StatementLine,
} from "@/components/simple/statementImport";
import { Sheet } from "@/components/simple/ui";
import { getSupabase } from "@/lib/supabase/client";
import { Icon } from "@/components/simple/icons";
import { savedProtectionNote, useE2EE } from "@/components/simple/EncryptionSheet";

type Phase = "idle" | "consent" | "reading" | "review" | "error" | "saved";

type Payload = { text?: string; files?: Array<{ data: string; mimeType: string }> };

const MAX_FILES = 6;

export async function decodeText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(buffer);
  // Older Israeli bank exports are in the Windows Hebrew encoding.
  if ((utf8.match(/�/g) ?? []).length > 3) {
    return new TextDecoder("windows-1255").decode(buffer);
  }
  return utf8;
}

/** Spreadsheets are read here on the phone; only their text is sent. */
async function readFiles(files: File[]): Promise<Payload> {
  const texts: string[] = [];
  const uploads: Array<{ data: string; mimeType: string }> = [];

  for (const file of files) {
    const name = file.name.toLowerCase();
    if (name.endsWith(".xlsx")) {
      const { default: readXlsxFile } = await import("read-excel-file/browser");
      texts.push(rowsToText(await readXlsxFile(file)));
    } else if (name.endsWith(".csv")) {
      texts.push(rowsToText([{ sheet: file.name, data: parseCsv(await decodeText(file)) }]));
    } else if (name.endsWith(".xls")) {
      const text = await decodeText(file);
      if (!/<table/i.test(text)) throw new Error("old-xls");
      texts.push(rowsToText([{ sheet: file.name, data: htmlTableToRows(text) }]));
    } else if (file.type === "application/pdf" || file.type.startsWith("image/")) {
      const { data, mimeType } = await toJpegBase64(file);
      uploads.push({ data, mimeType });
    } else {
      throw new Error("type");
    }
  }

  return { text: texts.join("\n\n") || undefined, files: uploads.length ? uploads : undefined };
}

function categoriesFor(line: StatementLine): readonly string[] {
  return line.direction === "in" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}

function shortDate(iso: string) {
  const [, month, day] = iso.split("-");
  return `${Number(day)}.${Number(month)}`;
}

export default function ImportStatement({ className = "s-big-action s-wide" }: { className?: string }) {
  // A family in the encryption pilot: say plainly that the AI reading itself is not end-to-end encrypted.
  const e2ee = useE2EE();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { transactions } = useMoney();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [slow, setSlow] = useState(false);
  const [source, setSource] = useState("");
  const [lines, setLines] = useState<StatementLine[]>([]);
  const [chosen, setChosen] = useState<boolean[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [saveProblem, setSaveProblem] = useState("");
  // What was picked, read on this device; sent for AI reading only after the user chooses so.
  const pendingRef = useRef<Payload | null>(null);
  const [pickedNames, setPickedNames] = useState<string[]>([]);

  async function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    await importFiles(files);
  }

  const importRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  useEffect(() => onDroppedFiles("statement", (files) => void importRef.current(files)), []);

  async function importFiles(all: File[]) {
    const files = all.slice(0, MAX_FILES);
    if (files.length === 0) return;
    setPhase("reading");
    setError("");

    let payload: Payload;
    try {
      payload = await readFiles(files);
    } catch (problem) {
      setError(
        (problem as Error).message === "old-xls"
          ? "זה קובץ Excel בפורמט ישן. באתר הבנק אפשר לבחור ״Excel״ חדש (xlsx), או להוריד PDF — ושניהם עובדים כאן."
          : "את הקובץ הזה לא הצלחנו לפתוח. אפשר לייבא קובץ Excel, ‏CSV, ‏PDF או צילום מסך."
      );
      setPhase("error");
      return;
    }

    pendingRef.current = payload;
    setPickedNames(files.map((file) => file.name));
    setPhase("consent");
  }

  /** Only after the user chose it: send the statement for AI reading. */
  async function send() {
    const payload = pendingRef.current;
    if (!payload) return;
    pendingRef.current = null;
    setPhase("reading");
    setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 120_000);
    const slowHint = window.setTimeout(() => setSlow(true), 15_000);
    try {
      const { data: response, error: invokeError } = await getSupabase()
        .functions.invoke("import-statement", { body: payload, signal: controller.signal })
        .finally(() => {
          window.clearTimeout(timeout);
          window.clearTimeout(slowHint);
          setSlow(false);
        });

      if (controller.signal.aborted) {
        setError("הקריאה לקחה יותר מדי זמן. נסו לייבא חודש אחד בכל פעם.");
        setPhase("error");
        return;
      }

      if (invokeError || !response?.ok) {
        let message = "הקריאה לא הצליחה. נסו שוב.";
        try {
          const context = (invokeError as { context?: Response } | null)?.context;
          const body = context ? await context.json() : response;
          if (body?.message) message = body.message;
        } catch {
          // keep the generic message
        }
        setError(message);
        setPhase("error");
        return;
      }

      const analysis = response.analysis as { isStatement?: boolean; source?: string; transactions?: StatementLine[] };
      let found = (analysis.transactions ?? []).map((line) => ({
        ...line,
        ...withInstallment(line),
        amount: Math.round(Number(line.amount) * 100) / 100,
        category: (() => {
          const read = categoriesFor(line).includes(line.category) ? line.category : "אחר";
          if (line.direction === "out") return refineImportedCategory(line.description, read, transactions);
          return guessIncomeCategory(line.description) ?? read;
        })(),
      }));
      // Overlapping screenshots of the same statement repeat lines.
      if ((payload.files?.length ?? 0) > 1) found = dedupeLines(found);
      found.sort((a, b) => b.date.localeCompare(a.date));

      if (!analysis.isStatement || found.length === 0) {
        setError("לא מצאנו בקובץ תנועות של חשבון בנק או כרטיס אשראי. נסו קובץ אחר.");
        setPhase("error");
        return;
      }

      setSource(analysis.source ?? "");
      setLines(found);
      setChosen(found.map((line) => selectedByDefault(line, transactions)));
      setPhase("review");
    } catch {
      setError("אין חיבור כרגע. בדקו את האינטרנט ונסו שוב.");
      setPhase("error");
    }
  }

  useEffect(() => {
    importRef.current = importFiles;
  });

  const status = useMemo(
    () =>
      lines.map((line) =>
        line.isCardTotal ? "card" : findExisting(line, transactions) ? "existing" : ("new" as const)
      ),
    // Computed once per review: saving must not flip lines to "existing".
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lines]
  );

  const totals = useMemo(() => {
    let out = 0;
    let income = 0;
    lines.forEach((line, index) => {
      if (!chosen[index]) return;
      if (line.direction === "in") income += line.amount;
      else out += line.amount;
    });
    return { out, income, count: chosen.filter(Boolean).length };
  }, [chosen, lines]);

  function setCategory(index: number, category: string) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, category } : line)));
  }

  function save() {
    const count = addStatementLines(
      lines
        .filter((_, index) => chosen[index])
        .map((line) => ({
          type: line.direction === "in" ? "income" : "expense",
          amount: line.amount,
          title: line.description,
          category: line.category,
          date: line.date,
          ...(line.installmentIndex && line.installmentCount
            ? { installment: { index: line.installmentIndex, count: line.installmentCount } }
            : {}),
          // A store refund on the statement lowers that store's category.
          ...(line.direction === "in" && line.category === REFUND_CATEGORY
            ? { refundOf: guessExpenseCategory(line.description.replace(/החזר|זיכוי/g, " ").trim(), transactions) ?? undefined }
            : {}),
        }))
    );
    if (count === null) {
      // Nothing was saved: stay on the review with the same lines and choices.
      setSaveProblem("השמירה לא הצליחה ושום תנועה לא נשמרה. הבחירות שלכם נשארו — נסו שוב.");
      return;
    }
    setSaveProblem("");
    setSavedCount(count);
    setPhase("saved");
  }

  const skipped = status.filter((value) => value !== "new").length;

  return (
    <>
      <button type="button" className={className} onClick={() => inputRef.current?.click()} data-tour="statement">
        <Icon name="file" /> ייבוא תדפיס
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv,application/pdf,image/*"
        multiple
        hidden
        onChange={(event) => void onFiles(event)}
      />

      <Sheet
        open={phase !== "idle"}
        title={phase === "review" ? `מה מצאנו${source ? ` · ${source}` : ""}` : phase === "saved" ? "נשמר" : "ייבוא תדפיס"}
        onClose={() => setPhase("idle")}
      >
        {phase === "consent" && (
          <div className="s-form">
            <p className="s-detail">
              {pickedNames.length === 1 ? `הקובץ ״${pickedNames[0]}״` : `${pickedNames.length} קבצים`} מוכן לקריאה.
            </p>
            <p className="s-hint s-ai-note">
              <Icon name="lock" size={14} /> כדי לזהות את התנועות, התדפיס יישלח דרך השרת של Nestly ל־Google Gemini,
              שקורא אותו. השרת לא שומר אותו בגלל הקריאה. בשירות החינמי, Google רשאית להשתמש בו לשיפור השירותים שלה.
              {savedProtectionNote(e2ee)} שום תנועה לא נשמרת
              עד שתאשרו.
            </p>
            <button type="button" className="s-primary" onClick={() => void send()}>
              לשלוח לקריאה
            </button>
            <button
              type="button"
              className="s-text-button"
              onClick={() => {
                pendingRef.current = null;
                setPhase("idle");
              }}
            >
              לא לשלוח — אוסיף ידנית (בכפתור ה־+)
            </button>
          </div>
        )}

        {phase === "reading" && (
          <div className="s-scan-wait" role="status">
            <div className="s-spinner" aria-hidden="true" />
            <p>קוראים את התדפיס… זה לוקח כמה שניות.</p>
            {slow && <p className="s-hint">תדפיס ארוך לוקח קצת יותר זמן. עוד רגע…</p>}
          </div>
        )}

        {phase === "error" && (
          <div className="s-form">
            <p className="s-detail" role="alert">{error}</p>
            <button type="button" className="s-primary" onClick={() => inputRef.current?.click()}>
              בחירת קובץ אחר
            </button>
          </div>
        )}

        {phase === "saved" && (
          <div className="s-form">
            <p className="s-detail">
              {savedCount === 0 ? "לא נבחרו תנועות לשמירה." : `${savedCount} תנועות נוספו לכספים.`}
            </p>
            <button type="button" className="s-primary" onClick={() => setPhase("idle")}>
              סגירה
            </button>
          </div>
        )}

        {phase === "review" && (
          <div className="s-form">
            <div className="s-import-summary" aria-live="polite">
              <span>
                נבחרו <strong>{totals.count}</strong> מתוך {lines.length}
              </span>
              {totals.out > 0 && <span className="s-import-out">יצא {formatMoney(totals.out)}</span>}
              {totals.income > 0 && <span className="s-import-in">נכנס {formatMoney(totals.income)}</span>}
            </div>
            {skipped > 0 && (
              <p className="s-hint">
                {skipped === 1 ? "שורה אחת לא מסומנת" : `${skipped} שורות לא מסומנות`} — כבר רשומות אצלכם, או
                חיוב חודשי של כרטיס אשראי שהקניות שלו נרשמות בנפרד. כך שום דבר לא נספר פעמיים.
              </p>
            )}
            <div className="s-import-bulk">
              <button type="button" className="s-text-button" onClick={() => setChosen(lines.map(() => true))}>
                לסמן הכול
              </button>
              <button type="button" className="s-text-button" onClick={() => setChosen(lines.map(() => false))}>
                לבטל הכול
              </button>
            </div>

            <ul className="s-list s-import-list">
              {lines.map((line, index) => (
                <li key={`${line.date}-${line.amount}-${index}`} className="s-import-row" data-off={chosen[index] ? undefined : "true"}>
                  <label className="s-import-check">
                    <input
                      type="checkbox"
                      checked={chosen[index] ?? false}
                      onChange={(event) =>
                        setChosen((current) => current.map((value, i) => (i === index ? event.target.checked : value)))
                      }
                    />
                    <span className="s-import-main">
                      <span className="s-row-title">{line.description}</span>
                      <span className="s-row-sub">
                        {shortDate(line.date)}
                        {line.installmentIndex && line.installmentCount ? ` · תשלום ${line.installmentIndex} מתוך ${line.installmentCount}` : ""}
                        {status[index] === "existing" && " · כבר רשום"}
                        {status[index] === "card" && " · חיוב כרטיס אשראי"}
                      </span>
                    </span>
                    <span className={line.direction === "in" ? "s-import-amount s-import-in" : "s-import-amount s-import-out"}>
                      {line.direction === "in" ? "+" : "−"}
                      {formatMoney(line.amount)}
                    </span>
                  </label>
                  <select
                    className="s-import-category"
                    value={line.category}
                    onChange={(event) => setCategory(index, event.target.value)}
                    aria-label={`קטגוריה עבור ${line.description}`}
                  >
                    {categoriesFor(line).map((category) => (
                      <option key={category} value={category}>
                        {categoryLabel(category)}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>

            {saveProblem && <p className="s-detail" role="alert">{saveProblem}</p>}
            <button type="button" className="s-primary" onClick={save} disabled={totals.count === 0}>
              {totals.count === 0 ? "לא נבחרו תנועות" : `שמירת ${totals.count} תנועות`}
            </button>
            <p className="s-hint s-center">שום דבר לא נשמר עד שתאשרו.</p>
          </div>
        )}
      </Sheet>
    </>
  );
}
