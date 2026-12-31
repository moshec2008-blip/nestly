"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  formatQuantity,
  priceTrend,
  quantityOf,
  unitOf,
  useRegulars,
  useMoney,
  useShopping,
} from "@/components/simple/data";
import { groupByDepartment, normalizeDepartment } from "@/components/simple/departments";
import ScanReceipt from "@/components/simple/ScanReceipt";
import ImportList from "@/components/simple/ImportList";
import PaidPrompt from "@/components/simple/PaidPrompt";
import { addDays, todayIso } from "@/components/simple/format";
import Cupboard from "@/components/simple/Cupboard";
import { buildShelves } from "@/components/simple/cupboardShelves";
import RegularsCupboard, { money, Trend } from "@/components/simple/RegularsCupboard";
import { isNotBoughtLately } from "@/components/simple/regulars";
import { Icon } from "@/components/simple/icons";
import { priceSourceFor } from "@/components/simple/productMatch";
import { CheckCircle, Chips, Sheet } from "@/components/simple/ui";

const STARTERS = ["חלב", "לחם", "ביצים", "עגבניות", "מלפפונים", "גבינה", "פירות", "נייר טואלט"];

const wholeMoney = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

function whatsappLink(groups: Array<[string, string[]]>) {
  const lines = ["🛒 רשימת קניות"];
  for (const [department, items] of groups) {
    lines.push("", `*${department}*`, ...items.map((item) => `• ${item}`));
  }
  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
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
      aria-label="וואטסאפ: שליחת הרשימה"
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

export default function ShoppingScreen() {
  const [view, setView] = useState<"list" | "regulars">("list");
  const { items } = useShopping();
  const missing = items.filter((item) => !item.purchased).length;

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
            {
              id: "list",
              label: (
                <>
                  הרשימה {view === "regulars" && missing > 0 && <b>{missing}</b>}
                </>
              ),
            },
            {
              id: "regulars",
              label: "הקבועים שלנו",
            },
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {view === "list" ? (
        <ListView openRegulars={() => setView("regulars")} />
      ) : (
        <RegularsCupboard
          openList={() => {
            setView("list");
            window.scrollTo({ top: 0 });
          }}
        />
      )}
    </div>
  );
}
