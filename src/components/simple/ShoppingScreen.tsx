"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  formatQuantity,
  priceTrend,
  quantityOf,
  setDepartment,
  unitOf,
  useRegulars,
  useMoney,
  useShopping,
  type ShoppingRegular,
  type Unit,
} from "@/components/simple/data";
import {
  DEPARTMENTS,
  WEIGHABLE_DEPARTMENTS,
  groupByDepartment,
  normalizeDepartment,
} from "@/components/simple/departments";
import ScanReceipt from "@/components/simple/ScanReceipt";
import ImportList from "@/components/simple/ImportList";
import PaidPrompt from "@/components/simple/PaidPrompt";
import { addDays, todayIso } from "@/components/simple/format";
import Cupboard from "@/components/simple/Cupboard";
import { buildShelves } from "@/components/simple/cupboardShelves";
import SwipeRow from "@/components/simple/SwipeRow";
import { Icon } from "@/components/simple/icons";
import { priceSourceFor } from "@/components/simple/productMatch";
import { CheckCircle, Chips, Empty, Sheet } from "@/components/simple/ui";

const STARTERS = ["חלב", "לחם", "ביצים", "עגבניות", "מלפפונים", "גבינה", "פירות", "נייר טואלט"];

function Stepper({
  value,
  unit = "unit",
  onChange,
  onUnitChange,
  label,
}: {
  value: number;
  unit?: Unit;
  onChange: (value: number) => void;
  /** Shown only for products that are bought by count or by weight. */
  onUnitChange?: (unit: Unit) => void;
  label: string;
}) {
  const step = unit === "kg" ? 0.5 : 1;
  const atMinimum = value <= step;

  return (
    <div className="s-qty">
      {onUnitChange && (
        <div className="s-unit" role="radiogroup" aria-label={`יחידות או משקל: ${label}`}>
          <button
            type="button"
            role="radio"
            aria-checked={unit === "unit"}
            data-active={unit === "unit" ? "true" : undefined}
            onClick={() => unit !== "unit" && onUnitChange("unit")}
          >
            יח׳
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={unit === "kg"}
            data-active={unit === "kg" ? "true" : undefined}
            onClick={() => unit !== "kg" && onUnitChange("kg")}
          >
            ק״ג
          </button>
        </div>
      )}
      <div className="s-stepper" role="group" aria-label={`כמות ${label}`}>
        <button type="button" onClick={() => onChange(value + step)} aria-label={`עוד ${label}`}>
          +
        </button>
        <span aria-live="polite" data-unit={unit}>
          {unit === "kg" ? value.toLocaleString("he-IL", { maximumFractionDigits: 2 }) : value}
        </span>
        <button
          type="button"
          onClick={() => onChange(atMinimum ? 0 : value - step)}
          aria-label={atMinimum ? `הסרת ${label}` : `פחות ${label}`}
        >
          {atMinimum ? (
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          ) : (
            "−"
          )}
        </button>
      </div>
    </div>
  );
}

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 });
const wholeMoney = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

/** Price trend badge: red ▲ up, green ▼ down, grey = unchanged. */
function Trend({ change }: { change: number | null }) {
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

function whatsappLink(groups: Array<[string, string[]]>) {
  const lines = ["🛒 רשימת קניות"];
  for (const [department, items] of groups) {
    lines.push("", `*${department}*`, ...items.map((item) => `• ${item}`));
  }
  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

function DepartmentSheet({ regular, onClose }: { regular: ShoppingRegular | null; onClose: () => void }) {
  return (
    <Sheet open={regular !== null} title={regular ? `מחלקה: ${regular.title}` : ""} onClose={onClose}>
      {regular && (
        <div className="s-chips">
          {DEPARTMENTS.map((department) => (
            <button
              key={department}
              type="button"
              className="s-chip"
              data-active={normalizeDepartment(regular.department, regular.title) === department ? "true" : undefined}
              onClick={() => {
                setDepartment(regular.title, department);
                onClose();
              }}
            >
              {department}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

export function AddBar({
  placeholder,
  onAdd,
  dataTour,
  id = "shopping-add",
  label,
  hint,
}: {
  placeholder: string;
  onAdd: (title: string) => void;
  dataTour?: string;
  id?: string;
  label?: string;
  /** A short tip shown only while typing (and gone once it was used). */
  hint?: string;
}) {
  const [text, setText] = useState("");
  const showHint = Boolean(hint) && text.trim().length > 0 && !/[,،]/.test(text);

  const inputRef = useRef<HTMLInputElement>(null);
  const empty = !text.trim();

  function submit(event: FormEvent) {
    event.preventDefault();
    // An empty press is an invitation to type: put the cursor in the field.
    if (empty) {
      inputRef.current?.focus();
      return;
    }
    text
      .split(/[,\n،]+/)
      .map((part) => part.trim())
      .filter(Boolean)
      // The list shows newest first, so add in reverse to keep the typed order.
      .reverse()
      .forEach((part) => onAdd(part));
    setText("");
  }

  const form = (
    <form onSubmit={submit} className="s-addbar" data-tour={dataTour}>
      <input
        ref={inputRef}
        id={id}
        aria-label={label ?? placeholder}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="s-addbar-input"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        enterKeyHint="done"
        autoComplete="off"
      />
      <button type="submit" className="s-addbar-button" data-empty={empty ? "true" : undefined} aria-label="הוספה">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>
    </form>
  );

  if (!hint) return form;
  return (
    <>
      {form}
      <p id={`${id}-hint`} className="s-addbar-hint" data-show={showHint ? "true" : undefined}>
        {showHint ? hint : ""}
      </p>
    </>
  );
}

function ListView({ openRegulars }: { openRegulars: () => void }) {
  const { items, add, toggle, setQuantity, setUnit, clearBought, clearAll, settle } = useShopping();
  const { add: addMoney, transactions } = useMoney();
  const [recorded, setRecorded] = useState<number | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const { regulars } = useRegulars();
  const [showBought, setShowBought] = useState(false);
  const now = useState(() => Date.now())[0];

  const toBuy = items.filter((item) => !item.purchased);
  const bought = items
    .filter((item) => item.purchased)
    .sort((a, b) => (b.purchasedAt ?? "").localeCompare(a.purchasedAt ?? ""));

  const groupedToBuy = groupByDepartment(toBuy, (item) => normalizeDepartment(item.department, item.title));
  // The price of a product as last scanned, even when the list names it a little differently.
  const priceOf = (title: string) => priceSourceFor(title, regulars);
  const estimates = toBuy.map((item) => {
    const trend = priceTrend(priceOf(item.title));
    return trend ? trend.price * quantityOf(item) : null;
  });
  const estimateTotal = estimates.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const unknownPrices = estimates.filter((value) => value === null).length;
  // Bought in the last days and not yet accounted for: ask once "כמה יצא?".
  const since = addDays(todayIso(), -3);
  const unsettled = bought.filter((item) => !item.settled && (item.purchasedAt ?? "").slice(0, 10) >= since);
  // A supermarket expense already recorded since then is probably this shopping.
  const firstBought = unsettled.reduce((min, item) => ((item.purchasedAt ?? "") < min ? (item.purchasedAt ?? "") : min), "9999");
  const alreadyRecorded = transactions.find(
    (item) => item.type === "expense" && item.category === "סופר" && item.date >= firstBought.slice(0, 10)
  );
  const unsettledEstimate = unsettled.reduce((sum, item) => {
    const trend = priceTrend(priceOf(item.title));
    return sum + (trend ? trend.price * quantityOf(item) : 0);
  }, 0);
  // What was bought lately stands in the cupboard; older purchases wait in their own list.
  const isRecent = (item: (typeof items)[number]) => (item.purchasedAt ?? "").slice(0, 10) >= since;
  const older = bought.filter((item) => !isRecent(item));
  // The list keeps the newest first; on a shelf it stands last, so nothing moves aside for it.
  const inCupboard = items.filter((item) => !item.purchased || isRecent(item)).reverse();
  const known = new Set(items.map((item) => item.title.trim()));
  const usual = regulars.filter((regular) => !known.has(regular.title.trim()) && !isNotBoughtLately(regular, now));
  const suggestions = regulars.length > 0 ? usual : items.length === 0 ? STARTERS.map((title) => ({ title })) : [];
  const { shelves, more } = buildShelves(inCupboard, suggestions);

  function noteFor(item: (typeof items)[number]) {
    const source = priceOf(item.title);
    const trend = priceTrend(source);
    const addedBy = item.buyer ? `נוסף ע״י ${item.buyer}` : null;
    if (!trend || !source) return { detail: addedBy };
    // Matched by similar words: the price is a guess, and the open quantity says from which product.
    const guessed = source.title !== item.title.trim();
    return {
      price: (
        <>
          {guessed && "כ־"}
          {money.format(trend.price * quantityOf(item))} <Trend change={trend.change} />
        </>
      ),
      detail: [guessed ? `המחיר משוער, לפי ״${source.title}״` : null, addedBy].filter(Boolean).join(" · ") || null,
    };
  }

  const unknownNote =
    unknownPrices === 0 ? "" : unknownPrices === 1 ? "אחד בלי מחיר" : `${unknownPrices} בלי מחיר`;
  const allBought = toBuy.length === 0 && inCupboard.length > 0;

  const share = (
    <a
      className="s-share-pill k-share"
      href={whatsappLink(
                groupedToBuy.map(([department, list]) => [
                  department,
                  list.map((item) =>
                    unitOf(item) === "kg"
                      ? `${item.title} ${formatQuantity(quantityOf(item), "kg")}`
                      : quantityOf(item) > 1
                        ? `${item.title} ×${quantityOf(item)}`
                        : item.title
                  ),
                ])
              )}
      target="_blank"
      rel="noreferrer"
      aria-label="שליחה בוואטסאפ"
    >
      <Icon name="send" size={18} /> וואטסאפ
    </a>
  );

  return (
    <>
      <div className="k-main">
        <AddBar placeholder="מה צריך לקנות?" onAdd={(title) => add(title)} dataTour="shop-add" />
        {toBuy.length < 3 && inCupboard.length === toBuy.length && <p className="s-tip">אפשר כמה מוצרים יחד, עם פסיק: חלב, לחם, ביצים</p>}
        <Cupboard
          shelves={shelves}
          more={toBuy.length > 0 ? more.slice(0, 6) : []}
          title={
            toBuy.length > 0 ? (
              <>
                חסרים <b>{toBuy.length}</b>
              </>
            ) : allBought ? (
              "הארון מלא"
            ) : (
              "מה חסר בבית?"
            )
          }
          subtitle={
            toBuy.length > 0
              ? estimateTotal > 0
                ? [`בערך ${wholeMoney.format(Math.round(estimateTotal))}`, unknownNote].filter(Boolean).join(", ")
                : "עוד אין מחירים. סרקו קבלה"
              : allBought
                ? "כל מה שהיה ברשימה נקנה"
                : shelves.length > 0
                  ? "לחצו על מה שחסר, או כתבו אותו למעלה"
                  : "כתבו למעלה מה חסר"
          }
          action={toBuy.length > 0 ? share : undefined}
          noteFor={noteFor}
          onToggle={toggle}
          onAdd={(title) => add(title)}
          onQuantity={setQuantity}
          onUnit={setUnit}
          footer={
            bought.length > 0 && (
              <>
                <span>{bought.length === 1 ? "נקנה מוצר אחד" : `נקנו ${bought.length} מוצרים`}</span>
                <button type="button" onClick={clearBought} aria-label="ניקוי מה שנקנה">
                  ניקוי
                </button>
              </>
            )
          }
        />
        {older.length > 0 && (
          <section className="s-card s-card-quiet">
            <header className="s-card-header">
              <button type="button" className="s-disclosure" onClick={() => setShowBought((v) => !v)} aria-expanded={showBought}>
                <h2>מקניות קודמות</h2>
                <span className="s-count">{older.length}</span>
                <span className="s-chevron" data-open={showBought ? "true" : undefined} aria-hidden="true">‹</span>
              </button>
            </header>
          {showBought && (
            <ul className="s-list">
              {older.map((item) => (
                <li key={item.id} className="s-row s-row-done">
                  <CheckCircle checked onToggle={() => toggle(item.id)} label={`החזרת ${item.title} לרשימה`} />
                  <button type="button" className="s-row-main" onClick={() => toggle(item.id)}>
                    <span className="s-row-title">
                      {item.title}
                      {unitOf(item) === "kg"
                        ? ` · ${formatQuantity(quantityOf(item), "kg")}`
                        : quantityOf(item) > 1
                          ? ` ×${quantityOf(item)}`
                          : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          </section>
        )}
      </div>

      <div className="k-side">
        {recorded !== null && (
          <p className="s-saved-line s-paid-done" role="status">
            ✓ {money.format(recorded)} נרשמו בכספים כהוצאה על הקנייה
          </p>
        )}

        {unsettled.length > 0 && toBuy.length > 0 && !finishing && (
          <button type="button" className="k-finish" onClick={() => setFinishing(true)}>
            סיימנו לקנות — לרשום כמה יצא
          </button>
        )}

        {unsettled.length > 0 && (toBuy.length === 0 || finishing) && (
          <PaidPrompt
            title={`סיימתם לקנות? כמה יצא על ${unsettled.length === 1 ? "המוצר" : `${unsettled.length} המוצרים`}?`}
            hint={
              alreadyRecorded ? (
                <>
                  כבר נרשמה הוצאה בסופר: {alreadyRecorded.title} · {money.format(alreadyRecorded.amount)}.{" "}
                  <button
                    type="button"
                    className="s-inline-link"
                    onClick={() => {
                      settle(unsettled.map((item) => item.id));
                      setFinishing(false);
                    }}
                  >
                    זו הקנייה הזו — לא לרשום שוב
                  </button>
                </>
              ) : unsettledEstimate > 0
                ? `לפי המחירים שאנחנו מכירים — בערך ${wholeMoney.format(Math.round(unsettledEstimate))}.`
                : "ההוצאה תירשם בכספים בקטגוריית ״סופר״."
            }
            withPlace
            extra={
              <ScanReceipt
                className="s-secondary-button"
                label={
                  <>
                    <Icon name="camera" /> יש קבלה? לסרוק אותה במקום
                  </>
                }
                onSaved={() => settle(unsettled.map((item) => item.id))}
              />
            }
            onSave={(amount, place) => {
              addMoney({ type: "expense", amount, title: place || "קנייה מהרשימה", category: "סופר", date: todayIso() });
              settle(unsettled.map((item) => item.id));
              setRecorded(amount);
              setFinishing(false);
            }}
            onSkip={() => {
              settle(unsettled.map((item) => item.id));
              setFinishing(false);
            }}
          />
        )}

        <div className="k-tools">
          <ScanReceipt
            className="k-tool"
            label={
              <>
                <Icon name="camera" />
                <span>
                  סריקת קבלת סופר
                  {regulars.length < 8 && <small>האפליקציה לומדת ממנה מה אתם קונים</small>}
                </span>
              </>
            }
          />
          <button type="button" className="k-tool" onClick={openRegulars}>
            <Icon name="star" /> <span>בחרו מהקבועים</span>
          </button>
          <ImportList className="k-tool" />
          {items.length > 0 && (
            <button type="button" className="k-tool" onClick={() => setClearing(true)}>
              <Icon name="restart" /> <span>רשימה חדשה לשבוע</span>
            </button>
          )}
        </div>
      </div>

      <Sheet open={clearing} title="רשימה חדשה" onClose={() => setClearing(false)}>
        <div className="s-form">
          <p className="s-detail">
            מה לעשות עם הרשימה הנוכחית? ״הקבועים שלנו״ נשארים כמו שהם בכל מקרה.
          </p>
          {bought.length > 0 && toBuy.length > 0 && (
            <button
              type="button"
              className="s-primary"
              onClick={() => {
                clearBought();
                setClearing(false);
              }}
            >
              לנקות רק מה שנקנה ({bought.length})
              <span className="s-button-note">מה שלא נקנה ({toBuy.length}) יישאר לשבוע הבא</span>
            </button>
          )}
          <button
            type="button"
            className={bought.length > 0 && toBuy.length > 0 ? "s-danger" : "s-primary"}
            onClick={() => {
              clearAll();
              setClearing(false);
            }}
          >
            לנקות את כל הרשימה ({items.length})
          </button>
          <button type="button" className="s-text-button" onClick={() => setClearing(false)}>
            ביטול
          </button>
        </div>
      </Sheet>
    </>
  );
}

const NOT_LATELY_DAYS = 60;

/** Bought before, but not in the last two months. */
export function isNotBoughtLately(regular: ShoppingRegular, now = Date.now()): boolean {
  if (regular.timesBought < 1 || !regular.lastBoughtAt) return false;
  const last = Date.parse(regular.lastBoughtAt);
  return Number.isFinite(last) && now - last > NOT_LATELY_DAYS * 86_400_000;
}

function RegularsView() {
  const { items, add, setQuantity, setUnit } = useShopping();
  const { regulars, addRegular, removeRegular, restoreRegular } = useRegulars();
  const [editing, setEditing] = useState(false);
  const [openRow, setOpenRow] = useState<{ id: string; side: -1 | 1 } | null>(null);
  const [removed, setRemoved] = useState<ShoppingRegular | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  function removeWithUndo(regular: ShoppingRegular) {
    removeRegular(regular.id);
    setOpenRow(null);
    setRemoved(regular);
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setRemoved(null), 6000);
  }
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState<ShoppingRegular | null>(null);

  const onListByTitle = new Map(
    items.filter((item) => !item.purchased).map((item) => [item.title.trim(), item])
  );

  const searching = query.trim().length > 0;
  const visible = searching ? regulars.filter((regular) => regular.title.includes(query.trim())) : regulars;
  // Seasonal things (a menorah, matza) step aside after a while, without being deleted.
  const stale = searching
    ? []
    : visible.filter((regular) => isNotBoughtLately(regular) && !onListByTitle.has(regular.title));
  const staleIds = new Set(stale.map((regular) => regular.id));
  const current = visible.filter((regular) => !staleIds.has(regular.id));
  const grouped = groupByDepartment(current, (regular) => normalizeDepartment(regular.department, regular.title));
  const selected = regulars.filter((regular) => onListByTitle.has(regular.title)).length;

  function renderRow(regular: ShoppingRegular, department: string) {
    const onList = onListByTitle.get(regular.title);
    const side = openRow?.id === regular.id ? openRow.side : 0;
    return (
      <SwipeRow
        key={regular.id}
        open={side}
        onOpenChange={(next) => setOpenRow(next === 0 ? null : { id: regular.id, side: next })}
        onDelete={() => removeWithUndo(regular)}
        deleteLabel={`מחיקת ${regular.title} מהקבועים`}
        selected={Boolean(onList)}
      >
          <CheckCircle
            checked={Boolean(onList)}
            onToggle={() =>
              onList
                ? setQuantity(onList.id, 0)
                : add(regular.title, regular.usualQuantity || 1, regular.usualUnit ?? "unit")
            }
            label={onList ? `הסרת ${regular.title} מהרשימה` : `הוספת ${regular.title} לרשימה`}
          />
          <button
            type="button"
            className="s-row-main"
            onClick={() => setPicking(regular)}
            aria-label={`שינוי מחלקה של ${regular.title}`}
          >
            <span className="s-row-title">{regular.title}</span>
            {(() => {
              const trend = priceTrend(regular);
              const bought =
                regular.timesBought > 0
                  ? regular.timesBought === 1
                    ? "נקנה פעם אחת"
                    : `נקנה ${regular.timesBought} פעמים`
                  : "";
              if (!trend && !bought) return null;
              return (
                <span className="s-row-sub s-price-line">
                  {trend && (
                    <>
                      {money.format(trend.price)}
                      {regular.usualUnit === "kg" ? " לק״ג" : ""}
                      <Trend change={trend.change} />
                    </>
                  )}
                  {trend && bought ? <span aria-hidden="true">·</span> : null}
                  {bought}
                </span>
              );
            })()}
          </button>
          {editing ? (
            <button
              type="button"
              className="s-text-button s-text-danger"
              onClick={() => removeWithUndo(regular)}
            >
              הסרה
            </button>
          ) : onList ? (
            <Stepper
              value={quantityOf(onList)}
              unit={unitOf(onList)}
              onChange={(value) => setQuantity(onList.id, value)}
              onUnitChange={
                WEIGHABLE_DEPARTMENTS.has(department) ? (unit) => setUnit(onList.id, unit) : undefined
              }
              label={regular.title}
            />
          ) : null}
      </SwipeRow>
    );
  }

  return (
    <>
      <p className="s-intro">
        המוצרים שאתם קונים בדרך כלל. סמנו מה צריך הפעם, וכוונו כמויות — זה נכנס ישר לרשימה.
      </p>

      <ScanReceipt
        label={
          <>
            <Icon name="camera" /> סריקת קבלה — ללמוד מה אנחנו קונים
          </>
        }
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
          <>
          {regulars.length > 10 && (
            <div className="s-pad-x">
              <input
                id="regulars-search"
                className="s-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="חיפוש בקבועים"
              />
            </div>
          )}
          {grouped.map(([department, list]) => (
          <div key={department}>
          <p className="s-dept">{department}</p>
          <ul className="s-list">
            {list.map((regular) => renderRow(regular, department))}
          </ul>
          </div>
          ))}
          {stale.length > 0 && (
            <details className="s-stale">
              <summary>לא נקנו מזמן · {stale.length}</summary>
              <p className="s-stale-hint">
                מוצרים שלא קניתם יותר מחודשיים, כמו מוצרים לחג. הם לא נמחקו, וחוזרים למעלה כשקונים אותם שוב.
              </p>
              <ul className="s-list">
                {stale.map((regular) => renderRow(regular, normalizeDepartment(regular.department, regular.title)))}
              </ul>
            </details>
          )}
          {visible.length === 0 && <p className="s-calm">לא נמצא מוצר בשם הזה.</p>}
          </>
        )}
      </section>

      <p className="s-hint s-center">לחיצה על שם מוצר משנה את המחלקה שלו. החלקה של שורה הצידה מציעה למחוק.</p>

      {removed && (
        <div className="s-undo" role="status">
          <span>״{removed.title}״ נמחק מהקבועים</span>
          <button
            type="button"
            onClick={() => {
              restoreRegular(removed);
              setRemoved(null);
              window.clearTimeout(undoTimer.current);
            }}
          >
            ביטול
          </button>
        </div>
      )}

      <DepartmentSheet regular={picking} onClose={() => setPicking(null)} />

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

  // From the scan's "saved" screen, while already on this screen.
  useEffect(() => {
    const open = () => setView("regulars");
    window.addEventListener("nestly:open-regulars", open);
    return () => window.removeEventListener("nestly:open-regulars", open);
  }, []);

  // After a receipt scan, "open our regulars" lands here with ?view=regulars.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") !== "regulars") return;
    window.history.replaceState(null, "", window.location.pathname);
    const timer = window.setTimeout(() => setView("regulars"), 0);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="k-screen" data-view={view}>
      <div className="k-tabs" data-tour="regulars-tab">
        <Chips
          options={[
            { id: "list", label: "הרשימה" },
            {
              id: "regulars",
              label: (
                <>
                  <Icon name="star" size={18} /> הקבועים שלנו
                </>
              ),
            },
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {view === "list" ? (
        <ListView openRegulars={() => setView("regulars")} />
      ) : (
        <div className="s-stack">
          <RegularsView />
        </div>
      )}
    </div>
  );
}
