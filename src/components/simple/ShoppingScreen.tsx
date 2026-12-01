"use client";

import { useState, type FormEvent } from "react";
import { useShopping } from "@/components/simple/data";
import { CheckCircle, Empty } from "@/components/simple/ui";

const STARTERS = ["חלב", "לחם", "ביצים", "עגבניות", "מלפפונים", "גבינה", "פירות", "נייר טואלט"];

export default function ShoppingScreen() {
  const { items, add, toggle, remove, clearBought } = useShopping();
  const [text, setText] = useState("");
  const [showBought, setShowBought] = useState(false);

  const toBuy = items.filter((item) => !item.purchased);
  const bought = items
    .filter((item) => item.purchased)
    .sort((a, b) => (b.purchasedAt ?? "").localeCompare(a.purchasedAt ?? ""));

  const onList = new Set(toBuy.map((item) => item.title.trim()));
  const suggestions = Array.from(
    new Set([...bought.map((item) => item.title.trim()), ...(items.length === 0 ? STARTERS : [])])
  )
    .filter((title) => title && !onList.has(title))
    .slice(0, 8);

  function submit(event: FormEvent) {
    event.preventDefault();
    text
      .split(/[,\n،]+/)
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach(add);
    setText("");
  }

  return (
    <div className="s-stack">
      <form onSubmit={submit} className="s-addbar">
        <input
          id="shopping-add"
          className="s-addbar-input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="מה צריך לקנות?"
          enterKeyHint="done"
          autoComplete="off"
        />
        <button type="submit" className="s-addbar-button" disabled={!text.trim()} aria-label="הוספה">
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </button>
      </form>

      {suggestions.length > 0 && (
        <div>
          <p className="s-label">{bought.length > 0 ? "לקנות שוב?" : "הצעות מהירות"}</p>
          <div className="s-chips">
            {suggestions.map((title) => (
              <button key={title} type="button" className="s-chip" onClick={() => add(title)}>
                + {title}
              </button>
            ))}
          </div>
        </div>
      )}

      <section className="s-card">
        <header className="s-card-header">
          <h2>לקנות</h2>
          <span className="s-count">{toBuy.length}</span>
        </header>
        {toBuy.length === 0 ? (
          <Empty icon="🧺" title="הרשימה ריקה" text="כתבו למעלה מה חסר בבית, וזה יופיע כאן אצל כולם." />
        ) : (
          <ul className="s-list">
            {toBuy.map((item) => (
              <li key={item.id} className="s-row">
                <CheckCircle checked={false} onToggle={() => toggle(item.id)} label={`סימון ${item.title} כנקנה`} />
                <button type="button" className="s-row-main" onClick={() => toggle(item.id)}>
                  <span className="s-row-title">{item.title}</span>
                  {item.buyer && <span className="s-row-sub">נוסף ע״י {item.buyer}</span>}
                </button>
                <button
                  type="button"
                  className="s-row-delete"
                  onClick={() => remove(item.id)}
                  aria-label={`מחיקת ${item.title}`}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {bought.length > 0 && (
        <section className="s-card s-card-quiet">
          <header className="s-card-header">
            <button type="button" className="s-disclosure" onClick={() => setShowBought((v) => !v)} aria-expanded={showBought}>
              <h2>נקנו</h2>
              <span className="s-count">{bought.length}</span>
              <span className="s-chevron" data-open={showBought ? "true" : undefined} aria-hidden="true">‹</span>
            </button>
            <button type="button" className="s-text-button" onClick={clearBought}>
              ניקוי
            </button>
          </header>
          {showBought && (
            <ul className="s-list">
              {bought.map((item) => (
                <li key={item.id} className="s-row s-row-done">
                  <CheckCircle checked onToggle={() => toggle(item.id)} label={`החזרת ${item.title} לרשימה`} />
                  <button type="button" className="s-row-main" onClick={() => toggle(item.id)}>
                    <span className="s-row-title">{item.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
