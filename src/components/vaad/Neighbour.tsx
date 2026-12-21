"use client";

import { useState } from "react";
import { todayIso } from "@/components/simple/format";
import { Sheet } from "@/components/simple/ui";
import { Field, Form, newId, Text } from "@/components/vaad/forms";
import { balance, collectedIn, coverage, fund, isCurrent, owes, paymentsOf, projectStatus, total, type Books, type Fault } from "@/lib/vaad/model";
import { day, money, monthName } from "@/lib/vaad/texts";
import { change, type Vaad } from "@/lib/vaad/useVaad";

export const STATUS = { open: "פתוחה", working: "בטיפול", done: "טופלה" };

export function notesCount(books: Books, fault: string) {
  const count = books.faultNotes.filter((note) => note.fault === fault).length;
  return count === 0 ? "" : count === 1 ? "הערה אחת" : `${count} הערות`;
}

export function FaultNotes({ books, fault, by, save }: { books: Books; fault: Fault; by: string; save: Vaad["save"] }) {
  const [text, setText] = useState("");
  const notes = books.faultNotes.filter((note) => note.fault === fault.id);
  return (
    <section className="v-notes">
      <p className="s-label">הערות</p>
      {notes.length === 0 && <p className="s-hint">עוד אין הערות.</p>}
      {notes.map((note) => <p key={note.id} className="v-note-item"><b>{note.by}</b> {note.text}<small>{day(note.date)}</small></p>)}
      <Form
        submit="הוספת הערה"
        onSubmit={async () => {
          await save([change("fault_note", { id: newId(), fault: fault.id, by, text: text.trim(), date: todayIso() })]);
          setText("");
        }}
      >
        <Text label="הערה חדשה" value={text} onChange={setText} required maxLength={300} />
      </Form>
    </section>
  );
}

/** One resident's view: updates, their own account and what the committee opened. Never other people's names or debts. */
export default function Neighbour({ books, month, save }: { books: Books; month: string; save: Vaad["save"] }) {
  const current = books.accounts.filter(isCurrent);
  // The demo's neighbour: somebody with something to pay, so the account is worth looking at.
  const [num] = useState(() => (current.find((item) => owes(balance(books, item, month))) ?? current[0])?.num);
  const account = current.find((item) => item.num === num) ?? current[0];
  const [sheet, setSheet] = useState<string | null>(null);
  if (!account) return <p className="v-note">עוד אין דירות בבניין.</p>;
  const { share } = books.building;
  const me = `דירה ${account.num}`;

  if (!account.access) {
    return <section className="s-card v-summary"><strong className="v-small">הגישה לא פתוחה</strong><p>הוועד עוד לא פתח את האזור הזה ל{me}. פותחים בתצוגת הוועד, בלשונית שכנים.</p></section>;
  }

  const left = balance(books, account, month);
  const unpaid = coverage(books, account, month).months.filter((item) => owes(item.fee - item.paid));
  const sum = fund(books);
  const projectIds = new Set(books.projects.map((item) => item.id));
  const spent = total(books.expenses.filter((item) => item.date.startsWith(month) && !(item.project && projectIds.has(item.project))), (item) => item.amount);
  const fault = books.faults.find((item) => item.id === sheet);

  return (
    <div className="s-stack">
      <section className="s-card v-summary">
        <p>{me}, {account.name}</p>
        <strong data-tone={owes(left) ? "out" : "in"}>{owes(left) ? money(left) : "אין חוב"}</strong>
        {owes(left) && <p>לתשלום: {unpaid.map((item) => monthName(item.month)).join(", ") || "חוב קודם"}</p>}
        {owes(-left) && <p>יתרת זכות: {money(-left)}</p>}
        {books.building.payInfo && <p>איך משלמים: {books.building.payInfo}</p>}
        <button type="button" className="s-text-button" onClick={() => setSheet("payments")}>התשלומים שלי</button>
      </section>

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

      {(share.cash || (share.projects && books.projects.length > 0)) && (
        <section className="s-card v-house">
          {share.cash && (
            <div className="v-preview">
              <p><span>בקופת הוועד</span><b>{money(sum.left)}</b></p>
              <p><span>נגבה ב{monthName(month)}</span><b>{money(collectedIn(books, month))}</b></p>
              <p><span>הוצאות החודש</span><b>{money(spent)}</b></p>
            </div>
          )}
          {share.projects && books.projects.map((item) => {
            const status = projectStatus(books, item);
            return <div key={item.id} className="v-preview"><p><span>{item.name}</span><b>{money(status.collected)} מתוך {money(status.goal)}</b></p></div>;
          })}
        </section>
      )}

      <Sheet open={sheet !== null} title={sheet === "report" ? "דיווח על ליקוי" : sheet === "payments" ? "התשלומים שלי" : fault?.title ?? ""} onClose={() => setSheet(null)}>
        {sheet === "report" && <Report me={me} save={save} onDone={() => setSheet(null)} />}
        {sheet === "payments" && (paymentsOf(books, account.id).length === 0
          ? <p className="s-detail">עדיין לא נרשמו תשלומים.</p>
          : paymentsOf(books, account.id).map((item) => <div key={item.id} className="v-line"><span>{day(item.date)}<small>{item.how}</small></span><b>{money(item.amount)}</b></div>))}
        {fault && (
          <>
            <p className="s-detail">{[STATUS[fault.status], fault.handler && `מטפל: ${fault.handler}`, `נרשם ב־${day(fault.date)}`].filter(Boolean).join(" · ")}</p>
            <FaultNotes books={books} fault={fault} by={me} save={save} />
          </>
        )}
      </Sheet>
    </div>
  );
}

function Report({ me, save, onDone }: { me: string; save: Vaad["save"]; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  return (
    <Form
      submit="שליחה לוועד"
      onSubmit={async () => {
        const id = newId();
        const date = todayIso();
        const fault: Fault = { id, title: title.trim(), date, urgent: false, handler: "", status: "open", reporter: me };
        await save([change("fault", fault), ...(text.trim() ? [change("fault_note", { id: newId(), fault: id, by: me, text: text.trim(), date })] : [])]);
        onDone();
      }}
    >
      <Text label="מה לא תקין" value={title} onChange={setTitle} required placeholder="דלת הכניסה לא ננעלת" />
      <Field label="פרטים">
        <textarea className="s-input v-area" rows={3} maxLength={300} value={text} onChange={(event) => setText(event.target.value)} />
      </Field>
    </Form>
  );
}
