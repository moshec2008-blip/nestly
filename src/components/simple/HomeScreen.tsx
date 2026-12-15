"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { useMoney, useMyName, useShopping } from "@/components/simple/data";
import { useTaskToggle } from "@/components/simple/taskPayment";
import { moneyTotals } from "@/components/simple/moneyMath";
import { openQuickAdd, useFamilySize } from "@/components/simple/family";
import {
  addDays,
  formatLongToday,
  formatMoney,
  greeting,
  todayIso,
} from "@/components/simple/format";
import { FeedbackInvite, FeedbackSheet } from "@/components/simple/Feedback";
import ScanReceipt from "@/components/simple/ScanReceipt";
import { AddBar } from "@/components/simple/ShoppingScreen";
import { CheckCircle } from "@/components/simple/ui";
import { formatHebrewDate } from "@/utils/hebrewDate";
import { Icon, type IconName } from "@/components/simple/icons";
import { useE2EE } from "@/components/simple/EncryptionSheet";
import { openPrivacy, privacyLine } from "@/components/simple/privacy";
import { PEEK_SCOPE } from "@/lib/peekMode";

const MONTH_NAME = new Intl.DateTimeFormat("he-IL", { month: "long" });
const START_DISMISSED = "nestly-start-dismissed";

type StartStep = { id: string; done: boolean; icon: IconName; title: string; button: string; action?: () => void; href?: string };

/**
 * First days: only what is still open, as short rows. Adding a first product
 * is not a step here — the shopping card below already does it in place.
 */
function GettingStarted({ steps, onDismiss }: { steps: StartStep[]; onDismiss: () => void }) {
  // One step at a time keeps the home screen short; the next appears when it is done.
  const open = steps.filter((step) => !step.done).slice(0, 1);
  if (open.length === 0) return null;

  return (
    <section className="h-start" aria-label="מתחילים יחד">
      <ul className="h-start-rows">
        {open.map((step) => (
          <li key={step.id} className="h-start-row">
            <span className="h-start-icon"><Icon name={step.icon} /></span>
            <span className="h-start-title">{step.title}</span>
            {step.href ? (
              <Link href={step.href} className="h-start-go">
                {step.button}
              </Link>
            ) : (
              <button type="button" className="h-start-go" onClick={step.action}>
                {step.button}
              </button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="h-start-hide" onClick={onDismiss} aria-label="הסתרת הצעדים הראשונים">
        <span aria-hidden="true">✕</span>
      </button>
    </section>
  );
}

/**
 * Home: one calm screen. What needs attention this week comes first, then the
 * shared shopping list (add straight from here), then the month's money.
 */
const WEEKDAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

/** A small calendar tile: which day on top, the time (or the date) below. */
function WhenTile({ date, time, today }: { date: string; time?: string; today: string }) {
  const tone = date < today ? "late" : date === today ? "today" : undefined;
  const [, month, day] = date.split("-");
  const shortDate = `${Number(day)}.${Number(month)}`;
  const top =
    tone === "late"
      ? "באיחור"
      : tone === "today"
        ? "היום"
        : date === addDays(today, 1)
          ? "מחר"
          : `יום ${WEEKDAYS[new Date(`${date}T12:00:00`).getDay()]}`;
  return (
    <span className="h-when" data-tone={tone}>
      <span className="h-when-top">{top}</span>
      <span className="h-when-main">{time && tone !== "late" ? time : shortDate}</span>
    </span>
  );
}

export default function HomeScreen() {
  const name = useMyName();
  const { membership } = useFamily();
  const e2ee = useE2EE();
  const familySize = useFamilySize();
  const { items, add } = useShopping();
  const { tasks, toggle, followUp } = useTaskToggle();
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
  const { income, expense } = moneyTotals(monthItems);
  const left = income - expense;
  const spentShare = income > 0 ? Math.min(1, expense / income) : expense > 0 ? 1 : 0;
  const hebrewDate = formatHebrewDate(new Date());

  const isOwner = membership?.role === "owner";
  const steps: StartStep[] = [
    ...(isOwner
      ? [
          {
            id: "family",
            done: familySize !== null && familySize > 1,
            icon: "users" as const,
            title: "לצרף בן משפחה, שיראה את מה שתוסיפו",
            button: "הזמנה",
            href: "/permissions?invite=1",
          },
        ]
      : []),
    {
      id: "task",
      done: tasks.length > 0,
      icon: "clock" as const,
      title: "תור או משימה ראשונים, עם תזכורת",
      button: "הוספה",
      action: () => openQuickAdd("appointment"),
    },
  ];
  const showStart = !startDismissed && membership?.familyId !== "peek" && steps.some((step) => !step.done);

  const reminderSection = (
    <section className="h-section" data-tour="reminders">
      <div className="h-section-head">
        <h3>השבוע</h3>
        {overdue > 0 && <span className="h-badge">{overdue} באיחור</span>}
      </div>
      {followUp}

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
            return (
              <li key={task.id} className="h-reminder">
                <WhenTile date={task.dueDate} time={task.time} today={today} />
                <div className="h-reminder-main">
                  <span className="h-reminder-title">{task.title}</span>
                  {/* The tile already says when (and if it is late); here only where. */}
                  {task.place && <span className="h-reminder-when">{task.place}</span>}
                </div>
                <CheckCircle
                  checked={false}
                  onToggle={() => toggle(task.id)}
                  label={`סימון ${task.title} כבוצע`}
                />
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

      {membership && (
        <button type="button" className="h-trust" onClick={openPrivacy}>
          <Icon name="lock" size={14} /> {privacyLine(e2ee, membership.familyId === PEEK_SCOPE)}
          <span aria-hidden="true"> ‹</span>
        </button>
      )}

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
          <h3>
            <Icon name="cart" /> קניות{toBuy.length > 0 && <span className="h-count">{toBuy.length}</span>}
          </h3>
          <Link href="/shopping" className="h-head-link">
            לרשימה המלאה <span aria-hidden="true">‹</span>
          </Link>
        </div>
        <div className="h-shop-add">
          <AddBar
            id="home-add"
            placeholder={toBuy.length === 0 ? "מה חסר בבית?" : "עוד משהו לרשימה?"}
            label="הוספה לרשימת הקניות"
            hint="אפשר כמה מוצרים יחד, עם פסיק"
            onAdd={(title) => add(title)}
          />
        </div>
        {toBuy.length > 0 && (
          <p className="h-shop-items">
            {toBuy
              .slice(0, 5)
              .map((item) => item.title)
              .join(" · ")}
            {toBuy.length > 5 ? ` ועוד ${toBuy.length - 5}` : ""}
          </p>
        )}
      </section>

      <section className="h-money" data-tour="money" aria-labelledby="h-money-title">
        <div className="h-money-top">
          <h3 id="h-money-title">כספים · {MONTH_NAME.format(new Date())}</h3>
          <Link href="/finance" className="h-money-link">
            לכל הכספים <span aria-hidden="true">‹</span>
          </Link>
        </div>
        {monthItems.length === 0 ? (
          <p className="h-money-empty">עוד אין תנועות החודש</p>
        ) : (
          <>
            <div className="h-money-row">
              <div>
                <p className="h-money-label">{income === 0 ? "יצא החודש" : left >= 0 ? "נשאר החודש" : "חריגה החודש"}</p>
                <p className="h-money-amount" data-negative={income > 0 && left < 0 ? "true" : undefined}>
                  {formatMoney(income === 0 ? expense : Math.abs(left))}
                </p>
              </div>
              {income > 0 && (
                <div className="h-money-split">
                  <span>
                    נכנס <strong>{formatMoney(income)}</strong>
                  </span>
                  <span>
                    יצא <strong>{formatMoney(expense)}</strong>
                  </span>
                </div>
              )}
            </div>
            {/* Without income there is nothing to measure against: just the amount spent. */}
            {income > 0 && (
              <div className="h-meter" role="img" aria-label={`יצא ${Math.round(spentShare * 100)} אחוז מההכנסה`}>
                <div className="h-meter-fill" style={{ width: `${spentShare * 100}%` }} />
              </div>
            )}
          </>
        )}
        <div className="h-money-actions">
          <ScanReceipt className="h-dark-action h-dark-primary" />
          <button type="button" className="h-dark-action" onClick={() => openQuickAdd("expense")}>
            − הוצאה
          </button>
        </div>
      </section>

      {reminders.length === 0 && reminderSection}

      <FeedbackInvite onOpen={() => setFeedbackOpen(true)} />
      <FeedbackSheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </div>
  );
}
