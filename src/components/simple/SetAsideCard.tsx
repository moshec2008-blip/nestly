"use client";

import { useRef, useState, type FormEvent } from "react";
import { usePlanRequest } from "@/components/simple/planEvents";
import { INCOME_CATEGORIES, useMoney } from "@/components/simple/data";
import { formatFriendlyDate, formatMoney, todayIso } from "@/components/simple/format";
import { Icon } from "@/components/simple/icons";
import { MoneyForm } from "@/components/simple/QuickAdd";
import { REFUND_CATEGORY } from "@/components/simple/moneyMath";
import {
  GIVING_CATEGORY,
  HOLIDAYS,
  LINE_SUGGESTIONS,
  goalStatus,
  linesTotals,
  lastYearExtra,
  maaserStatus,
  useSetAside,
  type EventLine,
  type Maaser,
  type SavingGoal,
} from "@/components/simple/setAside";
import type { FinanceTransaction } from "@/data/finance";
import { Sheet } from "@/components/simple/ui";
import { useModuleAccess } from "@/components/simple/wealth";
import { formatHebrewDate } from "@/utils/hebrewDate";
import { createUuid } from "@/utils/ids";

type Editing =
  | { kind: "choose" }
  | { kind: "maaser" }
  | { kind: "goal"; goal?: SavingGoal; holiday?: (typeof HOLIDAYS)[number]; simcha?: boolean }
  | { kind: "give" };

const toNumber = (text: string) => Number(text.replace(/[^\d.]/g, ""));

function monthName(month: string) {
  const [year, number] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("he-IL", { month: "long" }).format(new Date(year, number - 1, 1));
}

/**
 * "להפריש": maaser from income and savings toward holidays and simchas, in one
 * quiet card. Families that use none of it see only a small link.
 */
export default function SetAsideCard() {
  const { transactions, add } = useMoney();
  const { maaser, goals, saveMaaser, saveGoal, putAside, removeGoal } = useSetAside();
  const access = useModuleAccess("finance", "edit");
  const canEdit = access === "edit";
  const [editing, setEditing] = useState<Editing | null>(null);
  const today = todayIso();
  const sectionRef = useRef<HTMLElement>(null);
  // "תקציב לאירוע": straight to the simcha form. "מעשרות והפרשות": the list when there is one, else what to set aside.
  usePlanRequest(
    "event",
    () => {
      if (canEdit) setEditing({ kind: "goal", simcha: true });
    },
    access !== null
  );
  usePlanRequest(
    "setaside",
    () => {
      if (!maaser && goals.length === 0) {
        if (canEdit) setEditing({ kind: "choose" });
      } else {
        sectionRef.current?.scrollIntoView({ block: "start" });
        sectionRef.current?.focus({ preventScroll: true });
      }
    },
    access !== null
  );

  const close = () => setEditing(null);
  const empty = !maaser && goals.length === 0;

  const sheet = (
    <Sheet
      open={editing !== null}
      title={
        editing?.kind === "maaser"
          ? "מעשרות"
          : editing?.kind === "give"
            ? "רישום נתינה"
            : editing?.kind === "goal"
              ? editing.goal?.name ?? editing.holiday?.name ?? "שמחה"
              : "מה להפריש?"
      }
      onClose={close}
    >
      {editing?.kind === "choose" && (
        <div className="s-form">
          {!maaser && (
            <button type="button" className="s-link-row s-choice-row" onClick={() => setEditing({ kind: "maaser" })}>
              <span>
                <strong>מעשרות</strong>
                <span className="s-row-sub">חלק מההכנסות, ומה כבר ניתן</span>
              </span>
              <span aria-hidden="true">‹</span>
            </button>
          )}
          <p className="s-label">לחג</p>
          <div className="s-chips">
            {HOLIDAYS.filter((holiday) => !goals.some((goal) => goal.name === holiday.name)).map((holiday) => (
              <button key={holiday.name} type="button" className="s-chip" onClick={() => setEditing({ kind: "goal", holiday })}>
                {holiday.name}
              </button>
            ))}
          </div>
          <button type="button" className="s-link-row s-choice-row" onClick={() => setEditing({ kind: "goal", simcha: true })}>
            <span>
              <strong>שמחה או הוצאה גדולה</strong>
              <span className="s-row-sub">חתונה, בר מצווה, ברית — עם תאריך</span>
            </span>
            <span aria-hidden="true">‹</span>
          </button>
        </div>
      )}
      {editing?.kind === "maaser" && <MaaserForm maaser={maaser} today={today} saveMaaser={saveMaaser} onDone={close} />}
      {editing?.kind === "give" && (
        <MoneyForm
          type="expense"
          category={GIVING_CATEGORY}
          labels={{ placeholder: "למי? למשל: קופת צדקה, או ״קופת צדקה 100״", save: "שמירת הנתינה" }}
          onDone={close}
        />
      )}
      {editing?.kind === "goal" && (
        <GoalForm
          goal={editing.goal}
          holiday={editing.holiday}
          simcha={editing.simcha}
          today={today}
          transactions={transactions}
          onSave={(goal) => {
            if (goal.flow) {
              // Only what was newly paid since the last save becomes an expense.
              for (const line of goal.lines ?? []) {
                const before = editing.goal?.lines?.find((item) => item.id === line.id)?.paid ?? 0;
                if (line.paid > before) {
                  add({ type: "expense", amount: line.paid - before, title: `${goal.name} · ${line.name || "תשלום"}`, category: "אחר", date: today });
                }
              }
            }
            saveGoal(goal);
            close();
          }}
          onRemove={
            editing.goal
              ? () => {
                  removeGoal(editing.goal!.id);
                  close();
                }
              : undefined
          }
        />
      )}
    </Sheet>
  );

  if (empty) {
    if (!canEdit) return null;
    return (
      <>
        <button type="button" className="s-budget-link" onClick={() => setEditing({ kind: "choose" })}>
          <Icon name="coins" /> הפרשות: מעשרות, חגים ושמחות
        </button>
        {sheet}
      </>
    );
  }

  const maaserNow = maaser ? maaserStatus(maaser, transactions) : null;
  // The same donations maaserStatus counts, newest first, so the family can see to whom and when.
  const gifts = maaser
    ? transactions
        .filter((item) => item.type === "expense" && item.category === GIVING_CATEGORY && item.date.slice(0, 7) >= maaser.startMonth)
        .sort((a, b) => b.date.localeCompare(a.date))
    : [];
  const sortedGoals = goals
    .map((goal) => ({ goal, status: goalStatus(goal, today) }))
    .sort((a, b) => a.status.date.localeCompare(b.status.date));
  const thisMonth = sortedGoals.reduce((sum, { status }) => sum + (status.doneThisMonth ? 0 : status.monthly), 0);

  return (
    <section ref={sectionRef} tabIndex={-1} className="s-card s-setaside" aria-labelledby="setaside-title">
      <header className="s-card-header">
        <div>
          <h2 id="setaside-title">הפרשות</h2>
          <p className="s-card-caption">מעשרות, חגים ושמחות</p>
        </div>
        {canEdit && (
          <button type="button" className="s-text-button" onClick={() => setEditing({ kind: "choose" })}>
            + הוספה
          </button>
        )}
      </header>
      {thisMonth > 0 && (
        <p className="s-setaside-total">
          החודש לשים בצד לחגים ולשמחות: <strong>{formatMoney(thisMonth)}</strong>
        </p>
      )}
      <ul className="s-list">
        {maaser && maaserNow && (
          <li className="s-setaside-row">
            <button type="button" className="s-row s-row-button" onClick={() => canEdit && setEditing({ kind: "maaser" })}>
              <span className="s-row-main">
                <span className="s-row-title">מעשרות · {maaser.percent}%</span>
                <span className="s-row-sub">
                  ניתן {formatMoney(maaserNow.given)} מתוך {formatMoney(maaserNow.due)} מאז {monthName(maaser.startMonth)}
                </span>
              </span>
              <span className="s-money-amount s-setaside-amount">
                {maaserNow.left > 0 ? `נותר ${formatMoney(maaserNow.left)}` : maaserNow.ahead > 0 ? `ניתן ${formatMoney(maaserNow.ahead)} מראש` : "✓ הכול ניתן"}
              </span>
              <span className="s-chev" aria-hidden="true">‹</span>
            </button>
            {canEdit && (
              <button type="button" className="s-setaside-action" onClick={() => setEditing({ kind: "give" })}>
                רישום נתינה
              </button>
            )}
            {gifts.length > 0 && (
              <details className="s-gifts">
                <summary className="s-text-button">הנתינות ({gifts.length})</summary>
                <ul className="s-gifts-list">
                  {gifts.map((gift) => (
                    <li key={gift.id} className="s-gift">
                      <span className="s-gift-title">{gift.title || GIVING_CATEGORY}</span>
                      <span className="s-row-sub">{formatFriendlyDate(gift.date)}</span>
                      <span className="s-money-amount">{formatMoney(gift.amount)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        )}
        {sortedGoals.map(({ goal, status }) => (
          <li key={goal.id} className="s-setaside-row">
            <button type="button" className="s-row s-row-button" onClick={() => canEdit && setEditing({ kind: "goal", goal })}>
              <span className="s-row-main">
                <span className="s-row-title">{goal.name}</span>
                <span className="s-row-sub">
                  {status.passed
                    ? `עבר ב־${formatFriendlyDate(status.date)}`
                    : `${formatHebrewDate(status.date)} · עוד ${status.months === 1 ? "חודש" : `${status.months} חודשים`}`}
                  {goal.target ? ` · נצבר ${formatMoney(status.saved)} מתוך ${formatMoney(goal.target)}` : ""}
                </span>
                {goal.lines && goal.lines.length > 0 && (
                  <span className="s-row-sub">
                    {(() => {
                      const totals = linesTotals(goal.lines);
                      return `שולם ${formatMoney(totals.paid)} מתוך ${formatMoney(totals.planned)} · ${
                        totals.over > 0 ? `חריגה של ${formatMoney(totals.over)}` : `נשאר לשלם ${formatMoney(totals.left)}`
                      }`;
                    })()}
                  </span>
                )}
              </span>
              <span className="s-money-amount s-setaside-amount">
                {status.passed
                  ? ""
                  : status.doneThisMonth
                    ? "✓ הופרש החודש"
                    : status.monthly > 0
                      ? `${formatMoney(status.monthly)} בחודש`
                      : goal.target
                        ? "✓ מוכן"
                        : "בלי סכום"}
              </span>
              <span className="s-chev" aria-hidden="true">‹</span>
            </button>
            {canEdit && !status.passed && status.monthly > 0 && !status.doneThisMonth && (
              <button type="button" className="s-setaside-action" onClick={() => putAside(goal, status.monthly, today)}>
                הפרשנו {formatMoney(status.monthly)} החודש
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="s-hint s-pad-x s-setaside-note">שמים בצד — לא הוצאה. רק הנתינה עצמה נרשמת בכספים.</p>
      {sheet}
    </section>
  );
}

function MaaserForm({
  maaser,
  today,
  saveMaaser,
  onDone,
}: {
  maaser: Maaser | null;
  today: string;
  saveMaaser: (next: Omit<Maaser, "id" | "kind"> | null) => void;
  onDone: () => void;
}) {
  const [percent, setPercent] = useState(maaser ? String(maaser.percent) : "");
  const [start, setStart] = useState(maaser?.startMonth ?? today.slice(0, 7));
  // A refund gives back money already spent, so a new setup starts with it not counted. The family can turn it on.
  const [excluded, setExcluded] = useState<string[]>(maaser?.excluded ?? [REFUND_CATEGORY]);
  const value = toNumber(percent);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (value > 0 && value <= 100) {
      saveMaaser({ percent: value, startMonth: start, excluded });
      onDone();
    }
  }

  return (
    <form className="s-form" onSubmit={submit}>
      <label className="s-field">
        <span className="s-label">כמה אחוז מההכנסות להפריש?</span>
        <input className="s-input" inputMode="decimal" value={percent} onChange={(event) => setPercent(event.target.value)} placeholder="למשל 10" />
      </label>
      <label className="s-field">
        <span className="s-label">לספור מחודש</span>
        <input className="s-input" type="month" value={start} onChange={(event) => setStart(event.target.value)} />
      </label>
      <p className="s-label" id="maaser-included">אילו הכנסות נספרות</p>
      <div className="s-chips" aria-labelledby="maaser-included">
        {INCOME_CATEGORIES.map((category) => {
          const on = !excluded.includes(category);
          return (
            <button
              key={category}
              type="button"
              className="s-chip"
              aria-pressed={on}
              data-active={on ? "true" : undefined}
              onClick={() => setExcluded(on ? [...excluded, category] : excluded.filter((item) => item !== category))}
            >
              {on ? "✓ " : ""}
              {category}
            </button>
          );
        })}
      </div>
      <p className="s-hint">
        האחוז ומה נכלל בחשבון נקבעים על ידכם. נתינה נרשמת כהוצאה בקטגוריית ״{GIVING_CATEGORY}״ ומקטינה את מה שנותר.
      </p>
      <button type="submit" className="s-primary" disabled={!(value > 0 && value <= 100)}>
        שמירה
      </button>
      {maaser && (
        <button
          type="button"
          className="s-text-button s-center"
          onClick={() => {
            saveMaaser(null);
            onDone();
          }}
        >
          הפסקת המעקב
        </button>
      )}
    </form>
  );
}

function GoalForm({
  goal,
  holiday,
  simcha,
  today,
  transactions,
  onSave,
  onRemove,
}: {
  today: string;
  transactions: FinanceTransaction[];
  goal?: SavingGoal;
  holiday?: (typeof HOLIDAYS)[number];
  simcha?: boolean;
  onSave: (goal: Omit<SavingGoal, "id" | "kind"> & { id?: string }) => void;
  onRemove?: () => void;
}) {
  const isSimcha = simcha || Boolean(goal && !goal.hebrew);
  const hebrew = goal?.hebrew ?? holiday?.date;
  const [name, setName] = useState(goal?.name ?? holiday?.name ?? "");
  const [date, setDate] = useState(goal?.date ?? "");
  const [target, setTarget] = useState(goal?.target ? String(goal.target) : "");
  const [lines, setLines] = useState<EventLine[]>(goal?.lines ?? []);
  const [flow, setFlow] = useState(goal?.flow ?? false);
  const totals = linesTotals(lines);
  const hasLines = lines.length > 0;
  const status = goal ? goalStatus(goal, today) : null;
  const [saved, setSaved] = useState(status?.saved ? String(status.saved) : "");
  const extra = hebrew ? lastYearExtra(hebrew, transactions, today) : null;
  const targetValue = hasLines ? totals.planned : toNumber(target);
  const preview: SavingGoal = {
    id: "preview",
    kind: "event",
    name,
    ...(hebrew ? { hebrew } : { date }),
    target: targetValue || undefined,
    saved: toNumber(saved),
    cycle: "",
  };
  const previewStatus = (hebrew || date) && targetValue > 0 ? goalStatus(preview, today) : null;
  const when = previewStatus ? previewStatus.date : hebrew ? goalStatus(preview, today).date : date;
  const left = previewStatus ? Math.max(0, targetValue - toNumber(saved)) : 0;
  const monthly = previewStatus ? Math.ceil(left / previewStatus.months / 10) * 10 : 0;
  const ready = name.trim() && (hebrew || date);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    const occurrence = hebrew ? goalStatus(preview, today).date : date;
    onSave({
      id: goal?.id,
      name: name.trim(),
      ...(hebrew ? { hebrew } : { date }),
      target: targetValue || undefined,
      ...(hasLines ? { lines, flow } : {}),
      saved: toNumber(saved),
      cycle: occurrence,
      lastMonth: goal?.lastMonth,
    });
  }

  return (
    <form className="s-form" onSubmit={submit}>
      {isSimcha && (
        <>
          <label className="s-field">
            <span className="s-label">מה השמחה?</span>
            <input className="s-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="למשל: חתונה של יעקב" />
          </label>
          <label className="s-field">
            <span className="s-label">תאריך</span>
            <input className="s-input" type="date" value={date} min={today} onChange={(event) => setDate(event.target.value)} />
          </label>
        </>
      )}
      {when && (
        <p className="s-detail">
          {formatHebrewDate(when)} · {formatFriendlyDate(when)}
        </p>
      )}
      {isSimcha && (
        <LinesEditor lines={lines} onChange={setLines} />
      )}
      {isSimcha && hasLines && (
        <div className="s-field">
          <p className="s-label" id="flow-label">איך לחשב את התשלומים?</p>
          <div className="s-chips" role="group" aria-labelledby="flow-label">
            <button type="button" className="s-chip" aria-pressed={flow} data-active={flow ? "true" : undefined} onClick={() => setFlow(true)}>
              בשוטף — נרשם גם בהוצאות
            </button>
            <button type="button" className="s-chip" aria-pressed={!flow} data-active={!flow ? "true" : undefined} onClick={() => setFlow(false)}>
              בנפרד — רק כאן
            </button>
          </div>
          <p className="s-hint">
            {flow ? "כל תשלום חדש שתוסיפו יירשם כהוצאה בכספים, ויספר בתקציב החודשי." : "התשלומים נשארים כאן ולא נכנסים להוצאות החודשיות."}
          </p>
        </div>
      )}
      {!hasLines && (
        <label className="s-field">
          <span className="s-label">כמה צריך בערך?</span>
          <input className="s-input" inputMode="numeric" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="₪" />
        </label>
      )}
      {extra !== null && !hasLines && (
        <button type="button" className="s-chip-suggest" onClick={() => setTarget(String(extra))}>
          בשנה שעברה יצאו בתקופה הזו בערך {formatMoney(extra)} יותר מבחודש רגיל — להשתמש בסכום הזה
        </button>
      )}
      <label className="s-field">
        <span className="s-label">כמה כבר שמנו בצד?</span>
        <input className="s-input" inputMode="numeric" value={saved} onChange={(event) => setSaved(event.target.value)} placeholder="₪ (לא חובה)" />
      </label>
      {previewStatus && left > 0 && (
        <p className="s-hint">
          עוד {previewStatus.months === 1 ? "חודש" : `${previewStatus.months} חודשים`} — להפריש בערך {formatMoney(monthly)} בחודש.
        </p>
      )}
      <button type="submit" className="s-primary" disabled={!ready}>
        שמירה
      </button>
      {onRemove && (
        <button type="button" className="s-text-button s-center" onClick={onRemove}>
          הסרה
        </button>
      )}
    </form>
  );
}

/** The budget of a simcha: a line for each cost, what it should be and what was paid. */
function LinesEditor({ lines, onChange }: { lines: EventLine[]; onChange: (lines: EventLine[]) => void }) {
  const totals = linesTotals(lines);
  const unused = LINE_SUGGESTIONS.filter((name) => !lines.some((line) => line.name === name));
  const update = (id: string, patch: Partial<EventLine>) =>
    onChange(lines.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  const add = (name: string) => onChange([...lines, { id: createUuid(), name, planned: 0, paid: 0 }]);

  return (
    <div className="s-form" role="group" aria-labelledby="lines-title">
      <p className="s-label" id="lines-title">סעיפי ההוצאה</p>
      {lines.map((line) => (
        <div key={line.id} className="s-field">
          <div className="s-line-head">
            <input
              className="s-input"
              aria-label="שם הסעיף"
              value={line.name}
              onChange={(event) => update(line.id, { name: event.target.value })}
              placeholder="למשל: אולם"
            />
            <button type="button" className="s-text-button" aria-label={`הסרת ${line.name || "סעיף"}`} onClick={() => onChange(lines.filter((item) => item.id !== line.id))}>
              ✕
            </button>
          </div>
          <div className="s-line-amounts">
            <input
              className="s-input"
              inputMode="numeric"
              aria-label={`${line.name || "סעיף"}: כמה אמור לעלות`}
              value={line.planned ? String(line.planned) : ""}
              onChange={(event) => update(line.id, { planned: toNumber(event.target.value) })}
              placeholder="אמור לעלות ₪"
            />
            <input
              className="s-input"
              inputMode="numeric"
              aria-label={`${line.name || "סעיף"}: כמה כבר שולם`}
              value={line.paid ? String(line.paid) : ""}
              onChange={(event) => update(line.id, { paid: toNumber(event.target.value) })}
              placeholder="שולם ₪"
            />
          </div>
        </div>
      ))}
      <div className="s-chips">
        {unused.map((name) => (
          <button key={name} type="button" className="s-chip" onClick={() => add(name)}>
            + {name}
          </button>
        ))}
        <button type="button" className="s-chip" onClick={() => add("")}>
          + סעיף אחר
        </button>
      </div>
      {lines.length > 0 && (
        <p className="s-detail">
          סך הכול {formatMoney(totals.planned)} · שולם {formatMoney(totals.paid)} ·{" "}
          {totals.over > 0 ? `חריגה ${formatMoney(totals.over)}` : `נשאר לשלם ${formatMoney(totals.left)}`}
        </p>
      )}
    </div>
  );
}
