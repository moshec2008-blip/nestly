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
import { formatFriendlyDate, formatMoneyExact, formatSigned, formatMonth, todayIso } from "@/components/simple/format";
import { MoneyForm } from "@/components/simple/QuickAdd";
import BudgetCard, { BudgetMini } from "@/components/simple/BudgetCard";
import SetAsideCard from "@/components/simple/SetAsideCard";
import FixedCard from "@/components/simple/FixedCard";
import ReportButton from "@/components/simple/ReportButton";
import FileDrop from "@/components/simple/FileDrop";
import MoneyDrawer from "@/components/simple/MoneyDrawer";
import MonthSummary from "@/components/simple/MonthSummary";
import ImportStatement from "@/components/simple/ImportStatement";
import ScanReceipt from "@/components/simple/ScanReceipt";
import { ExpenseEditor } from "@/components/simple/ExpenseEdit";
import ReceiptView, { ReceiptRow } from "@/components/simple/ReceiptView";
import LostPhotos from "@/components/simple/LostPhotos";
import { getSyncedFamilyId } from "@/lib/familySync/syncEngine";
import { Chips, Empty, Sheet } from "@/components/simple/ui";
import { Icon } from "@/components/simple/icons";
import { requestPlan, type PlanTarget } from "@/components/simple/planEvents";
import { useModuleAccess } from "@/components/simple/wealth";
import { generalReceipts, useTrips } from "@/components/simple/trips";
import { REFUND_CATEGORY } from "@/components/simple/moneyMath";
import { installmentLabel } from "@/components/simple/installments";
import { formatForeign, formatRate } from "@/components/simple/currency";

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
      <span className="s-chev" aria-hidden="true">‹</span>
    </Link>
  );
}

const RECENT = 5;
const RECEIPTS_STEP = 8;

/** Scroll to a section and move keyboard focus to its heading, so the next Tab continues from there. */
function jumpTo(event: React.MouseEvent, headingId: string) {
  const heading = document.getElementById(headingId);
  if (!heading) return;
  event.preventDefault();
  heading.scrollIntoView({ block: "start" });
  heading.focus({ preventScroll: true });
  window.history.replaceState(window.history.state, "", `#${(heading.closest("section")?.id ?? "")}`);
}

/** The places people look for, always visible: two on this screen, two of their own. */
function Entries({ receipts }: { receipts: number }) {
  const balances = useModuleAccess("wealth", "none");
  return (
    <nav className="s-entries" aria-label="קיצורים" data-tour="entries">
      <a href="#receipts" className="s-entry-receipts" onClick={(event) => jumpTo(event, "receipts-title")}><Icon name="receipt" />קבלות{receipts > 0 && <small>{receipts}</small>}</a>
      <a href="#planning" className="s-entry-planning" onClick={(event) => jumpTo(event, "planning-title")}><Icon name="target" />תכנון</a>
      <Link href="/trips" className="s-trips-link"><Icon name="plane" />טיולים</Link>
      {balances !== null && balances !== "none" && (
        <Link href="/wealth" className="s-entry-balances" data-tour="wealth"><Icon name="scale" />יתרות וחובות</Link>
      )}
    </nav>
  );
}

/** Planning tools by the names people search for; each opens its own form. */
const PLANNING: Array<{ id: PlanTarget; label: string; hint: string }> = [
  { id: "budget", label: "תקציב חודשי", hint: "כמה מתכננים להוציא בחודש" },
  { id: "fixed", label: "תשלומים קבועים", hint: "למשל ארנונה, ועד בית וביטוח" },
  { id: "event", label: "תקציב לאירוע", hint: "שמחה או הוצאה גדולה" },
  { id: "setaside", label: "מעשרות והפרשות", hint: "כמה להפריש, ומה כבר ניתן" },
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
  // A trip's receipts are in the trip, not here. "receipts" stays complete for opening one by its link.
  const ownReceipts = useMemo(() => generalReceipts(trips, receipts, transactions), [trips, receipts, transactions]);
  const tripReceiptCount = receipts.length - ownReceipts.length;
  const [receiptQuery, setReceiptQuery] = useState("");
  const [openReceipt, setOpenReceipt] = useState<ScannedReceipt | null>(null);
  // All receipts by default (the newest first); "החודש" follows the month on top.
  const [receiptScope, setReceiptScope] = useState<"all" | "month">("all");
  const [receiptsShown, setReceiptsShown] = useState(RECEIPTS_STEP);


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
      setOpenReceipt(target);
      setWanted(null);
      if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [wanted, receipts]);

  const key = monthKey(cursor.year, cursor.month);
  const receiptText = receiptQuery.trim();
  const listedReceipts = useMemo(
    () =>
      ownReceipts
        .filter((receipt) =>
          receiptText
            ? receipt.merchant.includes(receiptText) || receipt.items.some((item) => item.name.includes(receiptText))
            : receiptScope === "all" || receipt.date.startsWith(key)
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [ownReceipts, receiptText, receiptScope, key]
  );
  const isCurrentMonth = cursor.year === now.getFullYear() && cursor.month === now.getMonth();

  const monthItems = useMemo(
    () =>
      transactions
        // A trip with its own account is not part of the month, so it is listed only in the trip.
        .filter((item) => item.date.startsWith(key) && !item.outsideMonth)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [key, transactions]
  );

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
    <div className="m-screen">
      <MoneyDrawer
        items={monthItems}
        month={
          <div className="m-month" data-tour="month">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label="החודש הקודם">
              <span className="m-arrow">›</span>
            </button>
            <span className="m-month-name" aria-live="polite">{formatMonth(cursor.year, cursor.month)}</span>
            <button type="button" onClick={() => shiftMonth(1)} disabled={isCurrentMonth} aria-label="החודש הבא">
              <span className="m-arrow">‹</span>
            </button>
          </div>
        }
        budget={<BudgetMini month={key} />}
        actions={
          <>
            <button type="button" className="m-action s-big-out" onClick={() => setAdding("expense")}>
              <span aria-hidden="true">−</span> הוספת הוצאה
            </button>
            <ScanReceipt className="m-action m-scan" dataTour="scan" acceptDrops />
            <p className="m-drop-hint">אפשר גם לגרור לכאן קבלות, תדפיסים וקובצי Excel.</p>
          </>
        }
      />
      <div className="m-under">
        <div className="m-quiet">
          <button type="button" className="m-income" onClick={() => setAdding("income")}>
            <span aria-hidden="true">+</span> הוספת הכנסה
          </button>
          <ScanReceipt
            className="m-gallery"
            source="files"
            label={
              <>
                <Icon name="file" size={18} /> קבלה מהגלריה או מקובץ
              </>
            }
          />
        </div>
        <Entries receipts={ownReceipts.length} />
      </div>
      <FileDrop />
      <ActiveTripLink />

      <div className="m-cols">
        <MonthSummary items={monthItems} hidden={selected !== null} onOpenTransaction={setSelected} />

        <div className="m-side">
          <section className="m-section" id="transactions" aria-labelledby="transactions-title">
            <h2 id="transactions-title" tabIndex={-1}>{allEntries ? "כל התנועות" : "תנועות אחרונות"}</h2>
            {byDay.length === 0 ? (
              <Empty icon="📒" title="עוד אין כאן כלום" text="לחצו על ״הוספת הוצאה״ או ״הוספת הכנסה״ כדי לרשום את הראשונה." />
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
                            {(item.title !== item.category || item.installment || item.foreign) && (
                              <span className="s-row-sub">
                                {item.title !== item.category ? categoryLabel(item.category) : ""}
                                {item.title !== item.category && item.installment ? " · " : ""}
                                {installmentLabel(item)}
                                {item.foreign ? `${item.title !== item.category || item.installment ? " · " : ""}${formatForeign(item.foreign.amount, item.foreign.currency)}` : ""}
                              </span>
                            )}
                          </span>
                          <span className="s-money-amount" data-type={item.type}>
                            {formatSigned(item.type === "income" ? "+" : "−", item.amount)}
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
                {allEntries ? "הצגת התנועות האחרונות בלבד" : <>לכל התנועות, {monthItems.length} <span className="s-chev" aria-hidden="true">‹</span></>}
              </button>
            )}
            <div className="s-tools-row">
              <ImportStatement className="s-text-button" />
              <ReportButton month={key} className="s-text-button s-report-link" />
            </div>
          </section>

          <section className="m-section" data-tour="receipts" id="receipts" aria-labelledby="receipts-title">
            <h2 id="receipts-title" tabIndex={-1}>הקבלות שלנו</h2>
            {ownReceipts.length === 0 ? (
              <Empty
                icon="🧾"
                title="עוד לא נסרקו קבלות"
                text="כל קבלה שתצלמו תישמר כאן לפי חודש, עם כל המוצרים והמחירים."
              />
            ) : (
              <>
                <div className="m-find">
                  <input
                    id="receipts-search"
                    aria-label="חיפוש קבלה"
                    className="s-input"
                    value={receiptQuery}
                    onChange={(event) => setReceiptQuery(event.target.value)}
                    placeholder="חיפוש לפי חנות או מוצר, בכל החודשים"
                  />
                  {!receiptText && (
                    <Chips
                      options={[
                        { id: "all", label: "כל הקבלות" },
                        { id: "month", label: formatMonth(cursor.year, cursor.month) },
                      ]}
                      value={receiptScope}
                      onChange={setReceiptScope}
                    />
                  )}
                </div>
                {listedReceipts.length === 0 ? (
                  <p className="s-calm">{receiptText ? "לא נמצאה קבלה כזו." : "לא נסרקו קבלות בחודש הזה."}</p>
                ) : (
                  <ul className="s-list">
                    {listedReceipts.slice(0, receiptsShown).map((receipt) => (
                      <li key={receipt.id}>
                        <ReceiptRow receipt={receipt} onOpen={() => setOpenReceipt(receipt)} />
                      </li>
                    ))}
                  </ul>
                )}
                {listedReceipts.length > receiptsShown && (
                  <button type="button" className="s-text-button s-center" onClick={() => setReceiptsShown((count) => count + 30)}>
                    עוד קבלות, {listedReceipts.length - receiptsShown}
                  </button>
                )}
              </>
            )}
            {tripReceiptCount > 0 && (
              <Link href="/trips" className="s-link-row s-trip-receipts">
                <span>{tripReceiptCount === 1 ? "קבלה אחת של טיול שמורה בטיול" : `${tripReceiptCount} קבלות של טיולים שמורות בטיולים`}</span>
                <span className="s-chev" aria-hidden="true">‹</span>
              </Link>
            )}
            {getSyncedFamilyId() && <LostPhotos receipts={receipts} />}
          </section>

        </div>

        <section className="m-section s-planning" id="planning" data-tour="planning" aria-labelledby="planning-title">
          <h2 id="planning-title" tabIndex={-1}>תכנון</h2>
          <ul className="s-list">
            {PLANNING.map((item) => (
              <li key={item.id}>
                <button type="button" className="s-row s-row-button s-plan-chip" onClick={() => plan(item.id)}>
                  <span className="s-row-main">
                    <span className="s-row-title">{item.label}</span>
                    <span className="s-row-sub">{item.hint}</span>
                  </span>
                  <span className="s-chev" aria-hidden="true">‹</span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="s-text-button s-planning-toggle"
            aria-expanded={planningOpen}
            aria-controls="planning-panel"
            onClick={() => setPlanningOpen((open) => !open)}
          >
            {planningOpen ? "הסתרת הפירוט" : <>הצגת כל הפירוט <span className="s-chev" aria-hidden="true">‹</span></>}
          </button>
          {planningOpen && (
            <div id="planning-panel" className="s-planning-panel s-stack">
              <FixedCard />
              <BudgetCard month={key} isCurrentMonth={isCurrentMonth} />
              <SetAsideCard />
            </div>
          )}
        </section>
      </div>

      <Sheet
        open={openReceipt !== null}
        title={openReceipt ? `${openReceipt.merchant || "קבלה"} · ${formatFriendlyDate(openReceipt.date)}` : ""}
        onClose={() => setOpenReceipt(null)}
      >
        {openReceipt && (
          <ReceiptView
            receipt={openReceipt}
            list={listedReceipts}
            expense={openReceipt.expenseId ? transactions.find((item) => item.id === openReceipt.expenseId) : undefined}
            onOpen={setOpenReceipt}
            onExpenseChange={update}
            onClose={() => setOpenReceipt(null)}
          />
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
                    setOpenReceipt(receipt);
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
                key={`refund-${selected.id}`}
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
