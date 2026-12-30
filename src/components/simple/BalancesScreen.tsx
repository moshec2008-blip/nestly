"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMyName } from "@/components/simple/data";
import { addDays, formatMoney, todayIso } from "@/components/simple/format";
import { Empty, Sheet } from "@/components/simple/ui";
import { Icon } from "@/components/simple/icons";
import { RecordChoice } from "@/components/simple/RecordChoice";
import { ledgerPages, loanProgress, summarizeBalances, type BalanceRow } from "@/components/simple/balances";
import { useLoans, formatLoanDate, formatShekels, knownMethods, type LoanEntry } from "@/components/simple/loans";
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

const DAY_MONTH = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "long" });
const DAY_MONTH_YEAR = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "long", year: "numeric" });

/** "10 בנובמבר", with the year when it is not this one. */
function dayMonth(iso: string) {
  const day = iso.slice(0, 10);
  return (day.slice(0, 4) === todayIso().slice(0, 4) ? DAY_MONTH : DAY_MONTH_YEAR).format(new Date(`${day}T12:00:00`));
}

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
 * A family ledger: the totals on the cover, then a page for accounts, a page for
 * people (from the loans ledger and the older private debts) and one for the bank.
 */
export default function BalancesScreen() {
  const access = useModuleAccess("wealth", "none");
  const { items, save, remove, addPayment, addLoanPayment } = useWealth();
  const { entries, save: saveEntry, remove: removeEntry, markPaid } = useLoans();
  const me = useMyName();
  const [view, setView] = useState<View>(null);
  const [exporting, setExporting] = useState(false);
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
  const pages = ledgerPages(summary.rows);
  const close = () => setView(null);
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

  return (
    <div className="s-stack">
      <div className="b-book">
        <section className="b-cover" aria-label="סיכום">
          <div className="b-label">
            <p>מה יש לנו, לפני החובות</p>
            <p className="b-total">{formatMoney(summary.assets)}</p>
          </div>
          <dl className="b-two" data-long={Math.max(summary.owedToUs, summary.weOwe) >= 1_000_000 ? "true" : undefined}>
            <div>
              <Icon name="homeIn" size={28} />
              <dt>חייבים לנו</dt>
              <dd>{formatMoney(summary.owedToUs)}</dd>
            </div>
            <div>
              <Icon name="homeOut" size={28} />
              <dt>אנחנו חייבים</dt>
              <dd>{formatMoney(summary.weOwe)}</dd>
            </div>
          </dl>
          {(canEdit || summary.monthlyRepayments > 0) && (
            <div className="b-act">
              {canEdit && <button type="button" className="b-new" onClick={() => setView({ type: "new" })}>+ רישום חדש</button>}
              {summary.monthlyRepayments > 0 && (
                <p>החזרים לבנקים <strong>{formatMoney(summary.monthlyRepayments)} בחודש</strong></p>
              )}
            </div>
          )}
          {access === "view" && <p className="b-view">אפשר לצפות בלבד. רק מי שקיבל הרשאת עריכה יכול לשנות.</p>}
        </section>

        <div className="b-pages">
          <section className="b-page" data-page="accounts" aria-labelledby="bal-accounts">
            <header>
              <h2 id="bal-accounts">חשבונות וחסכונות</h2>
              {canEdit && <button type="button" onClick={() => setView({ type: "asset", item: null })}>+ הוספה</button>}
            </header>
            {assets.length === 0 ? (
              <p className="b-note">עו״ש, חסכונות, השקעות ודירה. מספר אחד לכל אחד, ומעדכנים מדי פעם.</p>
            ) : (
              <ul>
                {assets.map((asset) => {
                  const type = ASSET_TYPES.find((t) => t.id === asset.assetType)?.label;
                  const stale = isStale(asset.updatedAt);
                  return (
                    <li key={asset.id} data-stale={stale ? "true" : undefined}>
                      <button type="button" className="b-row" disabled={!canEdit} onClick={() => setView({ type: "asset", item: asset })}>
                        <span className="b-main">
                          <strong>{asset.title}</strong>
                          {stale ? <small><mark>לעדכן</mark>{type}, מ־{dayMonth(asset.updatedAt)}</small> : <small>{type}, {updatedText(asset.updatedAt)}</small>}
                        </span>
                        <span className="b-sum">{formatMoney(asset.amount)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="b-page" data-page="people" aria-labelledby="bal-debts">
            <header>
              <h2 id="bal-debts">אנשים וגמ״חים</h2>
            </header>
            {summary.maybeDuplicates.map((row) => (
              <div key={row.key} className="b-ask" role="status">
                <p>
                  יש חוב על {row.name} גם ברשומות הישנות ({formatMoney(Math.abs(row.balance))}) וגם ביומן ההלוואות. ייתכן שזה אותו חוב, ולכן הוא עוד לא נספר בסיכום.
                </p>
                {canEdit && row.debt && (
                  <div>
                    <button type="button" onClick={() => save({ ...row.debt!, dup: "separate" })}>חוב אחר, לספור</button>
                    <button type="button" onClick={() => save({ ...row.debt!, dup: "same" })}>אותו חוב, להסתיר</button>
                    <button type="button" onClick={() => setView({ type: "debt", id: row.debt!.id })}>לפתוח</button>
                  </div>
                )}
              </div>
            ))}
            {pages.toUs.length + pages.fromUs.length === 0 && (
              <p className="b-note">מי חייב לנו ולמי אנחנו חייבים. כשמחזירים, רושמים החזר והיתרה מתעדכנת.</p>
            )}
            {([["homeIn", "חייבים לנו", pages.toUs], ["homeOut", "אנחנו חייבים", pages.fromUs]] as const).map(([icon, label, rows]) =>
              rows.length === 0 ? null : (
                <div key={label} className="b-side">
                  <h3><Icon name={icon} size={28} />{label}</h3>
                  <ul>
                    {rows.map((row) => (
                      <li key={row.key}>
                        <button type="button" className="b-row" onClick={() => openRow(row)}>
                          <span className="b-main">
                            <strong>{row.name}</strong>
                            {row.balance === 0 && <small>אין חוב פתוח</small>}
                            {row.expected > 0 && <small>צפוי להחזיר {formatShekels(row.expected)}</small>}
                          </span>
                          <span className="b-sum">{formatShekels(Math.abs(row.balance))}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ),
            )}
          </section>

          <section className="b-page" data-page="bank" aria-labelledby="bal-bank">
            <header>
              <h2 id="bal-bank">הלוואות מהבנק</h2>
            </header>
            {pages.bank.length === 0 ? (
              <p className="b-note">הלוואה או משכנתא, וכמה נשאר להחזיר.</p>
            ) : (
              <ul>
                {pages.bank.map((row) => {
                  const loan = row.loan!;
                  const progress = loanProgress(loan);
                  const terms = [
                    loan.monthlyPayment ? `${formatMoney(loan.monthlyPayment)} בחודש` : "",
                    loan.endMonth ? `עד ${monthLabel(loan.endMonth)}` : "",
                  ].filter(Boolean).join(", ");
                  return (
                    <li key={row.key}>
                      <button type="button" className="b-row" onClick={() => openRow(row)}>
                        <span className="b-main">
                          <strong>{row.name}</strong>
                          {terms && <small>{terms}</small>}
                        </span>
                        <span className="b-sum">{formatShekels(loan.amount)}</span>
                        {progress && (
                          <span className="b-paid">
                            <span aria-hidden="true"><span style={{ width: `${progress.percent}%` }} /></span>
                            <small>הוחזרו {formatMoney(progress.repaid)} מתוך {formatMoney(progress.original)}</small>
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      <footer className="b-foot">
        {entries.length > 0 && (
          <button
            type="button"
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
        <p>רק מנהל המשפחה, ומי שקיבל ממנו הרשאה, רואים את המסך הזה.</p>
      </footer>

      {/* One sheet per kind of view: what was typed in one must not make the next one ask before closing. */}
      <Sheet key={view?.type ?? "closed"} open={view !== null} title={title} onClose={close}>
        {view?.type === "new" && (
          <div className="s-form">
            <div>
              <RecordChoice icon="homeOut" label="הלווינו" hint="נתנו כסף או שילמנו בשבילו" onClick={() => startWizard("lent")} />
              <RecordChoice icon="homeIn" label="לווינו" hint="קיבלנו כסף שצריך להחזיר" onClick={() => startWizard("borrowed")} />
              <RecordChoice icon="tick" label="נרשם החזר" hint="קיבלנו החזר, או החזרנו" onClick={() => startWizard(null, "", "kind")} />
              <RecordChoice icon="bank" label="הלוואה מהבנק" hint="הלוואה או משכנתא, עם החזר חודשי" onClick={() => setView({ type: "loanForm", item: null })} />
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
        {view?.type === "asset" && (
          <AssetForm
            asset={view.item}
            onSave={(item) => {
              save(item);
              close();
            }}
            onRemove={view.item ? () => removeItem(view.item as Asset) : undefined}
          />
        )}
        {view?.type === "loanForm" && (
          <LoanForm
            loan={view.item}
            onSave={(item) => {
              save(item);
              close();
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
              save(next);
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
              נרשם ב־{formatLoanDate(debt.since) || "תאריך לא ידוע"}: {formatMoney(debt.amount)}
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
                    <span className="s-row-main"><span className="s-row-title">{formatLoanDate(payment.date) || "אין תאריך"}</span></span>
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
                    <span className="s-row-main"><span className="s-row-title">{formatLoanDate(payment.date) || "אין תאריך"}</span></span>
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
