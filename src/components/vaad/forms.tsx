"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { day } from "@/lib/vaad/texts";

export const HOW = ["מזומן", "העברה", "הוראת קבע", "ביט או פייבוקס", "צ׳ק"];
export const newId = () => crypto.randomUUID();

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="s-field">
      <span className="s-label v-label">{label}</span>
      {children}
      {hint && <span className="s-hint v-hint">{hint}</span>}
    </label>
  );
}

type InputProps = { label: string; hint?: string; value: string; onChange: (value: string) => void };

export function Text({ label, hint, value, onChange, ...rest }: InputProps & { required?: boolean; inputMode?: "tel"; placeholder?: string; maxLength?: number }) {
  return (
    <Field label={label} hint={hint}>
      <input className="s-input" value={value} maxLength={120} onChange={(event) => onChange(event.target.value)} {...rest} />
    </Field>
  );
}

export function Amount({ label, hint, value, onChange, min = 0.01, required = true }: InputProps & { min?: number; required?: boolean }) {
  return (
    <Field label={label} hint={hint}>
      <input className="s-input" type="number" inputMode="decimal" step="0.01" min={min} max={1000000} required={required} value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

/** The browser writes a date in its own language (12/22/2026 in English), so the date is written over it. While typing on a keyboard the browser's own is shown. */
export function Day({ label, hint, value, onChange, max }: InputProps & { max?: string }) {
  const [typing, setTyping] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <Field label={label} hint={hint}>
      <span className="v-day" data-typing={typing || !value ? "true" : undefined}>
        <input ref={input} className="s-input" type="date" required min="2000-01-01" max={max} value={value} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key !== "Tab" && event.key !== "Escape") setTyping(true); }} onBlur={() => setTyping(false)} onClick={() => { setTyping(false); try { input.current?.showPicker(); } catch {} }} />
        <span aria-hidden="true">{value && day(value)}</span>
      </span>
    </Field>
  );
}

export function Pick({ label, hint, value, onChange, options }: InputProps & { options: Array<[string, string]> }) {
  return (
    <Field label={label} hint={hint}>
      <select className="s-input" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([id, text]) => (
          <option key={id} value={id}>{text}</option>
        ))}
      </select>
    </Field>
  );
}

/** One save at a time: a double tap must not record a payment twice. */
export function Form({ submit, onSubmit, children, foot }: { /** Stays in view with the button while a long form scrolls. */ foot?: ReactNode; submit: string; onSubmit: () => Promise<void> | void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onSubmit();
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }
  return (
    <form className="s-form" onSubmit={(event) => void save(event)}>
      {children}
      <div className={foot ? "v-form-end v-form-foot" : "v-form-end"}>
        {foot}
        {failed && <p role="alert" className="s-msg-err">לא נשמר. נסו שוב.</p>}
        <button type="submit" className="s-primary" disabled={busy}>{submit}</button>
      </div>
    </form>
  );
}
