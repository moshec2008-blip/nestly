"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMyName } from "@/components/simple/data";
import { addDays, formatFriendlyDate, formatMoney, todayIso } from "@/components/simple/format";
import { Empty, Sheet } from "@/components/simple/ui";
import { summarizeBalances, type BalanceRow } from "@/components/simple/balances";
import { useLoans, formatShekels, knownMethods, type LoanEntry } from "@/components/simple/loans";
import { downloadLoansReport } from "@/components/simple/loansReport";
import {
  ASSET_TYPES,
  addDebtReminder,
  debtLeft,
  isStale,
  recordDueRepayments,
  useModuleAccess,
  useWealth,
  type Asset,
  type Debt,
  type Loan,
  type WealthItem,
} from "@/components/simple/wealth";
import {
  AmountField,
  AssetForm,
  DebtForm,
  LoanForm,
  PaymentForm,
  TextField,
  monthLabel,
  parseAmount,
  updatedText,
} from "@/components/simple/WealthScreen";
import { PaidForm, PersonDetail, Wizard, blankDraft, draftOf, type Draft, type Step } from "@/components/simple/LoansScreen";

type View =
  | { type: "new" }
  | { type: "wizard"; draft: Draft; step: Step; editing: boolean }
  | { type: "person"; name: string }
  | { type: "paid"; entry: LoanEntry }
  | { type: "asset"; item: Asset | null }
  | { type: "loanForm"; item: Loan | null }
  | { type: "debtForm"; item: Debt }
  | { type: "debt"; id: string }
  | { type: "loan"; id: string }
  | { type: "debtPayment"; id: string }
  | { type: "loanPayment"; id: string }
  | null;

/**
 * "יתרות וחובות": what we have, what we are owed and what we owe, on one screen.
 * Accounts and savings above; below, everyone and every body we have a balance
 * with, from the ledger, the older private debts and the bank loans.
 */
export default function BalancesScreen() {
  const access = useModuleAccess("wealth", "none");
  const { items, save, remove, addPayment, addLoanPayment } = useWealth();
  const { entries, save: saveEntry, remove: removeEntry, markPaid } = useLoans();
  const me = useMyName();
  const [view, setView] = useState<View>(null);
  const [exporting, setExporting] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const canEdit = access === "edit";

  // This month's loan repayments become expenses, once.
  useEffect(() => {
    if (canEdit) recordDueRepayments(items);
  }, [canEdit, items]);

  if (access === null) return <p className="s-calm">טוען…</p>;

  if (access === "none") {
    return (
      <div className="s-stack">
        <Empty icon="🔒" title="האזור הזה פרטי" text="מנהל המשפחה יכול לפתוח לך אותו במסך ״בני המשפחה והרשאות״, בהרשאה של יתרות וחובות." />
        <Link href="/finance" className="s-text-button s-center">חזרה לכספים</Link>
      </div>
    );
  }

  const summary = summarizeBalances(items, entries);
  const assets = items.filter((item): item is Asset => item.kind === "asset");
  const staleCount = assets.filter((asset) => isStale(asset.updatedAt)).length;
  const close = () => {
    setView(null);
    setSaveProblem(null);
  };
  // Write only what the form changed; if the same field changed meanwhile, say so instead.
  const saveFromForm = (item: WealthItem, opened: WealthItem | null) => {
    const result = save(item, opened);
    if (result === "saved") return true;
    setSaveProblem(
      result === "conflict"
        ? "הרשומה השתנתה או נמחקה בינתיים (למשל נרשם החזר). סגרו את החלון ופתחו אותה שוב כדי לראות את המצב העדכני."
        : "השמירה לא הצליחה. נסו שוב."
    );
    return false;
  };
  const startWizard = (choice: Draft["choice"], person = "", step: Step = "person") =>
    setView({ type: "wizard", draft: { ...blankDraft(person), choice }, step, editing: false });

  function removeItem(item: WealthItem) {
    const name = item.kind === "debt" ? item.person : item.title;
    if (window.confirm(`למחוק את ״${name}״?`)) {
      remove(item.id);
      close();
    }
  }

  function openRow(row: BalanceRow) {
    if (row.source === "ledger") setView({ type: "person", name: row.name });
    else if (row.source === "debt" && row.debt) setView({ type: "debt", id: row.debt.id });
    else if (row.loan) setView({ type: "loan", id: row.loan.id });
  }

  const debt = view?.type === "debt" || view?.type === "debtPayment" ? items.find((item): item is Debt => item.kind === "debt" && item.id === view.id) : undefined;
  const loan = view?.type === "loan" || view?.type === "loanPayment" ? items.find((item): item is Loan => item.kind === "loan" && item.id === view.id) : undefined;

  const title =
    view?.type === "new" ? "מה קרה?"
    : view?.type === "wizard" ? (view.editing ? "עריכת שורה" : "רישום חדש")
    : view?.type === "person" ? view.name
    : view?.type === "paid" ? "סימון ששולם"
    : view?.type === "asset" ? (view.item ? "עדכון" : "מה יש לנו")
    : view?.type === "loanForm" ? (view.item ? "עדכון הלוואה" : "הלוואה או משכנתא")
    : view?.type === "debtForm" ? "עדכון חוב"
    : view?.type === "debt" ? (debt?.person ?? "")
    : view?.type === "loan" ? (loan?.title ?? "")
    : view?.type === "debtPayment" && debt ? (debt.direction === "owed-to-us" ? `${debt.person} החזיר` : `החזרנו ל${debt.person}`)
    : view?.type === "loanPayment" && loan ? `החזר על ${loan.title}`
    : "";

  const empty = assets.length === 0 && summary.rows.length === 0 && summary.maybeDuplicates.length === 0;

  return (
    <div className="s-stack">
      <section className="w-hero" aria-label="סיכום">
        <p className="w-hero-label">מה יש לנו</p>
        <p className="w-hero-amount">{formatMoney(summary.assets)}</p>
        <dl className="w-hero-grid">
          <div>
            <dt>חייבים לנו</dt>
            <dd>{formatMoney(summary.owedToUs)}</dd>
          </div>
          <div>
            <dt>אנחנו חייבים</dt>
            <dd>{formatMoney(summary.weOwe)}</dd>
          </div>
        </dl>
        {summary.monthlyRepayments > 0 && <p className="w-hero-note">החזרים חודשיים: {formatMoney(summary.monthlyRepayments)}</p>}
      </section>

      {access === "view" && <p className="s-hint s-center">אפשר לצפות בלבד. רק מי שקיבל הרשאת עריכה יכול לשנות.</p>}
      {canEdit && staleCount > 0 && (
        <p className="w-nudge" role="status">
          {staleCount === 1 ? "מספר אחד לא עודכן" : `${staleCount} מספרים לא עודכנו`} יותר מחודש. לחיצה על שורה מעדכנת אותה.
        </p>
      )}
      {empty && <Empty icon="⚖️" title="יתרות וחובות" text="חשבונות וחסכונות, כסף שהלוויתם, כסף שלוויתם והלוואות — הכול במקום אחד." />}

      <section className="s-card" aria-labelledby="bal-accounts">
        <header className="s-card-header">
          <h2 id="bal-accounts">חשבונות וחסכונות</h2>
          {canEdit && <button type="button" className="s-text-button" onClick={() => setView({ type: "asset", item: null })}>+ הוספה</button>}
        </header>
        {assets.length === 0 ? (
          <p className="s-calm">עו״ש, חסכונות, השקעות ודירה. מספר אחד לכל אחד, ומעדכנים מדי פעם.</p>
        ) : (
          <ul className="s-list">
            {assets.map((asset) => {
              const type = ASSET_TYPES.find((t) => t.id === asset.assetType);
              return (
                <li key={asset.id}>
                  <button type="button" className="s-row s-row-button" disabled={!canEdit} onClick={() => setView({ type: "asset", item: asset })}>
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

      <section className="s-card" aria-labelledby="bal-debts">
        <header className="s-card-header">
          <h2 id="bal-debts">הלוואות וחובות</h2>
          {canEdit && <button type="button" className="s-text-button" onClick={() => setView({ type: "new" })}>+ רישום חדש</button>}
        </header>

        {summary.maybeDuplicates.map((row) => (
          <div key={row.key} className="w-nudge" role="status">
            <p>
              יש חוב על {row.name} גם ברשומות הישנות ({formatMoney(Math.abs(row.balance))}) וגם ביומן ההלוואות. ייתכן שזה אותו חוב, ולכן הוא עוד לא נספר בסיכום.
            </p>
            {canEdit && row.debt && (
              <div className="s-chips">
                <button type="button" className="s-chip" onClick={() => save({ ...row.debt!, dup: "separate" })}>חוב אחר — לספור</button>
                <button type="button" className="s-chip" onClick={() => save({ ...row.debt!, dup: "same" })}>אותו חוב — להסתיר</button>
                <button type="button" className="s-chip" onClick={() => setView({ type: "debt", id: row.debt!.id })}>לפתוח</button>
              </div>
            )}
          </div>
        ))}

        {summary.rows.length === 0 ? (
          <p className="s-calm">מי חייב לנו, למי אנחנו חייבים והלוואות מהבנק. כשמחזירים — רושמים החזר, והיתרה מתעדכנת.</p>
        ) : (
          <ul className="s-list">
            {summary.rows.map((row) => {
              const toUs = row.balance > 0;
              return (
                <li key={row.key}>
                  <button type="button" className="s-row s-row-button" onClick={() => openRow(row)}>
                    <span className="w-icon" aria-hidden="true">{row.source === "loan" ? "🏠" : toUs ? "↙" : "↗"}</span>
                    <span className="s-row-main">
                      <span className="s-row-title">{row.name}</span>
                      <span className="s-row-sub">
                        {row.source === "loan"
                          ? `הלוואה${row.loan?.monthlyPayment ? ` · ${formatMoney(row.loan.monthlyPayment)} בחודש` : ""}${row.loan?.endMonth ? ` · עד ${monthLabel(row.loan.endMonth)}` : ""}`
                          : row.balance === 0
                            ? "אין חוב פתוח"
                            : toUs ? "חייב לנו" : "אנחנו חייבים"}
                        {row.expected > 0 ? ` · צפוי ${formatShekels(row.expected)}` : ""}
                      </span>
                    </span>
                    <span className={toUs ? "w-value w-value-in" : "w-value w-value-out"}>{formatShekels(Math.abs(row.balance))}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {entries.length > 0 && (
          <button
            type="button"
            className="s-text-button s-center"
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await downloadLoansReport(entries);
              } finally {
                setExporting(false);
              }
            }}
          >
            {exporting ? "מכין…" : "הורדת יומן ההלוואות לאקסל"}
          </button>
        )}
      </section>

      <p className="s-hint s-center">🔒 רק מנהל המשפחה, ומי שהוא נותן לו הרשאה, רואים את האזור הזה.</p>

      {/* One sheet per kind of view: what was typed in one must not make the next one ask before closing. */}
      <Sheet key={view?.type ?? "closed"} open={view !== null} title={title} onClose={close}>
        {view?.type === "new" && (
          <div className="s-form">
            <div className="s-choice-grid">
              <button type="button" className="s-choice l-choice" onClick={() => startWizard("lent")}>
                <span className="s-choice-icon" aria-hidden="true">📤</span>
                <span className="s-choice-label">הלווינו</span>
                <span className="s-choice-hint">נתנו כסף או שילמנו בשבילו</span>
              </button>
              <button type="button" className="s-choice l-choice" onClick={() => startWizard("borrowed")}>
                <span className="s-choice-icon" aria-hidden="true">🤝</span>
                <span className="s-choice-label">לווינו</span>
                <span className="s-choice-hint">קיבלנו כסף שצריך להחזיר</span>
              </button>
              <button type="button" className="s-choice l-choice" onClick={() => startWizard(null, "", "kind")}>
                <span className="s-choice-icon" aria-hidden="true">✅</span>
                <span className="s-choice-label">נרשם החזר</span>
                <span className="s-choice-hint">קיבלנו החזר, או החזרנו</span>
              </button>
              <button type="button" className="s-choice l-choice" onClick={() => setView({ type: "loanForm", item: null })}>
                <span className="s-choice-icon" aria-hidden="true">🏦</span>
                <span className="s-choice-label">הלוואה מהבנק</span>
                <span className="s-choice-hint">הלוואה או משכנתא, עם החזר חודשי</span>
              </button>
            </div>
          </div>
        )}
        {view?.type === "wizard" && (
          <Wizard
            key={view.draft.id}
            draft={view.draft}
            step={view.step}
            editing={view.editing}
            entries={entries}
            onSave={(entry) => {
              saveEntry(entry);
              close();
            }}
            onRemove={
              view.editing
                ? () => {
                    if (window.confirm("למחוק את השורה הזו?")) {
                      removeEntry(view.draft.id);
                      close();
                    }
                  }
                : undefined
            }
          />
        )}
        {view?.type === "person" && (
          <PersonDetail
            name={view.name}
            entries={entries}
            canEdit={canEdit}
            onNew={() => {
              const balance = summary.rows.find((row) => row.key === `ledger:${view.name}`)?.balance ?? 0;
              startWizard(balance < 0 ? "repaid" : "got", view.name, "amount");
            }}
            onOpen={(entry) => setView({ type: "wizard", draft: draftOf(entry), step: "review", editing: true })}
            onPaid={(entry) => setView({ type: "paid", entry })}
          />
        )}
        {view?.type === "paid" && (
          <PaidForm
            entry={view.entry}
            methods={knownMethods(entries)}
            onSave={(date, method) => {
              markPaid(view.entry, date, method);
              setView({ type: "person", name: view.entry.person });
            }}
          />
        )}
        {saveProblem && view && (view.type === "asset" || view.type === "loanForm" || view.type === "debtForm") && (
          <p className="s-detail" role="alert">{saveProblem}</p>
        )}
        {view?.type === "asset" && (
          <AssetForm
            asset={view.item}
            onSave={(item) => {
              if (saveFromForm(item, view.item)) close();
            }}
            onRemove={view.item ? () => removeItem(view.item as Asset) : undefined}
          />
        )}
        {view?.type === "loanForm" && (
          <LoanForm
            loan={view.item}
            onSave={(item) => {
              if (saveFromForm(item, view.item)) close();
            }}
            onRemove={view.item ? () => removeItem(view.item as Loan) : undefined}
          />
        )}
        {view?.type === "debtForm" && (
          <DebtForm
            debt={view.item}
            defaultDirection={view.item.direction}
            onRemove={() => removeItem(view.item)}
            onSave={(next, remindIn) => {
              if (!saveFromForm(next, view.item)) return;
              if (remindIn) addDebtReminder(next, addDays(todayIso(), remindIn), me);
              close();
            }}
          />
        )}
        {view?.type === "debt" && debt && (
          <div className="s-form">
            <p className="l-sentence">
              {debt.direction === "owed-to-us" ? `${debt.person} חייב לנו` : `אנחנו חייבים ל${debt.person}`} {formatMoney(debtLeft(debt))}
            </p>
            <p className="s-hint">
              נרשם ב{new Date(`${debt.since}T12:00:00`).toLocaleDateString("he-IL")}: {formatMoney(debt.amount)}
              {debt.note ? ` · ${debt.note}` : ""}
            </p>
            {canEdit && debtLeft(debt) > 0 && (
              <button type="button" className="s-primary" onClick={() => setView({ type: "debtPayment", id: debt.id })}>
                {debt.direction === "owed-to-us" ? "רישום החזר שקיבלנו" : "רישום החזר שהחזרנו"}
              </button>
            )}
            {debt.payments.length > 0 && (
              <ul className="s-list" aria-label="היסטוריית החזרים">
                {debt.payments.map((payment, index) => (
                  <li key={`${payment.date}-${index}`} className="s-row">
                    <span className="s-row-main"><span className="s-row-title">{formatFriendlyDate(payment.date)}</span></span>
                    <span className="w-value">{formatMoney(payment.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            {canEdit && <button type="button" className="s-text-button s-center" onClick={() => setView({ type: "debtForm", item: debt })}>עריכה</button>}
          </div>
        )}
        {view?.type === "debtPayment" && debt && (
          <PaymentForm
            debt={debt}
            onSave={(amount, date) => {
              addPayment(debt.id, { amount, date });
              setView({ type: "debt", id: debt.id });
            }}
          />
        )}
        {view?.type === "loan" && loan && (
          <div className="s-form">
            <p className="l-sentence">נשאר להחזיר {formatMoney(loan.amount)}{loan.originalAmount ? ` מתוך ${formatMoney(loan.originalAmount)}` : ""}</p>
            <p className="s-hint">
              {loan.monthlyPayment ? `${formatMoney(loan.monthlyPayment)} בחודש` : "בלי החזר חודשי"}
              {loan.endMonth ? ` · עד ${monthLabel(loan.endMonth)}` : ""}
              {loan.autoExpense ? " · ההחזר החודשי נרשם לבד כהוצאה" : ""}
            </p>
            {canEdit && loan.amount > 0 && (
              <button type="button" className="s-primary" onClick={() => setView({ type: "loanPayment", id: loan.id })}>
                רישום החזר
              </button>
            )}
            {(loan.payments?.length ?? 0) > 0 && (
              <ul className="s-list" aria-label="היסטוריית החזרים">
                {loan.payments!.map((payment, index) => (
                  <li key={`${payment.date}-${index}`} className="s-row">
                    <span className="s-row-main"><span className="s-row-title">{formatFriendlyDate(payment.date)}</span></span>
                    <span className="w-value">{formatMoney(payment.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            {canEdit && <button type="button" className="s-text-button s-center" onClick={() => setView({ type: "loanForm", item: loan })}>עריכה</button>}
          </div>
        )}
        {view?.type === "loanPayment" && loan && (
          <LoanPaymentForm
            loan={loan}
            onSave={(amount, date) => {
              addLoanPayment(loan.id, { amount, date });
              setView({ type: "loan", id: loan.id });
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function LoanPaymentForm({ loan, onSave }: { loan: Loan; onSave: (amount: number, date: string) => void }) {
  const [amount, setAmount] = useState(loan.monthlyPayment ? String(Math.min(loan.monthlyPayment, loan.amount)) : "");
  const [date, setDate] = useState(todayIso());
  return (
    <form
      className="s-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(Math.min(loan.amount, parseAmount(amount)), date);
      }}
    >
      <p className="s-detail">נשאר {formatMoney(loan.amount)}.</p>
      <AmountField id="loan-payment-amount" label="כמה הוחזר" value={amount} onChange={setAmount} autoFocus />
      <TextField id="loan-payment-date" label="מתי" value={date} onChange={setDate} type="date" />
      <p className="s-hint">מעדכן את מה שנשאר להחזיר. ההחזר החודשי הקבוע ממשיך להירשם לבד כהוצאה, ואין צורך לרשום אותו כאן.</p>
      <button type="submit" className="s-primary" disabled={!(parseAmount(amount) > 0)}>שמירה</button>
    </form>
  );
}
