"use client";

import { UNCLEAR_AMOUNT, amountUnclear, parseMoneyField } from "@/lib/moneyInput";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useMyName } from "@/components/simple/data";
import { addDays, formatFriendlyDate, formatMoney, todayIso } from "@/components/simple/format";
import { Chips, Empty, Sheet } from "@/components/simple/ui";
import {
  ASSET_TYPES,
  addDebtReminder,
  debtLeft,
  isStale,
  newId,
  recordDueRepayments,
  summarize,
  useModuleAccess,
  useWealth,
  type Asset,
  type Debt,
  type Loan,
  type WealthItem,
} from "@/components/simple/wealth";

const MONTH_YEAR = new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric" });

export function parseAmount(value: string): number {
  // Invalid or ambiguous input counts as nothing typed (0), never as another amount.
  const number = parseMoneyField(value);
  return Number.isFinite(number) ? number : 0;
}

export function updatedText(iso: string) {
  const day = iso.slice(0, 10);
  return day === todayIso() ? "עודכן היום" : `עודכן ${formatFriendlyDate(day)}`;
}

export function monthLabel(month: string) {
  return MONTH_YEAR.format(new Date(`${month}-01T12:00:00`));
}

export function AmountField({ id, label, value, onChange, autoFocus }: { id: string; label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="w-field" htmlFor={id}>
      <span className="s-label">{label}</span>
      <span className="w-amount">
        <span aria-hidden="true">₪</span>
        <input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} aria-invalid={amountUnclear(value) || undefined} />
      </span>
      {amountUnclear(value) && <span className="s-hint" role="alert">{UNCLEAR_AMOUNT}</span>}
    </label>
  );
}

export function TextField({ id, label, value, onChange, placeholder, type = "text" }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <label className="w-field" htmlFor={id}>
      <span className="s-label">{label}</span>
      <input id={id} className="s-input" type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  );
}

/* ── Forms ─────────────────────────────────────────────── */

export function AssetForm({ asset, onSave, onRemove }: { asset: Asset | null; onSave: (a: Asset) => void; onRemove?: () => void }) {
  const [title, setTitle] = useState(asset?.title ?? "");
  const [assetType, setAssetType] = useState<Asset["assetType"]>(asset?.assetType ?? "bank");
  const [amount, setAmount] = useState(asset ? String(asset.amount) : "");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (amountUnclear(amount)) return;
    const typeLabel = ASSET_TYPES.find((t) => t.id === assetType)?.label ?? "";
    onSave({ ...asset, id: asset?.id ?? newId(), kind: "asset", title: title.trim() || typeLabel, assetType, amount: parseAmount(amount), updatedAt: "" });
  }

  return (
    <form className="s-form" onSubmit={submit}>
      <Chips options={ASSET_TYPES.map((t) => ({ id: t.id, label: `${t.icon} ${t.label}` }))} value={assetType} onChange={setAssetType} />
      <TextField id="asset-title" label="שם (לא חובה)" value={title} onChange={setTitle} placeholder="למשל: חשבון בבנק, קופת גמל, הדירה" />
      <AmountField id="asset-amount" label={assetType === "property" ? "כמה הוא שווה בערך" : "כמה יש בו היום"} value={amount} onChange={setAmount} autoFocus={Boolean(asset)} />
      <button type="submit" className="s-primary" disabled={!amount.trim() || amountUnclear(amount)}>שמירה</button>
      {onRemove && <button type="button" className="s-danger" onClick={onRemove}>מחיקה</button>}
    </form>
  );
}

export function LoanForm({ loan, onSave, onRemove }: { loan: Loan | null; onSave: (l: Loan) => void; onRemove?: () => void }) {
  const [title, setTitle] = useState(loan?.title ?? "");
  const [amount, setAmount] = useState(loan ? String(loan.amount) : "");
  const [monthly, setMonthly] = useState(loan?.monthlyPayment ? String(loan.monthlyPayment) : "");
  const [day, setDay] = useState(loan?.paymentDay ? String(loan.paymentDay) : "10");
  const [endMonth, setEndMonth] = useState(loan?.endMonth ?? "");
  const [auto, setAuto] = useState(loan?.autoExpense ?? true);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (amountUnclear(amount) || amountUnclear(monthly)) return;
    const payment = parseAmount(monthly);
    onSave({
      ...loan,
      id: loan?.id ?? newId(),
      kind: "loan",
      title: title.trim() || "הלוואה",
      amount: parseAmount(amount),
      originalAmount: loan?.originalAmount ?? (parseAmount(amount) || undefined),
      monthlyPayment: payment || undefined,
      paymentDay: payment ? Math.min(28, Math.max(1, Number(day) || 1)) : undefined,
      endMonth: endMonth || undefined,
      autoExpense: payment > 0 && auto,
      updatedAt: "",
    });
  }

  return (
    <form className="s-form" onSubmit={submit}>
      <TextField id="loan-title" label="שם" value={title} onChange={setTitle} placeholder="למשל: משכנתא, הלוואה לרכב" />
      <AmountField id="loan-amount" label="כמה נשאר להחזיר" value={amount} onChange={setAmount} />
      <AmountField id="loan-monthly" label="החזר חודשי (לא חובה)" value={monthly} onChange={setMonthly} />
      {parseAmount(monthly) > 0 && (
        <>
          <TextField id="loan-day" label="באיזה יום בחודש יורד ההחזר" value={day} onChange={setDay} type="number" />
          <label className="s-toggle">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
            <span>לרשום את ההחזר כהוצאה בכל חודש, לבד</span>
          </label>
          {auto && <p className="s-hint">אם אתם מייבאים תדפיס בנק, ההחזר יזוהה כ״כבר רשום״ ולא ייספר פעמיים.</p>}
        </>
      )}
      <TextField id="loan-end" label="החודש האחרון של ההלוואה (לא חובה)" value={endMonth} onChange={setEndMonth} type="month" />
      <button type="submit" className="s-primary" disabled={!amount.trim() || amountUnclear(amount) || amountUnclear(monthly)}>שמירה</button>
      {onRemove && <button type="button" className="s-danger" onClick={onRemove}>מחיקה</button>}
    </form>
  );
}

export function DebtForm({ debt, onSave, onRemove, defaultDirection }: { debt: Debt | null; onSave: (d: Debt, remindIn: number | null) => void; onRemove?: () => void; defaultDirection: Debt["direction"] }) {
  const [direction, setDirection] = useState<Debt["direction"]>(debt?.direction ?? defaultDirection);
  const [person, setPerson] = useState(debt?.person ?? "");
  const [amount, setAmount] = useState(debt ? String(debt.amount) : "");
  const [since, setSince] = useState(debt?.since ?? todayIso());
  const [note, setNote] = useState(debt?.note ?? "");
  const [remind, setRemind] = useState<"none" | "week" | "month">("none");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (amountUnclear(amount)) return;
    onSave(
      {
        ...debt,
        id: debt?.id ?? newId(),
        kind: "debt",
        direction,
        person: person.trim(),
        amount: parseAmount(amount),
        since,
        note: note.trim() || undefined,
        payments: debt?.payments ?? [],
        updatedAt: "",
      },
      remind === "week" ? 7 : remind === "month" ? 30 : null
    );
  }

  return (
    <form className="s-form" onSubmit={submit}>
      <Chips
        options={[
          { id: "owed-to-us", label: "חייבים לנו" },
          { id: "we-owe", label: "אנחנו חייבים" },
        ]}
        value={direction}
        onChange={setDirection}
      />
      <TextField id="debt-person" label={direction === "owed-to-us" ? "מי חייב" : "למי"} value={person} onChange={setPerson} placeholder="שם" />
      <AmountField id="debt-amount" label="כמה" value={amount} onChange={setAmount} />
      <TextField id="debt-since" label="מתאריך" value={since} onChange={setSince} type="date" />
      <TextField id="debt-note" label="על מה (לא חובה)" value={note} onChange={setNote} placeholder="למשל: הלוואה לחתונה" />
      {!debt && (
        <>
          <p className="s-label">תזכורת</p>
          <Chips
            options={[
              { id: "none", label: "בלי" },
              { id: "week", label: "בעוד שבוע" },
              { id: "month", label: "בעוד חודש" },
            ]}
            value={remind}
            onChange={setRemind}
          />
          {remind !== "none" && <p className="s-hint">התזכורת תופיע במשימות, בלי הסכום.</p>}
        </>
      )}
      <button type="submit" className="s-primary" disabled={!person.trim() || !amount.trim() || amountUnclear(amount)}>שמירה</button>
      {onRemove && <button type="button" className="s-danger" onClick={onRemove}>מחיקה</button>}
    </form>
  );
}

export function PaymentForm({ debt, onSave }: { debt: Debt; onSave: (amount: number, date: string) => void }) {
  const left = debtLeft(debt);
  const [amount, setAmount] = useState(String(left));
  const [date, setDate] = useState(todayIso());
  return (
    <form
      className="s-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(Math.min(left, parseAmount(amount)), date);
      }}
    >
      <p className="s-detail">נשאר {formatMoney(left)}. אם הוחזר הכול, פשוט שומרים.</p>
      <AmountField id="payment-amount" label={debt.direction === "owed-to-us" ? "כמה קיבלנו" : "כמה החזרנו"} value={amount} onChange={setAmount} autoFocus />
      <TextField id="payment-date" label="מתי" value={date} onChange={setDate} type="date" />
      <button type="submit" className="s-primary" disabled={!(parseAmount(amount) > 0)}>שמירה</button>
    </form>
  );
}

/* ── Screen ────────────────────────────────────────────── */

type Editing =
  | { type: "asset"; item: Asset | null }
  | { type: "loan"; item: Loan | null }
  | { type: "debt"; item: Debt | null; direction: Debt["direction"] }
  | { type: "payment"; item: Debt }
  | null;

export default function WealthScreen() {
  const access = useModuleAccess("wealth", "none");
  const { items, save, remove, addPayment } = useWealth();
  const me = useMyName();
  const [editing, setEditing] = useState<Editing>(null);
  const [showClosed, setShowClosed] = useState(false);
  const canEdit = access === "edit";

  // This month's loan repayments become expenses, once.
  useEffect(() => {
    if (canEdit) recordDueRepayments(items);
  }, [canEdit, items]);

  if (access === null) {
    return <p className="s-calm">טוען…</p>;
  }

  if (access === "none") {
    return (
      <div className="s-stack">
        <Empty icon="🔒" title="האזור הזה פרטי" text="מנהל המשפחה יכול לפתוח לך אותו במסך ״בני המשפחה והרשאות״." />
        <Link href="/finance" className="s-text-button s-center">חזרה לכספים</Link>
      </div>
    );
  }

  const summary = summarize(items);
  const assets = items.filter((i): i is Asset => i.kind === "asset");
  const loans = items.filter((i): i is Loan => i.kind === "loan");
  const debts = items.filter((i): i is Debt => i.kind === "debt");
  const openDebts = debts.filter((d) => debtLeft(d) > 0).sort((a, b) => a.since.localeCompare(b.since));
  const closedDebts = debts.filter((d) => debtLeft(d) === 0);
  const staleCount = [...assets, ...loans].filter((i) => isStale(i.updatedAt)).length;

  function close() {
    setEditing(null);
  }

  function saveItem(item: WealthItem) {
    save(item);
    close();
  }

  function removeItem(item: WealthItem) {
    const name = item.kind === "debt" ? item.person : item.title;
    if (window.confirm(`למחוק את ״${name}״?`)) {
      remove(item.id);
      close();
    }
  }

  const title =
    editing?.type === "asset"
      ? editing.item ? "עדכון" : "מה יש לנו"
      : editing?.type === "loan"
        ? editing.item ? "עדכון הלוואה" : "הלוואה או משכנתא"
        : editing?.type === "debt"
          ? editing.item ? "עדכון חוב" : "חוב פרטי"
          : editing?.type === "payment"
            ? editing.item.direction === "owed-to-us" ? `${editing.item.person} החזיר` : `החזרנו ל${editing.item.person}`
            : "";

  return (
    <div className="s-stack">
      <section className="w-hero" aria-label="סיכום">
        <p className="w-hero-label">השווי הנקי של הבית</p>
        <p className="w-hero-amount" data-negative={summary.net < 0 ? "true" : undefined}>
          {summary.net < 0 ? "−" : ""}
          {formatMoney(Math.abs(summary.net))}
        </p>
        <dl className="w-hero-grid">
          <div><dt>יש לנו</dt><dd>{formatMoney(summary.assets)}</dd></div>
          <div><dt>הלוואות</dt><dd>{formatMoney(summary.loans)}</dd></div>
          <div><dt>חייבים לנו</dt><dd>{formatMoney(summary.owedToUs)}</dd></div>
          <div><dt>אנחנו חייבים</dt><dd>{formatMoney(summary.weOwe)}</dd></div>
        </dl>
        {summary.monthlyRepayments > 0 && (
          <p className="w-hero-note">החזרים חודשיים: {formatMoney(summary.monthlyRepayments)}</p>
        )}
      </section>

      {access === "view" && <p className="s-hint s-center">אפשר לצפות בלבד. רק מי שקיבל הרשאת עריכה יכול לשנות.</p>}
      {canEdit && staleCount > 0 && (
        <p className="w-nudge" role="status">
          {staleCount === 1 ? "מספר אחד לא עודכן" : `${staleCount} מספרים לא עודכנו`} יותר מחודש. לחיצה על שורה מעדכנת אותה.
        </p>
      )}

      <section className="s-card">
        <header className="s-card-header">
          <h2>מה יש לנו</h2>
          {canEdit && <button type="button" className="s-text-button" onClick={() => setEditing({ type: "asset", item: null })}>+ הוספה</button>}
        </header>
        {assets.length === 0 ? (
          <p className="s-calm">עו״ש, חסכונות, השקעות ודירה. מספר אחד לכל אחד, ומעדכנים מדי פעם.</p>
        ) : (
          <ul className="s-list">
            {assets.map((asset) => {
              const type = ASSET_TYPES.find((t) => t.id === asset.assetType);
              return (
                <li key={asset.id}>
                  <button type="button" className="s-row s-row-button" disabled={!canEdit} onClick={() => setEditing({ type: "asset", item: asset })}>
                    <span className="w-icon" aria-hidden="true">{type?.icon}</span>
                    <span className="s-row-main">
                      <span className="s-row-title">{asset.title}</span>
                      <span className="s-row-sub" data-stale={isStale(asset.updatedAt) ? "true" : undefined}>
                        {type?.label} · {updatedText(asset.updatedAt)}
                      </span>
                    </span>
                    <span className="w-value">{formatMoney(asset.amount)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="s-card">
        <header className="s-card-header">
          <h2>הלוואות ומשכנתא</h2>
          {canEdit && <button type="button" className="s-text-button" onClick={() => setEditing({ type: "loan", item: null })}>+ הוספה</button>}
        </header>
        {loans.length === 0 ? (
          <p className="s-calm">כמה נשאר, ההחזר החודשי ומתי מסתיים. ההחזר יכול להירשם כהוצאה לבד.</p>
        ) : (
          <ul className="s-list">
            {loans.map((loan) => {
              const paidShare = loan.originalAmount && loan.originalAmount > 0 ? Math.min(1, Math.max(0, 1 - loan.amount / loan.originalAmount)) : null;
              return (
                <li key={loan.id}>
                  <button type="button" className="s-row s-row-button w-loan" disabled={!canEdit} onClick={() => setEditing({ type: "loan", item: loan })}>
                    <span className="w-icon" aria-hidden="true">🏠</span>
                    <span className="s-row-main">
                      <span className="s-row-title">{loan.title}</span>
                      <span className="s-row-sub" data-stale={isStale(loan.updatedAt) ? "true" : undefined}>
                        {loan.monthlyPayment ? `${formatMoney(loan.monthlyPayment)} בחודש` : "בלי החזר חודשי"}
                        {loan.endMonth ? ` · עד ${monthLabel(loan.endMonth)}` : ""}
                        {loan.autoExpense ? " · נרשם לבד" : ""}
                      </span>
                      {paidShare !== null && paidShare > 0 && (
                        <span className="w-progress" role="img" aria-label={`הוחזרו ${Math.round(paidShare * 100)} אחוז`}>
                          <span style={{ width: `${paidShare * 100}%` }} />
                        </span>
                      )}
                    </span>
                    <span className="w-value w-value-out">{formatMoney(loan.amount)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="s-card">
        <header className="s-card-header">
          <h2>חובות פרטיים</h2>
          {canEdit && <button type="button" className="s-text-button" onClick={() => setEditing({ type: "debt", item: null, direction: "owed-to-us" })}>+ הוספה</button>}
        </header>
        <Link href="/loans" className="s-text-button l-ledger-link">יומן מפורט: כל הלוואה וכל החזר, לפי אנשים ‹</Link>
        {openDebts.length === 0 ? (
          <p className="s-calm">מי חייב לכם, ולמי אתם חייבים. כשמחזירים — מסמנים, וזה נסגר.</p>
        ) : (
          <ul className="s-list">
            {openDebts.map((debt) => {
              const left = debtLeft(debt);
              const toUs = debt.direction === "owed-to-us";
              return (
                <li key={debt.id} className="w-debt">
                  <button type="button" className="s-row s-row-button" disabled={!canEdit} onClick={() => setEditing({ type: "debt", item: debt, direction: debt.direction })}>
                    <span className="w-icon" aria-hidden="true">{toUs ? "↙" : "↗"}</span>
                    <span className="s-row-main">
                      <span className="s-row-title">{toUs ? `${debt.person} חייב לנו` : `אנחנו חייבים ל${debt.person}`}</span>
                      <span className="s-row-sub">
                        {debt.since === todayIso() ? "מהיום" : `מאז ${new Date(`${debt.since}T12:00:00`).toLocaleDateString("he-IL")}`}
                        {debt.note ? ` · ${debt.note}` : ""}
                        {left < debt.amount ? ` · הוחזרו ${formatMoney(debt.amount - left)}` : ""}
                      </span>
                    </span>
                    <span className={toUs ? "w-value w-value-in" : "w-value w-value-out"}>{formatMoney(left)}</span>
                  </button>
                  {canEdit && (
                    <button type="button" className="w-repaid" onClick={() => setEditing({ type: "payment", item: debt })}>
                      {toUs ? "קיבלנו כסף" : "החזרנו"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {closedDebts.length > 0 && (
          <>
            <button type="button" className="h-more w-closed-toggle" aria-expanded={showClosed} onClick={() => setShowClosed((v) => !v)}>
              {showClosed ? "הסתרת החובות שנסגרו" : `חובות שנסגרו (${closedDebts.length})`}
            </button>
            {showClosed && (
              <ul className="s-list">
                {closedDebts.map((debt) => (
                  <li key={debt.id} className="s-row s-row-done">
                    <span className="w-icon" aria-hidden="true">✓</span>
                    <span className="s-row-main">
                      <span className="s-row-title">{debt.person}</span>
                      <span className="s-row-sub">{formatMoney(debt.amount)} · נסגר</span>
                    </span>
                    {canEdit && (
                      <button type="button" className="s-text-button" onClick={() => removeItem(debt)}>מחיקה</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <p className="s-hint s-center">🔒 רק מנהל המשפחה, ומי שהוא נותן לו הרשאה, רואים את האזור הזה.</p>

      <Sheet open={editing !== null} title={title} onClose={close}>
        {editing?.type === "asset" && (
          <AssetForm asset={editing.item} onSave={saveItem} onRemove={editing.item ? () => removeItem(editing.item as Asset) : undefined} />
        )}
        {editing?.type === "loan" && (
          <LoanForm loan={editing.item} onSave={saveItem} onRemove={editing.item ? () => removeItem(editing.item as Loan) : undefined} />
        )}
        {editing?.type === "debt" && (
          <DebtForm
            debt={editing.item}
            defaultDirection={editing.direction}
            onRemove={editing.item ? () => removeItem(editing.item as Debt) : undefined}
            onSave={(debt, remindIn) => {
              save(debt);
              if (remindIn) addDebtReminder(debt, addDays(todayIso(), remindIn), me);
              close();
            }}
          />
        )}
        {editing?.type === "payment" && (
          <PaymentForm
            debt={editing.item}
            onSave={(amount, date) => {
              addPayment(editing.item.id, { amount, date });
              close();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}
