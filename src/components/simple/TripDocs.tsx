"use client";

import { useEffect, useRef, useState } from "react";
import { getSyncedFamilyId } from "@/lib/familySync/syncEngine";
import { CurrencyChips, RateLine, useCurrencyChoice } from "@/components/simple/CurrencyChoice";
import { addExpenseNow, useMoney, useMyName } from "@/components/simple/data";
import { formatFriendlyDate, formatMoneyExact, todayIso } from "@/components/simple/format";
import { Icon } from "@/components/simple/icons";
import { receiptPhotoUrl, removeReceiptPhotos, saveReceiptPhotos } from "@/components/simple/receiptPhotos";
import { toJpegBase64 } from "@/components/simple/ScanReceipt";
import { sendForReading } from "@/components/simple/scanTransport";
import { TRIP_MONTH_CATEGORY, type Trip } from "@/components/simple/trips";
import {
  DOC_KINDS,
  addReminders,
  alertIsSilenced,
  cleanReading,
  flightLooksWrong,
  flightMinutes,
  formatDuration,
  kindOf,
  nextFlight,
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
import { Chips, Sheet } from "@/components/simple/ui";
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

/** Review of what was read. Nothing is kept until "שמירה". */
function DocReview({ trip, reading, pages, note, onDone }: { trip: Trip; reading: ReadDoc; pages: Page[]; note: string; onDone: () => void }) {
  const me = useMyName();
  const { transactions } = useMoney();
  const tasksAccess = useModuleAccess("tasks", "edit");
  const [now] = useState(() => Date.now());
  const [kind, setKind] = useState<DocKind>(reading.kind);
  const [title, setTitle] = useState(reading.title);
  const [bookingRef, setBookingRef] = useState(reading.bookingRef);
  const [flights, setFlights] = useState(reading.flights);
  const [reminders, setReminders] = useState<Suggestion[]>(() => suggestReminders(reading.flights, now));
  const [amount, setAmount] = useState(reading.total ? String(reading.total) : "");
  const [paidOn, setPaidOn] = useState(reading.issueDate && reading.issueDate <= todayIso() ? reading.issueDate : todayIso());
  const [expense, setExpense] = useState<string>("auto");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fx = useCurrencyChoice(reading.total ? reading.currency : (trip.currency ?? "ILS"));

  const sum = Math.round(Number(amount.replace(/[^\d.]/g, "")) * 100) / 100 || 0;
  // The same payment may already be in the trip (typed by hand, or from a statement).
  const existing = transactions.find(
    (item) =>
      item.type === "expense" &&
      item.tripId === trip.id &&
      sum > 0 &&
      (fx.foreign ? item.foreign?.currency === fx.currency && Math.abs(item.foreign.amount - sum) < 0.01 : !item.foreign && Math.abs(item.amount - sum) < 0.01)
  );
  const expenseChoice = expense === "auto" ? (existing ? "link" : "new") : expense;
  const sameDoc = tripDocs(trip).find((doc) => doc.kind === kind && bookingRef.trim() && doc.bookingRef === bookingRef.trim());
  const willAdd = expenseChoice === "new" && sum > 0;

  function changeFlight(index: number, patch: Partial<TripFlight>) {
    const next = flights.map((flight, at) => (at === index ? { ...flight, ...patch, durationMinutes: undefined } : flight));
    setFlights(next);
    setReminders(suggestReminders(next, now));
  }
  const changeReminder = (key: string, patch: Partial<Suggestion>) =>
    setReminders((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  async function save() {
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

      <fieldset className="td-box">
        <legend>הוצאה בטיול</legend>
        <label className="s-field">
          <span className="s-label">סכום ששולם ({fx.symbol})</span>
          <input className="s-input" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="אפשר להשאיר ריק" />
        </label>
        <RateLine choice={fx} amount={sum} date={paidOn} />
        <CurrencyChips id="doc-currency" choice={fx} />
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
            אותו סכום כבר מופיע בטיול: {existing.title}, {formatFriendlyDate(existing.date)}.
          </p>
        )}
      </fieldset>

      {reminders.length > 0 && tasksAccess === "edit" && (
        <fieldset className="td-box">
          <legend>תזכורות</legend>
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
      <button type="button" className="s-primary" disabled={saving || !title.trim() || (willAdd && !fx.ready)} onClick={() => void save()}>
        {saving ? "שומרים…" : "שמירה בטיול"}
      </button>
    </div>
  );
}

/** One kept document: the facts, and the original one tap away. */
function DocView({ trip, doc, canEdit, onClose }: { trip: Trip; doc: TripDoc; canEdit: boolean; onClose: () => void }) {
  const { transactions } = useMoney();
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
            <dd>{formatMoneyExact(expense.amount)}</dd>
          </div>
        )}
      </dl>
      {Array.isArray(urls) ? (
        urls.map((url, index) => (
          <a key={url} className="s-primary td-open" href={url} target="_blank" rel="noopener noreferrer">
            פתיחת המסמך המקורי{urls.length > 1 ? ` — עמוד ${index + 1}` : ""}
          </a>
        ))
      ) : (
        <p className="s-hint" role="status">{urls === "failed" ? "המסמך המקורי לא זמין כרגע. הפרטים שלמעלה זמינים גם בלי חיבור." : "מכינים את המסמך המקורי…"}</p>
      )}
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

/** Tickets and bookings of a trip: the next flight on top, every document one tap away. */
export default function TripDocs({ trip, canEdit }: { trip: Trip; canEdit: boolean }) {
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
    let reading = cleanReading(null);
    let note = "לא הצלחנו לקרוא את המסמך לבד. אפשר למלא את הפרטים ולשמור אותו.";
    try {
      const answer = await sendForReading({ mode: "travel", images: pages }, { signal: controller.signal });
      const raw = answer.json?.analysis as Record<string, unknown> | undefined;
      if (answer.status === 200 && raw) {
        reading = cleanReading(raw);
        note = raw.isTravel === false ? "זה לא נראה כמו מסמך נסיעה. אפשר למלא את הפרטים ולשמור בכל זאת." : "";
      } else if (typeof answer.json?.message === "string") {
        note = `${answer.json.message} אפשר למלא את הפרטים ולשמור את המסמך.`;
      }
    } catch {
      // no connection or cancelled: the family can still fill it in
    }
    if (controller.signal.aborted) return;
    setDraft({ pages, reading, note });
    setStage("review");
  }

  if (docs.length === 0 && !canEdit) return null;

  return (
    <section className="s-card" aria-labelledby="trip-docs-title">
      <header className="s-card-header">
        <h2 id="trip-docs-title">מסמכי הטיול</h2>
        {docs.length > 0 && <span className="s-count">{docs.length}</span>}
      </header>
      {next && (
        <button type="button" className="td-next" onClick={() => setOpenId(next.doc.id)}>
          <span className="td-next-label">הטיסה הבאה</span>
          <FlightLine flight={next.flight} />
        </button>
      )}
      {docs.length > 0 ? (
        <ul className="s-list">
          {docs.map((doc) => (
            <li key={doc.id}>
              <button type="button" className="s-row s-row-button" onClick={() => setOpenId(doc.id)}>
                <span aria-hidden="true">{kindOf(doc.kind).icon}</span>
                <span className="s-row-main">
                  <span className="s-row-title">{doc.title}</span>
                  <span className="s-row-sub">
                    {[kindOf(doc.kind).label, doc.startDate ? formatFriendlyDate(doc.startDate) : "", doc.bookingRef ? `הזמנה ${doc.bookingRef}` : ""].filter(Boolean).join(" \u200f· ")}
                  </span>
                </span>
                <span className="h-line-chevron" aria-hidden="true">‹</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="s-calm">כרטיס טיסה, מלון או ביטוח: מעלים קובץ, והפרטים, ההוצאה והתזכורות מוכנים לאישור.</p>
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
