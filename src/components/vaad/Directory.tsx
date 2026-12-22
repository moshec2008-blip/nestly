"use client";

import { useState } from "react";
import { Form, Text } from "@/components/vaad/forms";
import { findResidents, isCurrent, type Account, type Books } from "@/lib/vaad/model";
import { dialNumber, isMadeUp, isMobile, whatsappNumber } from "@/lib/vaad/texts";
import { change, type Vaad } from "@/lib/vaad/useVaad";

const at = (account: Account) => `דירה ${account.num}, ${account.name}`;

/** Phone and consent together: a number reaches the neighbours only when its owner agreed. */
export function PhoneForm({ account, mine, save, onDone }: { account: Account; mine?: boolean; save: Vaad["save"]; onDone: () => void }) {
  const [phone, setPhone] = useState(account.phone ?? "");
  const [landlordPhone, setLandlordPhone] = useState(account.landlordPhone ?? "");
  const [listed, setListed] = useState(Boolean(account.listed));
  const [wrong, setWrong] = useState(false);
  const usable = (value: string) => !value.trim() || Boolean(whatsappNumber(value));
  return (
    <Form
      submit="שמירה"
      onSubmit={async () => {
        if (!usable(phone) || !usable(landlordPhone)) return setWrong(true);
        const next: Account = { ...account, phone: phone.trim() || undefined, landlordPhone: landlordPhone.trim() || undefined, listed: Boolean(phone.trim()) && listed };
        await save([change("account", next)]);
        onDone();
      }}
    >
      {!mine && <p className="s-detail">{at(account)}</p>}
      <Text label="טלפון" value={phone} onChange={(value) => { setPhone(value); setWrong(false); }} inputMode="tel" placeholder="050-0000000" />
      {!mine && account.tenure === "renter" && (
        <Text label={`טלפון של בעל הדירה${account.landlord && account.landlord !== "בעל הדירה" ? `, ${account.landlord}` : ""}`} value={landlordPhone} onChange={(value) => { setLandlordPhone(value); setWrong(false); }} inputMode="tel" hint="רק הוועד רואה אותו" />
      )}
      {wrong && <p role="alert" className="s-msg-err">המספר לא נראה תקין. כדאי לבדוק שלא חסרה ספרה.</p>}
      <label className="v-line v-switch">
        <span>להציג לשכנים<small>{mine ? "השכנים יראו את השם והטלפון שלך" : "רק אם הדייר הסכים. בלי זה רק הוועד רואה"}</small></span>
        <input type="checkbox" role="switch" checked={listed} onChange={(event) => setListed(event.target.checked)} />
      </label>
    </Form>
  );
}

function Contact({ who, phone, onMadeUp }: { who: string; phone: string; onMadeUp: () => void }) {
  // The demo's numbers belong to nobody, so its buttons explain instead of calling.
  const stop = isMadeUp(phone) ? (event: { preventDefault: () => void }) => { event.preventDefault(); onMadeUp(); } : undefined;
  return (
    <span className="v-contact">
      <a className="s-chip" href={`tel:${dialNumber(phone)}`} aria-label={`חיוג אל ${who}`} onClick={stop}>חיוג</a>
      {isMobile(phone) && <a className="s-chip" href={`https://wa.me/${whatsappNumber(phone)}`} target="_blank" rel="noopener noreferrer" aria-label={`וואטסאפ אל ${who}`} onClick={stop}>וואטסאפ</a>}
    </span>
  );
}

/** Everyone for the committee (`onEdit`); for a neighbour, only who agreed to be listed. */
export default function Directory({ books, me, save, onEdit }: { books: Books; me?: Account; save: Vaad["save"]; onEdit?: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [madeUp, setMadeUp] = useState(false);
  const [editing, setEditing] = useState(false);
  const all = books.accounts.filter((account) => isCurrent(account) && (!me || (account.id !== me.id && account.listed && account.phone)));
  const found = findResidents(all, query);
  const missing = all.filter((account) => !account.phone).length;

  if (me && editing) return <PhoneForm account={me} mine save={save} onDone={() => setEditing(false)} />;
  return (
    <div className="s-form">
      {me && (
        <section className="v-preview">
          <p><span>הטלפון שלי</span><b>{me.phone ? <bdi dir="ltr">{me.phone}</bdi> : "לא נרשם"}</b></p>
          <p><span>{me.phone && me.listed ? "מוצג לשכנים" : "לא מוצג לשכנים"}</span><button type="button" className="s-text-button" onClick={() => setEditing(true)}>שינוי</button></p>
        </section>
      )}
      {all.length > 0 && (
        <label className="s-field">
          <span className="s-label v-label">חיפוש</span>
          <input className="s-input" type="search" value={query} placeholder="שם או מספר דירה" onChange={(event) => setQuery(event.target.value)} />
        </label>
      )}
      <p className="s-hint" role="status">
        {madeUp ? "אלה מספרים בדויים, ולכן אי אפשר להתקשר מההדגמה."
          : query && !found.length ? "לא נמצא דייר כזה."
          : me ? (all.length ? "מופיעים רק שכנים שהסכימו להציג את הטלפון שלהם." : "עוד אין שכנים שהסכימו להציג את הטלפון שלהם.")
          : missing ? `חסר טלפון ל־${missing} מתוך ${all.length} דירות.` : "לכל הדירות יש טלפון."}
      </p>
      <ul className="v-directory">
        {found.map((account) => (
          <li key={account.id}>
            <div className="v-person">
              <span>
                <b>{at(account)}</b>
                {account.phone && <small><bdi dir="ltr">{account.phone}</bdi></small>}
                {!me && <small>{[account.tenure === "renter" ? "שוכר" : account.tenure === "owner" ? "בעל הדירה" : "", account.phone ? (account.listed ? "מוצג לשכנים" : "רק הוועד רואה") : ""].filter(Boolean).join(" · ")}</small>}
                {me && account.committee && <small>חבר ועד</small>}
              </span>
              {onEdit && account.phone && <button type="button" className="s-text-button" aria-label={`שינוי הטלפון, דירה ${account.num}`} onClick={() => onEdit(account.id)}>שינוי</button>}
            </div>
            {account.phone
              ? <Contact who={at(account)} phone={account.phone} onMadeUp={() => setMadeUp(true)} />
              : onEdit && <button type="button" className="s-chip" aria-label={`הוספת טלפון, דירה ${account.num}`} onClick={() => onEdit(account.id)}>הוספת טלפון</button>}
            {!me && account.tenure === "renter" && (account.landlord || account.landlordPhone) && (
              <div className="v-landlord">
                <small>{account.landlord && account.landlord !== "בעל הדירה" ? `בעל הדירה: ${account.landlord}` : "בעל הדירה"}{account.landlordPhone ? <> · <bdi dir="ltr">{account.landlordPhone}</bdi></> : " · אין טלפון"}</small>
                {account.landlordPhone && <Contact who={`בעל דירה ${account.num}`} phone={account.landlordPhone} onMadeUp={() => setMadeUp(true)} />}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
