"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { useMoney, useMyName, useShopping } from "@/components/simple/data";
import { useTaskToggle } from "@/components/simple/taskPayment";
import { drawerParts } from "@/components/simple/drawerParts";
import { openQuickAdd, useFamilySize } from "@/components/simple/family";
import { formatLongToday, formatMoney, greeting, todayIso } from "@/components/simple/format";
import { FeedbackInvite, FeedbackSheet } from "@/components/simple/Feedback";
import HomeRack from "@/components/simple/HomeRack";
import ScanReceipt from "@/components/simple/ScanReceipt";
import { AddBar } from "@/components/simple/ShoppingScreen";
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
 * Home: one piece of furniture from every room. The rack by the door says what is waiting,
 * then one shelf of the kitchen cupboard (add straight from here), then the month's drawer.
 */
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

  // Ticking a payment asks "how much was paid?" under the rack: bring the question above the tab bar.
  const paidRef = useRef<HTMLDivElement>(null);
  function tick(id: string) {
    toggle(id);
    window.setTimeout(() => {
      if (!paidRef.current?.childElementCount) return;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      paidRef.current.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    }, 60);
  }

  const today = todayIso();
  const toBuy = items.filter((item) => !item.purchased);

  const month = today.slice(0, 7);
  const monthItems = transactions.filter((t) => t.date.startsWith(month));
  const { income, expense, left, over, cells } = drawerParts(monthItems);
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

  return (
    <div className="h-home">
      <header className="h-greeting">
        <p className="h-date">
          {formatLongToday()}
          {hebrewDate ? ` · ${hebrewDate}` : ""}
        </p>
        <h2>
          {greeting()}
          {name ? `, ${name}` : ""}
        </h2>
        {membership && (
          <button type="button" className="h-trust" onClick={openPrivacy}>
            <Icon name="lock" size={16} /> {privacyLine(e2ee, membership.familyId === PEEK_SCOPE)}
            <span aria-hidden="true">‹</span>
          </button>
        )}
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

      <div className="h-cols">
        <div>
          <HomeRack tasks={tasks} today={today} onToggle={tick} />
          <div ref={paidRef} className="h-paid">
            {followUp}
          </div>
        </div>

        <div className="h-side">
          <section className="h-shop" data-tour="home-shopping">
            <div className="h-head">
              <h3>
                קניות {toBuy.length > 0 && <small>{toBuy.length === 1 ? "חסר אחד" : `${toBuy.length} חסרים`}</small>}
              </h3>
              <Link href="/shopping">
                לרשימה המלאה <span aria-hidden="true">‹</span>
              </Link>
            </div>
            <AddBar
              id="home-add"
              placeholder={toBuy.length === 0 ? "מה חסר בבית?" : "עוד משהו לרשימה?"}
              label="הוספה לרשימת הקניות"
              hint="אפשר כמה מוצרים יחד, עם פסיק"
              onAdd={(title) => add(title)}
            />
            {toBuy.length > 0 && (
              <ul className="h-shelf" aria-label="חסרים בבית">
                {toBuy.slice(0, 3).map((item) => (
                  <li key={item.id}>{item.title}</li>
                ))}
                {toBuy.length > 3 && (
                  <li>
                    <Link href="/shopping">ועוד {toBuy.length - 3}</Link>
                  </li>
                )}
              </ul>
            )}
          </section>

          <section className="h-money" data-tour="money" aria-labelledby="h-money-title">
            <div className="h-head">
              <h3 id="h-money-title">
                כספים <small>{MONTH_NAME.format(new Date())}</small>
              </h3>
              <Link href="/finance">
                לכל הכספים <span aria-hidden="true">‹</span>
              </Link>
            </div>
            {monthItems.length === 0 ? (
              <p className="h-money-empty">עוד אין תנועות החודש</p>
            ) : (
              <div className="h-money-row">
                <div>
                  <p>{income === 0 ? "יצא החודש" : over > 0 ? "חריגה החודש" : "נשאר החודש"}</p>
                  <p className="h-money-amount" data-over={over > 0 ? "true" : undefined}>
                    {formatMoney(income === 0 ? expense : over || left).replace(/[^\d,]/g, "")} <small>₪</small>
                  </p>
                </div>
                {income > 0 && (
                  <p className="h-money-split">
                    <span>
                      נכנס <strong>{formatMoney(income)}</strong>
                    </span>
                    <span>
                      יצא <strong>{formatMoney(expense)}</strong>
                    </span>
                  </p>
                )}
              </div>
            )}
            <div className="h-drawer">
              {/* The finance screen's drawer, seen from the door. Without income there is no width to show. */}
              {income > 0 && (
                <div className="h-tray" role="img" aria-label={`יצא ${Math.round(Math.min(1, expense / income) * 100)} אחוז מההכנסה`}>
                  {cells.map((cell) => (
                    <div key={cell.category} className="m-cell" style={{ width: `${(cell.amount / income) * 100}%` }} />
                  ))}
                  {left > 0 && <div className="m-cell" data-lit style={{ width: `${(left / income) * 100}%` }} />}
                </div>
              )}
              <div className="m-front">
                <ScanReceipt className="m-action m-scan" />
                <button type="button" className="m-action m-scan" onClick={() => openQuickAdd("expense")}>
                  − הוצאה
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      <FeedbackInvite onOpen={() => setFeedbackOpen(true)} />
      <FeedbackSheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </div>
  );
}
