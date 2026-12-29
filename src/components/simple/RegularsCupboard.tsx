"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  priceTrend,
  quantityOf,
  setDepartment,
  unitOf,
  useRegulars,
  useShopping,
  type ShoppingRegular,
} from "@/components/simple/data";
import {
  DEPARTMENTS,
  WEIGHABLE_DEPARTMENTS,
  groupByDepartment,
  normalizeDepartment,
} from "@/components/simple/departments";
import { Icon } from "@/components/simple/icons";
import { findOrAdd, isNotBoughtLately } from "@/components/simple/regulars";
import ScanReceipt from "@/components/simple/ScanReceipt";
import { Sheet } from "@/components/simple/ui";
import type { ShoppingItem } from "@/types/shopping";

const UNDO_MS = 6000;

export const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 });

/** Price trend badge: ▲ up, ▼ down, = unchanged. */
export function Trend({ change }: { change: number | null }) {
  if (change === null) return null;
  if (Math.abs(change) < 1) {
    return (
      <span className="s-trend" data-dir="same" aria-label="המחיר לא השתנה">
        =
      </span>
    );
  }
  const up = change > 0;
  return (
    <span
      className="s-trend"
      data-dir={up ? "up" : "down"}
      aria-label={`המחיר ${up ? "עלה" : "ירד"} ב-${Math.abs(change)} אחוז`}
    >
      {up ? "▲" : "▼"} {Math.abs(change).toLocaleString("he-IL", { maximumFractionDigits: 1 })}%
    </span>
  );
}

function PriceNow({ regular }: { regular: ShoppingRegular }) {
  const trend = priceTrend(regular);
  if (!trend) return null;
  return (
    <>
      {money.format(trend.price)}
      {regular.usualUnit === "kg" ? " לק״ג" : ""} <Trend change={trend.change} />
    </>
  );
}

const timesBought = ({ timesBought: times }: ShoppingRegular) =>
  times < 1 ? "עוד לא נקנה" : times === 1 ? "נקנה פעם אחת" : `נקנה ${times} פעמים`;

function ProductSheet({
  regular,
  onClose,
  onRemove,
}: {
  regular: ShoppingRegular | null;
  onClose: () => void;
  onRemove: (regular: ShoppingRegular) => void;
}) {
  return (
    <Sheet open={regular !== null} title={regular?.title ?? ""} onClose={onClose}>
      {regular && (
        <div className="r-sheet">
          <p>
            {priceTrend(regular) && (
              <>
                <PriceNow regular={regular} /> ·{" "}
              </>
            )}
            {timesBought(regular)}
          </p>
          <h3>מחלקה</h3>
          <div className="s-chips">
            {DEPARTMENTS.map((department) => {
              const active = normalizeDepartment(regular.department, regular.title) === department;
              return (
                <button
                  key={department}
                  type="button"
                  className="s-chip"
                  data-active={active ? "true" : undefined}
                  aria-pressed={active}
                  onClick={() => {
                    setDepartment(regular.title, department);
                    onClose();
                  }}
                >
                  {department}
                </button>
              );
            })}
          </div>
          <button type="button" className="r-delete" onClick={() => onRemove(regular)}>
            מחיקה מהקבועים
          </button>
        </div>
      )}
    </Sheet>
  );
}

/**
 * The same cupboard as the list, asleep: what the family usually buys stands in the dark.
 * A tap lights a product and puts it on the list. Nothing moves when it does.
 */
export default function RegularsCupboard({ openList }: { openList: () => void }) {
  const { items, add, setQuantity, setUnit } = useShopping();
  const { regulars, addRegular, removeRegular, restoreRegular } = useRegulars();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState<ShoppingRegular | null>(null);
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  function offerUndo(next: { text: string; run: () => void } | null) {
    window.clearTimeout(undoTimer.current);
    setUndo(next);
    if (next) undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
  }

  const toBuy = items.filter((item) => !item.purchased);
  const onListByTitle = new Map(toBuy.map((item) => [item.title.trim(), item]));
  const searching = text.trim().length > 0;
  const { found, missing } = findOrAdd(text, regulars);
  // Seasonal things (a menorah, matza) stand behind a closed door, without being deleted.
  const stale = searching ? [] : found.filter((regular) => isNotBoughtLately(regular));
  const staleIds = new Set(stale.map((regular) => regular.id));
  const staleOnList = stale.filter((regular) => onListByTitle.has(regular.title.trim())).length;
  const shelves = groupByDepartment(
    found.filter((regular) => !staleIds.has(regular.id)),
    (regular) => normalizeDepartment(regular.department, regular.title)
  );
  const listCount = toBuy.length === 1 ? "מוצר אחד" : `${toBuy.length} מוצרים`;
  const nothingYet = regulars.length === 0 && !searching;

  /** Lighting a product swaps its buttons: whoever works with a keyboard stays on the same product. */
  function change(regular: ShoppingRegular, run: () => void) {
    run();
    window.setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`[data-regular="${regular.id}"] button`)?.focus({ preventScroll: true });
    }, 60);
  }

  function addMissing() {
    missing.forEach(addRegular);
    setText("");
    offerUndo({
      text: missing.length === 1 ? `נוסף לקבועים: ${missing[0]}` : `נוספו לקבועים ${missing.length} מוצרים`,
      run: () => regularsRef.current.filter((one) => missing.includes(one.title)).forEach((one) => removeRegular(one.id)),
    });
  }
  // The undo runs later, when the new products already have an id.
  const regularsRef = useRef(regulars);
  useEffect(() => {
    regularsRef.current = regulars;
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    // Enter adds only when adding is all there is to do; otherwise it just closes the keyboard.
    if (missing.length > 0 && found.length === 0) addMissing();
    inputRef.current?.blur();
  }

  function remove(regular: ShoppingRegular) {
    setPicking(null);
    removeRegular(regular.id);
    offerUndo({ text: `נמחק מהקבועים: ${regular.title}`, run: () => restoreRegular(regular) });
  }

  function renderLit(regular: ShoppingRegular, item: ShoppingItem, department: string) {
    const unit = unitOf(item);
    const step = unit === "kg" ? 0.5 : 1;
    const value = quantityOf(item);
    const amount = value.toLocaleString("he-IL", { maximumFractionDigits: 2 });
    return (
      <>
        <button
          type="button"
          className="r-name"
          aria-pressed="true"
          aria-label={`הסרת ${regular.title} מהרשימה`}
          onClick={() => change(regular, () => setQuantity(item.id, 0))}
        >
          {regular.title}
        </button>
        <div className="r-qty" role="group" aria-label={`כמות ${regular.title}`}>
          <button type="button" onClick={() => setQuantity(item.id, value + step)} aria-label={`עוד ${regular.title}`}>
            +
          </button>
          {WEIGHABLE_DEPARTMENTS.has(department) ? (
            <button
              type="button"
              className="r-unit"
              onClick={() => setUnit(item.id, unit === "kg" ? "unit" : "kg")}
              aria-label={`${regular.title}: ${amount} ${unit === "kg" ? "ק״ג. מעבר ליחידות" : "יחידות. מעבר לקילו"}`}
            >
              <span>
                {amount} {unit === "kg" ? "ק״ג" : "יח׳"}
                <svg viewBox="0 0 12 12" width="14" height="14" aria-hidden="true">
                  <path d="M3.500 10V2L1.500 4M8.500 2v8l2-2" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </button>
          ) : (
            <output>
              {amount}
              {unit === "kg" ? " ק״ג" : ""}
            </output>
          )}
          <button
            type="button"
            onClick={() => change(regular, () => setQuantity(item.id, value <= step ? 0 : value - step))}
            aria-label={value <= step ? `הורדת ${regular.title} מהרשימה` : `פחות ${regular.title}`}
          >
            −
          </button>
        </div>
      </>
    );
  }

  function renderProduct(regular: ShoppingRegular, department: string) {
    const item = onListByTitle.get(regular.title.trim());
    return (
      <li
        key={regular.id}
        className="r-spot"
        data-regular={regular.id}
        data-lit={item && !editing ? "true" : undefined}
        data-name={regular.title}
      >
        {editing ? (
          <button
            type="button"
            className="r-tap"
            onClick={() => setPicking(regular)}
            aria-label={`עריכת ${regular.title}: מחלקה או מחיקה`}
          >
            <span>
              <b>{regular.title}</b>
              <small>{timesBought(regular)}</small>
            </span>
          </button>
        ) : item ? (
          renderLit(regular, item, department)
        ) : (
          <button
            type="button"
            className="r-tap"
            aria-pressed="false"
            aria-label={`הוספת ${regular.title} לרשימה`}
            onClick={() => change(regular, () => add(regular.title, regular.usualQuantity || 1, regular.usualUnit ?? "unit"))}
          >
            <i aria-hidden="true">+</i>
            <span>
              <b>{regular.title}</b>
              <small>
                <PriceNow regular={regular} />
              </small>
            </span>
          </button>
        )}
      </li>
    );
  }

  return (
    <div className="r-view" data-editing={editing ? "true" : undefined}>
      <div className="r-top">
        <form className="s-addbar r-find" role="search" onSubmit={submit}>
          <input
            ref={inputRef}
            id="regulars-search"
            aria-label="חיפוש או הוספת מוצר קבוע"
            className="s-addbar-input"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="חיפוש או הוספת מוצר קבוע"
            enterKeyHint="done"
            autoComplete="off"
          />
          {text && (
            <button
              type="button"
              className="r-clear"
              onClick={() => {
                setText("");
                inputRef.current?.focus();
              }}
              aria-label="ניקוי החיפוש"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </form>
        <div className="r-tools">
          <ScanReceipt
            label={
              <>
                <Icon name="camera" /> סריקת קבלה
              </>
            }
            className="r-tool"
          />
          {regulars.length > 0 && (
            <button type="button" className="r-tool" onClick={() => setEditing((on) => !on)}>
              {editing ? "סיום" : "עריכה"}
            </button>
          )}
        </div>
      </div>

      <section className="k-cupboard r-cupboard" aria-label="הקבועים שלנו">
        {searching ? (
          <>
            <p className="k-said" role="status">
              {found.length === 0 ? "לא נמצאו מוצרים" : found.length === 1 ? "נמצא מוצר אחד" : `נמצאו ${found.length} מוצרים`}
            </p>
            {missing.length > 0 && (
              <div className="r-add">
                {found.length === 0 && (
                  <h2>{missing.length === 1 ? `״${missing[0]}״ לא נמצא בקבועים` : "המוצרים האלה לא נמצאו בקבועים"}</h2>
                )}
                <button type="button" onClick={addMissing}>
                  + {missing.length === 1 ? `הוספת ״${missing[0]}״ לקבועים` : `הוספת ${missing.length} מוצרים לקבועים`}
                </button>
              </div>
            )}
          </>
        ) : (
          <header className="k-cornice">
            <div>
              <h2>{nothingYet ? "עוד אין קבועים" : editing ? "עריכת הקבועים" : "מה צריך הפעם?"}</h2>
              <p>
                {nothingYet
                  ? "כל מוצר שתסמנו כ״נקנה״ ייכנס לכאן לבד. אפשר גם להוסיף למעלה."
                  : editing
                    ? "לחיצה על מוצר: מחלקה או מחיקה"
                    : "לחיצה על מוצר מכניסה אותו לרשימה"}
              </p>
            </div>
            {toBuy.length > 0 && !editing && (
              <button type="button" className="r-go" data-in="cupboard" onClick={openList}>
                לרשימה, {listCount}
              </button>
            )}
          </header>
        )}
        {shelves.map(([department, list]) => {
          const lit = list.filter((regular) => onListByTitle.has(regular.title.trim())).length;
          return (
            <section key={department} className="r-shelf">
              <h3>
                {department}
                {lit > 0 && !editing && <small>{lit} ברשימה</small>}
              </h3>
              <ul>{list.map((regular) => renderProduct(regular, department))}</ul>
            </section>
          );
        })}
        {stale.length > 0 && (
          <details className="r-door">
            <summary>
              <span>
                לא נקנו מזמן <small>{stale.length}</small>
              </span>
              {staleOnList > 0 && !editing && <small className="r-lit">{staleOnList} ברשימה</small>}
            </summary>
            <p>לא נקנו יותר מחודשיים, כמו מוצרים לחג. אחרי קנייה הם חוזרים למדף.</p>
            <ul>
              {stale.map((regular) => renderProduct(regular, normalizeDepartment(regular.department, regular.title)))}
            </ul>
          </details>
        )}
      </section>

      {toBuy.length > 0 && !editing && (
        <button type="button" className="r-go" onClick={openList}>
          לרשימה, {listCount}
        </button>
      )}

      {undo && (
        <div className="k-undo" role="status">
          <span>{undo.text}</span>
          <button
            type="button"
            onClick={() => {
              undo.run();
              offerUndo(null);
            }}
          >
            ביטול
          </button>
        </div>
      )}
      <ProductSheet regular={picking} onClose={() => setPicking(null)} onRemove={remove} />
    </div>
  );
}
