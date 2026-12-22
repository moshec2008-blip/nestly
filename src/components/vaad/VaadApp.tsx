"use client";

import { useEffect, useState } from "react";
import { todayIso } from "@/components/simple/format";
import { Icon, type IconName } from "@/components/simple/icons";
import { Empty, Sheet } from "@/components/simple/ui";
import { markPaid, SheetContent, viewTitle, type View } from "@/components/vaad/sheets";
import House from "@/components/vaad/House";
import Neighbour, { notesCount, STATUS } from "@/components/vaad/Neighbour";
import { createPageBackend, secretCode } from "@/lib/vaad/pageBackend";
import {
  balance, collectedIn, coverage, debtors, fund, isCurrent, monthIndex, monthOf, owes, projectStatus, total, unread,
  type Account, type Books,
} from "@/lib/vaad/model";
import { day, debtSpan, money, monthName, monthShort } from "@/lib/vaad/texts";
import { change, useVaad, type Vaad } from "@/lib/vaad/useVaad";

type Tab = "dues" | "cash" | "faults" | "neighbours" | "more";
const TABS: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: "dues", label: "גבייה", icon: "users" },
  { id: "cash", label: "קופה", icon: "coins" },
  { id: "faults", label: "תקלות", icon: "clock" },
  { id: "neighbours", label: "שכנים", icon: "send" },
  { id: "more", label: "הבניין", icon: "file" },
];

type ScreenProps = { books: Books; month: string; open: (view: View) => void };

export default function VaadApp() {
  const vaad = useVaad(createPageBackend);
  const [tab, setTab] = useState<Tab>("dues");
  const [view, setView] = useState<View | null>(null);
  const [message, setMessage] = useState<{ text: string; undo?: () => void } | null>(null);
  // The demo shows both sides: the committee, and one apartment as its resident sees it.
  const [asNeighbour, setAsNeighbour] = useState(false);
  const { books } = vaad;

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), message.undo ? 7000 : 3500);
    return () => window.clearTimeout(timer);
  }, [message]);

  const month = todayIso().slice(0, 7);
  const done = (text: string, undo?: () => void) => { setView(null); setMessage({ text, undo }); };
  const waiting = books ? unread(books, "resident").length : 0;
  return (
    <div className="s-app v-app" dir="rtl" lang="he">
      <header className="s-topbar">
        <p className="v-demo">
          {!books ? "\u00a0" : secretCode() ? "נתוני אמת, לא להעביר הלאה. שינויים לא נשמרים." : "הדגמה, נתונים בדויים. שום דבר לא נשמר."}
        </p>
        <div className="s-topbar-inner">
          <div className="s-title-wrap">
            <h1 className="s-title">ה־216</h1>
            <p className="s-tagline">{books ? `ועד הבית${books.building.name === "ה־216" ? "" : ` · ${books.building.name}`}` : vaad.failed ? "" : "טוען…"}</p>
          </div>
          <div className="s-segmented v-segmented" role="group" aria-label="תצוגה">
            {[false, true].map((value) => (
              <button key={String(value)} type="button" aria-pressed={asNeighbour === value} data-active={asNeighbour === value} onClick={() => { setAsNeighbour(value); window.scrollTo(0, 0); }}>{value ? "שכן" : "ועד"}</button>
            ))}
          </div>
        </div>
      </header>

      <main className="s-main" id="main-content">
        {!books && vaad.failed && (
          <section className="s-card v-summary" role="alert">
            <strong className="v-small">הקישור לא נפתח</strong>
            <p>אולי פג התוקף שלו, או שאין כרגע חיבור לאינטרנט.</p>
            <button type="button" className="s-text-button" onClick={() => window.location.reload()}>לנסות שוב</button>
          </section>
        )}
        {books && asNeighbour && <Neighbour books={books} month={month} save={vaad.save} />}
        {books && !asNeighbour && (
          <div className="s-stack">
            {tab === "dues" && <Dues books={books} month={month} open={setView} paid={(account) => void markPaid({ vaad, books, month, done }, account)} />}
            {tab === "cash" && <Cash books={books} month={month} open={setView} />}
            {tab === "faults" && <Faults books={books} month={month} open={setView} />}
            {tab === "neighbours" && <Neighbours books={books} month={month} open={setView} save={vaad.save} saveBuilding={vaad.saveBuilding} />}
            {tab === "more" && (
              <More books={books} month={month} open={setView} buildings={vaad.buildings} onSwitch={(id) => void vaad.refresh(id).then(() => setTab("dues"))} />
            )}
          </div>
        )}
      </main>

      {!asNeighbour && <nav className="s-tabbar" aria-label="ניווט ראשי">
        <div className="s-tabbar-inner v-tabs">
          {TABS.map((item) => (
            <button key={item.id} type="button" className="s-tab" aria-current={tab === item.id ? "page" : undefined} onClick={() => { setTab(item.id); window.scrollTo(0, 0); }}>
              <Icon name={item.icon} size={24} />
              <span>{item.label}{item.id === "neighbours" && waiting > 0 && <em className="v-badge" aria-label={`${waiting} הודעות חדשות`}>{waiting}</em>}</span>
            </button>
          ))}
        </div>
      </nav>}

      <div className="v-toast" role="status" data-open={message ? "true" : undefined}>
        {message?.text}
        {message?.undo && <button type="button" onClick={() => { message.undo?.(); setMessage(null); }}>ביטול</button>}
      </div>

      <Sheet open={Boolean(books && view)} title={books && view ? viewTitle(view, books) : ""} onClose={() => setView(null)}>
        {books && view && (
          <SheetContent
            key={JSON.stringify(view)}
            view={view}
            vaad={vaad}
            books={books}
            month={month}
            go={setView}
            done={done}
          />
        )}
      </Sheet>
    </div>
  );
}

function Dues({ books, month, open, paid }: ScreenProps & { paid: (account: Account) => void }) {
  const [mode, setMode] = useState<"building" | "table">("building");
  const list = debtors(books, month);
  const current = books.accounts.filter(isCurrent);
  const paidUp = current.filter((account) => !owes(balance(books, account, month))).length;

  return (
    <>
      <section className="s-card v-summary">
        <p>נשאר לגבות</p>
        <strong>{money(total(list, (item) => item.amount))}</strong>
        <p>{paidUp} מתוך {current.length} דירות בלי חוב · נגבה ב{monthName(month)}: {money(collectedIn(books, month))}</p>
      </section>

      <div className="s-segmented v-segmented">
        <button type="button" aria-pressed={mode === "building"} data-active={mode === "building"} onClick={() => setMode("building")}>הבניין</button>
        <button type="button" aria-pressed={mode === "table"} data-active={mode === "table"} onClick={() => setMode("table")}>טבלה חודשית</button>
      </div>

      {current.length === 0 ? (
        <Empty icon="🏢" title="עוד אין דירות" text="מוסיפים אותן בלשונית הבניין" />
      ) : mode === "building" ? (
        <House books={books} month={month} onOpen={(id) => open({ type: "account", id })} />
      ) : (
        <Table books={books} month={month} open={open} />
      )}

      <section className="s-card">
        <div className="s-card-header"><h2>חייבים</h2><span className="s-count">{list.length}</span></div>
        {list.length === 0 ? (
          <Empty icon="✓" title="כולם שילמו" text="אין חובות פתוחים" />
        ) : (
          <ul className="s-list">
            {list.map((item) => (
              <li key={item.account.id} className="v-debtor">
                <button type="button" className="s-row s-row-button" onClick={() => open({ type: "account", id: item.account.id })}>
                  <span className="s-row-main">
                    <span className="s-row-title">דירה {item.account.num}, {item.account.name}</span>
                    <span className="s-row-sub">{debtSpan(item)}{isCurrent(item.account) ? "" : " · דייר לשעבר"}</span>
                  </span>
                  <b data-tone="out">{money(item.amount)}</b>
                </button>
                <button type="button" className="v-paid-button" aria-label={`דירה ${item.account.num} שילמה ${money(item.amount)}`} onClick={() => paid(item.account)}>שולם</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Table({ books, month, open }: ScreenProps) {
  // The last twelve months, newest first (next to the names).
  const first = Math.max(monthIndex(books.building.start), monthIndex(month) - 11);
  const months = Array.from({ length: monthIndex(month) - first + 1 }, (_, i) => monthOf(monthIndex(month) - i));
  return (
    <section className="s-card">
      <div className="v-scroll" tabIndex={0} role="region" aria-label="טבלה חודשית">
        <table className="v-table">
          <thead>
            <tr><th scope="col">דירה</th>{months.map((item) => <th key={item} scope="col" title={monthName(item)}>{monthShort(item)}</th>)}</tr>
          </thead>
          <tbody>
            {books.accounts.map((account) => {
              const cover = new Map(coverage(books, account, month).months.map((item) => [item.month, item]));
              return (
                <tr key={account.id}>
                  <th scope="row"><button type="button" onClick={() => open({ type: "account", id: account.id })}><b>{account.num}</b> {account.name}</button></th>
                  {months.map((item) => {
                    const cell = cover.get(item);
                    if (!cell) return <td key={item} aria-label="לא חל" />;
                    const missing = cell.fee - cell.paid;
                    return (
                      <td key={item}>
                        {owes(missing) ? (
                          <button type="button" className="v-missing" aria-label={`דירה ${account.num}, ${monthName(item)}: חסר ${money(missing)}. רישום תשלום`} onClick={() => open({ type: "pay", id: account.id, through: item })}>
                            {Math.round(missing)}
                          </button>
                        ) : (
                          <span className="v-paid" role="img" aria-label="שולם">✓</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="v-legend">לחיצה על סכום חסר פותחת רישום תשלום עד אותו חודש.</p>
    </section>
  );
}

function Cash({ books, open }: ScreenProps) {
  const sum = fund(books);
  const [all, setAll] = useState(false);
  const projects = new Map(books.projects.map((item) => [item.id, item.name]));
  const shown = all ? books.expenses : books.expenses.slice(0, 6);
  return (
    <>
      <section className="s-card v-summary">
        <p>בקופת הוועד</p>
        <strong>{money(sum.left)}</strong>
        <p>נכנסו {money(sum.collected)} · יצאו {money(sum.spent)} · יתרת פתיחה {money(books.building.opening)}</p>
      </section>
      <section className="s-card">
        <div className="s-card-header"><h2>גביות מיוחדות</h2><button type="button" className="s-chip" onClick={() => open({ type: "new-project" })}>גבייה חדשה</button></div>
        {books.projects.length === 0 && <p className="v-note">לתיקון גדול כמו איטום גג או מעלית. נשמר בנפרד מקופת הוועד.</p>}
        <ul className="s-list">
          {books.projects.map((project) => {
            const status = projectStatus(books, project);
            return (
              <li key={project.id}>
                <button type="button" className="s-row s-row-button" onClick={() => open({ type: "project", id: project.id })}>
                  <span className="s-row-main">
                    <span className="s-row-title">{project.name}</span>
                    <span className="s-row-sub">נאספו {money(status.collected)} מתוך {money(status.goal)}</span>
                    <progress className="v-progress" max={status.goal || 1} value={status.collected} aria-label={`התקדמות: ${project.name}`} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="s-card">
        <div className="s-card-header"><h2>הוצאות</h2><button type="button" className="s-chip" onClick={() => open({ type: "expense" })}>הוצאה חדשה</button></div>
        {books.expenses.length === 0 && <p className="v-note">עוד לא נרשמו הוצאות.</p>}
        <ul className="s-list">
          {shown.map((item) => (
            <li key={item.id} className="s-row">
              <span className="s-row-main">
                <span className="s-row-title">{item.category}</span>
                <span className="s-row-sub">{[day(item.date), item.note, item.project && projects.get(item.project)].filter(Boolean).join(" · ")}</span>
              </span>
              <b>{money(item.amount)}</b>
            </li>
          ))}
        </ul>
        {!all && books.expenses.length > shown.length && <button type="button" className="s-text-button v-pad" onClick={() => setAll(true)}>כל ההוצאות ({books.expenses.length})</button>}
      </section>
    </>
  );
}


function Faults({ books, open }: ScreenProps) {
  const order = [...books.faults].sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || Number(b.urgent) - Number(a.urgent));
  return (
    <section className="s-card">
      <div className="s-card-header"><h2>תקלות</h2><button type="button" className="s-chip" onClick={() => open({ type: "fault" })}>תקלה חדשה</button></div>
      {order.length === 0 && <Empty icon="🔧" title="אין תקלות" text="כשמשהו מתקלקל, רושמים כאן מי מטפל" />}
      <ul className="s-list">
        {order.map((fault) => (
          <li key={fault.id}>
            <button type="button" className={`s-row s-row-button${fault.status === "done" ? " s-row-done" : ""}`} onClick={() => open({ type: "fault", id: fault.id })}>
              <span className="s-row-main">
                <span className="s-row-title">{fault.title}</span>
                <span className="s-row-sub">{[day(fault.date), fault.reporter && `דיווח: ${fault.reporter}`, fault.handler, STATUS[fault.status], notesCount(books, fault.id)].filter(Boolean).join(" · ")}</span>
              </span>
              {fault.urgent && fault.status !== "done" && <b data-tone="out">דחוף</b>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Neighbours({ books, open, save, saveBuilding }: ScreenProps & Pick<Vaad, "save" | "saveBuilding">) {
  const current = books.accounts.filter(isCurrent);
  const { building } = books;
  const threads = books.accounts
    .map((account) => ({ account, last: books.messages.filter((item) => item.account === account.id).at(-1) }))
    .filter((item) => item.last)
    .sort((a, b) => b.last!.at.localeCompare(a.last!.at));
  const fresh = new Set(unread(books, "resident").map((item) => item.account));
  const count = (role: "committee" | "access") => current.filter((account) => (role === "committee" ? account.committee : account.access && !account.committee)).length;
  return (
    <>
      <section className="s-card">
        <label className="v-line v-switch v-master">
          <span>הנתונים פתוחים לשכנים<small>{building.share.open ? "כל שכן רואה את מה שבחרתם לפתוח" : "הכול מוסתר מהשכנים"}</small></span>
          <input type="checkbox" role="switch" checked={building.share.open} onChange={(event) => void saveBuilding({ ...building, share: { ...building.share, open: event.target.checked } })} />
        </label>
        <ul className="s-list">
          <li><button type="button" className="s-row s-row-button" onClick={() => open({ type: "access" })}><span className="s-row-main"><span className="s-row-title">מה השכנים רואים</span><span className="s-row-sub">מצב כללי, קופה, גביות ותקלות</span></span></button></li>
          <li><button type="button" className="s-row s-row-button" onClick={() => open({ type: "users" })}><span className="s-row-main"><span className="s-row-title">משתמשים והרשאות</span><span className="s-row-sub">חברי ועד: {count("committee")} · שכנים: {count("access")} · חסומים: {current.length - count("committee") - count("access")}</span></span></button></li>
        </ul>
      </section>
      <section className="s-card">
        <div className="s-card-header"><h2>הודעות</h2>{fresh.size > 0 && <span className="s-count">{fresh.size} חדשות</span>}</div>
        {threads.length === 0 && <p className="v-note">אין הודעות. לכתיבה לשכן: לוחצים על הדירה שלו ואז ״הודעה פנימית״.</p>}
        <ul className="s-list">
          {threads.map(({ account, last }) => (
            <li key={account.id}>
              <button type="button" className="s-row s-row-button" onClick={() => open({ type: "thread", id: account.id })}>
                <span className="s-row-main"><span className="s-row-title">דירה {account.num}, {account.name}</span><span className="s-row-sub">{last!.from === "committee" ? "הוועד: " : ""}{last!.text}</span></span>
                {fresh.has(account.id) && <b data-tone="out">חדש</b>}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="s-card">
        <div className="s-card-header"><h2>עדכונים</h2><button type="button" className="s-chip" onClick={() => open({ type: "update" })}>עדכון חדש</button></div>
        {books.updates.length === 0 && <p className="v-note">מה שתפרסמו כאן יופיע אצל כל השכנים.</p>}
        <ul className="s-list">
          {books.updates.map((item) => (
            <li key={item.id} className="s-row">
              <span className="s-row-main"><span className="s-row-title">{item.title}</span><span className="s-row-sub">{day(item.date)}{item.text && ` · ${item.text}`}</span></span>
              <button type="button" className="s-text-button" aria-label={`מחיקת העדכון ${item.title}`} onClick={() => { if (window.confirm("למחוק את העדכון?")) void save([change("update", item, true)]); }}>מחיקה</button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function More({ books, open, buildings, onSwitch }: ScreenProps & { buildings: Array<{ id: string; name: string }>; onSwitch: (id: string) => void }) {
  const row = (label: string, sub: string, view: View) => (
    <li>
      <button type="button" className="s-row s-row-button" onClick={() => open(view)}>
        <span className="s-row-main"><span className="s-row-title">{label}</span><span className="s-row-sub">{sub}</span></span>
      </button>
    </li>
  );
  return (
    <>
      <section className="s-card">
        <div className="s-card-header"><h2>לדיירים</h2></div>
        <ul className="s-list">
          {row("דף ללוח המודעות", "תמונה מוכנה להדפסה, עם שמות או בלי", { type: "notice" })}
          {row("דוח חודשי", "הכנסות, הוצאות ויתרה, בלי שמות", { type: "report" })}
        </ul>
      </section>
      <section className="s-card">
        <div className="s-card-header"><h2>ניהול</h2></div>
        <ul className="s-list">
          {row("ייבוא מקובץ עם AI", "צילום, PDF או אקסל של טבלת התשלומים", { type: "import" })}
          {row("פרטי הבניין", "כתובת, מחיר חודשי, איך משלמים", { type: "building" })}
          {row("הוספת דירות", "אחת, או רשימה שלמה בהדבקה", { type: "add" })}
          {row("בניין נוסף", "חשבונות נפרדים לגמרי", { type: "new-building" })}
        </ul>
      </section>
      {buildings.length > 1 && (
        <section className="s-card">
          <div className="s-card-header"><h2>מעבר בין בניינים</h2></div>
          <ul className="s-list">
            {buildings.map((item) => (
              <li key={item.id}>
                <button type="button" className="s-row s-row-button" disabled={item.id === books.building.id} onClick={() => onSwitch(item.id)}>
                  <span className="s-row-main"><span className="s-row-title">{item.name}</span>{item.id === books.building.id && <span className="s-row-sub">מוצג עכשיו</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
