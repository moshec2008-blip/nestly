"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { packRows, sideBySide, type Shelf } from "@/components/simple/cupboardShelves";
import { photoFor } from "@/components/simple/productPhoto";
import { formatQuantity, quantityOf, unitOf, type Unit } from "@/components/simple/data";
import { WEIGHABLE_DEPARTMENTS } from "@/components/simple/departments";
import type { ShoppingItem } from "@/types/shopping";

/** What is written under a product, and what is added when its quantity is open. */
export type ProductNote = { price?: ReactNode; detail?: ReactNode };

const UNDO_MS = 5000;
/** A cupboard this wide has room for three products side by side. */
const THREE_COLUMNS_FROM = 520;

const Check = () => (
  <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
    <path d="m4 9.500 3.500 3.500 6.500-8" fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const amountOf = (item: ShoppingItem) =>
  unitOf(item) === "kg" ? formatQuantity(quantityOf(item), "kg") : `×${quantityOf(item)}`;
const measureKey = (item: ShoppingItem) => `${unitOf(item)}|${item.title}`;

/** Does the name read in two lines next to a neighbour? Measured on the real screen, not guessed from its length. */
function useNameFit(items: ShoppingItem[]) {
  const probeRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ columns: number; long: Set<string> }>({ columns: 2, long: new Set() });
  const keys = [...new Set(items.map(measureKey))].sort().join("\n");

  useLayoutEffect(() => {
    const probe = probeRef.current;
    const body = probe?.parentElement;
    if (!probe || !body) return;
    const [cell, name, amount] = [".k-spot", ".k-name", ".k-qty"].map((one) => probe.querySelector<HTMLElement>(one)!);
    let last = "";
    function measure() {
      const width = body!.clientWidth;
      if (!width) return;
      const columns = width >= THREE_COLUMNS_FROM ? 3 : 2;
      cell.style.width = `${Math.floor(width / columns)}px`;
      const line = parseFloat(getComputedStyle(name).lineHeight);
      const long = keys.split("\n").filter((key) => {
        const [unit, ...title] = key.split("|");
        amount.dataset.unit = unit;
        name.textContent = title.join("|");
        return name.offsetHeight > line * 2.4 || name.scrollWidth > name.clientWidth;
      });
      name.textContent = "";
      const result = `${columns}\n${long.join("\n")}`;
      if (result === last) return;
      last = result;
      // Before the browser paints, so a product never shows in one place and jumps to another.
      flushSync(() => setFit({ columns, long: new Set(long) }));
    }
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    let gone = false;
    void document.fonts?.ready.then(() => !gone && measure());
    return () => {
      gone = true;
      observer.disconnect();
    };
  }, [keys]);

  return { probeRef, ...fit };
}

/**
 * Nothing moves by a clock. A bought product goes dark in its place, and joins the small line of its shelf
 * only once the whole shelf is out of sight. Whatever changes above, what is on the screen stays where it was.
 */
function useStillShelves() {
  const bodyRef = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ department: string; top: number; scrollY: number } | null>(null);
  const [openedAt] = useState(() => Date.now());
  const [tidied, setTidied] = useState<Record<string, string>>({});

  function remember() {
    const shelf = Array.from(bodyRef.current?.querySelectorAll<HTMLElement>(".k-shelf") ?? []).find(
      (one) => one.getBoundingClientRect().bottom > 0
    );
    anchor.current = shelf
      ? { department: shelf.dataset.department ?? "", top: shelf.getBoundingClientRect().top, scrollY: window.scrollY }
      : null;
  }

  useLayoutEffect(() => {
    const was = anchor.current;
    if (was && window.scrollY > 0) {
      const shelf = Array.from(bodyRef.current?.querySelectorAll<HTMLElement>(".k-shelf") ?? []).find(
        (one) => one.dataset.department === was.department
      );
      if (shelf) {
        const moved = shelf.getBoundingClientRect().top - (was.top - (window.scrollY - was.scrollY));
        if (Math.abs(moved) > 0.5) window.scrollBy({ top: moved, behavior: "instant" });
      }
    }
    remember();
  });

  useEffect(() => {
    let touching = false;
    let rest: number | undefined;
    function tidy() {
      if (touching) return;
      const hidden: Record<string, string> = {};
      bodyRef.current?.querySelectorAll<HTMLElement>(".k-shelf").forEach((shelf) => {
        const { top, bottom } = shelf.getBoundingClientRect();
        if (bottom >= 0 && top <= window.innerHeight) return;
        shelf.querySelectorAll<HTMLElement>('.k-spot[data-state="bought"]').forEach((spot) => {
          if (spot.dataset.id) hidden[spot.dataset.id] = spot.dataset.at ?? "";
        });
      });
      if (Object.keys(hidden).length > 0) setTidied((current) => ({ ...current, ...hidden }));
    }
    function later() {
      window.clearTimeout(rest);
      rest = window.setTimeout(tidy, 220);
    }
    function onScroll() {
      remember();
      later();
    }
    function onTouchStart() {
      touching = true;
    }
    function onTouchEnd() {
      touching = false;
      later();
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      window.clearTimeout(rest);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  /** Bought before the screen was opened, or already out of sight since. */
  const isTidied = (item: ShoppingItem) => {
    if (!item.purchased) return false;
    const at = item.purchasedAt ?? "";
    return !(Date.parse(at) >= openedAt) || tidied[item.id] === at;
  };
  return { bodyRef, isTidied };
}

export default function Cupboard({
  shelves,
  more,
  title,
  subtitle,
  action,
  footer,
  noteFor,
  onToggle,
  onAdd,
  onQuantity,
  onUnit,
}: {
  shelves: Shelf<ShoppingItem>[];
  /** What the family usually buys and is not on the list. */
  more: string[];
  title: ReactNode;
  subtitle: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  noteFor: (item: ShoppingItem) => ProductNote;
  onToggle: (id: string) => void;
  onAdd: (title: string) => void;
  onQuantity: (id: string, value: number) => void;
  onUnit: (id: string, unit: Unit) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [last, setLast] = useState<{ id: string; title: string } | null>(null);
  const [said, setSaid] = useState("");
  const undoTimer = useRef<number | undefined>(undefined);
  const calm = useRef(false);
  const all = shelves.flatMap((shelf) => shelf.items);
  const { probeRef, columns, long } = useNameFit(all);
  const { bodyRef, isTidied } = useStillShelves();
  const canUndo = last !== null && all.some((item) => item.id === last.id && item.purchased);

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  /** Products are about to shift: a second quick tap must not land on a neighbour. */
  function holdTaps() {
    calm.current = true;
    window.setTimeout(() => (calm.current = false), 350);
  }

  function mark(item: ShoppingItem) {
    if (calm.current) return;
    window.clearTimeout(undoTimer.current);
    if (item.purchased) {
      // Coming back from the small line opens room on the shelf.
      if (isTidied(item)) holdTaps();
      setLast(null);
      setSaid(`חזרה לרשימה: ${item.title}`);
    } else {
      setLast({ id: item.id, title: item.title });
      setSaid(`סומן כנקנה: ${item.title}`);
      undoTimer.current = window.setTimeout(() => setLast(null), UNDO_MS);
    }
    setOpenId(null);
    onToggle(item.id);
  }

  function undo() {
    const item = all.find((one) => one.id === last?.id);
    if (item?.purchased) mark(item);
  }

  function addSuggested(name: string) {
    onAdd(name);
    setSaid(`נוסף לרשימה: ${name}`);
  }

  function renderSpot(item: ShoppingItem) {
    const bought = item.purchased;
    const photo = bought ? photoFor(item.title) : null;
    const amount = (
      <span className="k-amount" dir={unitOf(item) === "kg" ? "rtl" : "ltr"}>
        {amountOf(item)}
      </span>
    );
    return (
      <div
        key={item.id}
        className="k-spot"
        data-state={bought ? "bought" : "missing"}
        data-id={item.id}
        data-at={item.purchasedAt}
        data-pop={bought && last?.id === item.id ? "true" : undefined}
      >
        <button
          type="button"
          className="k-tap"
          onClick={() => mark(item)}
          aria-label={bought ? `החזרת ${item.title} לרשימה` : `סימון ${item.title} כנקנה`}
        >
          <span className="k-mark">{bought && <Check />}</span>
          <span className="k-text">
            <span className="k-name">{item.title}</span>
            <span className="k-price">{noteFor(item).price}</span>
          </span>
        </button>
        {bought ? (
          <span className="k-qty" data-unit={unitOf(item)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny local files, already at their final size */}
            {photo ? <img className="k-photo" src={`/shopping/${photo}.webp`} alt="" draggable={false} /> : amount}
          </span>
        ) : (
          <button
            type="button"
            className="k-qty"
            data-unit={unitOf(item)}
            data-many={unitOf(item) === "kg" || quantityOf(item) !== 1 ? "true" : undefined}
            aria-expanded={openId === item.id}
            aria-label={`כמות ${item.title}: ${formatQuantity(quantityOf(item), unitOf(item))}`}
            onClick={() => {
              if (calm.current) return;
              setLast(null);
              setOpenId(openId === item.id ? null : item.id);
            }}
          >
            {amount}
          </button>
        )}
      </div>
    );
  }

  function renderPanel(item: ShoppingItem, department: string) {
    const unit = unitOf(item);
    const step = unit === "kg" ? 0.5 : 1;
    const value = quantityOf(item);
    const { detail } = noteFor(item);
    return (
      <div className="k-panel" role="group" aria-label={`כמות ${item.title}`}>
        <div className="k-step">
          <button type="button" onClick={() => onQuantity(item.id, value + step)} aria-label={`עוד ${item.title}`}>
            +
          </button>
          <output>{value.toLocaleString("he-IL")}</output>
          <button
            type="button"
            onClick={() => onQuantity(item.id, value - step)}
            disabled={value <= step}
            aria-label={`פחות ${item.title}`}
          >
            −
          </button>
        </div>
        {WEIGHABLE_DEPARTMENTS.has(department) && (
          <div className="k-unit" role="radiogroup" aria-label={`יחידות או משקל: ${item.title}`}>
            {(["unit", "kg"] as const).map((one) => (
              <button
                key={one}
                type="button"
                role="radio"
                aria-checked={unit === one}
                onClick={() => unit !== one && onUnit(item.id, one)}
              >
                {one === "unit" ? "יח׳" : "ק״ג"}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className="k-remove"
          onClick={() => {
            holdTaps();
            setOpenId(null);
            setSaid(`הוסר מהרשימה: ${item.title}`);
            onQuantity(item.id, 0);
          }}
          aria-label={`הסרת ${item.title}`}
        >
          הסרה
        </button>
        {detail && <p className="k-detail">{detail}</p>}
      </div>
    );
  }

  function renderShelf({ department, items, suggested }: Shelf<ShoppingItem>) {
    const standing = items.filter((item) => !isTidied(item));
    const done = items.filter(isTidied);
    const perRow = sideBySide(standing.length, columns);
    const rows = packRows(standing, perRow, (item) => long.has(measureKey(item)));
    return (
      <section
        key={department}
        className="k-shelf"
        data-department={department}
        data-full={rows.length > 1 ? "true" : undefined}
        style={{ "--n": columns < 3 ? 1 : Math.max(1, perRow, suggested.length) } as CSSProperties}
      >
        <h3>{department}</h3>
        {rows.map((row) => {
          const open = row.find((item) => item.id === openId && !item.purchased);
          return (
            <Fragment key={row[0].id}>
              <div className="k-row">{row.map(renderSpot)}</div>
              {open && renderPanel(open, department)}
            </Fragment>
          );
        })}
        {done.length > 0 && (
          <div className="k-done">
            {done.map((item) => (
              <button key={item.id} type="button" onClick={() => mark(item)} aria-label={`החזרת ${item.title} לרשימה`}>
                <Check />
                {item.title}
                {(unitOf(item) === "kg" || quantityOf(item) !== 1) && (
                  <small dir={unitOf(item) === "kg" ? "rtl" : "ltr"}>{amountOf(item)}</small>
                )}
              </button>
            ))}
          </div>
        )}
        {suggested.length > 0 && <div className="k-offer">{suggested.map(renderSuggested)}</div>}
      </section>
    );
  }

  const renderSuggested = (name: string) => (
    <button key={name} type="button" onClick={() => addSuggested(name)} aria-label={`הוספת ${name} לרשימה`}>
      <span aria-hidden="true">+</span> {name}
    </button>
  );

  return (
    <section className="k-cupboard" data-tour="shop-list" aria-label="ארון המטבח">
      <header className="k-cornice">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        {action}
      </header>
      <div className="k-body" ref={bodyRef} data-columns={columns}>
        {shelves.map(renderShelf)}
        <div className="k-probe" ref={probeRef} aria-hidden="true">
          <div className="k-spot">
            <span className="k-tap">
              <span className="k-mark" />
              <span className="k-text">
                <span className="k-name" />
              </span>
            </span>
            <span className="k-qty" />
          </div>
        </div>
      </div>
      {more.length > 0 && (
        <div className="k-more">
          <h3>אולי חסר גם?</h3>
          <div>{more.map(renderSuggested)}</div>
        </div>
      )}
      <div className="k-plinth">{footer}</div>
      {canUndo && (
        <div className="k-undo">
          <span>{last.title}: נקנה</span>
          <button type="button" onClick={undo}>
            ביטול
          </button>
        </div>
      )}
      <p className="k-said" role="status">
        {said}
      </p>
    </section>
  );
}
