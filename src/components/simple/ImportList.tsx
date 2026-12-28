"use client";

import { useEffect, useRef, useState } from "react";
import { useShopping, type Unit } from "@/components/simple/data";
import { Icon } from "@/components/simple/icons";
import { parseShoppingList, type ListItem } from "@/components/simple/listImport";
import { toJpegBase64 } from "@/components/simple/ScanReceipt";
import { sendForReading } from "@/components/simple/scanTransport";
import { Sheet } from "@/components/simple/ui";

type Row = ListItem & { id: number; on: boolean };

/**
 * "ייבוא רשימה": a list someone sent (pasted from WhatsApp, a text file) or a photo of a handwritten
 * note. Nothing reaches the shopping list before the family has seen the products and approved.
 */
export default function ImportList({ className = "s-secondary-button" }: { className?: string }) {
  const { add } = useShopping();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const photoRef = useRef<HTMLInputElement | null>(null);
  const nextId = useRef(1);

  const show = (items: ListItem[]) => {
    if (items.length === 0) {
      setError("לא מצאנו מוצרים ברשימה. אפשר לנסות שוב או להוסיף ידנית.");
      return;
    }
    setError("");
    setRows(items.map((item) => ({ ...item, id: nextId.current++, on: true })));
  };

  // Shared into the app from WhatsApp or another app (manifest share_target): open straight on the review.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      // The title is left out: apps send a chat or sender name there, not a product.
      const shared = url.searchParams.get("shared") ?? "";
      if (!shared.trim()) return;
      setText(shared);
      setOpen(true);
      show(parseShoppingList(shared));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // The shared text stays in the address until the sheet is closed: the list screen may remount while it loads.
  const forgetShared = () => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("shared") && !url.searchParams.has("sharedTitle")) return;
    url.searchParams.delete("shared");
    url.searchParams.delete("sharedTitle");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  };

  const reset = () => {
    forgetShared();
    setText("");
    setRows(null);
    setError("");
    setBusy(false);
  };

  async function readPhoto(file: File) {
    setBusy(true);
    setError("");
    try {
      const page = await toJpegBase64(file);
      const controller = new AbortController();
      const answer = await sendForReading({ mode: "list", images: [{ data: page.data, mimeType: page.mimeType }] }, { signal: controller.signal });
      const items = ((answer.json?.analysis as { items?: Array<{ name: string; quantity?: number; unit?: string }> } | undefined)?.items ?? []).map(
        (item): ListItem => ({ name: item.name, quantity: item.quantity && item.quantity > 0 ? item.quantity : 1, unit: item.unit === "kg" ? "kg" : "unit" })
      );
      if (answer.status !== 200) {
        setError((answer.json?.message as string | undefined) ?? "לא הצלחנו לקרוא את הרשימה. אפשר להדביק אותה כטקסט.");
      } else show(items);
    } catch {
      setError("לא הצלחנו לקרוא את הרשימה. בדקו חיבור ונסו שוב, או הדביקו אותה כטקסט.");
    } finally {
      setBusy(false);
    }
  }

  async function readFile(file: File) {
    if (file.type.startsWith("image/") || file.type === "application/pdf") return readPhoto(file);
    show(parseShoppingList(await file.text()));
  }

  const chosen = rows?.filter((row) => row.on && row.name.trim()) ?? [];
  const update = (id: number, patch: Partial<Row>) => setRows((current) => current?.map((row) => (row.id === id ? { ...row, ...patch } : row)) ?? null);

  function approve() {
    for (const row of chosen) add(row.name.trim(), row.quantity, row.unit as Unit);
    setOpen(false);
    reset();
  }

  return (
    <>
      <button type="button" className={`${className} s-import-list`} onClick={() => setOpen(true)}>
        <Icon name="file" /> <span>ייבוא רשימה</span>
      </button>
      <Sheet
        open={open}
        title={rows ? "מה להוסיף לרשימה?" : "ייבוא רשימה"}
        onClose={() => {
          setOpen(false);
          reset();
        }}
      >
        <div className="s-form">
          {!rows && (
            <>
              <p className="s-hint">הדביקו רשימה שקיבלתם (למשל מוואטסאפ), או צלמו או העלו פתק. תראו הכול לפני שמוסיפים.</p>
              <label className="s-label" htmlFor="import-list-text">הדבקת רשימה</label>
              <textarea id="import-list-text" className="s-input" rows={6} value={text} onChange={(event) => setText(event.target.value)} placeholder={"חלב 2\nלחם\nביצים"} />
              <button type="button" className="s-primary" disabled={!text.trim() || busy} onClick={() => show(parseShoppingList(text))}>
                סידור לפי מוצרים
              </button>
              <input
                ref={photoRef}
                type="file"
                accept="image/*,application/pdf,text/plain,.txt"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void readFile(file);
                }}
              />
              <button type="button" className="s-secondary-button" disabled={busy} onClick={() => photoRef.current?.click()}>
                <Icon name="camera" /> {busy ? "קוראים את הרשימה…" : "צילום או העלאת פתק / קובץ"}
              </button>
            </>
          )}
          {rows && (
            <>
              <ul className="s-list">
                {rows.map((row) => (
                  <li key={row.id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.25rem 0" }}>
                    <input type="checkbox" style={{ width: "1.4rem", height: "1.4rem", flex: "none" }} checked={row.on} aria-label={`להוסיף את ${row.name}`} onChange={(event) => update(row.id, { on: event.target.checked })} />
                    <input className="s-input" style={{ flex: 1, minWidth: 0 }} aria-label="שם המוצר" value={row.name} onChange={(event) => update(row.id, { name: event.target.value })} />
                    <input
                      className="s-input"
                      style={{ width: "4.5rem", flex: "none" }}
                      inputMode="decimal"
                      aria-label="כמות"
                      value={String(row.quantity)}
                      onChange={(event) => {
                        const value = Number(event.target.value.replace(",", "."));
                        if (value > 0) update(row.id, { quantity: value });
                      }}
                    />
                    <select
                      className="s-input"
                      style={{ width: "4.8rem", flex: "none" }}
                      aria-label="יחידה"
                      value={row.unit}
                      onChange={(event) => update(row.id, { unit: event.target.value as Unit })}
                    >
                      <option value="unit">יח׳</option>
                      <option value="kg">ק״ג</option>
                    </select>
                  </li>
                ))}
              </ul>
              <button type="button" className="s-primary" disabled={chosen.length === 0} onClick={approve}>
                {chosen.length === 1 ? "הוספת מוצר אחד לרשימה" : `הוספת ${chosen.length} מוצרים לרשימה`}
              </button>
              <button type="button" className="s-text-button s-center" onClick={reset}>
                חזרה
              </button>
            </>
          )}
          {error && (
            <p className="s-detail" role="alert">
              {error}
            </p>
          )}
        </div>
      </Sheet>
    </>
  );
}
