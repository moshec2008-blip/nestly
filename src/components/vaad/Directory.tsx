"use client";

import { useState } from "react";
import { PhoneIcon, WhatsappIcon } from "@/components/vaad/icons";
import { Form, Pick, Text } from "@/components/vaad/forms";
import { findResidents, isCurrent, MAX_NUMBERS, numbersOf, withNumbers, type Account, type Books, type PhoneNumber, type Whose } from "@/lib/vaad/model";
import { dialNumber, isMadeUp, isMobile, WHOSE, whatsappNumber } from "@/lib/vaad/texts";
import { change, type Vaad } from "@/lib/vaad/useVaad";

const at = (account: Account) => `דירה ${account.num}, ${account.name}`;

const WHOSE_OPTIONS: Array<[string, string]> = [["", "לא צוין"], ...Object.entries(WHOSE)];

/** Number and consent together: a number reaches the neighbours only when its owner agreed. */
export function PhoneForm({ account, mine, save, onDone }: { account: Account; mine?: boolean; save: Vaad["save"]; onDone: () => void }) {
  const [numbers, setNumbers] = useState<PhoneNumber[]>(() => { const now = numbersOf(account); return now.length ? now : [{ phone: "" }]; });
  const [name, setName] = useState(account.name);
  const [landlordPhone, setLandlordPhone] = useState(account.landlordPhone ?? "");
  const [wrong, setWrong] = useState(false);
  const usable = (value: string) => !value.trim() || Boolean(whatsappNumber(value));
  function edit(index: number, part: Partial<PhoneNumber>) {
    setNumbers(numbers.map((item, place) => (place === index ? { ...item, ...part } : item)));
    setWrong(false);
  }
  return (
    <Form
      submit="שמירה"
      onSubmit={async () => {
        if (!numbers.every((item) => usable(item.phone)) || !usable(landlordPhone)) return setWrong(true);
        await save([change("account", { ...withNumbers(account, numbers), name: name.trim() || account.name, landlordPhone: landlordPhone.trim() || undefined })]);
        onDone();
      }}
    >
      {!mine && <Text label="שם" value={name} onChange={setName} required />}
      {numbers.map((item, index) => (
        <fieldset key={index} className="v-number">
          <legend className="sr-only">מספר {index + 1}</legend>
          <Text label={index ? `טלפון ${index + 1}` : "טלפון"} value={item.phone} onChange={(phone) => edit(index, { phone })} inputMode="tel" placeholder="050-0000000" />
          <Pick label="של מי המספר" value={item.of ?? ""} onChange={(of) => edit(index, { of: (of || undefined) as Whose | undefined })} options={WHOSE_OPTIONS} />
          <label className="v-line v-switch">
            <span>להציג לשכנים<small>{mine ? "השכנים יראו את השם ואת המספר הזה" : "רק אם הדייר הסכים. בלי זה רק הוועד רואה"}</small></span>
            <input type="checkbox" role="switch" checked={Boolean(item.listed)} onChange={(event) => edit(index, { listed: event.target.checked })} />
          </label>
          {index > 0 && <button type="button" className="s-text-button v-delete" aria-label={`הסרת מספר ${index + 1}`} onClick={() => { setNumbers(numbers.filter((_, place) => place !== index)); setWrong(false); }}>הסרת המספר</button>}
        </fieldset>
      ))}
      {numbers.length < MAX_NUMBERS && <button type="button" className="s-secondary-button v-plain" onClick={() => setNumbers([...numbers, { phone: "" }])}>הוספת מספר נוסף</button>}
      {!mine && account.tenure === "renter" && (
        <Text label={`טלפון של בעל הדירה${account.landlord && account.landlord !== "בעל הדירה" ? `, ${account.landlord}` : ""}`} value={landlordPhone} onChange={(value) => { setLandlordPhone(value); setWrong(false); }} inputMode="tel" hint="רק הוועד רואה אותו" />
      )}
      {wrong && <p role="alert" className="s-msg-err">אחד המספרים לא נראה תקין. כדאי לבדוק שלא חסרה ספרה.</p>}
    </Form>
  );
}

function Contact({ who, phone, onMadeUp }: { who: string; phone: string; onMadeUp: () => void }) {
  // The demo's numbers belong to nobody, so its buttons explain instead of calling.
  const stop = isMadeUp(phone) ? (event: { preventDefault: () => void }) => { event.preventDefault(); onMadeUp(); } : undefined;
  return (
    <span className="v-contact">
      <a className="s-chip" href={`tel:${dialNumber(phone)}`} aria-label={`חיוג אל ${who}`} onClick={stop}><PhoneIcon />חיוג</a>
      {isMobile(phone) && <a className="s-chip v-whatsapp" href={`https://wa.me/${whatsappNumber(phone)}`} target="_blank" rel="noopener noreferrer" aria-label={`וואטסאפ אל ${who}`} onClick={stop}><WhatsappIcon />וואטסאפ</a>}
    </span>
  );
}

/** Everyone for the committee (`onEdit`); for a neighbour, only who agreed to be listed. */
export default function Directory({ books, me, save, onEdit }: { books: Books; me?: Account; save: Vaad["save"]; onEdit?: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [madeUp, setMadeUp] = useState(false);
  const [editing, setEditing] = useState(false);
  const all = books.accounts.filter((account) => isCurrent(account) && (!me || (account.id !== me.id && numbersOf(account).some((item) => item.listed))));
  const found = findResidents(all, query);
  const missing = all.filter((account) => !numbersOf(account).length).length;

  if (me && editing) return <PhoneForm account={me} mine save={save} onDone={() => setEditing(false)} />;
  return (
    <div className="s-form">
      {me && (
        <section className="v-preview">
          {numbersOf(me).map((item, index) => (
            <p key={index}>
              <span>{item.of ? `הטלפון של ${WHOSE[item.of]}` : "הטלפון שלי"}<small>{item.listed ? "מוצג לשכנים" : "לא מוצג לשכנים"}</small></span>
              <b><bdi dir="ltr">{item.phone}</bdi></b>
            </p>
          ))}
          {!me.phone && <p><span>הטלפון שלי</span><b>לא נרשם</b></p>}
          <button type="button" className="s-chip v-edit-numbers" onClick={() => setEditing(true)}>{me.phone ? "שינוי או הוספת מספר" : "הוספת טלפון"}</button>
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
                {!me && account.tenure && <small>{account.tenure === "renter" ? "שוכר" : "בעל הדירה"}</small>}
                {me && account.committee && <small>חבר ועד</small>}
              </span>
              {onEdit && <button type="button" className="s-text-button" aria-label={`עריכת הפרטים, דירה ${account.num}`} onClick={() => onEdit(account.id)}>עריכה</button>}
            </div>
            {numbersOf(account).filter((item) => !me || item.listed).map((item, index) => (
              <div key={index} className="v-phone">
                <span><bdi dir="ltr">{item.phone}</bdi><small>{[item.of && WHOSE[item.of], !me && (item.listed ? "מוצג לשכנים" : "רק הוועד רואה")].filter(Boolean).join(" · ")}</small></span>
                <Contact who={`${at(account)}${item.of ? `, ${WHOSE[item.of]}` : ""}`} phone={item.phone} onMadeUp={() => setMadeUp(true)} />
              </div>
            ))}
            {onEdit && !account.phone && <button type="button" className="s-chip" aria-label={`הוספת טלפון, דירה ${account.num}`} onClick={() => onEdit(account.id)}>הוספת טלפון</button>}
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
