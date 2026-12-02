"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { useMoney, useMyName, useShopping, useTasks } from "@/components/simple/data";
import { openQuickAdd, useFamilySize } from "@/components/simple/family";
import {
  addDays,
  formatFriendlyDate,
  formatLongToday,
  formatMoney,
  greeting,
  todayIso,
} from "@/components/simple/format";
import { FeedbackInvite, FeedbackSheet } from "@/components/simple/Feedback";
import { AddBar } from "@/components/simple/ShoppingScreen";
import { CheckCircle } from "@/components/simple/ui";
import { formatHebrewDate } from "@/utils/hebrewDate";

const MONTH_NAME = new Intl.DateTimeFormat("he-IL", { month: "long" });
const START_DISMISSED = "nestly-start-dismissed";

type StartStep = { id: string; done: boolean; title: string; action: () => void; href?: string };

/** First days: three small steps that get the family to a first shared action. */
function GettingStarted({ steps, onDismiss }: { steps: StartStep[]; onDismiss: () => void }) {
  const left = steps.filter((step) => !step.done).length;

  return (
    <section className="h-start" aria-labelledby="h-start-title">
      <div className="h-start-head">
        <div>
          <h3 id="h-start-title">מתחילים יחד</h3>
          <p>{left === steps.length ? "כמה צעדים קטנים, והבית מתחיל לעבוד בשבילכם." : `עוד ${left === 1 ? "צעד אחד" : `${left} צעדים`}.`}</p>
        </div>
        <button type="button" className="h-start-hide" onClick={onDismiss}>
          הסתרה
        </button>
      </div>
      <ol className="h-steps">
        {steps.map((step) => {
          const content = (
            <>
              <span className="h-step-mark" aria-hidden="true">{step.done ? "✓" : ""}</span>
              <span className="h-step-title">{step.title}</span>
              {!step.done && <span className="h-step-go" aria-hidden="true">‹</span>}
            </>
          );
          return (
            <li key={step.id} data-done={step.done ? "true" : undefined}>
              {step.done ? (
                <span className="h-step">
                  {content}
                  <span className="sr-only"> (בוצע)</span>
                </span>
              ) : step.href ? (
                <Link href={step.href} className="h-step">
                  {content}
                </Link>
              ) : (
                <button type="button" className="h-step" onClick={step.action}>
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * Home: one calm screen. What needs attention this week comes first, then the
 * shared shopping list (add straight from here), then the month's money.
 */
export default function HomeScreen() {
  const name = useMyName();
  const { membership } = useFamily();
  const familySize = useFamilySize();
  const { items, add } = useShopping();
  const { tasks, toggle } = useTasks();
  const { transactions } = useMoney();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [startDismissed, setStartDismissed] = useState(true);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(START_DISMISSED) === "1";
    } catch {
      dismissed = false;
    }
    const timer = window.setTimeout(() => setStartDismissed(dismissed), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const today = todayIso();
  const horizon = addDays(today, 7);
  const toBuy = items.filter((item) => !item.purchased);

  const reminders = tasks
    .filter((task) => task.status === "open" && task.dueDate && task.dueDate <= horizon)
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) || (a.time || "99").localeCompare(b.time || "99")
    )
    .slice(0, 4);
  const overdue = reminders.filter((task) => task.dueDate < today).length;

  const month = today.slice(0, 7);
  const monthItems = transactions.filter((t) => t.date.startsWith(month));
  const income = monthItems.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const expense = monthItems.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  const left = income - expense;
  const spentShare = income > 0 ? Math.min(1, expense / income) : expense > 0 ? 1 : 0;
  const hebrewDate = formatHebrewDate(new Date());

  const isOwner = membership?.role === "owner";
  const steps: StartStep[] = [
    {
      id: "shopping",
      done: items.length > 0,
      title: "להוסיף מוצר ראשון לרשימת הקניות",
      action: () => {
        const input = document.getElementById("home-add");
        input?.scrollIntoView({ block: "center", behavior: "smooth" });
        input?.focus();
      },
    },
    ...(isOwner
      ? [
          {
            id: "family",
            done: familySize !== null && familySize > 1,
            title: "לצרף בן משפחה — וכל מה שתוסיפו יופיע גם אצלו",
            action: () => undefined,
            href: "/permissions?invite=1",
          },
        ]
      : []),
    {
      id: "task",
      done: tasks.length > 0,
      title: "לרשום תור או משימה, ולקבל תזכורת",
      action: () => openQuickAdd("appointment"),
    },
  ];
  const showStart = !startDismissed && steps.some((step) => !step.done);

  const reminderSection = (
    <section className="h-section" data-tour="reminders">
      <div className="h-section-head">
        <h3>השבוע</h3>
        {overdue > 0 && <span className="h-badge">{overdue} באיחור</span>}
      </div>

      {reminders.length === 0 ? (
        <div className="h-empty-row">
          <p className="h-calm">אין תורים או משימות לשבוע הקרוב.</p>
          <button type="button" className="h-small-action" onClick={() => openQuickAdd("choose")}>
            + תור או משימה
          </button>
        </div>
      ) : (
        <ul className="h-reminders">
          {reminders.map((task) => {
            const late = task.dueDate < today;
            return (
              <li key={task.id} className="h-reminder">
                <CheckCircle
                  checked={false}
                  onToggle={() => toggle(task.id)}
                  label={`סימון ${task.title} כבוצע`}
                />
                <div className="h-reminder-main">
                  <span className="h-reminder-title">{task.title}</span>
                  <span className="h-reminder-when" data-late={late ? "true" : undefined}>
                    {late ? "באיחור · " : ""}
                    {formatFriendlyDate(task.dueDate)}
                    {task.place ? ` · ${task.place}` : ""}
                  </span>
                </div>
                {task.time && <span className="h-time">{task.time}</span>}
              </li>
            );
          })}
        </ul>
      )}

      <Link href="/tasks" className="h-more">
        כל המשימות והתורים
      </Link>
    </section>
  );

  return (
    <div className="h-home">
      <header className="h-greeting">
        <p className="h-date">
          {formatLongToday()}
          {hebrewDate ? <span> · {hebrewDate}</span> : null}
        </p>
        <h2>
          {greeting()}
          {name ? `, ${name}` : ""}
        </h2>
      </header>

      {showStart && (
        <GettingStarted
          steps={steps}
          onDismiss={() => {
            try {
              window.localStorage.setItem(START_DISMISSED, "1");
            } catch {
              // ignore
            }
            setStartDismissed(true);
          }}
        />
      )}

      {reminders.length > 0 && reminderSection}

      <section className="h-section h-shop" data-tour="home-shopping">
        <div className="h-section-head">
          <h3>🛒 קניות</h3>
          {toBuy.length > 0 && <span className="h-count">{toBuy.length}</span>}
        </div>
        <div className="h-shop-add">
          <AddBar
            id="home-add"
            placeholder={toBuy.length === 0 ? "מה חסר בבית?" : "עוד משהו לרשימה?"}
            label="הוספה לרשימת הקניות"
            onAdd={(title) => add(title)}
          />
        </div>
        {toBuy.length > 0 ? (
          <p className="h-shop-items">
            {toBuy
              .slice(0, 5)
              .map((item) => item.title)
              .join(" · ")}
            {toBuy.length > 5 ? ` ועוד ${toBuy.length - 5}` : ""}
          </p>
        ) : (
          <p className="h-calm">אפשר כמה מוצרים יחד, עם פסיק. הרשימה משותפת — מה שתוסיפו יופיע מיד אצל כל המשפחה.</p>
        )}
        <Link href="/shopping" className="h-more">
          לרשימה המלאה
        </Link>
      </section>

      {monthItems.length === 0 ? (
        <section className="h-section">
          <div className="h-section-head">
            <h3>כספים · {MONTH_NAME.format(new Date())}</h3>
          </div>
          <div className="h-empty-row">
            <p className="h-calm">עוד אין תנועות החודש.</p>
            <div className="h-money-actions">
              <button type="button" className="h-small-action" onClick={() => openQuickAdd("expense")}>
                − הוצאה
              </button>
              <button type="button" className="h-small-action" onClick={() => openQuickAdd("income")}>
                + הכנסה
              </button>
            </div>
          </div>
          <Link href="/finance" className="h-more">
            לכספים, לסריקת קבלה ולייבוא תדפיס
          </Link>
        </section>
      ) : (
        <Link href="/finance" className="h-money" aria-label="לפרטי הכספים" data-tour="money">
          <div className="h-money-top">
            <span>{MONTH_NAME.format(new Date())}</span>
            <span aria-hidden="true">‹</span>
          </div>
          <p className="h-money-label">{left >= 0 ? "נשאר החודש" : "חריגה החודש"}</p>
          <p className="h-money-amount" data-negative={left < 0 ? "true" : undefined}>
            {formatMoney(Math.abs(left))}
          </p>
          <div
            className="h-meter"
            role="img"
            aria-label={`יצא ${Math.round(spentShare * 100)} אחוז מההכנסה`}
          >
            <div className="h-meter-fill" style={{ width: `${spentShare * 100}%` }} />
          </div>
          <div className="h-money-split">
            <span>
              נכנס <strong>{formatMoney(income)}</strong>
            </span>
            <span>
              יצא <strong>{formatMoney(expense)}</strong>
            </span>
          </div>
        </Link>
      )}

      {reminders.length === 0 && reminderSection}

      <FeedbackInvite onOpen={() => setFeedbackOpen(true)} />
      <FeedbackSheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </div>
  );
}
