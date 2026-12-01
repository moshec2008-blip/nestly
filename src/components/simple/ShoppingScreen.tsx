"use client";

import { useState, type FormEvent } from "react";
import { quantityOf, useRegulars, useShopping } from "@/components/simple/data";
import ScanReceipt from "@/components/simple/ScanReceipt";
import { CheckCircle, Chips, Empty } from "@/components/simple/ui";

const STARTERS = ["חלב", "לחם", "ביצים", "עגבניות", "מלפפונים", "גבינה", "פירות", "נייר טואלט"];

function Stepper({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
}) {
  return (
    <div className="s-stepper" role="group" aria-label={`כמות ${label}`}>
      <button type="button" onClick={() => onChange(value + 1)} aria-label={`עוד ${label}`}>
        +
      </button>
      <span aria-live="polite">{value}</span>
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        aria-label={value <= 1 ? `הסרת ${label}` : `פחות ${label}`}
      >
        {value <= 1 ? (
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        ) : (
          "−"
        )}
      </button>
    </div>
  );
}

function whatsappLink(lines: string[]) {
  const text = ["🛒 רשימת קניות", ...lines.map((line) => `• ${line}`)].join("\n");
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function AddBar({ placeholder, onAdd }: { placeholder: string; onAdd: (title: string) => void }) {
  const [text, setText] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    text
      .split(/[,\n،]+/)
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((part) => onAdd(part));
    setText("");
  }

  return (
    <form onSubmit={submit} className="s-addbar">
      <input
        id="shopping-add"
        className="s-addbar-input"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        enterKeyHint="done"
        autoComplete="off"
      />
      <button type="submit" className="s-addbar-button" disabled={!text.trim()} aria-label="הוספה">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>
    </form>
  );
}

function ListView() {
  const { items, add, toggle, setQuantity, clearBought } = useShopping();
  const { regulars } = useRegulars();
  const [showBought, setShowBought] = useState(false);

  const toBuy = items.filter((item) => !item.purchased);
  const bought = items
    .filter((item) => item.purchased)
    .sort((a, b) => (b.purchasedAt ?? "").localeCompare(a.purchasedAt ?? ""));

  const onList = new Set(toBuy.map((item) => item.title.trim()));
  const suggestions = (regulars.length > 0 ? regulars.map((r) => r.title) : items.length === 0 ? STARTERS : [])
    .filter((title) => !onList.has(title))
    .slice(0, 6);

  return (
    <>
      <AddBar placeholder="מה צריך לקנות?" onAdd={(title) => add(title)} />

      {suggestions.length > 0 && (
        <div>
          <p className="s-label">{regulars.length > 0 ? "מהקבועים שלנו" : "הצעות מהירות"}</p>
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
          <Empty icon="🧺" title="הרשימה ריקה" text="כתבו למעלה מה חסר, או בחרו מ״הקבועים שלנו״." />
        ) : (
          <ul className="s-list">
            {toBuy.map((item) => (
              <li key={item.id} className="s-row">
                <CheckCircle checked={false} onToggle={() => toggle(item.id)} label={`סימון ${item.title} כנקנה`} />
                <button type="button" className="s-row-main" onClick={() => toggle(item.id)}>
                  <span className="s-row-title">{item.title}</span>
                  {item.buyer && <span className="s-row-sub">נוסף ע״י {item.buyer}</span>}
                </button>
                <Stepper
                  value={quantityOf(item)}
                  onChange={(value) => setQuantity(item.id, value)}
                  label={item.title}
                />
              </li>
            ))}
          </ul>
        )}
        {toBuy.length > 0 && (
          <a
            className="s-card-link s-whatsapp"
            href={whatsappLink(
              toBuy.map((item) => (quantityOf(item) > 1 ? `${item.title} ×${quantityOf(item)}` : item.title))
            )}
            target="_blank"
            rel="noreferrer"
          >
            שליחת הרשימה בוואטסאפ
          </a>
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
                    <span className="s-row-title">
                      {item.title}
                      {quantityOf(item) > 1 ? ` ×${quantityOf(item)}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

function RegularsView() {
  const { items, add, setQuantity } = useShopping();
  const { regulars, addRegular, removeRegular } = useRegulars();
  const [editing, setEditing] = useState(false);

  const onListByTitle = new Map(
    items.filter((item) => !item.purchased).map((item) => [item.title.trim(), item])
  );
  const selected = regulars.filter((regular) => onListByTitle.has(regular.title)).length;

  return (
    <>
      <p className="s-intro">
        המוצרים שאתם קונים בדרך כלל. סמנו מה צריך הפעם, וכוונו כמויות — זה נכנס ישר לרשימה.
      </p>

      <ScanReceipt
        mode="shopping"
        label="📷 סריקת קבלה — ללמוד מה אנחנו קונים"
        className="s-big-action s-wide"
      />

      <AddBar placeholder="הוספת מוצר קבוע" onAdd={addRegular} />

      <section className="s-card">
        <header className="s-card-header">
          <h2>הקבועים שלנו</h2>
          {regulars.length > 0 && (
            <button type="button" className="s-text-button" onClick={() => setEditing((v) => !v)}>
              {editing ? "סיום" : "עריכה"}
            </button>
          )}
        </header>
        {regulars.length === 0 ? (
          <Empty
            icon="⭐"
            title="עוד אין קבועים"
            text="כל מוצר שתסמנו כ״נקנה״ ייכנס לכאן לבד. אפשר גם להוסיף ידנית למעלה."
          />
        ) : (
          <ul className="s-list">
            {regulars.map((regular) => {
              const onList = onListByTitle.get(regular.title);

              return (
                <li key={regular.id} className="s-row" data-selected={onList ? "true" : undefined}>
                  <CheckCircle
                    checked={Boolean(onList)}
                    onToggle={() =>
                      onList ? setQuantity(onList.id, 0) : add(regular.title, regular.usualQuantity || 1)
                    }
                    label={onList ? `הסרת ${regular.title} מהרשימה` : `הוספת ${regular.title} לרשימה`}
                  />
                  <span className="s-row-main">
                    <span className="s-row-title">{regular.title}</span>
                    {regular.timesBought > 0 && (
                      <span className="s-row-sub">
                        {regular.timesBought === 1 ? "נקנה פעם אחת" : `נקנה ${regular.timesBought} פעמים`}
                      </span>
                    )}
                  </span>
                  {editing ? (
                    <button
                      type="button"
                      className="s-text-button s-text-danger"
                      onClick={() => removeRegular(regular.id)}
                    >
                      הסרה
                    </button>
                  ) : onList ? (
                    <Stepper
                      value={quantityOf(onList)}
                      onChange={(value) => setQuantity(onList.id, value)}
                      label={regular.title}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {selected > 0 && (
        <p className="s-hint s-center">
          {selected === 1 ? "מוצר אחד מהקבועים כבר ברשימה" : `${selected} מוצרים מהקבועים כבר ברשימה`}
        </p>
      )}
    </>
  );
}

export default function ShoppingScreen() {
  const [view, setView] = useState<"list" | "regulars">("list");

  return (
    <div className="s-stack">
      <Chips
        options={[
          { id: "list", label: "הרשימה" },
          { id: "regulars", label: "⭐ הקבועים שלנו" },
        ]}
        value={view}
        onChange={setView}
      />
      {view === "list" ? <ListView /> : <RegularsView />}
    </div>
  );
}
