"use client";

import { parseMoneyInput } from "@/lib/moneyInput";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { usePlanRequest } from "@/components/simple/planEvents";
import { categoryLabel, useMoney, useMyName, useTasks } from "@/components/simple/data";
import { guessExpenseCategory } from "@/components/simple/categoryGuess";
import { formatFriendlyDate, formatMoney, todayIso } from "@/components/simple/format";
import { Icon } from "@/components/simple/icons";
import {
  dueDate,
  dueIn,
  fixedId,
  handleDueFixed,
  nextDueMonth,
  useFixedPayments,
  type FixedPayment,
} from "@/components/simple/fixedPayments";
import { Chips, Sheet } from "@/components/simple/ui";
import { useModuleAccess } from "@/components/simple/wealth";

const toNumber = parseMoneyInput;

function monthName(month: string) {
  const [year, number] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("he-IL", { month: "long" }).format(new Date(year, number - 1, 1));
}

/** Quietly records due standing orders and creates due reminders, from any screen. */
export function FixedAutopay() {
  const access = useModuleAccess("finance", "edit");
  const { items } = useFixedPayments();
  useEffect(() => {
    if (access === "edit" && items.length) handleDueFixed(todayIso());
  }, [access, items]);
  return null;
}

/** "תשלומים קבועים": what goes out every month, and whether this month's is done. */
export default function FixedCard() {
  const { items, save, remove } = useFixedPayments();
  const { transactions } = useMoney();
  const { tasks } = useTasks();
  const access = useModuleAccess("finance", "edit");
  const canEdit = access === "edit";
  const [editing, setEditing] = useState<{ item?: FixedPayment } | null>(null);
  const today = todayIso();
  const month = today.slice(0, 7);
  const sectionRef = useRef<HTMLElement>(null);
  // From the shortcut: no payments yet → the form; otherwise show the list.
  usePlanRequest(
    "fixed",
    () => {
      if (items.length === 0) {
        if (canEdit) setEditing({});
      } else {
        sectionRef.current?.scrollIntoView({ block: "start" });
        sectionRef.current?.focus({ preventScroll: true });
      }
    },
    access !== null
  );

  const sheet = (
    <Sheet open={editing !== null} title={editing?.item ? editing.item.title : "תשלום קבוע"} onClose={() => setEditing(null)}>
      {editing && (
        <FixedForm
          item={editing.item}
          today={today}
          onSave={(next) => {
            save(next);
            setEditing(null);
          }}
          onRemove={
            editing.item
              ? () => {
                  remove(editing.item!.id);
                  setEditing(null);
                }
              : undefined
          }
        />
      )}
    </Sheet>
  );

  if (items.length === 0) {
    if (!canEdit) return null;
    return (
      <>
        <button type="button" className="s-budget-link" onClick={() => setEditing({})}>
          <Icon name="calendar" /> תשלומים קבועים: ארנונה, ועד בית, ביטוח
        </button>
        {sheet}
      </>
    );
  }

  const rows = [...items]
    .map((item) => {
      const thisMonth = dueIn(item, month);
      const id = fixedId(item, month);
      const done = item.auto
        ? transactions.some((t) => t.id === id)
        : tasks.some((task) => task.id === id && task.status === "done");
      const status = !thisMonth
        ? `ב${monthName(nextDueMonth(item, today))}`
        : done
          ? item.auto
            ? "✓ נרשם"
            : "✓ שולם"
          : `ב־${item.day} לחודש`;
      return { item, thisMonth, done, status };
    })
    .sort((a, b) => Number(b.thisMonth) - Number(a.thisMonth) || a.item.day - b.item.day);
  const monthTotal = rows.filter((row) => row.thisMonth).reduce((sum, row) => sum + (row.item.amount ?? 0), 0);

  return (
    <section ref={sectionRef} tabIndex={-1} className="s-card s-setaside s-fixed" aria-labelledby="fixed-title">
      <header className="s-card-header">
        <h2 id="fixed-title">תשלומים קבועים</h2>
        {canEdit && (
          <button type="button" className="s-text-button" onClick={() => setEditing({})}>
            + הוספה
          </button>
        )}
      </header>
      {monthTotal > 0 && (
        <p className="s-setaside-total">
          החודש בערך <strong>{formatMoney(monthTotal)}</strong>
        </p>
      )}
      <ul className="s-list">
        {rows.map(({ item, status }) => (
          <li key={item.id} className="s-setaside-row">
            <button type="button" className="s-row s-row-button" onClick={() => canEdit && setEditing({ item })}>
              <span className="s-row-main">
                <span className="s-row-title">{item.title}</span>
                <span className="s-row-sub">
                  {item.amount ? `${formatMoney(item.amount)} · ` : ""}
                  {item.every === 2 ? "כל חודשיים" : "כל חודש"} · {item.auto ? "יורד לבד, נרשם לבד" : "תזכורת לשלם"}
                </span>
              </span>
              <span className="s-money-amount s-setaside-amount">{status}</span>
              <span className="s-chev" aria-hidden="true">‹</span>
            </button>
          </li>
        ))}
      </ul>
      {sheet}
    </section>
  );
}

/** When a new payment first acts: this month if its day has not passed, else the next due month. */
function firstTime(item: FixedPayment | undefined, day: number, every: 1 | 2, today: string) {
  const month = today.slice(0, 7);
  const skipThisMonth = !item && day >= 1 && today > dueDate({ day } as FixedPayment, month);
  const probe = { day, every, startMonth: month, lastMonth: skipThisMonth ? month : undefined } as FixedPayment;
  const [y, m] = month.split("-").map(Number);
  const nextMonth = `${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, "0")}`;
  const target = skipThisMonth ? nextDueMonth(probe, `${nextMonth}-01`) : month;
  return { skipThisMonth, date: dueDate(probe, target) };
}

function FixedForm({
  item,
  today,
  onSave,
  onRemove,
}: {
  item?: FixedPayment;
  today: string;
  onSave: (next: Omit<FixedPayment, "id"> & { id?: string }) => void;
  onRemove?: () => void;
}) {
  const me = useMyName();
  const { transactions } = useMoney();
  const [title, setTitle] = useState(item?.title ?? "");
  const [amount, setAmount] = useState(item?.amount ? String(item.amount) : "");
  const [day, setDay] = useState(item ? String(item.day) : "");
  const [every, setEvery] = useState<"1" | "2">(item?.every === 2 ? "2" : "1");
  const [auto, setAuto] = useState<"auto" | "remind">(item && !item.auto ? "remind" : "auto");
  const value = toNumber(amount);
  const dayValue = Math.round(toNumber(day));
  const valid = title.trim() && dayValue >= 1 && dayValue <= 28 && (auto === "remind" || value > 0);
  const category = item?.category ?? guessExpenseCategory(title, transactions) ?? "חשבונות";
  const first = firstTime(item, dayValue, every === "2" ? 2 : 1, today);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const startMonth = item?.startMonth ?? today.slice(0, 7);
    onSave({
      // A new payment whose day already passed this month starts next time,
      // so a bill already paid (and maybe recorded) is not counted twice.
      ...(item ? { id: item.id, lastMonth: item.lastMonth } : first.skipThisMonth ? { lastMonth: today.slice(0, 7) } : {}),
      title: title.trim(),
      ...(value > 0 ? { amount: value } : {}),
      day: dayValue,
      every: every === "2" ? 2 : 1,
      startMonth,
      auto: auto === "auto",
      category: item ? item.category : category,
      owner: item?.owner ?? me ?? "",
    });
  }

  return (
    <form className="s-form" onSubmit={submit}>
      <label className="s-field">
        <span className="s-label">מה משלמים?</span>
        <input className="s-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="למשל: ארנונה" />
      </label>
      <p className="s-label" id="fixed-how-label">איך משלמים?</p>
      <div aria-labelledby="fixed-how-label">
        <Chips
          options={[
            { id: "auto", label: "יורד לבד (הוראת קבע / אשראי)" },
            { id: "remind", label: "משלמים בעצמנו" },
          ]}
          value={auto}
          onChange={setAuto}
        />
      </div>
      <label className="s-field">
        <span className="s-label">{auto === "auto" ? "כמה?" : "כמה בערך? (לא חובה)"}</span>
        <input className="s-input" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="₪" />
      </label>
      <label className="s-field">
        <span className="s-label">באיזה יום בחודש? (1–28)</span>
        <input className="s-input" inputMode="numeric" value={day} onChange={(event) => setDay(event.target.value)} placeholder="למשל 10" />
      </label>
      <p className="s-label" id="fixed-every-label">כל כמה זמן?</p>
      <div aria-labelledby="fixed-every-label">
        <Chips
          options={[
            { id: "1", label: "כל חודש" },
            { id: "2", label: "כל חודשיים" },
          ]}
          value={every}
          onChange={setEvery}
        />
      </div>
      <p className="s-hint">
        {auto === "auto"
          ? `ביום הזה ההוצאה תירשם בכספים לבד, בקטגוריית ״${categoryLabel(category)}״.`
          : `${3} ימים לפני תופיע משימה ״לשלם ${title.trim() || "…"}״. כשמסמנים שבוצעה — נשאל כמה שולם.`}
      </p>
      {!item && dayValue >= 1 && dayValue <= 28 && <p className="s-hint">פעם ראשונה: {formatFriendlyDate(first.date)}</p>}
      <button type="submit" className="s-primary" disabled={!valid}>
        שמירה
      </button>
      {onRemove && (
        <button type="button" className="s-danger" onClick={onRemove}>
          מחיקת התשלום הקבוע
        </button>
      )}
    </form>
  );
}
