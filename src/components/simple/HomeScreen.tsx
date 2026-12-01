"use client";

import Link from "next/link";
import { useMoney, useMyName, useShopping, useTasks } from "@/components/simple/data";
import {
  addDays,
  formatFriendlyDate,
  formatLongToday,
  formatMoney,
  greeting,
  todayIso,
} from "@/components/simple/format";
import { FeedbackInvite, FeedbackSheet } from "@/components/simple/Feedback";
import { CheckCircle } from "@/components/simple/ui";
import { useState } from "react";
import { formatHebrewDate } from "@/utils/hebrewDate";

const MONTH_NAME = new Intl.DateTimeFormat("he-IL", { month: "long" });

/**
 * Home: one calm screen. A money summary, the next few reminders and a single
 * line for shopping. Nothing else competes for attention.
 */
export default function HomeScreen() {
  const name = useMyName();
  const { items } = useShopping();
  const { tasks, toggle } = useTasks();
  const { transactions } = useMoney();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const today = todayIso();
  const horizon = addDays(today, 7);
  const toBuy = items.filter((item) => !item.purchased).length;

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

      <Link href="/finance" className="h-money" aria-label="לפרטי הכספים" data-tour="money">
        <div className="h-money-top">
          <span>{MONTH_NAME.format(new Date())}</span>
          <span aria-hidden="true">‹</span>
        </div>
        {monthItems.length === 0 ? (
          <>
            <p className="h-money-amount h-money-empty">עוד אין תנועות החודש</p>
            <p className="h-money-hint">לחצו כאן כדי לרשום הכנסה או הוצאה ראשונה</p>
          </>
        ) : (
          <>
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
          </>
        )}
      </Link>

      <section className="h-section" data-tour="reminders">
        <div className="h-section-head">
          <h3>תזכורות קרובות</h3>
          {overdue > 0 && <span className="h-badge">{overdue} באיחור</span>}
        </div>

        {reminders.length === 0 ? (
          <p className="h-calm">אין תזכורות לשבוע הקרוב. אפשר לנשום.</p>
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

      <FeedbackInvite onOpen={() => setFeedbackOpen(true)} />
      <FeedbackSheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

      <Link href="/shopping" className="h-line">
        <span className="h-line-icon" aria-hidden="true">🛒</span>
        <span className="h-line-text">
          {toBuy === 0 ? "רשימת הקניות ריקה" : toBuy === 1 ? "מוצר אחד ברשימת הקניות" : `${toBuy} מוצרים ברשימת הקניות`}
        </span>
        <span className="h-line-chevron" aria-hidden="true">‹</span>
      </Link>
    </div>
  );
}
