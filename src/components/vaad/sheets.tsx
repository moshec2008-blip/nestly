"use client";

import { useEffect, useRef, useState } from "react";
import { todayIso } from "@/components/simple/format";
import { FaultNotes, FaultPhoto, Thread } from "@/components/vaad/Neighbour";
import Directory, { PhoneForm } from "@/components/vaad/Directory";
import ImportFile from "@/components/vaad/ImportFile";
import { Amount, Day, Field, Form, HOW, newId, Pick, Text } from "@/components/vaad/forms";
import {
  balance, buildingFee, changeResidents, coverage, dueThrough, EXEMPT, feeFor, isCurrent, monthIndex, monthOf, numbersOf, owes, parseResidents,
  paymentParts, paymentsOf, projectStatus, undoChange, withNumbers, withRate, type Account, type Books, type Changeover, type Claim, type Expense, type Fault, type Project, type Tenure,
} from "@/lib/vaad/model";
import { drawNotice } from "@/lib/vaad/noticeImage";
import { day, DEFAULT_NOTICE, dueDate, isMadeUp, money, monthName, noticeText, partLines, reminder, report, statement, stay, whatsappNumber } from "@/lib/vaad/texts";
import { personalLink } from "@/lib/vaad/pageBackend";
import { change, type Vaad } from "@/lib/vaad/useVaad";

export type View =
  | { type: "account"; id: string }
  | { type: "pay"; id: string; through?: string; old?: boolean }
  | { type: "old-debts" }
  | { type: "edit"; id: string }
  | { type: "move"; id: string }
  | { type: "statement"; id: string }
  | { type: "add" }
  | { type: "expense"; project?: string; id?: string }
  | { type: "new-project" }
  | { type: "project"; id: string }
  | { type: "project-pay"; id: string; unit: string }
  | { type: "fault"; id?: string }
  | { type: "notice" }
  | { type: "report" }
  | { type: "building" }
  | { type: "new-building" }
  | { type: "import" }
  | { type: "update" }
  | { type: "access" }
  | { type: "users" }
  | { type: "link"; id: string }
  | { type: "directory" }
  | { type: "phone"; id: string }
  | { type: "thread"; id: string };

export type SheetProps = { vaad: Vaad; books: Books; month: string; late: string; go: (view: View) => void; done: (message: string, undo?: () => void) => void };

const TENURES: Array<[string, string]> = [["", "לא צוין"], ["owner", "בעל הדירה"], ["renter", "שוכר"]];
const trimmed = (value: string) => value.trim() || undefined;

export function viewTitle(view: View, books: Books): string {
  const account = "id" in view ? books.accounts.find((item) => item.id === view.id) : undefined;
  const at = account ? `דירה ${account.num}` : "";
  switch (view.type) {
    case "account": return at;
    case "pay": return `רישום תשלום, ${at}`;
    case "edit": return `עריכת פרטים, ${at}`;
    case "move": return `החלפת דיירים, ${at}`;
    case "statement": return `פירוט חשבון, ${at}`;
    case "add": return "הוספת דירות";
    case "expense": return view.id ? "עריכת הוצאה" : "הוצאה חדשה";
    case "new-project": return "גבייה מיוחדת חדשה";
    case "project": return books.projects.find((item) => item.id === view.id)?.name ?? "";
    case "project-pay": return `תשלום ל${books.projects.find((item) => item.id === view.id)?.name ?? ""}`;
    case "fault": return view.id ? "עדכון תקלה" : "תקלה חדשה";
    case "notice": return "דף ללוח המודעות";
    case "report": return "דוח לדיירים";
    case "building": return "פרטי הבניין";
    case "new-building": return "בניין נוסף";
    case "import": return "ייבוא מקובץ עם AI";
    case "update": return "עדכון לשכנים";
    case "access": return "מה השכנים רואים";
    case "users": return "משתמשים והרשאות";
    case "link": return `קישור אישי, ${at}`;
    case "old-debts": return "חובות ישנים";
    case "directory": return "אלפון דיירים";
    case "phone": return `שם וטלפונים, ${at}`;
    case "thread": return `הודעות עם ${at}`;
  }
}

export function SheetContent({ view, ...props }: SheetProps & { view: View }) {
  const account = "id" in view ? props.books.accounts.find((item) => item.id === view.id) : undefined;
  switch (view.type) {
    case "account": return account ? <AccountView {...props} account={account} /> : null;
    case "pay": return account ? <PayForm {...props} account={account} through={view.through} old={view.old} /> : null;
    case "edit": return account ? <EditAccount {...props} account={account} /> : null;
    case "move": return account ? <MoveForm {...props} account={account} /> : null;
    case "statement": return account ? <CopyText {...props} text={statement(props.books, account, props.month)} /> : null;
    case "report": return <CopyText {...props} text={report(props.books, props.month, props.late)} note="הדוח בלי שמות. אפשר לשלוח אותו לקבוצת הבניין." />;
    case "add": return <AddAccounts {...props} />;
    case "expense": return <ExpenseForm {...props} project={view.project} expense={props.books.expenses.find((item) => item.id === view.id)} />;
    case "new-project": return <NewProject {...props} />;
    case "project": return <ProjectView {...props} id={view.id} />;
    case "project-pay": return <ProjectPay {...props} id={view.id} unit={view.unit} />;
    case "fault": return <FaultForm {...props} fault={props.books.faults.find((item) => item.id === view.id)} />;
    case "notice": return <Notice {...props} />;
    case "building": return <BuildingForm {...props} />;
    case "new-building": return <NewBuilding {...props} />;
    case "import": return <ImportFile {...props} />;
    case "update": return <UpdateForm {...props} />;
    case "access": return <Access {...props} />;
    case "users": return <Users {...props} />;
    case "link": return account ? <PersonalLink {...props} account={account} /> : null;
    case "old-debts": return <OldDebts {...props} />;
    case "directory": return <Directory books={props.books} save={props.vaad.save} onEdit={(id) => props.go({ type: "phone", id })} />;
    case "phone": return account ? <PhoneForm account={account} save={props.vaad.save} onDone={() => props.go({ type: "directory" })} /> : null;
    case "thread": return account ? <Thread books={props.books} account={account} side="committee" save={props.vaad.save} /> : null;
  }
}

/** Payments the resident reported and that a recorded payment answers. */
const answered = (books: Books, account: Account) => books.claims.filter((claim) => claim.account === account.id);

/** One tap: everything owed up to now is recorded as paid today. The toast offers to take it back. */
export async function markPaid(props: Pick<SheetProps, "vaad" | "books" | "month" | "done">, account: Account) {
  const payment = { id: newId(), account: account.id, amount: balance(props.books, account, props.month), date: todayIso(), how: "סומן כשולם" };
  const claims = answered(props.books, account);
  await props.vaad.save([change("payment", payment), ...claims.map((claim) => change("claim", claim, true))]);
  props.done(`דירה ${account.num} שילמה ${money(payment.amount)}`, () =>
    void props.vaad.save([change("payment", payment, true), ...claims.map((claim) => change("claim", claim))])
  );
}

export async function approveClaim(props: Pick<SheetProps, "vaad" | "done">, account: Account, claim: Claim) {
  const payment = { ...claim, id: newId() };
  await props.vaad.save([change("payment", payment), change("claim", claim, true)]);
  props.done(`אושר: דירה ${account.num}, ${money(claim.amount)}`, () => void props.vaad.save([change("payment", payment, true), change("claim", claim)]));
}

type AccountProps = SheetProps & { account: Account };

function AccountView({ vaad, books, month, late, go, done, account }: AccountProps) {
  const left = balance(books, account, month);
  const overdue = owes(balance(books, account, late));
  const [all, setAll] = useState(false);
  const payments = paymentsOf(books, account.id);
  const others = books.accounts.filter((item) => item.unit === account.unit && item.id !== account.id);
  const undo = undoChange(books, account);
  const phone = isMadeUp(account.phone ?? "") ? "" : whatsappNumber(account.phone);

  return (
    <div className="s-form">
      <p className="s-detail">
        <strong>{account.name}</strong>
        {account.tenure === "renter" && ` · שוכר${account.landlord ? `, הדירה של ${account.landlord}` : ""}`}
        {stay(account) && <><br />{stay(account)}</>}
      </p>
      <p className="v-balance" data-tone={owes(left) ? (overdue ? "out" : undefined) : "in"}>
        {owes(left) ? `${overdue ? "חוב" : "לתשלום"}: ${money(left)}` : owes(-left) ? `יתרת זכות: ${money(-left)}` : "אין חוב"}
      </p>
      {owes(left) && !overdue && <p className="s-hint">אפשר לשלם עד {dueDate(books, month)}.</p>}
      {owes(left) && (
        <button type="button" className="s-primary v-pay" onClick={(event) => { event.currentTarget.disabled = true; void markPaid({ vaad, books, month, done }, account); }}>סימון הכול כשולם, {money(left)}</button>
      )}
      <button type="button" className="s-secondary-button v-plain" onClick={() => go({ type: "pay", id: account.id })}>{owes(left) ? "תשלום בסכום אחר" : "רישום תשלום"}</button>
      <div className="s-row-2">
        <button type="button" className="s-secondary-button v-plain" onClick={() => go({ type: "thread", id: account.id })}>הודעה פנימית</button>
        {owes(left) ? (
          <a className="s-whatsapp-button" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${phone}?text=${encodeURIComponent(reminder(books, account, month))}`}>
            תזכורת בוואטסאפ
          </a>
        ) : (
          <button type="button" className="s-secondary-button v-plain" onClick={() => go({ type: "statement", id: account.id })}>פירוט חשבון</button>
        )}
      </div>

      {others.length > 0 && (
        <section>
          <p className="s-label">דיירים אחרים בדירה הזו</p>
          {others.map((item) => (
            <button key={item.id} type="button" className="v-line v-go" onClick={() => go({ type: "account", id: item.id })}>
              <span>{item.name}<small>{stay(item) || "דיירים נוכחיים"}</small></span>
              <b>{money(balance(books, item, month))}</b>
            </button>
          ))}
          {undo && (
            <button
              type="button"
              className="s-text-button"
              onClick={() => {
                if (!window.confirm("לבטל את ההחלפה? החשבון החדש יימחק, והתשלומים שלו יחזרו לדייר הקודם.")) return;
                void vaad
                  .save([change("account", undo.reopened), change("account", account, true), ...undo.moved.map((item) => change("payment", item))])
                  .then(() => done("ההחלפה בוטלה"), () => {});
              }}
            >
              ביטול ההחלפה האחרונה
            </button>
          )}
        </section>
      )}

      <section>
        <p className="s-label">תשלומים</p>
        {payments.length === 0 && <p className="s-hint">עדיין לא נרשמו תשלומים.</p>}
        {(all ? payments : payments.slice(0, 3)).map((payment) => (
          <div key={payment.id} className="v-line">
            <span>{day(payment.date)}<small>{payment.how}{payment.old ? " · על חשבון חוב קודם" : ""}</small></span>
            <b>{money(payment.amount)}</b>
            <button
              type="button"
              className="s-text-button v-remove"
              aria-label={`מחיקת התשלום מ־${day(payment.date)}`}
              onClick={() => {
                if (window.confirm(`למחוק את התשלום של ${money(payment.amount)}?`)) void vaad.save([change("payment", payment, true)]);
              }}
            >
              מחיקה
            </button>
          </div>
        ))}
        {!all && payments.length > 3 && <button type="button" className="s-text-button" onClick={() => setAll(true)}>כל התשלומים ({payments.length})</button>}
      </section>

      <section>
        <p className="s-label">עוד על הדירה</p>
        <button type="button" className="v-line v-go" onClick={() => go({ type: "edit", id: account.id })}><span>עריכת פרטים</span></button>
        {owes(left) && <button type="button" className="v-line v-go" onClick={() => go({ type: "statement", id: account.id })}><span>פירוט חשבון</span></button>}
        {isCurrent(account) && <button type="button" className="v-line v-go" onClick={() => go({ type: "move", id: account.id })}><span>החלפת דיירים</span></button>}
      </section>
    </div>
  );
}

function PayForm({ vaad, books, month, done, account, through, old }: AccountProps & { through?: string; old?: boolean }) {
  const due = old ? coverage(books, account, month).openingDebt : through ? dueThrough(books, account, through) : Math.max(0, balance(books, account, month));
  const [amount, setAmount] = useState(String(due > 0 ? due : feeFor(account, books.building, month)));
  const [date, setDate] = useState(todayIso);
  const [how, setHow] = useState(paymentsOf(books, account.id).find((item) => HOW.includes(item.how))?.how ?? HOW[0]);
  // A slipped zero is the common mistake: say what the extra means before it is saved.
  const open = Math.max(0, balance(books, account, month));
  const extra = Math.round((Number(amount) - open) * 100) / 100;
  const fee = feeFor(account, books.building, month);
  const ahead = fee > 0 ? Math.floor(extra / fee) : 0;
  const lines = partLines(paymentParts(books, account, month, { amount: Math.max(0, Number(amount) || 0), date, how, ...(old ? { old } : {}) }), books.building.start);
  return (
    <Form
      submit="שמירת התשלום"
      onSubmit={async () => {
        if (ahead > 12 && !window.confirm(`${money(Number(amount))} הם הרבה יותר מהחוב. לרשום בכל זאת?`)) return;
        await vaad.save([change("payment", { id: newId(), account: account.id, amount: Number(amount), date, how, ...(old ? { old } : {}) }), ...answered(books, account).map((claim) => change("claim", claim, true))]);
        done(`נרשם תשלום של ${money(Number(amount))} מ${account.name}`);
      }}
    >
      <p className="s-detail">{account.name}</p>
      <div className="v-preview v-paying" role="status">
        <p><b>{lines.length === 1 ? `תשלום עבור ${lines[0].label}` : lines.length ? "תשלום עבור כמה תקופות" : "תשלום מראש"}</b><b>{money(Number(amount))}</b></p>
        {lines.length > 1 && lines.map((line) => <p key={line.label}><span>{line.label}{line.detail && <small>{line.detail}</small>}</span><span>{money(line.amount)}</span></p>)}
        {lines.length === 1 && lines[0].detail && <small>{lines[0].detail}</small>}
      </div>
      <Amount label="סכום בשקלים" value={amount} onChange={setAmount} hint={due > 0 ? `${old ? "נשאר מהחוב הקודם" : through ? `חסר עד ${monthName(through)}` : "סך החוב"}: ${money(due)}` : "אין חוב. התשלום יירשם כזכות."} />
      {due > 0 && extra > 0.5 && <p className="v-check" role="status">{money(extra)} מעל החוב. ההפרש יירשם כזכות{ahead > 0 ? `, כ־${ahead === 1 ? "חודש אחד" : `${ahead} חודשים`} קדימה` : ""}.</p>}
      <Day label="תאריך התשלום" value={date} onChange={setDate} max={todayIso()} />
      <Pick label="איך שולם" value={how} onChange={setHow} options={HOW.map((item) => [item, item])} />
    </Form>
  );
}

/** All the older debts on one page: the committee has them on one list too. */
function OldDebts({ vaad, books, done }: SheetProps) {
  const accounts = books.accounts.filter(isCurrent);
  const [sums, setSums] = useState<Record<string, string>>(() => Object.fromEntries(accounts.map((account) => [account.id, account.opening ? String(account.opening) : ""])));
  const sum = accounts.reduce((all, account) => all + (Number(sums[account.id]) || 0), 0);
  return (
    <Form
      submit="שמירה"
      foot={<p className="v-line"><span>סך הכול</span><b>{money(sum)}</b></p>}
      onSubmit={async () => {
        const changed = accounts.filter((account) => (Number(sums[account.id]) || 0) !== (account.opening ?? 0));
        if (changed.length) await vaad.save(changed.map((account) => change("account", { ...account, opening: Number(sums[account.id]) || 0 })));
        done(changed.length ? "החובות הישנים נשמרו" : "לא היה מה לשנות");
      }}
    >
      <p className="s-detail">כמה כל דירה הייתה חייבת לפני {monthName(books.building.start)}. מי שלא היה חייב נשאר ריק.</p>
      <div>
        {accounts.map((account) => (
          <label key={account.id} className="v-line">
            <span>{account.name}<small>דירה {account.num}</small></span>
            <input className="s-input v-sum" type="number" inputMode="decimal" step="0.01" min={-1000000} max={1000000} placeholder="0" aria-label={`חוב ישן, דירה ${account.num}`} value={sums[account.id]} onChange={(event) => setSums({ ...sums, [account.id]: event.target.value })} />
          </label>
        ))}
      </div>
    </Form>
  );
}

function EditAccount({ vaad, books, month, done, account }: AccountProps) {
  const [name, setName] = useState(account.name);
  const [phone, setPhone] = useState(account.phone ?? "");
  const [tenure, setTenure] = useState<string>(account.tenure ?? "");
  const [landlord, setLandlord] = useState(account.landlord ?? "");
  const [opening, setOpening] = useState(String(account.opening ?? 0));
  const [joined, setJoined] = useState(account.joined ?? "");
  const [taken, setTaken] = useState(false);
  const before = feeFor(account, books.building, month);
  const [fee, setFee] = useState(String(before));
  return (
    <Form
      submit="שמירה"
      onSubmit={async () => {
        const other = joined.trim();
        if (other && books.accounts.some((item) => isCurrent(item) && (item.num === other || (item.id !== account.id && item.joined === other)))) return setTaken(true);
        const [first, ...more] = numbersOf(account);
        const next: Account = { ...withNumbers(account, [{ ...first, phone }, ...more]), name: name.trim(), joined: other || undefined, tenure: tenure as Tenure, landlord: tenure === "renter" ? trimmed(landlord) : undefined, landlordPhone: tenure === "renter" ? account.landlordPhone : undefined, opening: Number(opening) || 0 };
        if (Number(fee) !== before) {
          next.fees = withRate(account.fees, { from: month, amount: Number(fee) === buildingFee(books.building, month) ? null : Number(fee) });
        }
        await vaad.save([change("account", next)]);
        done("הפרטים נשמרו");
      }}
    >
      <Text label="שם" value={name} onChange={setName} required />
      <Text label="טלפון" value={phone} onChange={setPhone} inputMode="tel" hint="לתזכורת בוואטסאפ" />
      <Pick label="מי גר בדירה" value={tenure} onChange={setTenure} options={TENURES} />
      {tenure === "renter" && <Text label="שם בעל הדירה" value={landlord} onChange={setLandlord} />}
      {isCurrent(account) && <Amount label="ועד חודשי לדירה הזו" value={fee} onChange={setFee} min={0} hint="שינוי חל מהחודש והלאה, לא על חודשים שעברו." />}
      <Text label="חוברה לדירה מספר" value={joined} onChange={(value) => { setJoined(value); setTaken(false); }} maxLength={4} hint="רק אם שתי דירות הפכו לאחת. בלי חיוב נוסף." />
      {taken && <p role="alert" className="s-msg-err">המספר הזה כבר רשום כדירה נפרדת.</p>}
      <Amount label="חוב מלפני תחילת הרישום" value={opening} onChange={setOpening} min={-1000000} required={false} />
    </Form>
  );
}

function MoveForm({ vaad, books, month, go, account }: AccountProps) {
  const [date, setDate] = useState(todayIso);
  const [reason, setReason] = useState("sale");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [shared, setShared] = useState<string>("days");
  const [move, setMove] = useState("yes");
  const [error, setError] = useState("");
  const landlord = account.tenure === "renter" ? account.landlord : account.name;

  const result = changeResidents(
    books,
    account,
    {
      date,
      newcomer: {
        name: name.trim(), phone: trimmed(phone), tenure: reason === "sale" ? "owner" : "renter",
        ...(reason === "rent" && landlord ? { landlord } : {}),
      },
      sharedMonth: shared as Changeover["sharedMonth"],
      movePayments: move === "yes",
    },
    todayIso()
  );
  // What each side will owe, before anything is saved.
  const preview = (() => {
    if ("error" in result) return null;
    const moved = new Set(result.moved.map((item) => item.id));
    const after: Books = {
      ...books,
      accounts: [...books.accounts.filter((item) => item.id !== account.id), result.closed, result.opened],
      payments: [...books.payments.filter((item) => !moved.has(item.id)), ...result.moved],
    };
    return { closed: balance(after, result.closed, month), opened: balance(after, result.opened, month) };
  })();
  const later = paymentsOf(books, account.id).filter((item) => item.date >= date).length;

  return (
    <Form
      submit="פתיחת חשבון לדייר החדש"
      onSubmit={async () => {
        if ("error" in result) {
          setError(result.error === "future" ? "התאריך עדיין לא הגיע." : "התאריך מוקדם מתחילת החשבון של הדייר הנוכחי.");
          return;
        }
        await vaad.save([change("account", result.closed), change("account", result.opened), ...result.moved.map((item) => change("payment", item))]);
        go({ type: "account", id: result.opened.id });
      }}
    >
      <p className="s-detail">החשבון של {account.name} ייסגר עם היתרה שלו, ולדייר החדש ייפתח חשבון נפרד.</p>
      <Pick label="סיבה" value={reason} onChange={setReason} options={[["sale", "הדירה נמכרה"], ["rent", "שוכר חדש"]]} />
      <Text label="שם הדייר החדש" value={name} onChange={setName} required />
      <Text label="טלפון" value={phone} onChange={setPhone} inputMode="tel" />
      <Day label="יום הכניסה" value={date} onChange={(value) => { setDate(value); setError(""); }} max={todayIso()} />
      <Pick label="מי משלם על חודש המעבר" value={shared} onChange={setShared} options={[["days", "חלוקה לפי ימים"], ["leaver", "הדייר היוצא"], ["newcomer", "הדייר הנכנס"]]} />
      {later > 0 && (
        <Pick label={`תשלומים שנרשמו מיום הכניסה (${later})`} value={move} onChange={setMove} options={[["yes", "שייכים לדייר הנכנס"], ["no", "שייכים לדייר היוצא"]]} />
      )}
      {preview && (
        <div className="v-preview">
          <p><span>{account.name}</span><b>{money(preview.closed)}</b></p>
          <p><span>{name.trim() || "הדייר החדש"}</span><b>{money(preview.opened)}</b></p>
          <small>היתרה לתשלום של כל צד אחרי החלוקה. מינוס פירושו זכות.</small>
        </div>
      )}
      {error && <p role="alert" className="s-msg-err">{error}</p>}
    </Form>
  );
}

function AddAccounts({ vaad, books, month, done }: SheetProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  return (
    <Form
      submit="הוספה"
      onSubmit={async () => {
        const taken = new Set(books.accounts.flatMap((item) => [item.num, item.joined ?? item.num]));
        const rows = parseResidents(text).filter((row) => !taken.has(row.num));
        if (!rows.length) {
          setError("לא נמצאה דירה חדשה ברשימה.");
          return;
        }
        await vaad.save(rows.map((row) => newAccount(row, month)));
        done(rows.length === 1 ? "נוספה דירה אחת" : `נוספו ${rows.length} דירות`);
      }}
    >
      <Residents value={text} onChange={(value) => { setText(value); setError(""); }} />
      <p className="s-hint">החיוב מתחיל מהחודש הנוכחי.</p>
      {error && <p role="alert" className="s-msg-err">{error}</p>}
    </Form>
  );
}

function Residents({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="דירות, שורה לכל דירה" hint="מספר דירה, שם, טלפון, חוב קודם. אפשר גם להדביק מאקסל.">
      <textarea className="s-input v-area" required rows={5} placeholder={"1, משפחת ישראלי\n2, משפחת דוגמה"} value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

function newAccount(row: ReturnType<typeof parseResidents>[number], start: string) {
  const id = newId();
  const account: Account = { id, unit: id, num: row.num, name: row.name || `דירה ${row.num}`, phone: row.phone || undefined, opening: row.opening, start };
  return change("account", account);
}

const CATEGORIES = ["ניקיון", "חשמל", "מים", "מעלית", "גינה", "תיקונים", "ביטוח", "אחר"];

function ExpenseForm({ vaad, books, done, project, expense }: SheetProps & { project?: string; expense?: Expense }) {
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [category, setCategory] = useState(expense?.category ?? (project ? "תיקונים" : CATEGORIES[0]));
  const [note, setNote] = useState(expense?.note ?? "");
  const [date, setDate] = useState(() => expense?.date ?? todayIso());
  const [from, setFrom] = useState(expense?.project ?? project ?? "");
  return (
    <>
    <Form
      submit="שמירת ההוצאה"
      onSubmit={async () => {
        const item: Expense = { id: expense?.id ?? newId(), amount: Number(amount), date, category, note: note.trim(), project: from || undefined };
        await vaad.save([change("expense", item)]);
        done(expense ? "ההוצאה עודכנה" : `נרשמה הוצאה של ${money(item.amount)}`);
      }}
    >
      <Amount label="סכום בשקלים" value={amount} onChange={setAmount} />
      <Pick label="סוג" value={category} onChange={setCategory} options={CATEGORIES.map((item) => [item, item])} />
      <Text label="פירוט" value={note} onChange={setNote} />
      <Day label="תאריך" value={date} onChange={setDate} max={todayIso()} />
      {books.projects.length > 0 && (
        <Pick label="מאיפה שולם" value={from} onChange={setFrom} options={[["", "קופת הוועד"], ...books.projects.map((item): [string, string] => [item.id, item.name])]} />
      )}
    </Form>
    {expense && (
      <button type="button" className="s-text-button v-delete" onClick={() => void vaad.save([change("expense", expense, true)]).then(() => done("ההוצאה נמחקה", () => void vaad.save([change("expense", expense)])), () => {})}>מחיקת ההוצאה</button>
    )}
    </>
  );
}

function NewProject({ vaad, go }: SheetProps) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [payer, setPayer] = useState("landlord");
  const [date, setDate] = useState(todayIso);
  return (
    <Form
      submit="פתיחת הגבייה"
      onSubmit={async () => {
        const item: Project = { id: newId(), name: name.trim(), amount: Number(amount), date, payer: payer as Project["payer"] };
        await vaad.save([change("project", item)]);
        go({ type: "project", id: item.id });
      }}
    >
      <Text label="על מה גובים" value={name} onChange={setName} required placeholder="איטום הגג" />
      <Amount label="סכום לכל דירה" value={amount} onChange={setAmount} />
      <Pick label="מי משלם בדירה שכורה" value={payer} onChange={setPayer} options={[["landlord", "בעל הדירה"], ["resident", "הדייר"]]} />
      <Day label="תאריך הפתיחה" value={date} onChange={setDate} max={todayIso()} hint="מי שהחזיק בדירה ביום הזה הוא שחייב, גם אם הדירה נמכרה אחר כך." />
    </Form>
  );
}

function ProjectView({ vaad, books, go, done, id }: SheetProps & { id: string }) {
  const project = books.projects.find((item) => item.id === id);
  if (!project) return null;
  const status = projectStatus(books, project);
  const spending = books.expenses.filter((item) => item.project === id);
  return (
    <div className="s-form">
      <div className="v-preview">
        <p><span>נאסף</span><b>{money(status.collected)} מתוך {money(status.goal)}</b></p>
        <p><span>הוצא</span><b>{money(status.spent)}</b></p>
        <p><span>נשאר בקופת הגבייה</span><b>{money(status.left)}</b></p>
      </div>
      <button type="button" className="s-secondary-button v-plain" onClick={() => go({ type: "expense", project: id })}>רישום הוצאה מהגבייה</button>
      <section>
        {status.rows.map((row) => (
          <button key={row.unit} type="button" className="v-line v-go" onClick={() => go({ type: "project-pay", id, unit: row.unit })}>
            <span>דירה {row.num}, {row.name}</span>
            <b data-tone={row.missing ? "out" : "in"}>{row.exempt ? EXEMPT : row.missing ? `חסר ${money(row.missing)}` : "שולם"}</b>
          </button>
        ))}
      </section>
      {status.collected === 0 && spending.length === 0 && (
        <button
          type="button"
          className="s-text-button v-delete"
          onClick={() => {
            if (!window.confirm("למחוק את הגבייה?")) return;
            const exempt = books.projectPayments.filter((item) => item.project === id);
            void vaad.save([change("project", project, true), ...exempt.map((item) => change("project_payment", item, true))]).then(() => done("הגבייה נמחקה"), () => {});
          }}
        >
          מחיקת הגבייה
        </button>
      )}
    </div>
  );
}

function ProjectPay({ vaad, books, go, id, unit }: SheetProps & { id: string; unit: string }) {
  const project = books.projects.find((item) => item.id === id)!;
  const row = projectStatus(books, project).rows.find((item) => item.unit === unit)!;
  const [amount, setAmount] = useState(String(row.missing || project.amount));
  const [date, setDate] = useState(todayIso);
  const [how, setHow] = useState(HOW[0]);
  const settled = row.missing === 0;
  const back = () => go({ type: "project", id });
  const record = (item: { amount: number; how: string }) =>
    vaad.save([change("project_payment", { id: newId(), project: id, unit, date, ...item })]).then(back);
  return (
    <div className="s-form">
      <p className="s-detail">דירה {row.num}, {row.name}</p>
      {row.payments.map((payment) => (
        <div key={payment.id} className="v-line">
          <span>{day(payment.date)}<small>{payment.how}</small></span>
          <b>{money(payment.amount)}</b>
          <button type="button" className="s-text-button v-remove" aria-label={`מחיקת הרישום מ־${day(payment.date)}`} onClick={() => {
            if (window.confirm("למחוק את הרישום?")) void vaad.save([change("project_payment", payment, true)]).then(back);
          }}>מחיקה</button>
        </div>
      ))}
      {!settled && (
        <>
          <Form submit="שמירת התשלום" onSubmit={() => record({ amount: Number(amount), how })}>
            <Amount label="סכום בשקלים" value={amount} onChange={setAmount} />
            <Day label="תאריך התשלום" value={date} onChange={setDate} max={todayIso()} />
            <Pick label="איך שולם" value={how} onChange={setHow} options={HOW.map((item) => [item, item])} />
          </Form>
          <button type="button" className="s-text-button" onClick={() => void record({ amount: 0, how: EXEMPT })}>הדירה פטורה מהגבייה</button>
        </>
      )}
      <button type="button" className="s-text-button" onClick={back}>חזרה לגבייה</button>
    </div>
  );
}

function FaultForm({ vaad, books, done, fault }: SheetProps & { fault?: Fault }) {
  const [title, setTitle] = useState(fault?.title ?? "");
  const [handler, setHandler] = useState(fault?.handler ?? "");
  const [urgent, setUrgent] = useState(fault?.urgent ? "yes" : "no");
  const [status, setStatus] = useState<string>(fault?.status ?? "open");
  const [note, setNote] = useState("");
  return (
    <>
    {fault && <FaultPhoto fault={fault} />}
    <Form
      submit={fault ? "שמירת העדכון" : "שמירה"}
      onSubmit={async () => {
        const item: Fault = { ...fault, id: fault?.id ?? newId(), date: fault?.date ?? todayIso(), title: title.trim(), handler: handler.trim(), urgent: urgent === "yes", status: status as Fault["status"] };
        const remark = note.trim();
        await vaad.save([change("fault", item), ...(remark ? [change("fault_note", { id: newId(), fault: item.id, by: "הוועד", text: remark, date: todayIso() })] : [])]);
        done(fault ? "התקלה עודכנה" : "התקלה נרשמה");
      }}
    >
      <Text label="מה התקלה" value={title} onChange={setTitle} required />
      <Text label="מי מטפל" value={handler} onChange={setHandler} />
      <Pick label="דחיפות" value={urgent} onChange={setUrgent} options={[["no", "רגיל"], ["yes", "דחוף"]]} />
      <Pick label="מצב" value={status} onChange={setStatus} options={[["open", "פתוחה"], ["working", "בטיפול"], ["done", "טופלה"]]} />
      {fault && <FaultNotes books={books} fault={fault}><Text label="הערה חדשה" hint="אפשר להשאיר ריק. השכנים רואים את ההערות." value={note} onChange={setNote} maxLength={300} /></FaultNotes>}
    </Form>
    {fault && (
      <button type="button" className="s-text-button v-delete" onClick={() => void vaad.save([change("fault", fault, true)]).then(() => done("התקלה נמחקה", () => void vaad.save([change("fault", fault)])), () => {})}>מחיקת התקלה</button>
    )}
    </>
  );
}

function UpdateForm({ vaad, done }: SheetProps) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  return (
    <Form
      submit="פרסום לשכנים"
      onSubmit={async () => {
        await vaad.save([change("update", { id: newId(), title: title.trim(), text: text.trim(), date: todayIso() })]);
        done("העדכון פורסם לשכנים");
      }}
    >
      <Text label="כותרת" value={title} onChange={setTitle} required placeholder="הפסקת מים ביום ראשון" maxLength={60} />
      <Field label="פרטים">
        <textarea className="s-input v-area" rows={4} maxLength={600} value={text} onChange={(event) => setText(event.target.value)} />
      </Field>
    </Form>
  );
}

function Switch({ label, sub, checked, onChange }: { label: string; sub?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="v-line v-switch">
      <span>{label}{sub && <small>{sub}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function Access({ vaad, books }: SheetProps) {
  const { building } = books;
  const { share } = building;
  const set = (patch: Partial<typeof share>) => void vaad.saveBuilding({ ...building, share: { ...share, ...patch } });
  return (
    <div className="s-form">
      <Switch label="הנתונים פתוחים לשכנים" sub={share.open ? "כיבוי מסתיר הכול בבת אחת" : "כרגע השכנים רואים רק הודעות מול הוועד"} checked={share.open} onChange={(open) => set({ open })} />
      {share.open && (
        <>
          <Pick
            label="המצב הכללי של הבניין"
            value={share.overview}
            onChange={(overview) => set({ overview: overview as typeof share.overview })}
            options={[["none", "לא מוצג"], ["totals", "סיכום בלבד"], ["apartments", "סיכום, ואילו דירות שילמו"], ["names", "הכול, עם שמות וסכומים"]]}
            hint={share.overview === "names" ? "כל שכן יראה את שם המשפחה של כל דירה וכמה היא חייבת. כדאי להסכים על זה באסיפת דיירים." : share.overview === "apartments" ? "כל שכן יראה לאילו דירות יש חוב, בלי שמות וסכומים. כדאי להסכים על זה באסיפת דיירים." : "שמות וסכומים של אחרים לא מוצגים לשכנים."}
          />
          <section>
            <Switch label="קופת הוועד" sub="יתרה והוצאות החודש" checked={share.cash} onChange={(cash) => set({ cash })} />
            <Switch label="גביות מיוחדות" sub="כמה נאסף, בלי פירוט לפי דירות" checked={share.projects} onChange={(projects) => set({ projects })} />
            <Switch label="תקלות" sub="לראות, לדווח ולהוסיף הערות" checked={share.faults} onChange={(faults) => set({ faults })} />
          </section>
        </>
      )}
    </div>
  );
}

function Users({ vaad, books, go }: SheetProps) {
  const current = books.accounts.filter(isCurrent);
  const closed = current.filter((account) => !account.access && !account.committee);
  return (
    <div className="s-form">
      <p className="s-detail">חבר ועד רואה ומעדכן הכול. שכן רואה רק את מה שפתחתם, ואת החשבון שלו.</p>
      {closed.length > 0 && (
        <button type="button" className="s-secondary-button v-plain" onClick={() => void vaad.save(closed.map((account) => change("account", { ...account, access: true })))}>
          פתיחה לכל מי שחסום ({closed.length})
        </button>
      )}
      <section>
        {current.map((account) => (
          <div key={account.id} className="v-line v-user">
            <span>{account.name}<small>דירה {account.num}{vaad.opened?.links && ` · ${linkState(vaad, account)}`}</small></span>
            <select
              className="s-input v-role"
              aria-label={`הרשאה, דירה ${account.num}`}
              value={account.committee ? "committee" : account.access ? "neighbour" : "blocked"}
              onChange={(event) => void vaad.save([change("account", { ...account, access: event.target.value !== "blocked", committee: event.target.value === "committee" })])}
            >
              <option value="committee">חבר ועד</option>
              <option value="neighbour">שכן</option>
              <option value="blocked">חסום</option>
            </select>
            <button type="button" className="s-chip" aria-label={`קישור אישי, דירה ${account.num}`} onClick={() => go({ type: "link", id: account.id })}>קישור</button>
          </div>
        ))}
      </section>
    </div>
  );
}

const linkState = (vaad: Vaad, account: Account) => {
  const link = vaad.opened?.links?.[account.id];
  return !link ? "אין קישור" : link.used ? `נכנס ב־${day(link.used.slice(0, 10))}` : "עוד לא נכנס";
};

/** The resident's way in: a link instead of a password. The code is shown once, when it is made. */
function PersonalLink({ vaad, account }: AccountProps) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const has = Boolean(vaad.opened?.links?.[account.id]);
  const mine = vaad.opened?.me === account.id;
  const allowed = account.access || account.committee;
  const phone = isMadeUp(account.phone ?? "") ? "" : whatsappNumber(account.phone);
  const text = `שלום ${account.name},\nזה הקישור האישי שלך לאפליקציה של הבניין. רואים בו את התשלומים, העדכונים והתקלות, ואפשר לכתוב לוועד.\nהוא מיועד רק לדירה ${account.num}, אז לא להעביר אותו הלאה.\n${url}`;
  if (!vaad.link) {
    return <p className="s-detail">כאן יוצרים לכל דירה קישור אישי במקום סיסמה, ושולחים אותו בוואטסאפ. בהדגמה לא נוצר קישור אמיתי.</p>;
  }
  async function make() {
    if (has && !window.confirm(mine ? "ליצור לך קישור חדש? הקישור הקודם יפסיק לעבוד, גם במסך הבית." : "ליצור קישור חדש? הקישור הקודם יפסיק לעבוד.")) return;
    setBusy(true);
    try {
      if (!allowed) await vaad.save([change("account", { ...account, access: true })]);
      setUrl(personalLink(await vaad.link!(account.id)));
    } catch { /* already said */ }
    setBusy(false);
  }
  return (
    <div className="s-form">
      <p className="s-detail">{account.name}{account.committee ? ". חבר ועד: הקישור פותח את כל הניהול." : ""}</p>
      {url ? (
        <>
          <p className="v-check">הקישור מוצג רק עכשיו. שולחים אותו לדייר, או מעתיקים.</p>
          <pre className="v-text" dir="ltr">{url}</pre>
          <a className="s-primary v-plain v-send" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`}>שליחה בוואטסאפ</a>
          <button type="button" className="s-secondary-button v-plain" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}>העתקת ההודעה עם הקישור</button>
          {copied !== null && <p role="status" className={copied ? "s-msg-ok" : "s-msg-err"}>{copied ? "ההודעה הועתקה" : "ההעתקה לא הצליחה. אפשר לסמן את הקישור ולהעתיק."}</p>}
        </>
      ) : (
        <>
          <p className="s-detail">{!allowed ? "הדירה חסומה כרגע. יצירת קישור תפתח לה גישה." : has ? `יש קישור פעיל, ${linkState(vaad, account)}.` : "עוד לא נוצר קישור לדירה הזו."}</p>
          <button type="button" className="s-primary" disabled={busy} onClick={() => void make()}>{has ? "החלפה בקישור חדש" : allowed ? "יצירת קישור" : "פתיחת גישה ויצירת קישור"}</button>
        </>
      )}
      {has && !mine && (
        <button type="button" className="s-text-button v-delete" onClick={() => { if (window.confirm(`לבטל את הקישור של דירה ${account.num}? מי שמחזיק בו לא יוכל להיכנס.`)) void vaad.unlink!(account.id).then(() => setUrl(""), () => {}); }}>ביטול הקישור</button>
      )}
    </div>
  );
}

function CopyText({ text, note, done }: SheetProps & { text: string; note?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="s-form">
      {note && <p className="s-detail">{note}</p>}
      <pre className="v-text">{text}</pre>
      <button type="button" className="s-primary" onClick={() => navigator.clipboard.writeText(text).then(() => done("הטקסט הועתק"), () => setFailed(true))}>העתקת הטקסט</button>
      {failed && <p role="alert" className="s-msg-err">ההעתקה לא הצליחה. אפשר לסמן את הטקסט ולהעתיק.</p>}
      <a className="s-whatsapp-button" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(text)}`}>שליחה בוואטסאפ</a>
    </div>
  );
}

function Notice({ books, month, late, done }: SheetProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [title, setTitle] = useState("הודעה מוועד הבית");
  const [names, setNames] = useState("no");
  const [message, setMessage] = useState(DEFAULT_NOTICE);
  const [error, setError] = useState("");
  const options = { title, names: names === "yes", message };

  useEffect(() => {
    if (canvasRef.current) drawNotice(canvasRef.current, books, month, { title, names: names === "yes", message }, late);
  }, [books, month, late, title, names, message]);

  function save() {
    setError("");
    canvasRef.current?.toBlob((blob) => {
      if (!blob) return setError("יצירת התמונה לא הצליחה. נסו שוב.");
      const file = new File([blob], `vaad-${month}.png`, { type: "image/png" });
      // Phones share or save the picture; computers download it.
      if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        navigator.share({ files: [file] }).catch((reason: Error) => {
          if (reason.name !== "AbortError") setError("השיתוף לא הצליח. נסו לפתוח בדפדפן.");
        });
        return;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = file.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    }, "image/png");
  }

  return (
    <div className="s-form">
      <canvas ref={canvasRef} className="v-notice" role="img" aria-label={noticeText(books, month, options, late)} />
      <button type="button" className="s-primary" onClick={save}>שמירה או שיתוף של הדף</button>
      {error && <p role="alert" className="s-msg-err">{error}</p>}
      <button type="button" className="s-secondary-button v-plain" onClick={() => navigator.clipboard.writeText(noticeText(books, month, options, late)).then(() => done("הטקסט הועתק"), () => setError("ההעתקה לא הצליחה."))}>העתקת הטקסט</button>
      <Pick label="פירוט" value={names} onChange={setNames} options={[["no", "סכום כולל, בלי שמות"], ["yes", "עם שמות ודירות"]]} hint={names === "yes" ? "שימו לב: כל מי שעובר בלובי יראה מי חייב וכמה." : undefined} />
      <Text label="כותרת" value={title} onChange={setTitle} maxLength={40} />
      <Field label="הודעה">
        <textarea className="s-input v-area" rows={4} maxLength={400} value={message} onChange={(event) => setMessage(event.target.value)} />
      </Field>
    </div>
  );
}

function BuildingForm({ vaad, books, month, done }: SheetProps) {
  const { building } = books;
  const [name, setName] = useState(building.name);
  const before = buildingFee(building, month);
  const [fee, setFee] = useState(String(before));
  const [from, setFrom] = useState(month);
  const [opening, setOpening] = useState(String(building.opening));
  const [payInfo, setPayInfo] = useState(building.payInfo);
  const [perFloor, setPerFloor] = useState(String(building.perFloor));
  const [dueDay, setDueDay] = useState(String(building.dueDay));
  const months = [0, 1, 2, 3].map((step) => monthOf(monthIndex(month) + step));
  return (
    <Form
      submit="שמירה"
      onSubmit={async () => {
        await vaad.saveBuilding({
          ...building, name: name.trim(), opening: Number(opening) || 0, payInfo: payInfo.trim(), perFloor: Number(perFloor), dueDay: Number(dueDay),
          fees: Number(fee) === before ? building.fees : withRate(building.fees, { from, amount: Number(fee) }),
        });
        done("פרטי הבניין נשמרו");
      }}
    >
      <Text label="כתובת או שם הבניין" value={name} onChange={setName} required />
      <Amount label="ועד חודשי לדירה" value={fee} onChange={setFee} min={0} hint="שינוי מחיר לא משנה חודשים שעברו." />
      {Number(fee) !== before && <Pick label="המחיר החדש חל מ" value={from} onChange={setFrom} options={months.map((item) => [item, monthName(item)])} />}
      <Text label="איך משלמים" value={payInfo} onChange={setPayInfo} hint="מופיע אצל השכנים, בתזכורות ובדף ללוח המודעות" />
      <Pick label="לשלם עד ה־ בחודש" value={dueDay} onChange={setDueDay} options={["1", "5", "10", "15", "20", "28"].map((item) => [item, item])} hint="רק אחרי התאריך הזה חודש שלא שולם נחשב חוב." />
      <Amount label="כסף שהיה בקופה בתחילת הרישום" value={opening} onChange={setOpening} min={-1000000} required={false} />
      <Pick label="דירות בקומה" value={perFloor} onChange={setPerFloor} options={["1", "2", "3", "4", "5", "6"].map((item) => [item, item])} />
    </Form>
  );
}

function NewBuilding({ vaad, month, done }: SheetProps) {
  const [name, setName] = useState("");
  const [fee, setFee] = useState("250");
  const [perFloor, setPerFloor] = useState("4");
  const [text, setText] = useState("");
  return (
    <Form
      submit="פתיחת הבניין"
      onSubmit={async () => {
        await vaad.createBuilding(
          name.trim(),
          { perFloor: Number(perFloor), start: month, fees: [{ from: month, amount: Number(fee) }], opening: 0, payInfo: "" },
          parseResidents(text).map((row) => newAccount(row, month))
        );
        done("הבניין נפתח");
      }}
    >
      <Text label="כתובת או שם הבניין" value={name} onChange={setName} required />
      <Amount label="ועד חודשי לדירה" value={fee} onChange={setFee} min={0} />
      <Pick label="דירות בקומה" value={perFloor} onChange={setPerFloor} options={["1", "2", "3", "4", "5", "6"].map((item) => [item, item])} />
      <Residents value={text} onChange={setText} />
    </Form>
  );
}
