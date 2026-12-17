"use client";

import Link from "next/link";
import { useState } from "react";
import { addDays, todayIso } from "@/components/simple/format";
import { Empty, Sheet } from "@/components/simple/ui";
import { useModuleAccess } from "@/components/simple/wealth";
import {
  LOAN_KINDS,
  balanceSentence,
  describeEntry,
  formatLoanDate,
  formatShekels,
  knownMethods,
  knownPeople,
  knownTopics,
  loanTotals,
  newLoanId,
  personBalances,
  topicBalances,
  useLoans,
  type LoanEntry,
  type LoanKind,
} from "@/components/simple/loans";
import { downloadLoansReport, kindLabel } from "@/components/simple/loansReport";

/** The kinds as the card offers them: an expected repayment is two choices, by who pays. */
type Choice = Exclude<LoanKind, "expected"> | "expected-to-us" | "expected-from-us";

const CHOICES: Array<{ id: Choice; label: string; hint: string; icon: string }> = [
  { id: "lent", label: LOAN_KINDS[0].label, hint: LOAN_KINDS[0].hint, icon: "📤" },
  { id: "got", label: LOAN_KINDS[1].label, hint: LOAN_KINDS[1].hint, icon: "📥" },
  { id: "borrowed", label: LOAN_KINDS[2].label, hint: LOAN_KINDS[2].hint, icon: "🤝" },
  { id: "repaid", label: LOAN_KINDS[3].label, hint: LOAN_KINDS[3].hint, icon: "✅" },
  { id: "expected-to-us", label: "החזר צפוי אלינו", hint: "מישהו אמור להחזיר לנו, עוד לא שילם", icon: "⏳" },
  { id: "expected-from-us", label: "החזר צפוי מאיתנו", hint: "אנחנו אמורים להחזיר, עוד לא שילמנו", icon: "⏳" },
];

export type Draft = {
  id: string;
  choice: Choice | null;
  person: string;
  amount: string;
  date: string;
  topic: string;
  method: string;
  via: string;
  note: string;
  createdAt: string;
  closed?: boolean;
};

const STEPS = ["kind", "person", "amount", "date", "topic", "method", "review"] as const;
export type Step = (typeof STEPS)[number];

type View =
  | { type: "wizard"; draft: Draft; step: Step; editing: boolean }
  | { type: "person"; name: string }
  | { type: "paid"; entry: LoanEntry }
  | null;

function parseAmount(value: string): number {
  const number = Number(value.replace(/,/g, "").replace(/[^\d.]/g, ""));
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : 0;
}

function choiceOf(entry: LoanEntry): Choice {
  if (entry.kind !== "expected") return entry.kind;
  return entry.direction === "from-us" ? "expected-from-us" : "expected-to-us";
}

export function blankDraft(person = ""): Draft {
  return { id: newLoanId(), choice: null, person, amount: "", date: todayIso(), topic: "", method: "", via: "", note: "", createdAt: new Date().toISOString() };
}

export function draftOf(entry: LoanEntry): Draft {
  return {
    id: entry.id,
    choice: choiceOf(entry),
    person: entry.person,
    amount: String(entry.amount),
    date: entry.date,
    topic: entry.topic,
    method: entry.method,
    via: entry.via ?? "",
    note: entry.note ?? "",
    createdAt: entry.createdAt,
    closed: entry.closed,
  };
}

function entryOf(draft: Draft): LoanEntry {
  const choice = draft.choice ?? "lent";
  const expected = choice === "expected-to-us" || choice === "expected-from-us";
  return {
    id: draft.id,
    kind: expected ? "expected" : choice,
    ...(expected ? { direction: choice === "expected-to-us" ? ("to-us" as const) : ("from-us" as const), closed: draft.closed ?? false } : {}),
    person: draft.person.trim(),
    topic: draft.topic.trim(),
    amount: parseAmount(draft.amount),
    date: draft.date,
    method: draft.method.trim() || "לא ידוע",
    ...(draft.via.trim() ? { via: draft.via.trim() } : {}),
    ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    createdAt: draft.createdAt,
    updatedAt: draft.createdAt,
  };
}

function dateText(date: string) {
  return formatLoanDate(date) || "אין תאריך";
}

function signedClass(entry: LoanEntry) {
  if (entry.kind === "expected") return "l-amount l-amount-muted";
  return entry.kind === "lent" || entry.kind === "repaid" ? "l-amount l-amount-out" : "l-amount l-amount-in";
}

/** One question at a time, then a sentence that says what will be saved. */
export function Wizard({
  draft: initial,
  step: initialStep,
  editing,
  entries,
  onSave,
  onRemove,
}: {
  draft: Draft;
  step: Step;
  editing: boolean;
  entries: LoanEntry[];
  onSave: (entry: LoanEntry) => void;
  onRemove?: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [step, setStep] = useState<Step>(initialStep);
  const [newPerson, setNewPerson] = useState(false);
  const [otherDate, setOtherDate] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const index = STEPS.indexOf(step);
  const next = () => setStep(STEPS[Math.min(index + 1, STEPS.length - 1)]);
  const back = () => setStep(STEPS[Math.max(index - 1, 0)]);
  const people = knownPeople(entries);
  const topics = draft.person ? knownTopics(entries, draft.person.trim()) : [];
  const methods = knownMethods(entries);
  const amount = parseAmount(draft.amount);
  const today = todayIso();
  const yesterday = addDays(today, -1);

  const progress = (
    <p className="l-progress" aria-live="polite">
      שלב {index + 1} מתוך {STEPS.length}
    </p>
  );
  const backButton = index > 0 && (
    <button type="button" className="s-text-button" onClick={back}>
      → חזרה
    </button>
  );

  if (step === "kind") {
    return (
      <div className="s-form">
        {progress}
        <p className="l-question">מה קרה?</p>
        <div className="s-choice-grid">
          {CHOICES.map((choice) => (
            <button
              key={choice.id}
              type="button"
              className="s-choice l-choice"
              data-active={draft.choice === choice.id ? "true" : undefined}
              onClick={() => {
                set({ choice: choice.id });
                next();
              }}
            >
              <span className="s-choice-icon" aria-hidden="true">{choice.icon}</span>
              <span className="s-choice-label">{choice.label}</span>
              <span className="s-choice-hint">{choice.hint}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (step === "person") {
    const showInput = newPerson || people.length === 0;
    return (
      <div className="s-form">
        {progress}
        <p className="l-question">עם מי?</p>
        {people.length > 0 && (
          <div className="s-chips">
            {people.map((name) => (
              <button
                key={name}
                type="button"
                className="s-chip"
                data-active={draft.person === name ? "true" : undefined}
                onClick={() => {
                  set({ person: name });
                  setNewPerson(false);
                  next();
                }}
              >
                {name}
              </button>
            ))}
            <button type="button" className="s-chip" data-active={newPerson ? "true" : undefined} onClick={() => { setNewPerson(true); set({ person: "" }); }}>
              + מישהו חדש
            </button>
          </div>
        )}
        {showInput && (
          <label className="w-field" htmlFor="loan-person">
            <span className="s-label">שם</span>
            <input id="loan-person" className="s-input" value={draft.person} onChange={(e) => set({ person: e.target.value })} autoFocus placeholder="למשל: דני" />
          </label>
        )}
        {showInput && (
          <button type="button" className="s-primary" disabled={!draft.person.trim()} onClick={next}>
            המשך
          </button>
        )}
        {backButton}
      </div>
    );
  }

  if (step === "amount") {
    return (
      <form className="s-form" onSubmit={(e) => { e.preventDefault(); if (amount > 0) next(); }}>
        {progress}
        <p className="l-question">כמה כסף?</p>
        <label className="w-field" htmlFor="loan-amount">
          <span className="s-label">סכום</span>
          <span className="w-amount">
            <span aria-hidden="true">₪</span>
            <input id="loan-amount" inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} autoFocus />
          </span>
        </label>
        <button type="submit" className="s-primary" disabled={!(amount > 0)}>המשך</button>
        {backButton}
      </form>
    );
  }

  if (step === "date") {
    const pick = (date: string) => {
      set({ date });
      setOtherDate(false);
      next();
    };
    const custom = otherDate || (draft.date !== today && draft.date !== yesterday && draft.date !== "");
    return (
      <div className="s-form">
        {progress}
        <p className="l-question">מתי?</p>
        <div className="s-chips">
          <button type="button" className="s-chip" data-active={draft.date === today && !custom ? "true" : undefined} onClick={() => pick(today)}>היום</button>
          <button type="button" className="s-chip" data-active={draft.date === yesterday && !custom ? "true" : undefined} onClick={() => pick(yesterday)}>אתמול</button>
          <button type="button" className="s-chip" data-active={custom ? "true" : undefined} onClick={() => setOtherDate(true)}>תאריך אחר</button>
          <button type="button" className="s-chip" data-active={draft.date === "" ? "true" : undefined} onClick={() => pick("")}>לא זוכר</button>
        </div>
        {custom && (
          <>
            <label className="w-field" htmlFor="loan-date">
              <span className="s-label">תאריך</span>
              <input id="loan-date" className="s-input" type="date" value={draft.date} max={today} onChange={(e) => set({ date: e.target.value })} />
            </label>
            <button type="button" className="s-primary" disabled={!draft.date} onClick={next}>המשך</button>
          </>
        )}
        {backButton}
      </div>
    );
  }

  if (step === "topic") {
    return (
      <form className="s-form" onSubmit={(e) => { e.preventDefault(); next(); }}>
        {progress}
        <p className="l-question">על מה?</p>
        <p className="s-hint">החזר על נושא מסוים מוריד מהחוב של אותו נושא. אפשר להשאיר ריק.</p>
        {topics.length > 0 && (
          <div className="s-chips">
            {topics.map((topic) => (
              <button key={topic} type="button" className="s-chip" data-active={draft.topic === topic ? "true" : undefined} onClick={() => { set({ topic }); next(); }}>
                {topic}
              </button>
            ))}
          </div>
        )}
        <label className="w-field" htmlFor="loan-topic">
          <span className="s-label">נושא</span>
          <input id="loan-topic" className="s-input" value={draft.topic} onChange={(e) => set({ topic: e.target.value })} placeholder="למשל: תיקון רכב" />
        </label>
        <button type="submit" className="s-primary">{draft.topic.trim() ? "המשך" : "בלי נושא, המשך"}</button>
        {backButton}
      </form>
    );
  }

  if (step === "method") {
    return (
      <form className="s-form" onSubmit={(e) => { e.preventDefault(); next(); }}>
        {progress}
        <p className="l-question">איך שולם?</p>
        <div className="s-chips">
          {methods.map((method) => (
            <button key={method} type="button" className="s-chip" data-active={draft.method === method ? "true" : undefined} onClick={() => set({ method })}>
              {method}
            </button>
          ))}
        </div>
        <label className="w-field" htmlFor="loan-method">
          <span className="s-label">או לכתוב אחרת</span>
          <input id="loan-method" className="s-input" value={methods.includes(draft.method) ? "" : draft.method} onChange={(e) => set({ method: e.target.value })} placeholder="למשל: אשראי של רותי" />
        </label>
        <label className="w-field" htmlFor="loan-via">
          <span className="s-label">מישהו אחר העביר את הכסף בפועל? (לא חובה)</span>
          <input id="loan-via" className="s-input" value={draft.via} onChange={(e) => set({ via: e.target.value })} />
        </label>
        <label className="w-field" htmlFor="loan-note">
          <span className="s-label">הערה (לא חובה)</span>
          <input id="loan-note" className="s-input" value={draft.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
        <button type="submit" className="s-primary">המשך</button>
        {backButton}
      </form>
    );
  }

  // Review: the sentence, the facts, and what it does to the balance.
  const entry = entryOf(draft);
  const before = personBalances(entries.filter((e) => e.id !== entry.id)).find((row) => row.person === entry.person)?.balance ?? 0;
  const after = personBalances([...entries.filter((e) => e.id !== entry.id), entry]).find((row) => row.person === entry.person)?.balance ?? 0;
  const ready = Boolean(draft.choice && entry.person && entry.amount > 0);
  const rows: Array<[string, string, Step]> = [
    ["מה קרה", kindLabel(entry), "kind"],
    ["עם מי", entry.person || "חסר", "person"],
    ["סכום", entry.amount > 0 ? formatShekels(entry.amount) : "חסר", "amount"],
    ["מתי", dateText(entry.date), "date"],
    ["על מה", entry.topic || "כללי", "topic"],
    ["איך שולם", entry.method + (entry.via ? `, דרך ${entry.via}` : ""), "method"],
  ];
  return (
    <div className="s-form">
      {progress}
      <p className="l-sentence">{describeEntry(entry, formatShekels)}</p>
      <dl className="l-review">
        {rows.map(([label, value, target]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value}
              <button type="button" className="s-text-button" onClick={() => setStep(target)}>שינוי</button>
            </dd>
          </div>
        ))}
        {entry.note && (
          <div>
            <dt>הערה</dt>
            <dd>{entry.note}</dd>
          </div>
        )}
      </dl>
      {ready && (
        <p className="l-effect">
          {entry.kind === "expected"
            ? "זו תזכורת בלבד ולא משנה את היתרה. כשישולם, מסמנים ״שולם״."
            : `לפני: ${balanceSentence(entry.person, before, formatShekels)}. אחרי: ${balanceSentence(entry.person, after, formatShekels)}.`}
        </p>
      )}
      <button type="button" className="s-primary" disabled={!ready} onClick={() => onSave(entry)}>
        {editing ? "שמירת השינויים" : "שמירה"}
      </button>
      {backButton}
      {onRemove && (
        <button type="button" className="s-danger" onClick={onRemove}>מחיקת השורה</button>
      )}
    </div>
  );
}

export function PaidForm({ entry, methods, onSave }: { entry: LoanEntry; methods: string[]; onSave: (date: string, method: string) => void }) {
  const [date, setDate] = useState(todayIso());
  const [method, setMethod] = useState(methods[0] ?? "לא ידוע");
  return (
    <form className="s-form" onSubmit={(e) => { e.preventDefault(); onSave(date, method); }}>
      <p className="l-sentence">{describeEntry(entry, formatShekels)}. שולם?</p>
      <label className="w-field" htmlFor="paid-date">
        <span className="s-label">מתי שולם</span>
        <input id="paid-date" className="s-input" type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
      </label>
      <div className="s-chips">
        {methods.map((option) => (
          <button key={option} type="button" className="s-chip" data-active={method === option ? "true" : undefined} onClick={() => setMethod(option)}>
            {option}
          </button>
        ))}
      </div>
      <p className="s-hint">נרשם החזר בסכום הזה, והתזכורת נסגרת.</p>
      <button type="submit" className="s-primary" disabled={!date}>כן, שולם</button>
    </form>
  );
}

export function EntryRow({ entry, onOpen, disabled }: { entry: LoanEntry; onOpen: () => void; disabled: boolean }) {
  return (
    <li>
      <button type="button" className="s-row s-row-button" disabled={disabled} onClick={onOpen}>
        <span className="s-row-main">
          <span className="s-row-title">{describeEntry(entry, formatShekels)}</span>
          <span className="s-row-sub" data-stale={entry.date ? undefined : "true"}>
            {[dateText(entry.date), entry.topic, entry.method, entry.kind === "expected" ? (entry.closed ? "שולם" : "עוד לא שולם") : ""].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className={signedClass(entry)}>{formatShekels(entry.amount)}</span>
      </button>
    </li>
  );
}

export default function LoansScreen() {
  const access = useModuleAccess("wealth", "none");
  const { entries, save, remove, markPaid } = useLoans();
  const [view, setView] = useState<View>(null);
  const [showAll, setShowAll] = useState(false);
  const [exporting, setExporting] = useState(false);
  const canEdit = access === "edit";

  if (access === null) return <p className="s-calm">טוען…</p>;

  if (access === "none") {
    return (
      <div className="s-stack">
        <Empty icon="🔒" title="האזור הזה פרטי" text="מנהל המשפחה יכול לפתוח לך אותו במסך ״בני המשפחה והרשאות״, בהרשאה של יתרות וחובות." />
        <Link href="/finance" className="s-text-button s-center">חזרה לכספים</Link>
      </div>
    );
  }

  const startNew = (person = "") => setView({ type: "wizard", draft: blankDraft(person), step: "kind", editing: false });
  const openEntry = (entry: LoanEntry) => setView({ type: "wizard", draft: draftOf(entry), step: "review", editing: true });

  const wizard =
    view?.type === "wizard" ? (
      <Sheet open title={view.editing ? "עריכת שורה" : "רישום חדש"} onClose={() => setView(null)}>
        <Wizard
          key={view.draft.id}
          draft={view.draft}
          step={view.step}
          editing={view.editing}
          entries={entries}
          onSave={(entry) => {
            save(entry);
            setView(null);
          }}
          onRemove={
            view.editing
              ? () => {
                  if (window.confirm("למחוק את השורה הזו?")) {
                    remove(view.draft.id);
                    setView(null);
                  }
                }
              : undefined
          }
        />
      </Sheet>
    ) : null;

  if (entries.length === 0) {
    return (
      <div className="s-stack">
        <Empty icon="🤝" title="הלוואות וחובות פרטיים" text="כאן רושמים כסף שהלוויתם לאנשים, החזרים שקיבלתם, ולמי אתם חייבים. כל רישום הוא כרטיס קצר של כמה שאלות." />
        {canEdit && (
          <button type="button" className="s-primary" onClick={() => startNew()}>
            רישום ראשון
          </button>
        )}
        {wizard}
      </div>
    );
  }

  const totals = loanTotals(entries);
  const people = personBalances(entries);
  const undated = entries.filter((entry) => !entry.date).length;
  const sorted = [...entries].sort((a, b) => (b.date || "0000").localeCompare(a.date || "0000") || b.createdAt.localeCompare(a.createdAt));
  const visible = showAll ? sorted : sorted.slice(0, 8);

  return (
    <div className="s-stack">
      <section className="w-hero" aria-label="סיכום">
        <p className="w-hero-label">חייבים לנו</p>
        <p className="w-hero-amount">{formatShekels(totals.owedToUs)}</p>
        <dl className="w-hero-grid">
          <div>
            <dt>אנחנו חייבים</dt>
            <dd>{formatShekels(totals.weOwe)}</dd>
          </div>
          <div>
            <dt>חובות פתוחים</dt>
            <dd>{totals.open}</dd>
          </div>
        </dl>
        {(totals.expectedToUs > 0 || totals.expectedFromUs > 0) && (
          <p className="w-hero-note">
            צפוי להגיע: {formatShekels(totals.expectedToUs)}
            {totals.expectedFromUs > 0 ? ` · צפוי לצאת: ${formatShekels(totals.expectedFromUs)}` : ""}
          </p>
        )}
      </section>

      {access === "view" && <p className="s-hint s-center">אפשר לצפות בלבד. רק מי שקיבל הרשאת עריכה יכול לשנות.</p>}
      {undated > 0 && (
        <p className="w-nudge" role="status">
          {undated === 1 ? "שורה אחת בלי תאריך." : `${undated} שורות בלי תאריך.`} אפשר להשלים כשנזכרים, בלחיצה על השורה.
        </p>
      )}

      {canEdit && (
        <button type="button" className="s-primary" onClick={() => startNew()}>
          + רישום חדש
        </button>
      )}

      <section className="s-card">
        <header className="s-card-header">
          <h2>לפי אנשים</h2>
        </header>
        <ul className="s-list">
          {people.map((row) => (
            <li key={row.person}>
              <button type="button" className="s-row s-row-button" onClick={() => setView({ type: "person", name: row.person })}>
                <span className="s-row-main">
                  <span className="s-row-title">{row.person}</span>
                  <span className="s-row-sub">
                    {balanceSentence(row.person, row.balance, formatShekels)}
                    {row.expectedToUs > 0 ? ` · צפוי ${formatShekels(row.expectedToUs)}` : ""}
                  </span>
                </span>
                <span className={row.balance > 0 ? "l-amount l-amount-in" : row.balance < 0 ? "l-amount l-amount-out" : "l-amount l-amount-muted"}>
                  {formatShekels(Math.abs(row.balance))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="s-card">
        <header className="s-card-header">
          <h2>כל התנועות</h2>
          <button
            type="button"
            className="s-text-button"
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
            {exporting ? "מכין…" : "הורדה לאקסל"}
          </button>
        </header>
        <ul className="s-list">
          {visible.map((entry) => (
            <EntryRow key={entry.id} entry={entry} disabled={!canEdit} onOpen={() => openEntry(entry)} />
          ))}
        </ul>
        {sorted.length > visible.length && (
          <button type="button" className="s-text-button s-center" onClick={() => setShowAll(true)}>
            להציג את כל {sorted.length} השורות
          </button>
        )}
      </section>

      {view?.type === "person" && (
        <Sheet open title={view.name} onClose={() => setView(null)}>
          <PersonDetail
            name={view.name}
            entries={entries}
            canEdit={canEdit}
            onNew={() => startNew(view.name)}
            onOpen={openEntry}
            onPaid={(entry) => setView({ type: "paid", entry })}
          />
        </Sheet>
      )}

      {view?.type === "paid" && (
        <Sheet open title="סימון ששולם" onClose={() => setView(null)}>
          <PaidForm
            entry={view.entry}
            methods={knownMethods(entries)}
            onSave={(date, method) => {
              markPaid(view.entry, date, method);
              setView({ type: "person", name: view.entry.person });
            }}
          />
        </Sheet>
      )}

      {wizard}
    </div>
  );
}

export function PersonDetail({
  name,
  entries,
  canEdit,
  onNew,
  onOpen,
  onPaid,
}: {
  name: string;
  entries: LoanEntry[];
  canEdit: boolean;
  onNew: () => void;
  onOpen: (entry: LoanEntry) => void;
  onPaid: (entry: LoanEntry) => void;
}) {
  const mine = entries
    .filter((entry) => entry.person.trim() === name)
    .sort((a, b) => (b.date || "0000").localeCompare(a.date || "0000") || b.createdAt.localeCompare(a.createdAt));
  const balance = personBalances(mine)[0]?.balance ?? 0;
  const topics = topicBalances(entries, name).filter((row) => row.topic || row.balance !== 0);
  const open = mine.filter((entry) => entry.kind === "expected" && !entry.closed);
  const [exporting, setExporting] = useState(false);

  return (
    <div className="s-form">
      <p className="l-sentence">{balanceSentence(name, balance, formatShekels)}</p>
      {topics.length > 1 && (
        <dl className="l-review">
          {topics.map((row) => (
            <div key={row.topic || "כללי"}>
              <dt>{row.topic || "כללי"}</dt>
              <dd>{row.balance === 0 ? "סגור" : `${row.balance > 0 ? "חייב לנו" : "אנחנו חייבים"} ${formatShekels(Math.abs(row.balance))}`}</dd>
            </div>
          ))}
        </dl>
      )}
      {open.map((entry) => (
        <div key={entry.id} className="l-expected">
          <span>{describeEntry(entry, formatShekels)}{entry.topic ? ` (${entry.topic})` : ""}</span>
          {canEdit && (
            <button type="button" className="s-text-button" onClick={() => onPaid(entry)}>
              שולם
            </button>
          )}
        </div>
      ))}
      {canEdit && (
        <button type="button" className="s-primary" onClick={onNew}>
          + רישום חדש עם {name}
        </button>
      )}
      <button
        type="button"
        className="s-text-button s-center"
        disabled={exporting}
        onClick={async () => {
          setExporting(true);
          try {
            await downloadLoansReport(entries, name);
          } finally {
            setExporting(false);
          }
        }}
      >
        {exporting ? "מכין…" : `הורדת דוח של ${name} (Excel)`}
      </button>
      <ul className="s-list">
        {mine.map((entry) => (
          <EntryRow key={entry.id} entry={entry} disabled={!canEdit} onOpen={() => onOpen(entry)} />
        ))}
      </ul>
    </div>
  );
}
