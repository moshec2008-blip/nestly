"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { todayIso } from "@/components/simple/format";
import { Sheet } from "@/components/simple/ui";
import { Amount, Day, Field, Form, HOW, newId, Pick, Text } from "@/components/vaad/forms";
import Directory from "@/components/vaad/Directory";
import { DirectoryChip } from "@/components/vaad/icons";
import { NeighbourHouse } from "@/components/vaad/House";
import { balance, isCurrent, neighbourSummary, openParts, owes, paymentsOf, unread, type Account, type Books, type Fault, type Message, type Summary } from "@/lib/vaad/model";
import { day, dueDate, money, monthName, partLines } from "@/lib/vaad/texts";
import { change, type Vaad } from "@/lib/vaad/useVaad";

export const STATUS = { open: "פתוחה", working: "בטיפול", done: "טופלה" };

export function notesCount(books: Books, fault: string) {
  const count = books.faultNotes.filter((note) => note.fault === fault).length;
  return count === 0 ? "" : count === 1 ? "הערה אחת" : `${count} הערות`;
}

/** `children` is where the next remark is written. */
export function FaultNotes({ books, fault, children }: { books: Books; fault: Fault; children?: ReactNode }) {
  const notes = books.faultNotes.filter((note) => note.fault === fault.id);
  return (
    <section className="v-notes">
      <p className="s-label">הערות</p>
      {notes.length === 0 && <p className="s-hint">עוד אין הערות.</p>}
      {notes.map((note) => <p key={note.id} className="v-note-item"><b>{note.by}</b> {note.text}<small>{day(note.date)}</small></p>)}
      {children}
    </section>
  );
}

function NoteForm({ fault, by, save }: { fault: Fault; by: string; save: Vaad["save"] }) {
  const [text, setText] = useState("");
  return (
      <Form
        submit="הוספת הערה"
        onSubmit={async () => {
          await save([change("fault_note", { id: newId(), fault: fault.id, by, text: text.trim(), date: todayIso() })]);
          setText("");
        }}
      >
        <Text label="הערה חדשה" value={text} onChange={setText} required maxLength={300} />
      </Form>
  );
}

/** The conversation between one resident and the committee, from either side. */
export function Thread({ books, account, side, save }: { books: Books; account: Account; side: Message["from"]; save: Vaad["save"] }) {
  const [text, setText] = useState("");
  const list = books.messages.filter((item) => item.account === account.id);
  const other = side === "committee" ? "resident" : "committee";
  // Opening the conversation is reading it. Once per message, also while it stays open.
  const marked = useRef(new Set<string>());
  useEffect(() => {
    const fresh = books.messages.filter((item) => item.account === account.id && item.from === other && !item.seen && !marked.current.has(item.id));
    if (!fresh.length) return;
    fresh.forEach((item) => marked.current.add(item.id));
    void save(fresh.map((item) => change("message", { ...item, seen: true })));
  }, [books.messages, account.id, other, save]);
  return (
    <div className="s-form">
      {list.length === 0 && <p className="s-hint">עוד אין הודעות.</p>}
      <div className="v-thread" role="log" aria-label="ההודעות">
        {list.map((item) => (
          <p key={item.id} data-mine={item.from === side ? "true" : undefined}>
            {item.text}
            <small>{item.from === "committee" ? "הוועד" : account.name} · {day(item.at.slice(0, 10))} {item.at.slice(11, 16)}</small>
          </p>
        ))}
      </div>
      <Form
        submit="שליחה"
        onSubmit={async () => {
          const now = new Date();
          const at = `${todayIso()}T${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
          await save([change("message", { id: newId(), account: account.id, from: side, text: text.trim(), at })]);
          setText("");
        }}
      >
        <Text label="הודעה" value={text} onChange={setText} required maxLength={500} />
      </Form>
    </div>
  );
}

/** One resident's view: updates, their own account and what the committee opened. Never other people's names or debts. */
export default function Neighbour({ books, month, late, save, done, me: mine, summary }: { books: Books; month: string; late: string; /** By personal link: whose page this is. The demo lets you choose. */ me?: string; summary?: Summary; save: Vaad["save"]; done: (text: string, undo?: () => void) => void }) {
  const current = books.accounts.filter(isCurrent);
  // The demo's neighbour: somebody with something to pay, so the account is worth looking at.
  const [num, setNum] = useState(() => (!mine && current.find((item) => owes(balance(books, item, month)) && !books.claims.some((claim) => claim.account === item.id)) || current[0])?.num);
  const account = mine ? current.find((item) => item.id === mine) : current.find((item) => item.num === num) ?? current[0];
  const [sheet, setSheet] = useState<string | null>(null);
  if (!account) return <p className="v-note">עוד אין דירות בבניין.</p>;
  const { share } = books.building;
  const me = `דירה ${account.num}`;

  const picker = !mine && (
    <label className="v-as">
      כך זה נראה אצל
      <select value={account.num} onChange={(event) => setNum(event.target.value)}>
        {current.map((item) => <option key={item.id} value={item.num}>דירה {item.num}</option>)}
      </select>
    </label>
  );
  const fresh = unread(books, "committee").filter((item) => item.account === account.id).length;
  const messages = (
    <section className="s-card">
      <button type="button" className="s-row s-row-button" onClick={() => setSheet("thread")}>
        <span className="s-row-main"><span className="s-row-title">הודעות עם הוועד</span><span className="s-row-sub">{fresh ? (fresh === 1 ? "הודעה חדשה" : `${fresh} הודעות חדשות`) : "לשאול, לבקש או לעדכן"}</span></span>
        {fresh > 0 && <b data-tone="out">חדש</b>}
      </button>
    </section>
  );
  const thread = <Thread books={books} account={account} side="resident" save={save} />;

  if (!account.access && !account.committee) {
    return <div className="s-stack">{picker}<section className="s-card v-summary"><strong className="v-small">הגישה עוד לא פתוחה</strong><p>אפשר לבקש מהוועד לפתוח את האפליקציה ל{me}.</p></section></div>;
  }
  if (!share.open) {
    return (
      <div className="s-stack">
        {picker}
        <section className="s-card v-summary"><strong className="v-small">הנתונים סגורים כרגע</strong><p>הוועד הסתיר את נתוני הבניין. אפשר לכתוב לו כאן.</p></section>
        {messages}
        <Sheet open={sheet === "thread"} title="הודעות עם הוועד" onClose={() => setSheet(null)}>{thread}</Sheet>
      </div>
    );
  }

  const { overview: state, cash, projects } = summary ?? neighbourSummary(books, month, late);
  const left = balance(books, account, month);
  const lines = partLines(openParts(books, account, month), books.building.start, late);
  const overdue = owes(balance(books, account, late));
  const claim = books.claims.find((item) => item.account === account.id);
  const fault = books.faults.find((item) => item.id === sheet);

  return (
    <div className="s-stack">
      {picker}
      <section className="s-card v-summary v-with-chip">
        <DirectoryChip onClick={() => setSheet("directory")} />
        <p>{me}, {account.name}</p>
        <strong data-tone={owes(left) ? (overdue ? "out" : undefined) : "in"}>{owes(left) ? money(left) : "אין חוב"}</strong>
        {owes(left) && (
          <ul className="v-parts" aria-label="ממה מורכב הסכום">
            {lines.map((line) => <li key={line.label}><span>{line.label}{(line.detail || line.pending) && <small>{line.pending ? `לתשלום עד ${dueDate(books, month)}` : line.detail}</small>}</span><b>{money(line.amount)}</b></li>)}
          </ul>
        )}
        {owes(-left) && <p>יתרת זכות: {money(-left)}</p>}
        {owes(left) && <p>איך משלמים: {books.building.payInfo || "כדאי לשאול את הוועד בהודעה"}</p>}
        {claim ? (
          <p className="v-check">
            דיווחת על תשלום של {money(claim.amount)}. ממתין לאישור הוועד.
            <button type="button" className="s-text-button" onClick={() => void save([change("claim", claim, true)])}>ביטול הדיווח</button>
          </p>
        ) : owes(left) && (
          <button type="button" className="s-primary v-pay v-plain" onClick={() => setSheet("claim")}>דיווח על תשלום</button>
        )}
        <button type="button" className="s-text-button" onClick={() => setSheet("payments")}>התשלומים שלי</button>
      </section>


      {state && (
        <section className="s-card v-house">
          <h2 className="v-h2">מצב הבניין</h2>
          <div className="v-preview">
            <p><span>דירות בלי חוב</span><b>{state.clear} מתוך {state.apartments}</b></p>
            <p><span>שולם עבור {monthName(month)}</span><b>{money(state.covered)} מתוך {money(state.due)}</b></p>
            <progress className="v-progress" max={state.due || 1} value={state.covered} aria-label="כמה שולם החודש" />
            <p><span>סך החובות בבניין</span><b>{money(state.debt)}</b></p>
          </div>
        </section>
      )}
      {state?.house && <NeighbourHouse house={state.house} perFloor={books.building.perFloor} />}
      {messages}

      <section className="s-card">
        <div className="s-card-header"><h2>עדכונים מהוועד</h2></div>
        {books.updates.length === 0 && <p className="v-note">אין עדכונים.</p>}
        <ul className="s-list">
          {books.updates.map((item) => (
            <li key={item.id} className="s-row"><span className="s-row-main"><span className="s-row-title">{item.title}</span><span>{item.text}</span><span className="s-row-sub">{day(item.date)}</span></span></li>
          ))}
        </ul>
      </section>

      {share.faults && (
        <section className="s-card">
          <div className="s-card-header"><h2>תקלות וליקויים</h2><button type="button" className="s-chip" onClick={() => setSheet("report")}>דיווח חדש</button></div>
          {books.faults.length === 0 && <p className="v-note">אין תקלות פתוחות.</p>}
          <ul className="s-list">
            {books.faults.map((item) => (
              <li key={item.id}>
                <button type="button" className={`s-row s-row-button${item.status === "done" ? " s-row-done" : ""}`} onClick={() => setSheet(item.id)}>
                  <span className="s-row-main"><span className="s-row-title">{item.title}</span><span className="s-row-sub">{[STATUS[item.status], notesCount(books, item.id)].filter(Boolean).join(" · ")}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(cash || Boolean(projects?.length)) && (
        <section className="s-card v-house">
          {cash && (
            <div className="v-preview">
              <p><span>בקופת הוועד</span><b>{money(cash.left)}</b></p>
              <p><span>נגבה ב{monthName(month)}</span><b>{money(cash.collected)}</b></p>
              <p><span>הוצאות החודש</span><b>{money(cash.spent)}</b></p>
            </div>
          )}
          {projects?.map((item) => (
            <div key={item.id} className="v-preview"><p><span>{item.name}</span><b>{money(item.collected)} מתוך {money(item.goal)}</b></p></div>
          ))}
        </section>
      )}

      <Sheet open={sheet !== null} title={sheet === "report" ? "דיווח על ליקוי" : sheet === "payments" ? "התשלומים שלי" : sheet === "claim" ? "דיווח על תשלום" : sheet === "directory" ? "אלפון דיירים" : sheet === "thread" ? "הודעות עם הוועד" : fault?.title ?? ""} onClose={() => setSheet(null)}>
        {sheet === "thread" && thread}
        {sheet === "directory" && <Directory books={books} me={account} save={save} />}
        {sheet === "report" && <Report me={me} save={save} onDone={() => { setSheet(null); done("הדיווח נשלח לוועד"); }} />}
        {sheet === "claim" && <ClaimForm account={account.id} amount={left} save={save} onDone={() => { setSheet(null); done("הדיווח נשלח. הוועד יאשר שהתשלום התקבל"); }} />}
        {sheet === "payments" && (paymentsOf(books, account.id).length === 0
          ? <p className="s-detail">עדיין לא נרשמו תשלומים.</p>
          : paymentsOf(books, account.id).map((item) => <div key={item.id} className="v-line"><span>{day(item.date)}<small>{item.how}</small></span><b>{money(item.amount)}</b></div>))}
        {fault && (
          <>
            <p className="s-detail">{[STATUS[fault.status], fault.handler && `מטפל: ${fault.handler}`, `נרשם ב־${day(fault.date)}`].filter(Boolean).join(" · ")}</p>
            <FaultPhoto fault={fault} />
            <FaultNotes books={books} fault={fault}><NoteForm fault={fault} by={me} save={save} /></FaultNotes>
          </>
        )}
      </Sheet>
    </div>
  );
}

function ClaimForm({ account, amount: owed, save, onDone }: { account: string; amount: number; save: Vaad["save"]; onDone: () => void }) {
  const [amount, setAmount] = useState(String(owed));
  const [date, setDate] = useState(todayIso);
  const [how, setHow] = useState(HOW[1]);
  return (
    <Form submit="שליחה לוועד" onSubmit={async () => { await save([change("claim", { id: newId(), account, amount: Number(amount), date, how })]); onDone(); }}>
      <p className="s-detail">הדיווח לא מעביר כסף. הוא מודיע לוועד ששילמת, והחוב יירד אחרי אישור.</p>
      <Amount label="כמה שילמת" value={amount} onChange={setAmount} />
      <Pick label="איך שילמת" value={how} onChange={setHow} options={HOW.map((item) => [item, item])} />
      <Day label="מתי" value={date} onChange={setDate} max={todayIso()} />
    </Form>
  );
}

export function FaultPhoto({ fault }: { fault: Fault }) {
  // eslint-disable-next-line @next/next/no-img-element -- a picture taken here, held in the page
  return fault.photo ? <img className="v-photo" src={fault.photo} alt={`תמונה של ${fault.title}`} /> : null;
}

/** A phone picture is several megabytes; this is enough to see a broken door. */
async function shrink(file: File): Promise<string> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, 1000 / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.72);
}

function Report({ me, save, onDone }: { me: string; save: Vaad["save"]; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [badPhoto, setBadPhoto] = useState(false);
  return (
    <Form
      submit="שליחה לוועד"
      onSubmit={async () => {
        const id = newId();
        const date = todayIso();
        const fault: Fault = { id, title: title.trim(), date, urgent: false, handler: "", status: "open", reporter: me, photo };
        await save([change("fault", fault), ...(text.trim() ? [change("fault_note", { id: newId(), fault: id, by: me, text: text.trim(), date })] : [])]);
        onDone();
      }}
    >
      <Text label="מה לא תקין" value={title} onChange={setTitle} required placeholder="דלת הכניסה לא ננעלת" />
      <Field label="פרטים">
        <textarea className="s-input v-area" rows={3} maxLength={300} value={text} onChange={(event) => setText(event.target.value)} />
      </Field>
      <label className="s-secondary-button v-file">
        {photo ? "החלפת התמונה" : "הוספת תמונה"}
        <input
          type="file"
          accept="image/*"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            setBadPhoto(false);
            shrink(file).then(setPhoto, () => setBadPhoto(true));
          }}
        />
      </label>
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture taken here, held in the page */}
      {photo && <img className="v-photo" src={photo} alt="התמונה שצירפת" />}
      {badPhoto && <p role="alert" className="s-msg-err">את התמונה הזו אי אפשר לפתוח. נסו תמונה אחרת.</p>}
    </Form>
  );
}
