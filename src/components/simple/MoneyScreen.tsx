"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { FinanceTransaction } from "@/data/finance";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  categoryLabel,
  useMoney,
  useReceipts,
  type ScannedReceipt,
} from "@/components/simple/data";
import { formatFriendlyDate, formatMoney, formatMoneyExact, formatMonth, todayIso } from "@/components/simple/format";
import { MoneyForm } from "@/components/simple/QuickAdd";
import BudgetCard, { BudgetMini } from "@/components/simple/BudgetCard";
import SetAsideCard from "@/components/simple/SetAsideCard";
import FixedCard from "@/components/simple/FixedCard";
import ReportButton from "@/components/simple/ReportButton";
import FileDrop from "@/components/simple/FileDrop";
import MonthSummary from "@/components/simple/MonthSummary";
import ImportStatement from "@/components/simple/ImportStatement";
import ScanReceipt from "@/components/simple/ScanReceipt";
import { ExpenseEditor } from "@/components/simple/ExpenseEdit";
import ReceiptActions from "@/components/simple/ReceiptActions";
import { Chips, Empty, Sheet } from "@/components/simple/ui";
import { Icon, type IconName } from "@/components/simple/icons";
import { requestPlan, type PlanTarget } from "@/components/simple/planEvents";
import { useModuleAccess } from "@/components/simple/wealth";
import { receiptPhotoUrl } from "@/components/simple/receiptPhotos";
import { useTrips } from "@/components/simple/trips";
import { REFUND_CATEGORY, moneyTotals } from "@/components/simple/moneyMath";
import { installmentLabel } from "@/components/simple/installments";
import { formatForeign, formatRate } from "@/components/simple/currency";

/** A receipt shows its own currency (a receipt from abroad). */
function receiptMoney(amount: number, currency?: string) {
  return currency ? formatForeign(amount, currency) : formatMoneyExact(amount);
}

function monthKey(year: number, month: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

/** A small shortcut to the trip that is on now. */
function ActiveTripLink() {
  const { trips } = useTrips();
  const today = todayIso();
  const active = trips.find(
    (trip) => !trip.ended && (!trip.startDate || trip.startDate <= today) && (!trip.endDate || trip.endDate >= today)
  );
  if (!active) return null;
  return (
    <Link href={`/trips?id=${active.id}`} className="s-card s-link-row s-active-trip">
      <span>
        <Icon name="plane" /> {active.name} · הטיול הפעיל
      </span>
      <span aria-hidden="true">‹</span>
    </Link>
  );
}

const RECENT = 5;

/** Scroll to a section and move keyboard focus to its heading, so the next Tab continues from there. */
function jumpTo(event: React.MouseEvent, headingId: string) {
  const heading = document.getElementById(headingId);
  if (!heading) return;
  event.preventDefault();
  heading.scrollIntoView({ block: "start" });
  heading.focus({ preventScroll: true });
  window.history.replaceState(window.history.state, "", `#${(heading.closest("section")?.id ?? "")}`);
}

/** The four places people look for first, always visible. */
function Entries({ transactions, receipts }: { transactions: number; receipts: number }) {
  const balances = useModuleAccess("wealth", "none");
  const tile = (icon: IconName, label: string, count?: number) => (
    <>
      <Icon name={icon} size={22} />
      <span className="s-entry-label">{label}</span>
      {count !== undefined && <span className="s-entry-count">{count}</span>}
    </>
  );
  return (
    <nav className="s-entries" aria-label="כניסות מהירות" data-tour="entries">
      <a href="#transactions" className="s-entry s-entry-transactions" onClick={(event) => jumpTo(event, "transactions-title")}>{tile("card", "תנועות", transactions)}</a>
      <a href="#receipts" className="s-entry s-entry-receipts" onClick={(event) => jumpTo(event, "receipts-title")}>{tile("receipt", "קבלות", receipts)}</a>
      <Link href="/trips" className="s-entry s-trips-link">{tile("plane", "טיולים")}</Link>
      {balances !== null && balances !== "none" && (
        <Link href="/wealth" className="s-entry s-entry-balances" data-tour="wealth">{tile("scale", "יתרות וחובות")}</Link>
      )}
    </nav>
  );
}

/** Planning tools by the names people search for; each opens its own form. */
const PLANNING: Array<{ id: PlanTarget; label: string; icon: IconName }> = [
  { id: "budget", label: "תקציב חודשי", icon: "target" },
  { id: "fixed", label: "תשלומים קבועים", icon: "calendar" },
  { id: "event", label: "תקציב לאירוע", icon: "star" },
  { id: "setaside", label: "מעשרות והפרשות", icon: "coins" },
];

export default function MoneyScreen() {
  const { transactions, remove, update, add } = useMoney();
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [planningOpen, setPlanningOpen] = useState(false);
  const [allEntries, setAllEntries] = useState(false);
  // A planning shortcut pressed while the cards are folded away: unfold, then ask once they are there.
  const [pendingPlan, setPendingPlan] = useState<PlanTarget | null>(null);
  useEffect(() => {
    if (planningOpen && pendingPlan) {
      requestPlan(pendingPlan);
      const timer = window.setTimeout(() => setPendingPlan(null), 0);
      return () => window.clearTimeout(timer);
    }
  }, [planningOpen, pendingPlan]);
  function plan(target: PlanTarget) {
    if (planningOpen) requestPlan(target);
    else {
      setPendingPlan(target);
      setPlanningOpen(true);
    }
  }
  // Arriving at /finance#transactions (or #receipts): the sections appear only after the
  // family's data loads, so the browser's own jump finds nothing. Go there once they render,
  // and again while the page above them is still filling in — until the person scrolls.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    const go = () => {
      if (!stopped) document.getElementById(id)?.scrollIntoView({ block: "start" });
    };
    const timers = [0, 150, 400, 900].map((ms) => window.setTimeout(go, ms));
    const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    events.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      events.forEach((name) => window.removeEventListener(name, stop));
    };
  }, []);
  const [adding, setAdding] = useState<"income" | "expense" | null>(null);
  const [selected, setSelected] = useState<FinanceTransaction | null>(null);
  const receipts = useReceipts();
  // The receipt behind an expense, through the link the scan saved.
  const receiptOf = useMemo(() => {
    const map = new Map<string, ScannedReceipt>();
    for (const receipt of receipts) if (receipt.expenseId) map.set(receipt.expenseId, receipt);
    return map;
  }, [receipts]);
  const { trips } = useTrips();
  const [receiptQuery, setReceiptQuery] = useState("");
  const [openReceipt, setOpenReceipt] = useState<ScannedReceipt | null>(null);
  const [photo, setPhoto] = useState<{ url: string } | { error: string } | "loading" | null>(null);

  function showReceipt(receipt: ScannedReceipt | null) {
    setPhoto(null);
    setOpenReceipt(receipt);
  }

  // After a scan, "לראות את הקבלה" opens the receipt in its month: by event
  // when already here, or by ?receipt=<id> when arriving from another screen.
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("receipt");
    const timer = fromUrl ? window.setTimeout(() => setWanted(fromUrl), 0) : undefined;
    const onOpen = (event: Event) => setWanted(String((event as CustomEvent).detail));
    window.addEventListener("nestly-open-receipt", onOpen);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("nestly-open-receipt", onOpen);
    };
  }, []);
  useEffect(() => {
    const target = wanted ? receipts.find((receipt) => receipt.id === wanted) : undefined;
    if (!target) return;
    const timer = window.setTimeout(() => {
      const [year, month] = target.date.split("-").map(Number);
      if (year && month) setCursor({ year, month: month - 1 });
      setPhoto(null);
      setOpenReceipt(target);
      setWanted(null);
      if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [wanted, receipts]);

  async function showPhoto(path: string) {
    setPhoto("loading");
    try {
      setPhoto({ url: await receiptPhotoUrl(path) });
    } catch {
      setPhoto({ error: "לא הצלחנו לפתוח את הצילום. בדקו את החיבור ונסו שוב." });
    }
  }

  const key = monthKey(cursor.year, cursor.month);
  const isCurrentMonth = cursor.year === now.getFullYear() && cursor.month === now.getMonth();

  const monthItems = useMemo(
    () =>
      transactions
        .filter((item) => item.date.startsWith(key))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [key, transactions]
  );

  const { income, expense } = useMemo(() => moneyTotals(monthItems), [monthItems]);
  const left = income - expense;

  const shownItems = useMemo(() => (allEntries ? monthItems : monthItems.slice(0, RECENT)), [allEntries, monthItems]);
  const byDay = useMemo(() => {
    const groups = new Map<string, FinanceTransaction[]>();
    shownItems.forEach((item) => {
      const list = groups.get(item.date) ?? [];
      list.push(item);
      groups.set(item.date, list);
    });
    return Array.from(groups.entries());
  }, [shownItems]);

  function shiftMonth(delta: number) {
    setAllEntries(false);
    setCursor((current) => {
      const date = new Date(current.year, current.month + delta, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });
  }

  return (
    <div className="s-stack">
      <div className="s-month" data-tour="month">
        <button type="button" className="s-icon-button" onClick={() => shiftMonth(-1)} aria-label="החודש הקודם">
          ›
        </button>
        <span className="s-month-label">{formatMonth(cursor.year, cursor.month)}</span>
        <button
          type="button"
          className="s-icon-button"
          onClick={() => shiftMonth(1)}
          disabled={isCurrentMonth}
          aria-label="החודש הבא"
        >
          ‹
        </button>
      </div>

      <section className="s-hero-money">
        <p className="s-hero-label">{income === 0 ? "יצא החודש" : left >= 0 ? "נשאר החודש" : "חריגה החודש"}</p>
        <p className="s-hero-amount" data-negative={income > 0 && left < 0 ? "true" : undefined}>
          {formatMoney(income === 0 ? expense : Math.abs(left))}
        </p>
        <div className="s-hero-split">
          <div>
            <span className="s-dot s-dot-in" aria-hidden="true" />
            נכנס <strong>{formatMoney(income)}</strong>
          </div>
          <div>
            <span className="s-dot s-dot-out" aria-hidden="true" />
            יצא <strong>{formatMoney(expense)}</strong>
          </div>
        </div>
        <BudgetMini month={key} />
      </section>

      {/* The month first: what went out, where, and the last entries. Planning tools sit in one entry below. */}
      <div className="s-row-2" data-tour="money-buttons">
        <button type="button" className="s-big-action s-big-out" onClick={() => setAdding("expense")}>
          <span aria-hidden="true">−</span> הוספת הוצאה
        </button>
        <ScanReceipt className="s-big-action" dataTour="scan" acceptDrops />
      </div>
      <div className="s-row-2 s-secondary-actions">
        <button type="button" className="s-big-action s-big-in" onClick={() => setAdding("income")}>
          <span aria-hidden="true">+</span> הוספת הכנסה
        </button>
        <ScanReceipt
          className="s-link-row"
          source="files"
          label={<span>מהגלריה או מקובץ</span>}
        />
      </div>
      <p className="s-drop-hint">אפשר גם לגרור לכאן קבלות, תדפיסים וקובצי Excel מהמחשב.</p>
      <FileDrop />

      <Entries transactions={monthItems.length} receipts={receipts.length} />
      <ActiveTripLink />

      <section className="s-planning-strip" aria-labelledby="planning-strip-title">
        <h2 id="planning-strip-title" className="s-strip-title">תכנון</h2>
        <div className="s-chips">
          {PLANNING.map((item) => (
            <button key={item.id} type="button" className="s-chip s-plan-chip" onClick={() => plan(item.id)}>
              <Icon name={item.icon} size={16} /> {item.label}
            </button>
          ))}
        </div>
      </section>

      <MonthSummary items={monthItems} hidden={selected !== null} onOpenTransaction={setSelected} />

      <section className="s-card" id="transactions" aria-labelledby="transactions-title">
        <header className="s-card-header">
          <h2 id="transactions-title" tabIndex={-1}>{allEntries ? "כל התנועות" : "תנועות אחרונות"}</h2>
          <span className="s-count">{monthItems.length}</span>
        </header>
        {byDay.length === 0 ? (
          <Empty icon="📒" title="עוד אין כאן כלום" text="לחצו על ״הוצאה״ או ״הכנסה״ כדי לרשום את הראשונה." />
        ) : (
          byDay.map(([date, list]) => (
            <div key={date}>
              <p className="s-day">{formatFriendlyDate(date)}</p>
              <ul className="s-list">
                {list.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="s-row s-row-button" onClick={() => setSelected(item)}>
                      <span className="s-row-main">
                        <span className="s-row-title">
                          {item.title}
                          {receiptOf.has(item.id) && (
                            <span className="s-has-receipt" role="img" aria-label="יש קבלה">
                              <Icon name="receipt" size={14} />
                            </span>
                          )}
                        </span>
                        {item.outsideMonth && <span className="s-row-sub">בטיול · לא נספר בחודש</span>}
                        {!item.outsideMonth && (item.title !== item.category || item.installment || item.foreign) && (
                          <span className="s-row-sub">
                            {item.title !== item.category ? categoryLabel(item.category) : ""}
                            {item.title !== item.category && item.installment ? " · " : ""}
                            {installmentLabel(item)}
                            {item.foreign ? `${item.title !== item.category || item.installment ? " · " : ""}${formatForeign(item.foreign.amount, item.foreign.currency)}` : ""}
                          </span>
                        )}
                      </span>
                      <span className="s-money-amount" data-type={item.type}>
                        {item.type === "income" ? "+" : "−"}
                        {formatMoneyExact(item.amount)}
                      </span>
                      <span className="s-chev" aria-hidden="true">‹</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
        {monthItems.length > RECENT && (
          <button type="button" className="s-text-button s-center" aria-expanded={allEntries} aria-controls="transactions" onClick={() => setAllEntries((open) => !open)}>
            {allEntries ? "הצגת התנועות האחרונות בלבד" : `לכל התנועות · ${monthItems.length} ‹`}
          </button>
        )}
        <div className="s-tools-row">
          <ImportStatement className="s-text-button" />
          <ReportButton month={key} className="s-text-button s-report-link" />
        </div>
      </section>

      <section className="s-card" data-tour="receipts" id="receipts" aria-labelledby="receipts-title">
        <header className="s-card-header">
          <h2 id="receipts-title" tabIndex={-1}>
            <Icon name="receipt" /> הקבלות שלנו
          </h2>
          <span className="s-count">{receipts.length}</span>
        </header>
        {receipts.length === 0 ? (
          <Empty
            icon="🧾"
            title="עוד לא נסרקו קבלות"
            text="כל קבלה שתצלמו תישמר כאן לפי חודש, עם כל המוצרים והמחירים."
          />
        ) : (
          <>
            <div className="s-pad-x">
              <input
                id="receipts-search"
                className="s-input"
                value={receiptQuery}
                onChange={(event) => setReceiptQuery(event.target.value)}
                placeholder="חיפוש לפי חנות או מוצר, בכל החודשים"
              />
            </div>
            {(() => {
              const query = receiptQuery.trim();
              const shown = (
                query
                  ? receipts.filter(
                      (receipt) =>
                        receipt.merchant.includes(query) || receipt.items.some((item) => item.name.includes(query))
                    )
                  : receipts.filter((receipt) => receipt.date.startsWith(key))
              ).sort((a, b) => b.date.localeCompare(a.date));

              if (shown.length === 0) {
                // A receipt is filed by the date printed on it, so it can sit in another month.
                const latest = query ? undefined : [...receipts].sort((a, b) => b.date.localeCompare(a.date))[0];
                const [latestYear, latestMonth] = latest ? latest.date.split("-").map(Number) : [];
                return (
                  <div className="s-calm">
                    <p>{query ? "לא נמצאה קבלה כזו." : "לא נסרקו קבלות בחודש הזה."}</p>
                    {latest && latestYear && latestMonth ? (
                      <button
                        type="button"
                        className="s-text-button"
                        onClick={() => setCursor({ year: latestYear, month: latestMonth - 1 })}
                      >
                        לקבלה האחרונה ({formatMonth(latestYear, latestMonth - 1)}) ‹
                      </button>
                    ) : null}
                  </div>
                );
              }

              return (
                <ul className="s-list">
                  {shown.map((receipt) => (
                    <li key={receipt.id}>
                      <button type="button" className="s-row s-row-button" onClick={() => showReceipt(receipt)}>
                        <span className="s-row-main">
                          <span className="s-row-title">{receipt.merchant || "קבלה"}</span>
                          <span className="s-row-sub">
                            {formatFriendlyDate(receipt.date)} · {receipt.items.length} מוצרים
                            {receipt.photos?.length ? " · יש צילום" : ""}
                          </span>
                        </span>
                        <span className="s-money-amount">{receiptMoney(receipt.total, receipt.currency)}</span>
                        <span className="s-chev" aria-hidden="true">‹</span>
                      </button>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </>
        )}
      </section>

      <section className="s-card s-planning" data-tour="planning">
        <button
          type="button"
          className="s-planning-toggle"
          aria-expanded={planningOpen}
          aria-controls="planning-panel"
          onClick={() => setPlanningOpen((open) => !open)}
        >
          <span>
            <strong>תכנון וניהול · פירוט</strong>
            <span className="s-row-sub">תקציב חודשי, תשלומים קבועים, מעשרות, הפרשות ותקציבי אירועים</span>
          </span>
          <span className="s-chev" aria-hidden="true" data-open={planningOpen ? "true" : undefined}>‹</span>
        </button>
        {planningOpen && (
          <div id="planning-panel" className="s-planning-panel s-stack">
            <FixedCard />
            <BudgetCard month={key} isCurrentMonth={isCurrentMonth} />
            <SetAsideCard />
          </div>
        )}
      </section>

      <Sheet
        open={openReceipt !== null}
        title={openReceipt ? `${openReceipt.merchant || "קבלה"} · ${formatFriendlyDate(openReceipt.date)}` : ""}
        onClose={() => showReceipt(null)}
      >
        {openReceipt && (
          <div className="s-form">
            <p className="s-detail">
              סה״כ <strong>{receiptMoney(openReceipt.total, openReceipt.currency)}</strong>
            </p>
            {(() => {
              const expense = openReceipt.expenseId
                ? transactions.find((item) => item.id === openReceipt.expenseId)
                : undefined;
              return expense ? (
                <p className="s-hint">
                  רשומה בכספים כהוצאה אחת: {expense.title} · {formatMoneyExact(expense.amount)}
                </p>
              ) : null;
            })()}
            {openReceipt.photos?.length ? (
              photo && typeof photo === "object" && "url" in photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo.url} alt="צילום הקבלה המקורי" className="s-receipt-photo" />
              ) : (
                <>
                  <button
                    type="button"
                    className="s-big-action s-wide"
                    disabled={photo === "loading"}
                    onClick={() => void showPhoto(openReceipt.photos![0])}
                  >
                    <Icon name="camera" /> {photo === "loading" ? "פותחים…" : "צילום הקבלה המקורי"}
                  </button>
                  {photo && typeof photo === "object" && "error" in photo && (
                    <p className="s-detail" role="alert">{photo.error}</p>
                  )}
                </>
              )
            ) : (
              <p className="s-hint">לקבלה הזו לא נשמר צילום (נסרקה לפני שהצילומים נשמרו).</p>
            )}
            <ul className="s-list s-scan-items">
              {openReceipt.items.map((item, index) => (
                <li key={`${item.name}-${index}`} className="s-row">
                  <span className="s-row-main">
                    <span className="s-row-title">{item.name}</span>
                    {item.quantity > 1 && <span className="s-row-sub">×{item.quantity}</span>}
                  </span>
                  {item.price ? <span className="s-money-amount">{receiptMoney(item.price, openReceipt.currency)}</span> : null}
                </li>
              ))}
            </ul>
            <ReceiptActions
              key={openReceipt.id}
              receipt={openReceipt}
              expense={openReceipt.expenseId ? transactions.find((item) => item.id === openReceipt.expenseId) : undefined}
              onExpenseChange={update}
              onChanged={setOpenReceipt}
              onRemoved={() => showReceipt(null)}
            />
          </div>
        )}
      </Sheet>

      <Sheet
        open={adding !== null}
        title={adding === "income" ? "הכנסה חדשה" : "הוצאה חדשה"}
        onClose={() => setAdding(null)}
      >
        {adding && <MoneyForm type={adding} onDone={() => setAdding(null)} />}
      </Sheet>

      <Sheet open={selected !== null} title={selected?.title ?? ""} onClose={() => setSelected(null)}>
        {selected && (
          <div className="s-form">
            <p className="s-detail">
              {selected.type === "income" ? "הכנסה" : "הוצאה"} של <strong>{formatMoneyExact(selected.amount)}</strong>
              {selected.foreign && (
                <>
                  {" "}
                  · שולם {formatForeign(selected.foreign.amount, selected.foreign.currency)} לפי שער {formatRate(selected.foreign.rate)}
                </>
              )}
              <br />
              {formatFriendlyDate(selected.date)}
              {selected.source === "statement"
                ? " · מתדפיס"
                : selected.source === "receipt_scan"
                  ? " · מקבלה"
                  : ""}
              {selected.installment && (
                <>
                  <br />
                  {installmentLabel(selected)} · הקנייה כולה {formatMoneyExact(selected.installment.total)}
                </>
              )}
              {selected.notes && (
                <>
                  <br />
                  {selected.notes}
                </>
              )}
            </p>
            <ExpenseEditor
              key={selected.id}
              item={selected}
              onSave={(patch) => {
                update(selected.id, patch);
                setSelected({ ...selected, ...patch });
              }}
            />
            {(() => {
              const receipt = receiptOf.get(selected.id);
              return receipt ? (
                <button
                  type="button"
                  className="s-big-action s-wide"
                  onClick={() => {
                    setSelected(null);
                    showReceipt(receipt);
                  }}
                >
                  <Icon name="receipt" /> פתיחת הקבלה
                  {receipt.photos?.length
                    ? " · עם הצילום"
                    : receipt.items.length === 1
                      ? " · מוצר אחד"
                      : ` · ${receipt.items.length} מוצרים`}
                </button>
              ) : null;
            })()}
            {selected.type === "expense" && (
              <RefundOnExpense
                key={selected.id}
                expense={selected}
                onSave={(amount) => {
                  add({
                    type: "income",
                    amount,
                    title: `החזר · ${selected.title}`,
                    category: REFUND_CATEGORY,
                    refundOf: selected.category,
                    date: todayIso(),
                  });
                  setSelected(null);
                }}
              />
            )}
            {(() => {
              const trip = selected.tripId ? trips.find((item) => item.id === selected.tripId) : undefined;
              return trip ? (
                <Link href={`/trips?id=${trip.id}`} className="s-text-button">
                  <Icon name="plane" /> בטיול ״{trip.name}״{selected.tripCategory ? ` · ${selected.tripCategory}` : ""}
                  {selected.outsideMonth ? " · לא נספר בתקציב החודשי" : ""} ‹
                </Link>
              ) : null;
            })()}
            <p className="s-label" id="tx-category-label">קטגוריה</p>
            <div aria-labelledby="tx-category-label">
              <Chips
                options={(selected.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((item) => ({
                  id: item as string,
                  label: categoryLabel(item),
                }))}
                value={selected.category}
                onChange={(category) => {
                  const patch = { category, refundOf: undefined };
                  update(selected.id, patch);
                  setSelected({ ...selected, ...patch });
                }}
              />
            </div>
            {selected.type === "income" && selected.category === REFUND_CATEGORY && (
              <>
                <p className="s-label" id="tx-refund-label">החזר על איזו הוצאה?</p>
                <div aria-labelledby="tx-refund-label">
                  <Chips
                    options={[
                      { id: "", label: "לא על הוצאה" },
                      ...EXPENSE_CATEGORIES.map((item) => ({ id: item as string, label: categoryLabel(item) })),
                    ]}
                    value={selected.refundOf ?? ""}
                    onChange={(refundOf) => {
                      const patch = { refundOf: refundOf || undefined };
                      update(selected.id, patch);
                      setSelected({ ...selected, ...patch });
                    }}
                  />
                </div>
                <p className="s-hint">
                  {selected.refundOf
                    ? `לא נספר כהכנסה — מוריד מההוצאות על ${categoryLabel(selected.refundOf)}.`
                    : "בלי הוצאה (למשל החזר מס) — נספר כהכנסה."}
                </p>
              </>
            )}
            <p className="s-hint">שינוי הקטגוריה נשמר מיד, אצל כל המשפחה.</p>
            <button type="button" className="s-secondary-button" onClick={() => setSelected(null)}>
              סיום
            </button>
            <button
              type="button"
              className="s-danger"
              onClick={() => {
                remove(selected.id);
                setSelected(null);
              }}
            >
              {selected.installment && !selected.installment.group.startsWith("statement:")
                ? `מחיקת הקנייה (כל ${selected.installment.count} התשלומים)`
                : "מחיקה"}
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

/** "Got money back on this?" — a refund recorded right from the expense, lowering its category. */
function RefundOnExpense({ expense, onSave }: { expense: FinanceTransaction; onSave: (amount: number) => void }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(expense.amount));
  const value = Number(amount.replace(/[^\d.]/g, ""));
  if (!open) {
    return (
      <button type="button" className="s-text-button" onClick={() => setOpen(true)}>
        קיבלתם החזר על ההוצאה הזו?
      </button>
    );
  }
  return (
    <div className="s-refund-inline" role="group" aria-label="החזר על ההוצאה">
      <label className="s-field">
        <span className="s-label">כמה הוחזר?</span>
        <input className="s-input" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus />
      </label>
      <p className="s-hint">יירשם היום, ויוריד מההוצאות על {categoryLabel(expense.category)}. לא ייספר כהכנסה.</p>
      <button type="button" className="s-primary" disabled={!(value > 0)} onClick={() => onSave(value)}>
        שמירת ההחזר
      </button>
    </div>
  );
}
