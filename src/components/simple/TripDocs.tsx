"use client";

import { useEffect, useRef, useState } from "react";
import { getSyncedFamilyId } from "@/lib/familySync/syncEngine";
import { AmountField, RateLine, useCurrencyChoice } from "@/components/simple/CurrencyChoice";
import { addExpenseNow, useMoney, useMyName, useTasks, type ScannedReceipt } from "@/components/simple/data";
import { formatFriendlyDate, formatMoneyExact, todayIso } from "@/components/simple/format";
import { ExpenseEditor } from "@/components/simple/ExpenseEdit";
import { currencyName, formatForeign } from "@/components/simple/currency";
import { Icon } from "@/components/simple/icons";
import { loadReceiptPhoto, receiptPhotoUrl, removeReceiptPhotos, saveReceiptPhotos } from "@/components/simple/receiptPhotos";
import { ReceiptRow } from "@/components/simple/ReceiptView";
import { toJpegBase64 } from "@/components/simple/ScanReceipt";
import { sendForReading } from "@/components/simple/scanTransport";
import { priceOf, samePrice } from "@/components/simple/samePayment";
import { TRIP_MONTH_CATEGORY, type Trip } from "@/components/simple/trips";
import {
  DOC_KINDS,
  addReminders,
  alertIsSilenced,
  cleanReading,
  fileName,
  flightLooksWrong,
  flightMinutes,
  forOtherPeople,
  formatDuration,
  kindOf,
  nextFlight,
  removeReminders,
  removeTripDoc,
  saveTripDoc,
  suggestReminders,
  tripDocs,
  type DocKind,
  type ReadDoc,
  type Suggestion,
  type TripDoc,
  type TripFlight,
} from "@/components/simple/tripDocs";
import { Chips, Sheet, sheetSaved } from "@/components/simple/ui";
import { useModuleAccess } from "@/components/simple/wealth";
import { createUuid } from "@/utils/ids";

type Page = { data: string; mimeType: string };
/** The private file store takes files up to 5MB. */
const MAX_FILE = 5 * 1024 * 1024;

function FlightLine({ flight }: { flight: TripFlight }) {
  const minutes = flightMinutes(flight);
  return (
    <div className="td-flight">
      <div className="td-route">
        <span>
          <strong dir="ltr">{flight.departTime || "—"}</strong>
          {flight.fromCity}
        </span>
        <span className="td-line" aria-hidden="true">✈</span>
        <span>
          <strong dir="ltr">{flight.arriveTime || "—"}</strong>
          {flight.toCity}
        </span>
      </div>
      <p className="s-row-sub">
        {[
          flight.departDate ? formatFriendlyDate(flight.departDate) : "",
          flight.arriveDate && flight.arriveDate !== flight.departDate ? `נחיתה ${formatFriendlyDate(flight.arriveDate)}` : "",
          flight.number,
          flight.terminal ? `טרמינל ${flight.terminal.replace(/^(terminal|טרמינל)\s*/i, "")}` : "",
          minutes && minutes > 0 ? formatDuration(minutes) : "",
        ]
          .filter(Boolean)
          .join(" \u200f· ")}
      </p>
    </div>
  );
}

/** Ask for a reading; null when there was no usable answer. */
async function readTravel(pages: Page[], signal: AbortSignal): Promise<{ raw: Record<string, unknown> | null; message: string }> {
  try {
    const answer = await sendForReading({ mode: "travel", images: pages }, { signal });
    const raw = answer.json?.analysis as Record<string, unknown> | undefined;
    if (answer.status === 200 && raw) return { raw, message: "" };
    return { raw: null, message: typeof answer.json?.message === "string" ? answer.json.message : "" };
  } catch {
    return { raw: null, message: "" };
  }
}

/** Review of what was read, or a correction of a kept document (`doc`). Nothing is kept until "שמירה". */
function DocReview({ trip, reading, pages, note, doc, onDone }: { trip: Trip; reading: ReadDoc; pages: Page[]; note: string; doc?: TripDoc; onDone: () => void }) {
  const me = useMyName();
  const { transactions } = useMoney();
  const { tasks } = useTasks();
  const tasksAccess = useModuleAccess("tasks", "edit");
  // The second ticket of the same flight: its reminders are already there.
  const proposed = (list: Suggestion[]) =>
    list.map((item) => ({ ...item, on: Boolean(doc) || !tasks.some((task) => task.status === "open" && task.title === item.title) }));
  const [now] = useState(() => Date.now());
  const [kind, setKind] = useState<DocKind>(reading.kind);
  const [title, setTitle] = useState(reading.title);
  const [bookingRef, setBookingRef] = useState(reading.bookingRef);
  const [flights, setFlights] = useState(reading.flights);
  const [reminders, setReminders] = useState<Suggestion[]>(() => (doc ? [] : proposed(suggestReminders(reading.flights, now))));
  const [flightsChanged, setFlightsChanged] = useState(false);
  const [amount, setAmount] = useState(reading.total ? String(reading.total) : "");
  const [paidOn, setPaidOn] = useState(reading.issueDate && reading.issueDate <= todayIso() ? reading.issueDate : todayIso());
  const [expense, setExpense] = useState<string>("auto");
  const fileCount = doc ? doc.files.length : pages.length;
  const [fileNames, setFileNames] = useState<string[]>(() => Array.from({ length: fileCount }, (_, index) => reading.fileNames[index] ?? ""));
  const [naming, setNaming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // No currency beside the price: the trip's own is offered, and has to be confirmed.
  const openedWith = reading.total && reading.currencyRead ? reading.currency : (trip.currency ?? "ILS");
  const fx = useCurrencyChoice(openedWith);
  const [currencyChosen, setCurrencyChosen] = useState(false);

  const sum = Math.round(Number(amount.replace(/[^\d.]/g, "")) * 100) / 100 || 0;
  // The same payment may already be in the trip (typed by hand, or from a statement).
  const expenseIsOthers = (id: string) => forOtherPeople(tripDocs(trip).find((item) => item.expenseId === id), reading.passengers);
  const existing = transactions.find(
    (item) =>
      !expenseIsOthers(item.id) &&
      item.type === "expense" &&
      item.tripId === trip.id &&
      sum > 0 &&
      (item.tripCategory === kindOf(kind).category || priceOf(item).currency === fx.currency) &&
      samePrice(priceOf(item), { amount: sum, currency: fx.currency, shekels: fx.convert(sum).shekels })
  );
  const currencyUnsure = !doc && sum > 0 && !reading.currencyRead && reading.total > 0 && !currencyChosen && fx.currency === openedWith;
  const expenseChoice = expense === "auto" ? (existing ? "link" : "new") : expense;
  const sameDoc = tripDocs(trip).find((item) => item.id !== doc?.id && item.kind === kind && bookingRef.trim() && item.bookingRef === bookingRef.trim() && !forOtherPeople(item, reading.passengers));
  const willAdd = !doc && expenseChoice === "new" && sum > 0;

  function changeFlight(index: number, patch: Partial<TripFlight>) {
    const next = flights.map((flight, at) => (at === index ? { ...flight, ...patch, durationMinutes: undefined } : flight));
    setFlights(next);
    setFlightsChanged(true);
    setReminders(proposed(suggestReminders(next, now)));
  }
  const changeReminder = (key: string, patch: Partial<Suggestion>) =>
    setReminders((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  /** Names for a document kept without them: its own files are read again. Only the name fields change. */
  async function nameFiles(kept: TripDoc) {
    setNaming(true);
    setError("");
    try {
      const { raw, message } = await readTravel(await Promise.all(kept.files.map(loadReceiptPhoto)), new AbortController().signal);
      const read = cleanReading(raw);
      if (!raw || (!read.title && read.fileNames.length === 0)) throw new Error(message);
      if (read.title) setTitle(read.title);
      setFileNames((current) => current.map((name, index) => read.fileNames[index] || name));
    } catch (problem) {
      const message = problem instanceof Error && /[א-ת]/.test(problem.message) ? problem.message : "לא הצלחנו לקרוא את הקבצים.";
      setError(`${message} אפשר לכתוב את השמות.`);
    } finally {
      setNaming(false);
    }
  }

  /** Correct a kept document. The file and the expense stay; reminders move only with the flight. */
  function saveChanges(kept: TripDoc) {
    let taskIds = kept.taskIds;
    if (flightsChanged && tasksAccess === "edit") {
      removeReminders(kept.taskIds);
      taskIds = addReminders(reminders.filter((item) => item.on), me);
    }
    const saved = saveTripDoc(trip.id, {
      ...kept,
      kind,
      title: title.trim(),
      bookingRef: bookingRef.trim() || undefined,
      flights,
      fileNames,
      startDate: flights[0]?.departDate || kept.startDate,
      endDate: flights[flights.length - 1]?.arriveDate || kept.endDate,
      taskIds,
    });
    if (saved) {
      sheetSaved();
      onDone();
    }
    else setError("השמירה במכשיר נכשלה. ייתכן שאין מספיק מקום פנוי.");
  }

  async function save() {
    if (doc) return saveChanges(doc);
    setSaving(true);
    setError("");
    const id = createUuid();
    let files: string[];
    try {
      // The original first: a document without its file is not a kept document.
      files = await saveReceiptPhotos(`trip-${id}`, pages, getSyncedFamilyId());
    } catch {
      setSaving(false);
      setError("הקובץ לא נשמר, ולכן לא נשמר דבר. בדקו את החיבור ונסו שוב.");
      return;
    }
    let expenseId = expenseChoice === "link" ? existing?.id : undefined;
    if (willAdd) {
      const { shekels, foreign } = fx.convert(sum);
      expenseId = addExpenseNow({
        type: "expense",
        amount: shekels,
        ...(foreign ? { foreign } : {}),
        title: title.trim(),
        category: TRIP_MONTH_CATEGORY,
        date: paidOn,
        tripId: trip.id,
        tripCategory: kindOf(kind).category,
        outsideMonth: trip.apart,
      });
    }
    const taskIds = tasksAccess === "edit" ? addReminders(reminders.filter((item) => item.on), me) : [];
    const saved = saveTripDoc(trip.id, {
      id,
      kind,
      title: title.trim(),
      bookingRef: bookingRef.trim() || undefined,
      passengers: reading.passengers.length ? reading.passengers : undefined,
      baggage: reading.baggage || undefined,
      startDate: flights[0]?.departDate || reading.startDate || undefined,
      endDate: flights[flights.length - 1]?.arriveDate || reading.endDate || undefined,
      flights,
      files,
      fileNames,
      expenseId,
      taskIds,
      addedAt: new Date().toISOString(),
    });
    if (!saved) {
      setSaving(false);
      setError("השמירה במכשיר נכשלה. ייתכן שאין מספיק מקום פנוי.");
      return;
    }
    onDone();
  }

  return (
    <div className="s-form">
      <p className="s-hint">{note || "כך קראנו את המסמך. בדקו מול המקור — שום דבר לא נשמר לפני האישור שלכם."}</p>
      {sameDoc && (
        <p className="s-detail" role="status">
          מסמך עם אותו מספר הזמנה כבר שמור בטיול: {sameDoc.title}.
        </p>
      )}
      <label className="s-field">
        <span className="s-label">שם המסמך</span>
        <input className="s-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="למשל: טיסה לרומא" />
      </label>
      <Chips options={DOC_KINDS.map((item) => ({ id: item.id as string, label: item.label }))} value={kind} onChange={(next) => setKind(next as DocKind)} />
      <label className="s-field">
        <span className="s-label">מספר הזמנה (לא חובה)</span>
        <input className="s-input" dir="ltr" value={bookingRef} onChange={(event) => setBookingRef(event.target.value)} autoCapitalize="characters" />
      </label>

      {(fileCount > 1 || (doc && fileCount > 0)) && (
        <fieldset className="td-box">
          <legend>{fileCount > 1 ? "שמות הקבצים" : "שם הקובץ"}</legend>
          {fileNames.map((name, index) => (
            <input
              key={index}
              className="s-input"
              aria-label={`שם קובץ ${index + 1}`}
              placeholder={`קובץ ${index + 1} — מה יש בו?`}
              value={name}
              onChange={(event) => setFileNames((current) => current.map((item, at) => (at === index ? event.target.value : item)))}
            />
          ))}
          {doc && (
            <button type="button" className="s-secondary-button" disabled={naming} onClick={() => void nameFiles(doc)}>
              {naming ? "קוראים את הקבצים…" : "✨ שה־AI ייתן שמות"}
            </button>
          )}
        </fieldset>
      )}

      {flights.map((flight, index) => (
        <fieldset key={index} className="td-box">
          <legend>
            {flight.number} · {flight.fromCity} ← {flight.toCity}
          </legend>
          <div className="s-row-2">
            <label className="s-field">
              <span className="s-label">המראה</span>
              <input className="s-input" type="date" value={flight.departDate} onChange={(event) => changeFlight(index, { departDate: event.target.value })} />
              <input className="s-input" type="time" aria-label="שעת המראה" value={flight.departTime} onChange={(event) => changeFlight(index, { departTime: event.target.value })} />
            </label>
            <label className="s-field">
              <span className="s-label">נחיתה</span>
              <input className="s-input" type="date" value={flight.arriveDate} onChange={(event) => changeFlight(index, { arriveDate: event.target.value })} />
              <input className="s-input" type="time" aria-label="שעת נחיתה" value={flight.arriveTime} onChange={(event) => changeFlight(index, { arriveTime: event.target.value })} />
            </label>
          </div>
          {flightLooksWrong(flight) ? (
            <p className="s-detail" role="alert">השעות לא מסתדרות עם משך הטיסה. כדאי לבדוק מול הכרטיס.</p>
          ) : (
            <p className="s-hint">
              {(flightMinutes(flight) ?? 0) > 0 ? `משך הטיסה ${formatDuration(flightMinutes(flight)!)}. ` : ""}כל שעה לפי השעון המקומי באותה עיר.
            </p>
          )}
        </fieldset>
      ))}
      {reading.baggage && <p className="s-detail">כבודה: {reading.baggage}</p>}

      {!doc && (
      <fieldset className="td-box">
        <legend>הוצאה בטיול</legend>
        <p className="s-hint">המטבע מופיע ליד הסכום. לוחצים עליו כדי להחליף.</p>
        <AmountField choice={fx} value={amount} onChange={(event) => setAmount(event.target.value)} />
        {currencyUnsure && expenseChoice === "new" && (
          <div className="s-detail" role="alert">
            לא מצאנו במסמך באיזה מטבע המחיר. בחרו מטבע ליד הסכום, או{" "}
            <button type="button" className="s-text-button" onClick={() => setCurrencyChosen(true)}>
              אישור: {currencyName(fx.currency)}
            </button>
          </div>
        )}
        {reading.payments.length > 1 && (
          <p className="s-detail" role="status">
            {reading.payments.length} כרטיסים או תשלומים:{" "}
            {reading.payments.map((item, index) => (
              <span key={index}>
                {index > 0 ? " + " : ""}
                <bdi>{formatForeign(item.amount, reading.currency)}</bdi>
                {item.passenger ? <> (<bdi>{item.passenger}</bdi>)</> : null}
              </span>
            ))}
          </p>
        )}
        <RateLine choice={fx} amount={sum} date={paidOn} />
        <label className="s-field">
          <span className="s-label">תאריך התשלום</span>
          <input className="s-input" type="date" value={paidOn} onChange={(event) => setPaidOn(event.target.value || todayIso())} />
        </label>
        {sum > 0 && (
          <Chips
            options={[
              ...(existing ? [{ id: "link", label: "כבר רשום — רק לקשר" }] : []),
              { id: "new", label: existing ? "לרשום הוצאה נוספת" : "לרשום בהוצאות" },
              { id: "none", label: "לא לרשום" },
            ]}
            value={expenseChoice}
            onChange={setExpense}
          />
        )}
        {existing && expenseChoice === "link" && (
          <p className="s-hint">
            {priceOf(existing).currency === fx.currency ? "אותו סכום כבר מופיע בטיול" : "נראה שזה אותו מחיר במטבע אחר, והוא כבר מופיע בטיול"}: {existing.title},{" "}
            <bdi>{formatForeign(priceOf(existing).amount, priceOf(existing).currency)}</bdi>, {formatFriendlyDate(existing.date)}. כרטיס של נוסע נוסף? בחרו ״לרשום הוצאה נוספת״.
          </p>
        )}
      </fieldset>
      )}

      {reminders.length > 0 && tasksAccess === "edit" && (
        <fieldset className="td-box">
          <legend>תזכורות</legend>
          {doc && <p className="s-detail" role="status">שעת הטיסה השתנתה, ולכן התזכורות חושבו מחדש ויחליפו את הקודמות.</p>}
          <p className="s-hint">
            השעות הן הצעה מקובלת: צ׳ק־אין יממה לפני, ושדה התעופה שלוש שעות לפני. בדקו מה חברת התעופה דורשת. התראה לטלפון נשלחת שעה לפני, למי שהפעיל התראות.
          </p>
          {reminders.map((item) => (
            <div key={item.key} className="td-reminder">
              <label className="s-import-check">
                <input type="checkbox" checked={item.on} onChange={(event) => changeReminder(item.key, { on: event.target.checked })} />
                <span className="s-row-title">{item.title}</span>
              </label>
              {item.on && (
                <>
                  <div className="s-row-2">
                    <input className="s-input" type="date" aria-label="תאריך התזכורת" value={item.date} onChange={(event) => changeReminder(item.key, { date: event.target.value })} />
                    <input className="s-input" type="time" aria-label="שעת התזכורת" value={item.time} onChange={(event) => changeReminder(item.key, { time: event.target.value })} />
                  </div>
                  {item.note && <p className="s-hint">{item.note}</p>}
                  {item.zone && item.time && <p className="s-hint">לפי השעון המקומי ב{item.place.split(",")[0]}.</p>}
                  {alertIsSilenced(item) && <p className="s-detail">בשעה הזו לא נשלחות התראות לטלפון (שישי אחר הצהריים עד מוצאי שבת). התזכורת תופיע באפליקציה.</p>}
                </>
              )}
            </div>
          ))}
        </fieldset>
      )}

      {error && <p className="s-detail" role="alert">{error}</p>}
      {willAdd && !fx.ready && <p className="s-hint">חסר שער להמרה. אפשר להקליד שער, או לבחור ״לא לרשום״.</p>}
      <button type="button" className="s-primary" disabled={saving || !title.trim() || (willAdd && (!fx.ready || currencyUnsure))} onClick={() => void save()}>
        {saving ? "שומרים…" : doc ? "שמירת השינויים" : "שמירה בטיול"}
      </button>
    </div>
  );
}

/** One kept document: the facts, and the original one tap away. */
function DocView({ trip, doc, canEdit, onClose }: { trip: Trip; doc: TripDoc; canEdit: boolean; onClose: () => void }) {
  const { transactions, update } = useMoney();
  const [editing, setEditing] = useState(false);
  const [urls, setUrls] = useState<string[] | "failed" | null>(null);
  const [copied, setCopied] = useState(false);
  const expense = transactions.find((item) => item.id === doc.expenseId);
  const paths = doc.files.join("|");

  // The link is made ready in advance: iPhone blocks a window opened after waiting.
  // A family file's link lives five minutes, so it is renewed while the document is open.
  useEffect(() => {
    let alive = true;
    const load = () =>
      Promise.all(paths.split("|").filter(Boolean).map(receiptPhotoUrl)).then(
        (list) => alive && setUrls(list),
        () => alive && setUrls("failed")
      );
    void load();
    const timer = window.setInterval(() => void load(), 4 * 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [paths]);

  if (editing) {
    return (
      <>
        <DocReview
          trip={trip}
          doc={doc}
          pages={[]}
          note="מתקנים את הפרטים ושומרים. הקובץ המקורי לא משתנה."
          reading={{ ...cleanReading(null), kind: doc.kind, title: doc.title, bookingRef: doc.bookingRef ?? "", flights: doc.flights, fileNames: doc.fileNames ?? [] }}
          onDone={() => setEditing(false)}
        />
        <button type="button" className="s-text-button s-center" onClick={() => setEditing(false)}>
          ביטול
        </button>
      </>
    );
  }

  return (
    <div className="s-form">
      {doc.flights.map((flight, index) => (
        <FlightLine key={index} flight={flight} />
      ))}
      <dl className="s-facts">
        {doc.bookingRef && (
          <div>
            <dt>מספר הזמנה</dt>
            <dd>
              <bdi className="td-ref">{doc.bookingRef}</bdi>{" "}
              <button
                type="button"
                className="s-text-button"
                onClick={() => void navigator.clipboard?.writeText(doc.bookingRef!).then(() => setCopied(true), () => undefined)}
              >
                {copied ? "הועתק ✓" : "העתקה"}
              </button>
            </dd>
          </div>
        )}
        {doc.flights.length === 0 && doc.startDate && (
          <div>
            <dt>תאריכים</dt>
            <dd>{[doc.startDate, doc.endDate].filter((date, at, all) => date && all.indexOf(date) === at).map((date) => formatFriendlyDate(date!)).join(" – ")}</dd>
          </div>
        )}
        {doc.passengers?.length ? (
          <div>
            <dt>על שם</dt>
            <dd>
              <bdi>{doc.passengers.join(", ")}</bdi>
            </dd>
          </div>
        ) : null}
        {doc.baggage && (
          <div>
            <dt>כבודה</dt>
            <dd>{doc.baggage}</dd>
          </div>
        )}
        {expense && (
          <div>
            <dt>בהוצאות הטיול</dt>
            <dd>
              {formatMoneyExact(expense.amount)}
              {expense.foreign ? ` (${formatForeign(expense.foreign.amount, expense.foreign.currency)})` : ""}
            </dd>
          </div>
        )}
      </dl>
      {Array.isArray(urls) ? (
        <>
        {urls.length > 1 && <p className="s-label">הקבצים — לחיצה פותחת את המקור</p>}
        {urls.map((url, index) => (
          <a key={url} className="s-primary td-open" href={url} target="_blank" rel="noopener noreferrer">
            <Icon name="file" size={20} /> {doc.files.length > 1 || doc.fileNames?.[index] ? fileName(doc, index) : "פתיחת המסמך המקורי"}
          </a>
        ))}
        </>
      ) : (
        <p className="s-hint" role="status">{urls === "failed" ? "המסמך המקורי לא זמין כרגע. הפרטים שלמעלה זמינים גם בלי חיבור." : "מכינים את המסמך המקורי…"}</p>
      )}
      {canEdit && (
        <button type="button" className="s-secondary-button" onClick={() => setEditing(true)}>
          <span className="s-button-lines">
            עריכת המסמך
            <small>{doc.flights.length ? "שמות, מספר הזמנה ושעות הטיסה" : "שמות, סוג ומספר הזמנה"}</small>
          </span>
        </button>
      )}
      {canEdit && expense && <ExpenseEditor key={expense.id} item={expense} onSave={(patch) => update(expense.id, patch)} />}
      {canEdit && (
        <button
          type="button"
          className="s-danger"
          onClick={() => {
            if (!window.confirm(`למחוק את "${doc.title}"? הקובץ והתזכורות שלו יימחקו.${expense ? " ההוצאה תישאר בטיול." : ""}`)) return;
            removeTripDoc(trip.id, doc);
            void removeReceiptPhotos(doc.files).catch(() => undefined);
            onClose();
          }}
        >
          מחיקת המסמך
        </button>
      )}
    </div>
  );
}

const RECEIPTS_STEP = 6;

/** Everything on paper in a trip: the next flight on top, then bookings, then every receipt that was scanned. */
export default function TripDocs({ trip, canEdit, receipts, onOpenReceipt }: { trip: Trip; canEdit: boolean; receipts: ScannedReceipt[]; onOpenReceipt: (receipt: ScannedReceipt) => void }) {
  const [shown, setShown] = useState(RECEIPTS_STEP);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [now] = useState(() => Date.now());
  const [stage, setStage] = useState<"idle" | "reading" | "review">("idle");
  const [draft, setDraft] = useState<{ pages: Page[]; reading: ReadDoc; note: string } | null>(null);
  const [problem, setProblem] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const docs = [...tripDocs(trip)].sort((a, b) => (a.startDate || "9999").localeCompare(b.startDate || "9999"));
  const next = nextFlight(docs, now);
  const opened = docs.find((doc) => doc.id === openId);

  function close() {
    request.current?.abort();
    request.current = null;
    setStage("idle");
    setDraft(null);
  }

  async function read(files: File[]) {
    setProblem("");
    if (files.length === 0) return;
    if (files.some((file) => file.type === "application/pdf" && file.size > MAX_FILE)) {
      setProblem("הקובץ גדול מ־5MB. אפשר לצלם מסך של הכרטיס ולהעלות את התמונה.");
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setStage("reading");
    let pages: Page[];
    try {
      pages = (await Promise.all(files.slice(0, 6).map(toJpegBase64))).map(({ data, mimeType }) => ({ data, mimeType }));
    } catch {
      setStage("idle");
      setProblem("לא הצלחנו לפתוח את הקובץ. אפשר להעלות PDF או תמונה.");
      return;
    }
    const { raw, message } = await readTravel(pages, controller.signal);
    const reading = cleanReading(raw);
    const note = raw
      ? raw.isTravel === false
        ? "זה לא נראה כמו מסמך נסיעה. אפשר למלא את הפרטים ולשמור בכל זאת."
        : ""
      : `${message || "לא הצלחנו לקרוא את המסמך לבד."} אפשר למלא את הפרטים ולשמור אותו.`;
    if (controller.signal.aborted) return;
    setDraft({ pages, reading, note });
    setStage("review");
  }

  if (docs.length + receipts.length === 0 && !canEdit) return null;

  return (
    <section className="s-card" aria-labelledby="trip-docs-title">
      <header className="s-card-header">
        <h2 id="trip-docs-title">מסמכי הטיול</h2>
        {docs.length + receipts.length > 0 && <span className="s-count">{docs.length + receipts.length}</span>}
      </header>
      {next && (
        <button type="button" className="td-next" onClick={() => setOpenId(next.doc.id)}>
          <span className="td-next-label">הטיסה הבאה</span>
          <FlightLine flight={next.flight} />
        </button>
      )}
      {docs.length > 0 && receipts.length > 0 && <h3 className="td-group">כרטיסים והזמנות</h3>}
      {docs.length > 0 ? (
        <ul className="s-list">
          {docs.map((doc) => (
            <li key={doc.id}>
              <button type="button" className="s-row s-row-button" onClick={() => setOpenId(doc.id)}>
                <span aria-hidden="true">{kindOf(doc.kind).icon}</span>
                <span className="s-row-main">
                  <span className="s-row-title">{doc.title}</span>
                  <span className="s-row-sub">
                    {[kindOf(doc.kind).label, doc.startDate ? formatFriendlyDate(doc.startDate) : "", doc.bookingRef ? `הזמנה ${doc.bookingRef}` : "", doc.files.length > 1 ? `${doc.files.length} קבצים` : ""].filter(Boolean).join(" \u200f· ")}
                  </span>
                </span>
                <span className="h-line-chevron" aria-hidden="true">‹</span>
              </button>
            </li>
          ))}
        </ul>
      ) : receipts.length > 0 ? null : (
        <p className="s-calm">כרטיס טיסה, מלון או ביטוח: מעלים קובץ, והפרטים, ההוצאה והתזכורות מוכנים לאישור. גם כל קבלה שתצלמו בטיול תופיע כאן.</p>
      )}
      {receipts.length > 0 && (
        <>
          <h3 className="td-group">קבלות ({receipts.length})</h3>
          <ul className="s-list">
            {receipts.slice(0, shown).map((receipt) => (
              <li key={receipt.id}>
                <ReceiptRow receipt={receipt} onOpen={() => onOpenReceipt(receipt)} />
              </li>
            ))}
          </ul>
          {receipts.length > shown && (
            <button type="button" className="s-text-button s-center" onClick={() => setShown(receipts.length)}>
              עוד קבלות ({receipts.length - shown})
            </button>
          )}
        </>
      )}
      {canEdit && (
        <>
          <button type="button" className="s-secondary-button td-add" onClick={() => input.current?.click()}>
            <Icon name="file" size={18} /> הוספת כרטיס או הזמנה
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*,application/pdf"
            multiple
            hidden
            aria-label="קובץ של מסמך נסיעה"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              void read(files);
            }}
          />
        </>
      )}
      {problem && <p className="s-detail" role="alert">{problem}</p>}

      <Sheet open={stage !== "idle"} title={stage === "reading" ? "קוראים את המסמך" : "בדיקה לפני שמירה"} onClose={close}>
        {stage === "reading" && <p className="s-calm" role="status">קוראים את הפרטים מהמסמך… זה לוקח כמה שניות.</p>}
        {stage === "review" && draft && <DocReview trip={trip} {...draft} onDone={close} />}
      </Sheet>
      <Sheet open={Boolean(opened)} title={opened?.title ?? ""} onClose={() => setOpenId(null)}>
        {opened && <DocView key={opened.id} trip={trip} doc={opened} canEdit={canEdit} onClose={() => setOpenId(null)} />}
      </Sheet>
    </section>
  );
}
