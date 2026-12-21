"use client";

import { useState } from "react";
import { Amount, Form, newId, Text } from "@/components/vaad/forms";
import type { SheetProps } from "@/components/vaad/sheets";
import { readingBalance, readingChanges, sampleReading, type FileReading } from "@/lib/vaad/importFile";
import { total } from "@/lib/vaad/model";
import { money, monthName } from "@/lib/vaad/texts";

/** File → what was read → the person corrects and approves → a building. */
export default function ImportFile({ vaad, month, done }: SheetProps) {
  const [reading, setReading] = useState<FileReading | null>(null);
  const [busy, setBusy] = useState(false);

  if (!reading) {
    // The demo never sends the chosen file: it only shows what the steps look like.
    const read = () => {
      setBusy(true);
      window.setTimeout(() => setReading(sampleReading(month)), 1200);
    };
    return (
      <div className="s-form">
        <p className="s-detail">מעלים צילום של טבלת התשלומים, PDF או אקסל. ה־AI קורא ממנו דירות, שמות ותשלומים, ואתם בודקים ומאשרים.</p>
        <p className="v-preview">בהדגמה הקובץ שלכם לא נשלח ולא נקרא. תראו את השלבים על טבלה לדוגמה.</p>
        <label className="s-primary v-file" data-busy={busy ? "true" : undefined}>
          {busy ? "קורא את הטבלה…" : "בחירת קובץ"}
          <input type="file" accept="image/*,application/pdf,.xlsx,.csv" disabled={busy} onChange={(event) => event.target.files?.length && read()} />
        </label>
        <button type="button" className="s-text-button" disabled={busy} onClick={read}>אין קובץ ביד? להמשיך עם טבלה לדוגמה</button>
        <p role="status" className="sr-only">{busy ? "קורא את הטבלה" : ""}</p>
      </div>
    );
  }

  const change = (index: number, patch: Partial<FileReading["residents"][number]>) =>
    setReading({ ...reading, residents: reading.residents.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  const debt = total(reading.residents, (item) => Math.max(0, readingBalance(reading, item, month)));

  return (
    <Form
      submit={`אישור ופתיחת הבניין (${reading.residents.length} דירות)`}
      onSubmit={async () => {
        const { data, changes } = readingChanges(reading, newId);
        await vaad.createBuilding(reading.name.trim(), data, changes);
        done("הנתונים נקלטו. זה הבניין החדש.");
      }}
    >
      <p className="s-detail">זה מה שנקרא מהטבלה לדוגמה. שום דבר עוד לא נשמר. אפשר לתקן לפני האישור.</p>
      {reading.check.map((item) => <p key={item} className="v-check">לבדיקה: {item}</p>)}
      <Text label="כתובת או שם הבניין" value={reading.name} onChange={(name) => setReading({ ...reading, name })} required />
      <Amount label={`ועד חודשי לדירה, מ${monthName(reading.start)}`} value={String(reading.fee)} onChange={(fee) => setReading({ ...reading, fee: Number(fee) })} min={0} />
      <ul className="v-import">
        {reading.residents.map((item, index) => {
          const left = readingBalance(reading, item, month);
          return (
            <li key={item.num}>
              <b>{item.num}</b>
              <input className="s-input" aria-label={`שם, דירה ${item.num}`} value={item.name} required onChange={(event) => change(index, { name: event.target.value })} />
              <span>
                שולם {money(total(Object.values(item.paid), (amount) => amount))}
                <em data-tone={left > 0 ? "out" : "in"}>{left > 0 ? `חוב ${money(left)}` : "אין חוב"}</em>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="s-detail">סך החובות לפי הקובץ: <strong>{money(debt)}</strong>. כדאי להשוות לסכום שמופיע בטבלה.</p>
    </Form>
  );
}
