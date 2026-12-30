"use client";

import { useState, type FormEvent } from "react";
import {
  EXPENSE_CATEGORIES,
  categoryLabel,
  INCOME_CATEGORIES,
  useMoney,
  useMyName,
  useRegulars,
  useShopping,
  useTasks,
  type Undo,
} from "@/components/simple/data";
import { addDays, formatFriendlyDate, formatMoney, formatMoneyExact, todayIso } from "@/components/simple/format";
import { guessExpenseCategory, guessIncomeCategory, splitAmountLine } from "@/components/simple/categoryGuess";
import { REFUND_CATEGORY } from "@/components/simple/moneyMath";
import InstallmentsPicker from "@/components/simple/InstallmentsPicker";
import { AmountField, RateLine, useCurrencyChoice } from "@/components/simple/CurrencyChoice";
import { TRIP_MONTH_CATEGORY, guessTripCategory, tripOn, useTrips } from "@/components/simple/trips";
import { formatForeign } from "@/components/simple/currency";
import { readQuickLine, type LineKind } from "@/components/simple/quickRead";
import { Chips, Sheet, handOverSheet } from "@/components/simple/ui";
import { Icon, type IconName } from "@/components/simple/icons";

export const SCAN_EVENT = "nestly:scan";

export type QuickAddKind = LineKind;

/** What was just saved, for the strip that says so (see SavedStrip). */
export type Saved = { text: string; href: string; undo: () => void };
type Done = (saved?: Saved) => void;

const saved = (undo: Undo, text: string, href: string): Saved | undefined => (undo ? { text, href, undo } : undefined);
const savedProducts = (titles: string[], undos: Undo[]) =>
  saved(
    undos.some(Boolean) ? () => [...undos].reverse().forEach((undo) => undo?.()) : null,
    titles.length === 1 ? `${titles[0]} ברשימת הקניות` : `${titles.length} מוצרים נוספו לקניות`,
    "/shopping"
  );
const savedMoney = (undo: Undo, type: "income" | "expense", amount: number, title: string) =>
  saved(
    undo,
    type === "expense" && title.trim()
      ? `נשמרו ${formatMoneyExact(amount)} על ${title.trim()}`
      : `${type === "expense" ? "נשמרה הוצאה" : "נשמרה הכנסה"}: ${title.trim() ? `${title.trim()}, ` : ""}${formatMoneyExact(amount)}`,
    "/finance"
  );
const savedTask = (undo: Undo, kind: "task" | "appointment", title: string) =>
  saved(undo, `${kind === "task" ? "נשמרה משימה" : "נשמר תור"}: ${title.trim()}`, "/tasks");

/** One row per place in the house. "scan" is not a form: it closes this sheet and starts the receipt scan (see ScanReceipt `listen`). */
const PLACES: Array<Array<{ id: QuickAddKind | "scan"; icon: IconName; label: string }>> = [
  [{ id: "shopping", icon: "cart", label: "מוצר לקנייה" }],
  [
    { id: "expense", icon: "card", label: "הוצאה" },
    { id: "income", icon: "coins", label: "הכנסה" },
    { id: "scan", icon: "camera", label: "סריקת קבלה" },
  ],
  [
    { id: "task", icon: "check", label: "משימה" },
    { id: "appointment", icon: "calendar", label: "תור" },
  ],
];

const TITLES: Record<QuickAddKind, string> = {
  shopping: "מה צריך לקנות?",
  expense: "הוצאה חדשה",
  income: "הכנסה חדשה",
  task: "משימה חדשה",
  appointment: "תור חדש",
};

export function ShoppingForm({ onDone }: { onDone: Done }) {
  const { add } = useShopping();
  const [text, setText] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    // Several items at once: "חלב, לחם, ביצים"
    const titles = text
      .split(/[,\n،]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    const undos = titles.map((part) => add(part));
    setText("");
    onDone(savedProducts(titles, undos));
  }

  return (
    <form onSubmit={submit} className="s-form">
      <input
        id="quick-shopping"
        className="s-input s-input-big"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="למשל: חלב, לחם, ביצים"
        autoFocus
        enterKeyHint="done"
      />
      <p className="s-hint">אפשר לכתוב כמה מוצרים עם פסיק ביניהם.</p>
      <button type="submit" className="s-primary" disabled={!text.trim()}>
        הוספה לרשימה
      </button>
    </form>
  );
}

export function MoneyForm({
  type,
  onDone,
  category: presetCategory,
  labels,
  start,
}: {
  type: "income" | "expense";
  onDone: Done;
  /** Start with this category chosen (e.g. "צדקה" from the maaser line). */
  category?: string;
  /** Wording for a special use of the form, e.g. recording a donation. */
  labels?: { placeholder: string; save: string };
  /** What was already written in the "+" line. */
  start?: { title: string; amount: string; day: string };
}) {
  const { add, transactions } = useMoney();
  const categories = type === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const [amount, setAmount] = useState(start?.amount ?? "");
  const [picked, setPicked] = useState<string | null>(presetCategory ?? null);
  const [title, setTitle] = useState(start?.title ?? "");
  // True while the amount box shows the number written in "on what" ("פיצה 85").
  const [amountFromTitle, setAmountFromTitle] = useState(false);
  const [when, setWhen] = useState<"today" | "yesterday" | "other">(
    !start?.day || start.day === todayIso() ? "today" : start.day === addDays(todayIso(), -1) ? "yesterday" : "other"
  );
  const [date, setDate] = useState(start?.day || todayIso());
  const [details, setDetails] = useState(Boolean(start?.amount));
  const [installments, setInstallments] = useState(1);
  const fx = useCurrencyChoice("ILS");
  const value = Number(amount.replace(/[^\d.]/g, ""));
  const { trips } = useTrips();
  const day = when === "today" ? todayIso() : when === "yesterday" ? addDays(todayIso(), -1) : date;
  // During a trip an expense is part of it, unless switched off here. A preset form (a donation) is not.
  const trip = type === "expense" && !presetCategory ? tripOn(trips, day) : undefined;
  const [inTrip, setInTrip] = useState(true);

  function changeTitle(next: string) {
    setTitle(next);
    const line = splitAmountLine(next);
    if (line && (amountFromTitle || !amount.trim())) {
      setAmount(line.amount);
      setAmountFromTitle(true);
    } else if (!line && amountFromTitle) {
      setAmount("");
      setAmountFromTitle(false);
    }
  }

  function changeAmount(next: string) {
    setAmount(next);
    // Once the amount is typed by hand, it alone holds the number: take it out of "on what".
    if (amountFromTitle) {
      setTitle(splitAmountLine(title)?.title ?? title);
      setAmountFromTitle(false);
    }
  }

  // Amount and "on what" are enough; the category follows from the words
  // (or from what the family chose before for the same business).
  const words = splitAmountLine(title)?.title ?? title;
  const guessed = type === "expense" ? guessExpenseCategory(words, transactions) : guessIncomeCategory(words);
  const category = picked ?? guessed ?? (type === "expense" ? "אחר" : categories[0]);
  // A store refund lowers the expense it returns ("החזר שופרסל" → סופר).
  const isRefund = type === "income" && category === REFUND_CATEGORY;
  const [refundPicked, setRefundPicked] = useState<string | null>(null);
  const refundGuess = isRefund ? guessExpenseCategory(words.replace(/החזר|זיכוי/g, " ").trim(), transactions) : null;
  const refundOf = isRefund ? (refundPicked ?? refundGuess ?? "") : "";
  const whenLabel = when === "today" ? "היום" : when === "yesterday" ? "אתמול" : formatFriendlyDate(date);

  // "דלק 120" written in one line (amount left empty) is understood too.
  const oneLine = amountFromTitle || !(value > 0) ? splitAmountLine(title) : null;
  const finalValue = value > 0 ? value : Number(oneLine?.amount ?? 0);
  const finalTitle = oneLine ? oneLine.title : title;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!(finalValue > 0) || !fx.ready) return;
    const { shekels, foreign } = fx.convert(finalValue);
    const undo = add({
      type,
      amount: shekels,
      ...(foreign ? { foreign } : {}),
      title: finalTitle,
      category: trip && inTrip ? TRIP_MONTH_CATEGORY : category,
      ...(trip && inTrip ? { tripId: trip.id, tripCategory: guessTripCategory(category, finalTitle), outsideMonth: trip.apart } : {}),
      date: when === "today" ? todayIso() : when === "yesterday" ? addDays(todayIso(), -1) : date,
      ...(refundOf ? { refundOf } : {}),
      ...(type === "expense" && installments > 1 ? { installments } : {}),
    });
    onDone(savedMoney(undo, type, shekels, finalTitle));
  }

  return (
    <form onSubmit={submit} className="s-form">
      <AmountField
          choice={fx}
          type={type}
          id="quick-amount"
          enterKeyHint="next"
          value={amount}
          onChange={(event) => changeAmount(event.target.value)}
          onKeyDown={(event) => {
            // Enter on the amount moves on to "on what?" instead of saving.
            if (event.key === "Enter") {
              event.preventDefault();
              document.getElementById("quick-money-title")?.focus();
            }
          }}
          autoFocus
      />

      <input
        id="quick-money-title"
        className="s-input"
        enterKeyHint="done"
        value={title}
        onChange={(event) => changeTitle(event.target.value)}
        placeholder={labels?.placeholder ?? (type === "expense" ? "על מה? למשל: דלק, או ״דלק 120״" : "מאיפה? למשל: משכורת")}
        aria-label={type === "expense" ? "על מה" : "מאיפה"}
      />

      <RateLine choice={fx} amount={finalValue} date={date} />

      {trip && (
        <label className="s-toggle">
          <input type="checkbox" checked={inTrip} onChange={(event) => setInTrip(event.target.checked)} />
          <span>חלק מהטיול: {trip.name}</span>
        </label>
      )}

      <button
        type="button"
        className="s-quick-details"
        aria-expanded={details}
        onClick={() => setDetails((open) => !open)}
      >
        <span>
          {categoryLabel(category)}
          {refundOf ? ` על ${categoryLabel(refundOf)}` : ""}
          {guessed && !picked ? " (לפי מה שכתבת)" : ""}
          {/* No sure guess for what was written: say so, instead of a wrong category. */}
          {type === "expense" && !guessed && !picked && words.trim() ? " (לא בטוח — אפשר לבחור)" : ""} · {whenLabel}
          {installments > 1 ? ` · ${installments} תשלומים` : ""}
        </span>
        <span className="s-quick-change">{details ? "סגירה" : "שינוי"}</span>
      </button>

      {details && (
        <>
          <p className="s-label" id="quick-category-label">קטגוריה</p>
          <div aria-labelledby="quick-category-label">
            <Chips
              options={categories.map((item) => ({ id: item, label: categoryLabel(item) }))}
              value={category}
              onChange={setPicked}
            />
          </div>
          {isRefund && (
            <>
              <p className="s-label" id="quick-refund-label">החזר על איזו הוצאה?</p>
              <div aria-labelledby="quick-refund-label">
                <Chips
                  options={[
                    { id: "", label: "לא על הוצאה" },
                    ...EXPENSE_CATEGORIES.map((item) => ({ id: item as string, label: categoryLabel(item) })),
                  ]}
                  value={refundOf}
                  onChange={setRefundPicked}
                />
              </div>
              <p className="s-hint">
                {refundOf ? "לא ייספר כהכנסה — יוריד מההוצאות בקטגוריה." : "בלי הוצאה (למשל החזר מס) — ייספר כהכנסה."}
              </p>
            </>
          )}
          <p className="s-label" id="quick-when-label">מתי?</p>
          <div aria-labelledby="quick-when-label">
            <Chips
              options={[
                { id: "today", label: "היום" },
                { id: "yesterday", label: "אתמול" },
                { id: "other", label: "תאריך אחר" },
              ]}
              value={when}
              onChange={setWhen}
            />
          </div>
          {when === "other" && (
            <input
              id="quick-money-date"
              type="date"
              className="s-input"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              aria-label="תאריך"
            />
          )}
          {type === "expense" && (
            <InstallmentsPicker
              id="quick-installments-label"
              value={installments}
              onChange={setInstallments}
              total={finalValue}
              date={when === "today" ? todayIso() : when === "yesterday" ? addDays(todayIso(), -1) : date}
            />
          )}
        </>
      )}

      <button type="submit" className="s-primary" disabled={!(finalValue > 0) || !fx.ready}>
        {labels?.save ?? (type === "expense" ? "שמירת ההוצאה" : "שמירת ההכנסה")}
        {oneLine ? ` · ${fx.foreign ? formatForeign(finalValue, fx.currency) : formatMoney(finalValue)}` : ""}
      </button>
    </form>
  );
}

export function TaskForm({
  kind,
  onDone,
  start,
}: {
  kind: "task" | "appointment";
  onDone: Done;
  /** What was already written in the "+" line. */
  start?: { title: string; day: string; time: string };
}) {
  const { add } = useTasks();
  const me = useMyName();
  const [title, setTitle] = useState(start?.title ?? "");
  const [when, setWhen] = useState<"none" | "today" | "tomorrow" | "other">(
    start?.day === todayIso() ? "today"
      : start?.day === addDays(todayIso(), 1) ? "tomorrow"
      : start?.day || kind === "appointment" ? "other" : "none"
  );
  const [date, setDate] = useState(start?.day || todayIso());
  const [time, setTime] = useState(start?.time ?? "");
  const [place, setPlace] = useState("");
  const [owner, setOwner] = useState<"me" | "all">("all");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    const dueDate =
      when === "none" ? "" : when === "today" ? todayIso() : when === "tomorrow" ? addDays(todayIso(), 1) : date;
    const undo = add({ kind, title, dueDate, time: dueDate ? time : "", place, owner: owner === "me" ? me : "" });
    onDone(savedTask(undo, kind, title));
  }

  return (
    <form onSubmit={submit} className="s-form">
      <input
        id="quick-task-title"
        className="s-input s-input-big"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder={kind === "appointment" ? "למשל: רופא שיניים" : "למשל: להחליף נורה במטבח"}
        autoFocus
      />

      <p className="s-label">מתי?</p>
      <Chips
        options={[
          ...(kind === "task" ? [{ id: "none" as const, label: "בלי תאריך" }] : []),
          { id: "today" as const, label: "היום" },
          { id: "tomorrow" as const, label: "מחר" },
          { id: "other" as const, label: "תאריך" },
        ]}
        value={when}
        onChange={setWhen}
      />
      {when === "other" && (
        <input
          id="quick-task-date"
          type="date"
          className="s-input"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      )}

      {(kind === "appointment" || when !== "none") && (
        <div className={kind === "appointment" ? "s-row-2" : undefined}>
          <label className="s-field">
            <span className="s-label">{kind === "appointment" ? "שעה" : "שעה (לא חובה)"}</span>
            <input
              id="quick-task-time"
              type="time"
              className="s-input"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
          {kind === "appointment" && (
          <label className="s-field">
            <span className="s-label">איפה (לא חובה)</span>
            <input
              id="quick-task-place"
              className="s-input"
              value={place}
              onChange={(event) => setPlace(event.target.value)}
              placeholder="מרפאה, כתובת…"
            />
          </label>
          )}
        </div>
      )}

      <p className="s-label">של מי?</p>
      <Chips
        options={[
          { id: "all", label: "של כולנו" },
          { id: "me", label: "שלי" },
        ]}
        value={owner}
        onChange={setOwner}
      />

      <button type="submit" className="s-primary" disabled={!title.trim()}>
        {kind === "appointment" ? "שמירת התור" : "שמירת המשימה"}
      </button>
    </form>
  );
}

type Start = { title: string; amount: string; day: string; time: string };

/** A typed income: its category from its words; "אחר" rather than a wrong one. */
function incomeCategory(words: string): string {
  if (/משכורת|שכר/.test(words)) return "משכורת";
  if (/קצבה|קצבת/.test(words)) return "קצבה";
  if (/מתנה/.test(words)) return "מתנה";
  return guessIncomeCategory(words) ?? "אחר";
}

/**
 * The "+" window: one line that understands what was written, and the six choices.
 * The light falls on where the line would go; nothing is saved before the button is pressed.
 */
function Chooser({
  onDone,
  onOpen,
  onScan,
}: {
  onDone: Done;
  /** Opens the full form of this kind, with what was already written. */
  onOpen: (kind: QuickAddKind, start?: Start) => void;
  onScan: () => void;
}) {
  const shopping = useShopping();
  const money = useMoney();
  const tasks = useTasks();
  const { regulars } = useRegulars();
  const { trips } = useTrips();
  // A computer starts in the line. On a phone that would open the keyboard over the choices.
  const [keyboard] = useState(() => window.matchMedia("(pointer: fine)").matches);
  const [active, setActive] = useState(keyboard);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<QuickAddKind | null>(null);

  const today = todayIso();
  const line = readQuickLine(text, {
    today,
    known: [...regulars, ...shopping.items].map((item) => item.title),
    history: money.transactions,
  });
  const written = Boolean(text.trim());
  const kind = written ? (picked ?? line.kind) : null;

  const isMoney = kind === "expense" || kind === "income";
  const moneyDay = line.day && line.day <= today ? line.day : today;
  const trip = kind === "expense" ? tripOn(trips, moneyDay) : undefined;
  const category =
    kind === "income" ? incomeCategory(line.moneyTitle) : (guessExpenseCategory(line.moneyTitle, money.transactions) ?? "אחר");
  const refundOf =
    kind === "income" && category === REFUND_CATEGORY
      ? guessExpenseCategory(line.moneyTitle.replace(/החזר|זיכוי/g, " ").trim(), money.transactions)
      : null;
  const taskDay = line.day || (line.time ? today : "");
  const now = new Date();
  const clock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const products = line.products.filter((item) => item.title);

  // Something is still missing or unusual: the button opens the full form instead of saving.
  const needsForm =
    isMoney
      ? !(line.amount > 0) || line.special
      : kind === "appointment"
        ? !line.title || !taskDay || taskDay < today || (!line.day && line.time < clock)
        : kind === "task" && !line.title;

  const when = taskDay ? `${formatFriendlyDate(taskDay)}${line.time ? ` ב־${line.time}` : ""}` : "";
  const details =
    kind === "expense" || kind === "income"
      ? [
          categoryLabel(category) + (refundOf ? ` על ${categoryLabel(refundOf)}` : ""),
          formatFriendlyDate(moneyDay),
          ...(trip ? [`חלק מהטיול: ${trip.name}`] : []),
        ].join(" · ")
      : kind === "task" || kind === "appointment"
        ? `${when || (kind === "task" ? "בלי תאריך" : "עוד אין תאריך")} · של כולנו`
        : products.length > 1
          ? `${products.length} מוצרים`
          : "לרשימת הקניות";

  const action = !kind
    ? ""
    : kind === "shopping"
      ? products.length === 1
        ? `הוספת ${products[0].title}${products[0].quantity > 1 ? ` (${products[0].quantity})` : ""} לקניות`
        : `הוספת ${products.length} מוצרים לקניות`
      : isMoney
        ? needsForm
          ? line.amount > 0 ? "המשך לפרטים" : "המשך לסכום"
          : `${kind === "expense" ? "שמירת הוצאה" : "שמירת הכנסה"} · ${formatMoneyExact(line.amount)}`
        : needsForm
          ? "המשך לתאריך ושעה"
          : `${kind === "task" ? "שמירת המשימה" : "שמירת התור"}${when ? ` · ${when}` : ""}`;

  function openForm(target: QuickAddKind) {
    onOpen(target, {
      title: target === "expense" || target === "income" ? line.moneyTitle : line.title,
      amount: line.amount > 0 ? String(line.amount) : "",
      day: line.day,
      time: line.time,
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!kind) return;
    if (needsForm) return openForm(kind);
    if (kind === "shopping") {
      const undos = products.map((item) => shopping.add(item.title, item.quantity));
      return onDone(savedProducts(products.map((item) => item.title), undos));
    }
    if (kind === "task" || kind === "appointment") {
      const undo = tasks.add({ kind, title: line.title, dueDate: taskDay, time: line.time, place: "", owner: "" });
      return onDone(savedTask(undo, kind, line.title));
    }
    const undo = money.add({
      type: kind,
      amount: line.amount,
      title: line.moneyTitle,
      category: trip ? TRIP_MONTH_CATEGORY : category,
      ...(trip ? { tripId: trip.id, tripCategory: guessTripCategory(category, line.moneyTitle), outsideMonth: trip.apart } : {}),
      date: moneyDay,
      ...(refundOf ? { refundOf } : {}),
    });
    onDone(savedMoney(undo, kind, line.amount, line.moneyTitle));
  }

  function choose(id: QuickAddKind | "scan") {
    if (id === "scan") {
      if (!written || window.confirm("לעבור לסריקת קבלה? מה שכתבתם יימחק.")) onScan();
    } else if (written) setPicked(id);
    else onOpen(id);
  }

  return (
    <form onSubmit={submit} className="q-add" data-active={active || written ? "true" : undefined}>
      <input
        id="quick-line"
        className="q-line"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setPicked(null);
        }}
        onFocus={() => setActive(true)}
        placeholder="למשל: חלב, או דלק 120"
        aria-label="מה להוסיף"
        aria-describedby="quick-line-says"
        autoComplete="off"
        autoFocus={keyboard}
        enterKeyHint="done"
      />
      <div className="q-says" id="quick-line-says" aria-live="polite">
        {!written ? (
          active && <span className="q-hint">אפשר גם: רופא שיניים מחר 17:00</span>
        ) : !kind ? (
          <strong>{line.question}</strong>
        ) : (
          <>
            <span>{details}</span>
            {kind !== "shopping" && (
              <button type="button" onClick={() => openForm(kind)}>
                שינוי
              </button>
            )}
          </>
        )}
      </div>
      <div className="q-places">
        {PLACES.map((place) => (
          <div key={place[0].id} className="q-place">
            {place.map((choice) => {
              const lit = kind === choice.id;
              return (
                <button
                  key={choice.id}
                  type="button"
                  className="q-choice"
                  data-kind={choice.id}
                  data-lit={lit ? "true" : undefined}
                  data-maybe={written && !kind && line.maybe.some((item) => item === choice.id) ? "true" : undefined}
                  aria-pressed={written && choice.id !== "scan" ? lit : undefined}
                  onClick={() => choose(choice.id)}
                >
                  <Icon name={lit ? "tick" : choice.icon} size={24} />
                  <span className="q-choice-label">{choice.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {(active || written) && (
        <div className="q-go">
          {/* Its place is kept from the start, so nothing moves under the finger while writing. */}
          <button type="submit" className="s-primary" disabled={!kind}>
            {action || "שמירה"}
          </button>
        </div>
      )}
    </form>
  );
}

export default function QuickAdd({
  mode,
  onClose,
  onChoose,
  onSaved,
}: {
  mode: QuickAddKind | "choose" | null;
  onClose: () => void;
  onChoose: (kind: QuickAddKind) => void;
  onSaved: (saved: Saved) => void;
}) {
  const [start, setStart] = useState<Start | undefined>(undefined);

  function close() {
    setStart(undefined);
    onClose();
  }

  /** Saved: stay on the same screen, and say what was saved. */
  function done(result?: Saved) {
    close();
    if (result) onSaved(result);
  }

  return (
    <Sheet
      open={mode !== null}
      title={mode && mode !== "choose" ? TITLES[mode] : "מה להוסיף?"}
      onClose={close}
    >
      <div className="q-sheet">
        {mode === "choose" && (
          <Chooser
            onDone={done}
            onOpen={(kind, written) => {
              setStart(written);
              onChoose(kind);
            }}
            onScan={() => {
              // The scan opens its own sheet: hand this sheet's history step over to it.
              handOverSheet();
              close();
              window.dispatchEvent(new Event(SCAN_EVENT));
            }}
          />
        )}
        {mode === "shopping" && <ShoppingForm onDone={done} />}
        {(mode === "expense" || mode === "income") && <MoneyForm type={mode} onDone={done} start={start} />}
        {(mode === "task" || mode === "appointment") && <TaskForm kind={mode} onDone={done} start={start} />}
      </div>
    </Sheet>
  );
}
