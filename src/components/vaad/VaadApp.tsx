"use client";

import { useEffect, useRef, useState } from "react";
import { todayIso } from "@/components/simple/format";
import { Icon, type IconName } from "@/components/simple/icons";
import { Empty, Sheet } from "@/components/simple/ui";
import { approveClaim, markPaid, SheetContent, viewTitle, type View } from "@/components/vaad/sheets";
import { DirectoryRow, PhoneIcon } from "@/components/vaad/icons";
import House from "@/components/vaad/House";
import Neighbour, { notesCount, STATUS } from "@/components/vaad/Neighbour";
import { newId } from "@/components/vaad/forms";
import { createPageBackend, personalCode, secretCode } from "@/lib/vaad/pageBackend";
import {
  balance, collectedIn, coverage, debtors, fund, isCurrent, monthIndex, monthOf, owes, projectStatus, total, unread, freshFaults, fundKnown, lateMonth, COMMITTEE,
  type Account, type Books, type Claim,
} from "@/lib/vaad/model";
import { day, debtSpan, dueDate, money, monthName, monthShort } from "@/lib/vaad/texts";
import { change, useVaad, type Vaad } from "@/lib/vaad/useVaad";

type Tab = "dues" | "cash" | "faults" | "neighbours" | "more";
const TABS: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: "dues", label: "גבייה", icon: "users" },
  { id: "cash", label: "קופה", icon: "coins" },
  { id: "faults", label: "תקלות", icon: "clock" },
  { id: "neighbours", label: "שכנים", icon: "send" },
  { id: "more", label: "הבניין", icon: "file" },
];

type ScreenProps = { books: Books; month: string; late: string; open: (view: View) => void };

export default function VaadApp() {
  const [message, setMessage] = useState<{ text: string; undo?: () => void } | null>(null);
  const vaad = useVaad(createPageBackend, (text) => setMessage({ text }));
  const [tab, setTab] = useState<Tab>("dues");
  const [view, setView] = useState<View | null>(null);
  // The demo shows both sides. By personal link a neighbour has one, and a committee member also has an apartment.
  const [other, setOther] = useState(false);
  const [mode, setMode] = useState<DuesMode>("building");
  const { books, opened } = vaad;
  const role = opened?.role;
  const asNeighbour = role === "neighbour" || other;

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), message.undo ? 7000 : 3500);
    return () => window.clearTimeout(timer);
  }, [message]);

  // Saved to the home screen, a secret link must keep its code: the app manifest would drop it.
  useEffect(() => {
    if (secretCode() || personalCode()) document.querySelector('link[rel="manifest"]')?.remove();
  }, []);

  const today = todayIso();
  const month = today.slice(0, 7);
  const late = books ? lateMonth(books.building, today) : month;
  const done = (text: string, undo?: () => void) => { setView(null); setMessage({ text, undo }); };
  const waiting: Partial<Record<Tab, number>> = books
    ? { dues: books.claims.length, faults: freshFaults(books).length, neighbours: unread(books, "resident").length }
    : {};
  async function reject(account: Account, claim: Claim) {
    const now = new Date();
    const text = `התשלום שדיווחת עליו (${money(claim.amount)}, ${day(claim.date)}) עוד לא התקבל אצלנו. אפשר לבדוק ולכתוב לנו כאן.`;
    const message = { id: newId(), account: account.id, from: "committee", text, at: `${today}T${now.toTimeString().slice(0, 8)}` };
    await vaad.save([change("claim", claim, true), change("message", message)]);
    done(`נשלחה הודעה לדירה ${account.num}`, () => void vaad.save([change("claim", claim), change("message", message, true)]));
  }
  // Opening a fault is reading what neighbours wrote in it.
  function openView(view: View) {
    setView(view);
    if (view.type !== "fault" || !view.id || !books) return;
    const fault = freshFaults(books).find((item) => item.id === view.id);
    if (!fault) return;
    const notes = books.faultNotes.filter((note) => note.fault === fault.id && !note.seen && note.by !== COMMITTEE);
    void vaad.save([change("fault", { ...fault, seen: true }), ...notes.map((note) => change("fault_note", { ...note, seen: true }))]);
  }
  return (
    <div className="s-app v-app" dir="rtl" lang="he">
      <header className="s-topbar">
        {opened && !vaad.live && <p className="v-demo">
          {secretCode() ? "נתוני אמת, לא להעביר הלאה. שינויים לא נשמרים." : "הדגמה, נתונים בדויים. שום דבר לא נשמר."}
        </p>}
        <div className="s-topbar-inner">
          <div className="s-title-wrap">
            <h1 className="s-title">וועד בית השניים 16</h1>
            {(!opened && !vaad.failed) ? <p className="s-tagline">טוען…</p> : vaad.buildings.length > 1 && <p className="s-tagline">{books?.building.name}</p>}
          </div>
          {opened && (!vaad.live || role === "committee") && <div className="s-segmented v-segmented" role="group" aria-label="תצוגה">
            {[false, true].map((value) => (
              <button key={String(value)} type="button" aria-pressed={asNeighbour === value} data-active={asNeighbour === value} onClick={() => { setOther(value); window.scrollTo(0, 0); }}>{!value ? "ועד" : vaad.live ? "הדירה שלי" : "שכן"}</button>
            ))}
          </div>}
        </div>
      </header>

      <main className="s-main" id="main-content">
        {!books && vaad.failed && (
          <section className="s-card v-summary" role="alert">
            <strong className="v-small">הקישור לא נפתח</strong>
            <p>{vaad.live ? "אולי הוועד החליף אותו בקישור חדש, או שאין כרגע חיבור לאינטרנט." : "אולי פג התוקף שלו, או שאין כרגע חיבור לאינטרנט."}</p>
            <button type="button" className="s-text-button" onClick={() => window.location.reload()}>לנסות שוב</button>
          </section>
        )}
        {role === "blocked" && (
          <section className="s-card v-summary"><strong className="v-small">הגישה עוד לא פתוחה</strong><p>אפשר לבקש מהוועד לפתוח את האפליקציה לדירה {opened?.num}.</p></section>
        )}
        {books && asNeighbour && <Neighbour books={books} month={month} late={late} save={vaad.save} done={done} me={opened?.me} summary={opened?.summary} />}
        {books && !asNeighbour && (
          <div className="s-stack">
            {tab === "dues" && (
              <Dues
                books={books} month={month} late={late} open={openView} mode={mode} setMode={setMode}
                paid={(account) => markPaid({ vaad, books, month, done }, account)}
                approve={(account, claim) => approveClaim({ vaad, done }, account, claim)}
                reject={reject}
              />
            )}
            {tab === "cash" && <Cash books={books} month={month} late={late} open={openView} />}
            {tab === "faults" && <Faults books={books} month={month} late={late} open={openView} />}
            {tab === "neighbours" && <Neighbours books={books} month={month} late={late} open={openView} save={vaad.save} saveBuilding={vaad.saveBuilding} />}
            {tab === "more" && (
              <More books={books} month={month} late={late} open={openView} canCreate={Boolean(opened?.canCreate)} buildings={vaad.buildings} onSwitch={(id) => void vaad.refresh(id).then(() => setTab("dues"))} />
            )}
          </div>
        )}
      </main>

      {books && !asNeighbour && <nav className="s-tabbar" aria-label="ניווט ראשי">
        <div className="s-tabbar-inner v-tabs">
          {TABS.map((item) => (
            <button key={item.id} type="button" className="s-tab" aria-current={tab === item.id ? "page" : undefined} onClick={() => { setTab(item.id); window.scrollTo(0, 0); }}>
              <Icon name={item.icon} size={24} />
              <span>{item.label}{waiting[item.id] ? <em className="v-badge"><span className="sr-only">, ממתינים: </span>{waiting[item.id]}</em> : null}</span>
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
            late={late}
            go={openView}
            done={done}
          />
        )}
      </Sheet>
    </div>
  );
}

type DuesMode = "building" | "list" | "table";

function Dues({ books, month, late, open, mode, setMode, paid, approve, reject }: ScreenProps & {
  mode: DuesMode;
  setMode: (mode: DuesMode) => void;
  paid: (account: Account) => Promise<void>;
  approve: (account: Account, claim: Claim) => Promise<void>;
  reject: (account: Account, claim: Claim) => Promise<void>;
}) {
  // A row that was just marked stays where it is: if it left, a second tap would land on the next neighbour.
  const [marked, setMarked] = useState<string[]>([]);
  const busy = useRef(new Set<string>());
  const once = (key: string, action: () => Promise<void>) => {
    if (busy.current.has(key)) return;
    busy.current.add(key);
    void action().catch(() => {}).finally(() => window.setTimeout(() => busy.current.delete(key), 600));
  };
  const overdue = debtors(books, late);
  const lateIds = new Set(overdue.map((item) => item.account.id));
  const byId = new Map(debtors(books, month).map((item) => [item.account.id, item]));
  const rows = books.accounts.filter((account) => byId.has(account.id) || marked.includes(account.id));
  const current = books.accounts.filter(isCurrent);
  const clear = current.filter((account) => !lateIds.has(account.id)).length;
  const debt = total(overdue, (item) => balance(books, item.account, late));
  const pending = total([...byId.values()], (item) => item.amount) - debt;
  const claims = books.claims.flatMap((claim) => {
    const account = books.accounts.find((item) => item.id === claim.account);
    return account ? [{ claim, account }] : [];
  });

  return (
    <>
      <section className="s-card v-summary v-with-chip">
        <button type="button" className="s-chip v-with-icon" onClick={() => open({ type: "directory" })}><PhoneIcon />אלפון דיירים</button>
        <p>נשאר לגבות</p>
        <strong>{money(debt)}</strong>
        <p>{clear} מתוך {current.length} דירות בלי חוב</p>
        <p>נגבה ב{monthName(month)}: {money(collectedIn(books, month))}</p>
        {owes(pending) && <p>עוד {money(pending)} לתשלום עד {dueDate(books, month)}</p>}
      </section>

      {claims.length > 0 && (
        <section className="s-card v-claims">
          <div className="s-card-header"><h2>שכנים דיווחו ששילמו</h2><span className="s-count">{claims.length}</span></div>
          {claims.map(({ claim, account }) => (
            <div key={claim.id} className="v-claim">
              <p><b>דירה {account.num}, {account.name}</b><br />{money(claim.amount)} · {claim.how} · {day(claim.date)}</p>
              <div>
                <button type="button" className="v-paid-button" onClick={() => once(claim.id, () => approve(account, claim))}>התקבל</button>
                <button type="button" className="s-text-button" onClick={() => once(claim.id, () => reject(account, claim))}>לא התקבל</button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="s-segmented v-segmented v-modes" role="group" aria-label="איך להציג">
        {([["building", "הבניין"], ["list", `לתשלום (${byId.size})`], ["table", "טבלה"]] as Array<[DuesMode, string]>).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={mode === id} data-active={mode === id} onClick={() => setMode(id)}>{label}</button>
        ))}
      </div>

      {current.length === 0 ? (
        <Empty icon="🏢" title="עוד אין דירות" text="מוסיפים אותן בלשונית הבניין" />
      ) : mode === "building" ? (
        <House books={books} month={month} late={late} onOpen={(id) => open({ type: "account", id })} />
      ) : mode === "table" ? (
        <Table books={books} month={month} late={late} open={open} />
      ) : (
        <section className="s-card">
          {rows.length === 0 ? (
            <Empty icon="✓" title="כולם שילמו" text="אין תשלומים פתוחים" />
          ) : (
            <ul className="s-list">
              {rows.map((account) => {
                const item = byId.get(account.id);
                return (
                  <li key={account.id} className="v-debtor">
                    <button type="button" className="s-row s-row-button" onClick={() => open({ type: "account", id: account.id })}>
                      <span className="s-row-main">
                        <span className="s-row-title">דירה {account.num}, {account.name}</span>
                        <span className="s-row-sub">{!item ? "אין חוב" : lateIds.has(account.id) ? debtSpan(item) : `לתשלום עד ${dueDate(books, month)}`}{isCurrent(account) ? "" : " · דייר לשעבר"}</span>
                      </span>
                      {item && <b data-tone={lateIds.has(account.id) ? "out" : undefined}>{money(item.amount)}</b>}
                    </button>
                    {item ? (
                      <button type="button" className="v-paid-button" aria-label={`דירה ${account.num} שילמה ${money(item.amount)}`} onClick={() => { setMarked((before) => [...before, account.id]); once(account.id, () => paid(account)); }}>שולם</button>
                    ) : (
                      <span className="v-done">✓ שולם</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

function Table({ books, month, late, open }: ScreenProps) {
  // The last twelve months, newest first (next to the names).
  const first = Math.max(monthIndex(books.building.start), monthIndex(month) - 11);
  const months = Array.from({ length: monthIndex(month) - first + 1 }, (_, i) => monthOf(monthIndex(month) - i));
  // A column of its own, only where somebody came with a debt from before the first month.
  const withOld = books.accounts.some((account) => (account.opening ?? 0) > 0);
  return (
    <section className="s-card">
      <div className="v-scroll" tabIndex={0} role="region" aria-label="טבלה חודשית">
        <table className="v-table">
          <thead>
            <tr><th scope="col">דירה</th>{months.map((item) => <th key={item} scope="col" title={monthName(item)}>{monthShort(item)}</th>)}{withOld && <th scope="col" title={`חוב מלפני ${monthName(books.building.start)}`}>קודם</th>}</tr>
          </thead>
          <tbody>
            {books.accounts.map((account) => {
              const { months: charged, openingDebt } = coverage(books, account, month);
              const cover = new Map(charged.map((item) => [item.month, item]));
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
                          <button type="button" className="v-missing" data-pending={item > late ? "true" : undefined} aria-label={`דירה ${account.num}, ${monthName(item)}: חסר ${money(missing)}. רישום תשלום`} onClick={() => open({ type: "pay", id: account.id, through: item })}>
                            {Math.round(missing)}
                          </button>
                        ) : (
                          <span className="v-paid" role="img" aria-label="שולם">✓</span>
                        )}
                      </td>
                    );
                  })}
                  {withOld && (
                    <td>
                      {owes(openingDebt) ? (
                        <button type="button" className="v-missing" aria-label={`דירה ${account.num}, חוב קודם: חסר ${money(openingDebt)}. רישום תשלום`} onClick={() => open({ type: "pay", id: account.id, old: true })}>{Math.round(openingDebt)}</button>
                      ) : (account.opening ?? 0) > 0 && <span className="v-paid" role="img" aria-label="החוב הקודם שולם">✓</span>}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="v-legend">לחיצה על סכום חסר פותחת רישום תשלום עד אותו חודש.</p>
      <button type="button" className="s-secondary-button v-plain v-under-table" onClick={() => open({ type: "old-debts" })}>חובות מלפני {monthName(books.building.start)}</button>
    </section>
  );
}

function Cash({ books, open }: ScreenProps) {
  const sum = fund(books);
  const known = fundKnown(books);
  const [all, setAll] = useState(false);
  const projects = new Map(books.projects.map((item) => [item.id, item.name]));
  const shown = all ? books.expenses : books.expenses.slice(0, 6);
  return (
    <>
      <section className="s-card v-summary">
        <p>{known ? "בקופת הוועד" : `נגבה מאז ${monthName(books.building.start)}`}</p>
        <strong>{money(known ? sum.left : sum.collected)}</strong>
        {known ? (
          <p>נכנסו {money(sum.collected)} · יצאו {money(sum.spent)} · יתרת פתיחה {money(books.building.opening)}</p>
        ) : (
          <>
            <p>כדי לדעת כמה יש בקופה, חסרים ההוצאות והסכום שהיה בה בהתחלה. עד אז השכנים לא רואים את הקופה.</p>
            <button type="button" className="s-text-button" onClick={() => open({ type: "building" })}>הוספת הסכום ההתחלתי</button>
          </>
        )}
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
            <li key={item.id}>
              <button type="button" className="s-row s-row-button" onClick={() => open({ type: "expense", id: item.id })}>
              <span className="s-row-main">
                <span className="s-row-title">{item.category}</span>
                <span className="s-row-sub">{[day(item.date), item.note, item.project && projects.get(item.project)].filter(Boolean).join(" · ")}</span>
              </span>
              <b>{money(item.amount)}</b>
              </button>
            </li>
          ))}
        </ul>
        {!all && books.expenses.length > shown.length && <button type="button" className="s-text-button v-pad" onClick={() => setAll(true)}>כל ההוצאות ({books.expenses.length})</button>}
      </section>
    </>
  );
}


function Faults({ books, open }: ScreenProps) {
  const fresh = new Set(freshFaults(books).map((item) => item.id));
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
              {fresh.has(fault.id) ? <b data-tone="out">חדש</b> : fault.urgent && fault.status !== "done" && <b data-tone="out">דחוף</b>}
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
  const phones = current.filter((account) => account.phone).length;
  return (
    <>
      <DirectoryRow sub={phones ? `טלפונים ל־${phones} מתוך ${current.length} דירות` : "עוד לא נרשמו טלפונים"} onClick={() => open({ type: "directory" })} />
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
              <button type="button" className="s-text-button v-remove" aria-label={`מחיקת העדכון ${item.title}`} onClick={() => { if (window.confirm("למחוק את העדכון?")) void save([change("update", item, true)]); }}>מחיקה</button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function More({ books, open, canCreate, buildings, onSwitch }: ScreenProps & { canCreate: boolean; buildings: Array<{ id: string; name: string }>; onSwitch: (id: string) => void }) {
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
          {row("פרטי הבניין", "מחיר חודשי, עד מתי ואיך משלמים", { type: "building" })}
          {row("הוספת דירות", "אחת, או רשימה שלמה בהדבקה", { type: "add" })}
        </ul>
      </section>
      {canCreate && <details className="s-card v-extra">
        <summary>לבניין נוסף</summary>
        <ul className="s-list">
          {row("ייבוא מקובץ עם AI", "צילום, PDF או אקסל של טבלת התשלומים", { type: "import" })}
          {row("הקלדה ידנית", "חשבונות נפרדים לגמרי", { type: "new-building" })}
        </ul>
      </details>}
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
