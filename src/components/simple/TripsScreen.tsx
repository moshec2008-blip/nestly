"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { useMoney, useReceipts, type ScannedReceipt } from "@/components/simple/data";
import { formatFriendlyDate, formatMoney, formatMoneyExact, todayIso } from "@/components/simple/format";
import { Icon } from "@/components/simple/icons";
import ScanReceipt from "@/components/simple/ScanReceipt";
import { doubtfulGroups } from "@/components/simple/samePayment";
import { ExpenseEditor } from "@/components/simple/ExpenseEdit";
import ReceiptView from "@/components/simple/ReceiptView";
import TripDocs from "@/components/simple/TripDocs";
import TripImport from "@/components/simple/TripImport";
import { AmountField, CurrencySelect, RateLine, useCurrencyChoice } from "@/components/simple/CurrencyChoice";
import { formatForeign, formatRate } from "@/components/simple/currency";
import {
  TRIP_CATEGORIES,
  TRIP_MONTH_CATEGORY,
  assignableExpenses,
  guessTripCategory,
  sortTrips,
  tripReceipts,
  tripSummary,
  useTrips,
  withoutTrip,
  type Trip,
} from "@/components/simple/trips";
import { Chips, Empty, Sheet } from "@/components/simple/ui";
import { useModuleAccess } from "@/components/simple/wealth";

const toNumber = (text: string) => Number(text.replace(/[^\d.]/g, ""));

function tripDates(trip: Trip) {
  if (trip.startDate && trip.endDate) return `${formatFriendlyDate(trip.startDate)} – ${formatFriendlyDate(trip.endDate)}`;
  if (trip.startDate) return `מ־${formatFriendlyDate(trip.startDate)}`;
  return "";
}

/** New trip / edit trip. */
function TripForm({ trip, onDone }: { trip?: Trip; onDone: (id: string) => void }) {
  const { saveTrip } = useTrips();
  const [name, setName] = useState(trip?.name ?? "");
  const [budget, setBudget] = useState(trip?.budget ? String(trip.budget) : "");
  const [saved, setSaved] = useState(trip?.saved ? String(trip.saved) : "");
  const [startDate, setStartDate] = useState(trip?.startDate ?? "");
  const [endDate, setEndDate] = useState(trip?.endDate ?? "");
  const currency = useCurrencyChoice(trip?.currency ?? "ILS");
  const [apart, setApart] = useState(trip?.apart ? "apart" : "month");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    const id = saveTrip({
      ...(trip ?? {}),
      name: name.trim(),
      budget: toNumber(budget) > 0 ? Math.round(toNumber(budget)) : undefined,
      saved: toNumber(saved) > 0 ? Math.round(toNumber(saved)) : undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      currency: currency.foreign ? currency.currency : undefined,
      apart: apart === "apart" || undefined,
    });
    onDone(id);
  }

  return (
    <form className="s-form" onSubmit={submit}>
      <label className="s-field">
        <span className="s-label">שם הטיול</span>
        <input
          className="s-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="למשל: חופש בצפון"
          autoFocus={!trip}
        />
      </label>
      <label className="s-field">
        <span className="s-label">תקציב לטיול (לא חובה)</span>
        <input className="s-input" inputMode="numeric" value={budget} onChange={(event) => setBudget(event.target.value)} placeholder="₪" />
      </label>
      <p className="s-label" id="trip-apart-label">הוצאות הטיול — בתקציב החודשי?</p>
      <div aria-labelledby="trip-apart-label">
        <Chips
          options={[
            { id: "month", label: "כן, כמו כל הוצאה" },
            { id: "apart", label: "לא, חשבון נפרד" },
          ]}
          value={apart}
          onChange={setApart}
        />
      </div>
      <p className="s-hint">
        {apart === "apart"
          ? "ההוצאות יופיעו בכספים, אבל לא ייספרו בהוצאות החודש ולא בתקציב החודשי. אפשר לשנות בכל זמן."
          : "כל הוצאה בטיול נספרת גם בהוצאות החודש ובתקציב החודשי. אפשר לשנות בכל זמן."}
      </p>
      <label className="s-field">
        <span className="s-label">כמה כבר שמנו בצד (לא חובה)</span>
        <input className="s-input" inputMode="numeric" value={saved} onChange={(event) => setSaved(event.target.value)} placeholder="₪" />
      </label>
      <div className="s-row-2">
        <label className="s-field">
          <span className="s-label">מתאריך</span>
          <input className="s-input" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <label className="s-field">
          <span className="s-label">עד תאריך</span>
          <input className="s-input" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        </label>
      </div>
      <label className="s-field">
        <span className="s-label">באיזה מטבע משלמים בדרך כלל?</span>
        <CurrencySelect choice={currency} label="מטבע הטיול" />
      </label>
      <p className="s-hint">
        {trip
          ? "ישפיע על הוצאות חדשות. כדי לתקן מטבע של הוצאה שכבר נרשמה, לוחצים עליה ואז על ״עריכת ההוצאה״. התקציב — בשקלים."
          : "זה המטבע שיוצע בכל הוצאה, ואפשר להחליף אותו ליד הסכום. התקציב — בשקלים."}
      </p>
      <button type="submit" className="s-primary" disabled={!name.trim()}>
        {trip ? "שמירה" : "יצירת הטיול"}
      </button>
    </form>
  );
}

/** Add an expense straight into the trip. */
function TripExpenseForm({ tripId, currency, apart, onDone }: { tripId: string; currency?: string; apart?: boolean; onDone: () => void }) {
  const { add } = useMoney();
  const fx = useCurrencyChoice(currency ?? "ILS");
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [count, setCount] = useState(1);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(todayIso());
  // Until the type is picked by hand, the name decides it ("טיסה" → טיסות).
  const tripCategory = picked ?? (title.trim() ? guessTripCategory("", title) : "אוכל");
  const unit = toNumber(amount);
  const total = Math.round(unit * count * 100) / 100;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!(total > 0) || !fx.ready) return;
    const { shekels, foreign } = fx.convert(total);
    const name = title.trim() || tripCategory;
    add({
      type: "expense",
      amount: shekels,
      ...(foreign ? { foreign } : {}),
      title: count > 1 ? `${name} ×${count}` : name,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      category: TRIP_MONTH_CATEGORY,
      date,
      tripId,
      tripCategory,
      outsideMonth: apart,
    });
    onDone();
  }

  return (
    <form className="s-form" onSubmit={submit}>
      <AmountField choice={fx} value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus />
      <div className="s-count-row">
        <span className="s-label" id="trip-count-label">{count === 1
            ? "כמה? (למשל כרטיסים)"
            : tripCategory === "טיסות" || tripCategory === "אטרקציות"
              ? "מחיר לכרטיס אחד × כמה כרטיסים"
              : "מחיר לאחד × כמה"}</span>
        <div className="s-stepper" role="group" aria-labelledby="trip-count-label">
          <button type="button" onClick={() => setCount((n) => Math.max(1, n - 1))} disabled={count <= 1} aria-label="אחד פחות">
            −
          </button>
          <span aria-live="polite">{count}</span>
          <button type="button" onClick={() => setCount((n) => Math.min(20, n + 1))} aria-label="עוד אחד">
            +
          </button>
        </div>
      </div>
      {count > 1 && unit > 0 && (
        <p className="s-hint s-count-total">
          {count} × {fx.symbol}
          {unit.toLocaleString("he-IL")} = <strong>{fx.symbol}{total.toLocaleString("he-IL")}</strong>
        </p>
      )}
      <RateLine choice={fx} amount={total} date={date} />
      <input className="s-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="על מה? (לא חובה)" aria-label="על מה" />
      <Chips options={TRIP_CATEGORIES.map((item) => ({ id: item as string, label: item }))} value={tripCategory} onChange={setPicked} />
      <input
        className="s-input"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        placeholder={count > 1 ? "פירוט — למשל למי (לא חובה)" : "פירוט (לא חובה)"}
        aria-label="פירוט"
      />
      <input className="s-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="תאריך" />
      <button type="submit" className="s-primary" disabled={!(total > 0) || !fx.ready}>
        הוספה לטיול
      </button>
    </form>
  );
}

function TripDetail({ trip, onBack }: { trip: Trip; onBack: () => void }) {
  const { transactions, remove, update } = useMoney();
  const { saveTrip, removeTrip } = useTrips();
  const access = useModuleAccess("finance", "edit");
  const canEdit = access === "edit";
  const [sheet, setSheet] = useState<"expense" | "assign" | "edit" | "doubles" | null>(null);
  const [selected, setSelected] = useState<FinanceTransaction | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const allReceipts = useReceipts();
  const receipts = useMemo(() => tripReceipts(trip.id, allReceipts, transactions), [trip.id, allReceipts, transactions]);
  const [openReceipt, setOpenReceipt] = useState<ScannedReceipt | null>(null);
  const receiptOf = (expenseId?: string) => (expenseId ? receipts.find((receipt) => receipt.expenseId === expenseId) : undefined);

  const summary = useMemo(() => tripSummary(trip, transactions), [trip, transactions]);
  const items = useMemo(
    () => transactions.filter((item) => item.tripId === trip.id && item.type === "expense").sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, trip.id]
  );
  const doubtful = useMemo(() => doubtfulGroups(items, trip.checkedCosts).flat(), [items, trip.checkedCosts]);
  const candidates = useMemo(() => assignableExpenses(trip, transactions, todayIso()), [trip, transactions]);
  const budget = trip.budget ?? 0;
  const isOver = summary.over > 0;

  function assignPicked() {
    picked.forEach((id) => {
      const item = transactions.find((entry) => entry.id === id);
      if (item) update(id, { tripId: trip.id, tripCategory: guessTripCategory(item.category, item.title), outsideMonth: trip.apart || undefined });
    });
    setPicked([]);
    setSheet(null);
  }

  return (
    <div className="s-stack">
      <button type="button" className="s-back" onClick={onBack}>
        <span aria-hidden="true">›</span> כל הטיולים
      </button>

      <section className="s-card t-hero" aria-labelledby="trip-title">
        <div className="t-hero-head">
          <div>
            <h2 id="trip-title">{trip.name}</h2>
            {(tripDates(trip) || trip.ended) && (
              <p className="t-hero-sub">
                {tripDates(trip)}
                {trip.ended ? `${tripDates(trip) ? " · " : ""}הטיול הסתיים` : ""}
              </p>
            )}
          </div>
          {canEdit && (
            <button type="button" className="s-text-button" onClick={() => setSheet("edit")}>
              עריכה
            </button>
          )}
        </div>
        {trip.apart && <p className="t-hero-sub t-apart">חשבון נפרד — לא נספר בתקציב החודשי</p>}

        {budget > 0 ? (
          <>
            <p className="s-budget-line">
              יצא <strong>{formatMoney(summary.spent)}</strong> מתוך תקציב של {formatMoney(budget)}
            </p>
            <div
              className="s-budget-track"
              role="img"
              aria-label={`נוצלו ${Math.round((summary.spent / budget) * 100)} אחוז מתקציב הטיול`}
            >
              <div
                className="s-budget-fill"
                data-over={isOver ? "true" : undefined}
                style={{ width: `${Math.min(1, summary.spent / budget) * 100}%` }}
              />
            </div>
            <p className="s-budget-status" data-over={isOver ? "true" : undefined}>
              {isOver ? (
                <>
                  חריגה מהתקציב: <strong>{formatMoney(summary.over)}</strong>
                </>
              ) : (
                <>
                  נותר בתקציב <strong>{formatMoney(summary.left)}</strong>
                </>
              )}
            </p>
          </>
        ) : (
          <p className="s-budget-line">
            יצא <strong>{formatMoney(summary.spent)}</strong>
            {summary.count > 0 && ` · ${summary.count === 1 ? "הוצאה אחת" : `${summary.count} הוצאות`}`}
          </p>
        )}
        {trip.saved ? (
          <p className="t-saved">
            שמנו בצד <strong>{formatMoney(trip.saved)}</strong>
            {budget > 0 ? ` מתוך ${formatMoney(budget)}` : ""}
          </p>
        ) : null}
      </section>

      {canEdit && doubtful.length > 0 && (
        <button type="button" className="s-warn t-doubles" onClick={() => setSheet("doubles")}>
          <span>
            <strong>ייתכן שתשלום נרשם יותר מפעם אחת</strong>
            <br />
            {doubtful.length} הוצאות דומות במטבעות שונים. לחצו לבדיקה.
          </span>
          <span aria-hidden="true">‹</span>
        </button>
      )}

      <TripDocs trip={trip} canEdit={canEdit} receipts={receipts} onOpenReceipt={setOpenReceipt} />

      {canEdit && (
        <>
          <div className="s-row-2">
            <button type="button" className="s-big-action s-big-out" onClick={() => setSheet("expense")}>
              <span aria-hidden="true">−</span> הוצאה בטיול
            </button>
            <ScanReceipt className="s-big-action" tripId={trip.id} tripApart={trip.apart} currency={trip.currency} />
          </div>
          <ScanReceipt
            className="s-link-row"
            source="files"
            label={
              <>
                קבלה שכבר צולמה — מהגלריה או מקובץ
                <span aria-hidden="true">‹</span>
              </>
            }
            tripId={trip.id}
            tripApart={trip.apart}
            currency={trip.currency}
          />
          <TripImport trip={trip} />
          {candidates.length > 0 && (
            <button type="button" className="s-link-row" onClick={() => setSheet("assign")}>
              שיוך הוצאה שכבר נרשמה, למשל מתדפיס
              <span aria-hidden="true">‹</span>
            </button>
          )}
        </>
      )}

      {summary.byCategory.length > 0 && (
        <section className="s-card s-summary" aria-labelledby="trip-split-title">
          <header className="s-card-header">
            <h2 id="trip-split-title">לאן הלך הכסף בטיול</h2>
          </header>
          <ul className="s-bars">
            {summary.byCategory.map((row) => (
              <li key={row.category}>
                <div className="s-bar-text">
                  <span>{row.category}</span>
                  <span className="s-summary-amount">
                    <strong>{formatMoney(row.total)}</strong>
                    <span className="s-summary-share">{Math.round(row.share * 100)}%</span>
                  </span>
                </div>
                <div className="s-bar-track" aria-hidden="true">
                  <div className="s-bar-fill" style={{ width: `${Math.max(2, row.share * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="s-card">
        <header className="s-card-header">
          <h2>הוצאות הטיול</h2>
          <span className="s-count">{items.length}</span>
        </header>
        {items.length === 0 ? (
          <p className="s-calm">עוד אין הוצאות בטיול. אפשר להוסיף, לסרוק קבלה או לשייך הוצאה מתדפיס.</p>
        ) : (
          <ul className="s-list">
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" className="s-row s-row-button" onClick={() => setSelected(item)}>
                  <span className="s-row-main">
                    <span className="s-row-title">
                      {item.title}
                      {receiptOf(item.id) && (
                        <span className="s-has-receipt" role="img" aria-label="יש קבלה">
                          <Icon name="receipt" size={14} />
                        </span>
                      )}
                    </span>
                    <span className="s-row-sub">
                      {item.tripCategory ?? "אחר"} · {formatFriendlyDate(item.date)}
                      {item.foreign ? ` · ${formatForeign(item.foreign.amount, item.foreign.currency)}` : ""}
                    </span>
                  </span>
                  <span className="s-money-amount" data-type="expense">
                    −{formatMoneyExact(item.amount)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="s-hint s-center">כל הוצאה בטיול נספרת פעם אחת — גם בכספים של החודש שבו היא נרשמה.</p>

      <Sheet open={sheet === "expense"} title={`הוצאה ב${trip.name}`} onClose={() => setSheet(null)}>
        {sheet === "expense" && <TripExpenseForm tripId={trip.id} currency={trip.currency} apart={trip.apart} onDone={() => setSheet(null)} />}
      </Sheet>

      <Sheet open={sheet === "edit"} title="עריכת הטיול" onClose={() => setSheet(null)}>
        {sheet === "edit" && (
          <>
            <TripForm trip={trip} onDone={() => setSheet(null)} />
            <div className="s-form t-edit-more">
              <button
                type="button"
                className="s-secondary-button"
                onClick={() => {
                  saveTrip({ ...trip, ended: !trip.ended });
                  setSheet(null);
                }}
              >
                {trip.ended ? "החזרה לטיולים פעילים" : "סיום הטיול — הסיכום נשמר"}
              </button>
              <button
                type="button"
                className="s-text-button s-text-danger s-center"
                onClick={() => {
                  if (window.confirm(`למחוק את "${trip.name}"? ההוצאות יישארו בכספים, רק בלי שיוך לטיול.${trip.docs?.length ? " מסמכי הטיול לא יהיו זמינים יותר באפליקציה." : ""}`)) {
                    removeTrip(trip.id);
                    onBack();
                  }
                }}
              >
                מחיקת הטיול
              </button>
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={sheet === "doubles"} title="בדיקת הוצאות דומות" onClose={() => setSheet(null)}>
        {sheet === "doubles" && (
          <div className="s-form">
            <p className="s-detail">
              אותו מחיר יכול להופיע בכרטיס בשני מטבעות, ולהירשם כמה פעמים. השאירו הוצאה אחת לכל כרטיס או תשלום שבאמת שילמתם, ומחקו את השאר.
            </p>
            {doubtful.length === 0 && <p className="s-calm" role="status">הכול מסודר.</p>}
            <ul className="s-list">
              {doubtful.map((item) => {
                const doc = trip.docs?.find((entry) => entry.expenseId === item.id);
                const shown = item.foreign ? formatForeign(item.foreign.amount, item.foreign.currency) : formatMoneyExact(item.amount);
                return (
                  <li key={item.id} className="t-double">
                    <span className="s-row-main">
                      <span className="s-row-title">{item.title}</span>
                      <span className="s-row-sub">
                        <strong><bdi>{shown}</bdi></strong>
                        {item.foreign ? <> = <bdi>{formatMoneyExact(item.amount)}</bdi></> : " (נרשם בשקלים)"}
                      </span>
                      <span className="s-row-sub">
                        {[formatFriendlyDate(item.date), doc?.passengers?.length ? `על שם ${doc.passengers.join(", ")}` : doc ? "ממסמך" : receiptOf(item.id) ? "מקבלה" : "נרשם בלי מסמך"].join(" · ")}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="s-text-button s-text-danger"
                      aria-label={`מחיקת ההוצאה ${item.title}, ${shown}`}
                      onClick={() => {
                        if (window.confirm(`למחוק את ההוצאה "${item.title}" על סך ${shown}? המסמך והקבלה יישארו.`)) remove(item.id);
                      }}
                    >
                      מחיקה
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="s-detail">סך הטיול עכשיו: <strong>{formatMoney(summary.spent)}</strong></p>
            <button
              type="button"
              className="s-primary"
              onClick={() => {
                if (doubtful.length) saveTrip({ ...trip, checkedCosts: [...(trip.checkedCosts ?? []), ...doubtful.map((item) => item.id)] });
                setSheet(null);
              }}
            >
              מה שנשאר נכון
            </button>
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === "assign"} title="שיוך הוצאות לטיול" onClose={() => setSheet(null)}>
        {sheet === "assign" && (
          <div className="s-form">
            <p className="s-hint">
              הוצאות שכבר נרשמו{trip.startDate ? " סביב תאריכי הטיול" : " בחודשיים האחרונים"} ולא שייכות לטיול אחר. ההוצאה לא
              מוכפלת — היא רק מסומנת כחלק מהטיול.
            </p>
            <ul className="s-list s-import-list">
              {candidates.map((item) => (
                <li key={item.id} className="s-import-row">
                  <label className="s-import-check">
                    <input
                      type="checkbox"
                      checked={picked.includes(item.id)}
                      onChange={(event) =>
                        setPicked((current) =>
                          event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id)
                        )
                      }
                    />
                    <span className="s-import-main">
                      <span className="s-row-title">{item.title}</span>
                      <span className="s-row-sub">{formatFriendlyDate(item.date)}</span>
                    </span>
                    <span className="s-import-amount s-import-out">−{formatMoneyExact(item.amount)}</span>
                  </label>
                </li>
              ))}
            </ul>
            <button type="button" className="s-primary" disabled={picked.length === 0} onClick={assignPicked}>
              {picked.length === 0 ? "לא נבחרו הוצאות" : `שיוך ${picked.length === 1 ? "הוצאה אחת" : `${picked.length} הוצאות`}`}
            </button>
          </div>
        )}
      </Sheet>

      <Sheet
        open={openReceipt !== null}
        title={openReceipt ? `${openReceipt.merchant || "קבלה"} · ${formatFriendlyDate(openReceipt.date)}` : ""}
        onClose={() => setOpenReceipt(null)}
      >
        {openReceipt && (
          <ReceiptView
            receipt={openReceipt}
            list={receipts}
            expense={openReceipt.expenseId ? transactions.find((item) => item.id === openReceipt.expenseId) : undefined}
            canEdit={canEdit}
            onOpen={setOpenReceipt}
            onExpenseChange={update}
            onClose={() => setOpenReceipt(null)}
          />
        )}
      </Sheet>

      <Sheet open={selected !== null} title={selected?.title ?? ""} onClose={() => setSelected(null)}>
        {selected && (
          <div className="s-form">
            <p className="s-detail">
              הוצאה של <strong>{formatMoneyExact(selected.amount)}</strong>
              {selected.foreign && (
                <>
                  {" "}
                  · שולם {formatForeign(selected.foreign.amount, selected.foreign.currency)} לפי שער {formatRate(selected.foreign.rate)}
                </>
              )}
              <br />
              {formatFriendlyDate(selected.date)}
              {selected.notes && (
                <>
                  <br />
                  {selected.notes}
                </>
              )}
            </p>
            {receiptOf(selected.id) && (
              <button
                type="button"
                className="s-big-action s-wide"
                onClick={() => {
                  setOpenReceipt(receiptOf(selected.id) ?? null);
                  setSelected(null);
                }}
              >
                <Icon name="receipt" /> פתיחת הקבלה
              </button>
            )}
            {canEdit && (
              <>
                <ExpenseEditor
                  key={selected.id}
                  item={selected}
                  onSave={(patch) => {
                    update(selected.id, patch);
                    setSelected({ ...selected, ...patch });
                  }}
                />
                <p className="s-label" id="trip-tx-category">סוג ההוצאה בטיול</p>
                <div aria-labelledby="trip-tx-category">
                  <Chips
                    options={TRIP_CATEGORIES.map((item) => ({ id: item as string, label: item }))}
                    value={selected.tripCategory ?? "אחר"}
                    onChange={(tripCategory) => {
                      update(selected.id, { tripCategory });
                      setSelected({ ...selected, tripCategory });
                    }}
                  />
                </div>
                <button type="button" className="s-secondary-button" onClick={() => setSelected(null)}>
                  סיום
                </button>
                <button
                  type="button"
                  className="s-text-button s-center"
                  onClick={() => {
                    const rest = withoutTrip(selected);
                    update(selected.id, { tripId: undefined, tripCategory: undefined, outsideMonth: undefined, category: rest.category });
                    setSelected(null);
                  }}
                >
                  הוצאה מהטיול (נשארת בכספים)
                </button>
                <button
                  type="button"
                  className="s-danger"
                  onClick={() => {
                    remove(selected.id);
                    setSelected(null);
                  }}
                >
                  מחיקת ההוצאה
                </button>
              </>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}

/** Trips: a budget and the expenses of each family trip, inside money. */
export default function TripsScreen() {
  const { trips } = useTrips();
  const { transactions } = useMoney();
  const access = useModuleAccess("finance", "edit");
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // The open trip lives in the address (?id=): a direct link opens it, and opening a trip from the
  // list is a history step, so the browser's Back returns to the list.
  useEffect(() => {
    const sync = () => setOpenId(new URLSearchParams(window.location.search).get("id"));
    const timer = window.setTimeout(sync, 0);
    window.addEventListener("popstate", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  function open(id: string | null) {
    if (id) {
      window.history.pushState({ nestlyTripFromList: true }, "", `/trips?id=${id}`);
    } else if (window.history.state?.nestlyTripFromList) {
      // Opened from the list: going back is the same as "all trips".
      window.history.back();
    } else {
      // Opened by a direct link: there is no list behind it, so put it in place.
      window.history.replaceState(window.history.state, "", "/trips");
    }
    setOpenId(id);
    window.scrollTo({ top: 0 });
  }

  const sorted = sortTrips(trips);
  const current = openId ? trips.find((trip) => trip.id === openId) : undefined;
  if (current) return <TripDetail trip={current} onBack={() => open(null)} />;

  const active = sorted.filter((trip) => !trip.ended);
  const past = sorted.filter((trip) => trip.ended);

  const row = (trip: Trip) => {
    const summary = tripSummary(trip, transactions);
    const sub = trip.budget
      ? summary.over > 0
        ? `חריגה של ${formatMoney(summary.over)}`
        : `נותר בתקציב ${formatMoney(summary.left)}`
      : `יצא ${formatMoney(summary.spent)}`;
    return (
      <li key={trip.id}>
        <button type="button" className="s-row s-row-button" onClick={() => open(trip.id)}>
          <span className="s-row-main">
            <span className="s-row-title">{trip.name}</span>
            <span className="s-row-sub">{[tripDates(trip), sub].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="s-money-amount">{formatMoney(summary.spent)}</span>
          <span className="h-line-chevron" aria-hidden="true">‹</span>
        </button>
      </li>
    );
  };

  return (
    <div className="s-stack">
      <p className="s-intro">תקציב לכל טיול, וכל ההוצאות שלו במקום אחד — מהזמנת הלינה ועד הגלידה בדרך.</p>
      {access === "edit" && (
        <button type="button" className="s-big-action s-wide" onClick={() => setCreating(true)}>
          <Icon name="plane" /> טיול חדש
        </button>
      )}

      {trips.length === 0 ? (
        <section className="s-card">
          <Empty
            icon="🧳"
            title="עוד אין טיולים"
            text="יוצרים טיול, מגדירים תקציב אם רוצים, ומוסיפים או סורקים הוצאות. ההוצאות נספרות גם בכספים של החודש — פעם אחת."
          />
        </section>
      ) : (
        <>
          {active.length > 0 && (
            <section className="s-card">
              <header className="s-card-header">
                <h2>טיולים פעילים</h2>
              </header>
              <ul className="s-list">{active.map(row)}</ul>
            </section>
          )}
          {past.length > 0 && (
            <section className="s-card">
              <header className="s-card-header">
                <h2>טיולים קודמים</h2>
              </header>
              <ul className="s-list">{past.map(row)}</ul>
            </section>
          )}
        </>
      )}

      <Sheet open={creating} title="טיול חדש" onClose={() => setCreating(false)}>
        {creating && (
          <TripForm
            onDone={(id) => {
              setCreating(false);
              open(id);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}
