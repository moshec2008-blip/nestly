"use client";

import { useEffect, useRef, type ReactNode } from "react";

// The last element focused outside any sheet: where focus returns when a sheet closes.
// (By the time a sheet's effect runs, a field inside it may already hold focus.)
let lastOutside: HTMLElement | null = null;
let trackingFocus = false;
function trackFocusOutsideSheets() {
  if (trackingFocus || typeof document === "undefined") return;
  trackingFocus = true;
  document.addEventListener(
    "focusin",
    (event) => {
      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === "function" && !target.closest(".s-sheet")) {
        lastOutside = target;
      }
    },
    true
  );
  document.addEventListener(
    "pointerdown",
    (event) => {
      // Safari does not focus a tapped button: remember it anyway.
      const target = (event.target as HTMLElement | null)?.closest?.("button, a, input") as HTMLElement | null;
      if (target && !target.closest(".s-sheet")) lastOutside = target;
    },
    true
  );
}

/** Bottom sheet used for every "add" form: thumb-reachable, one job each. */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const sheetRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  // The latest onClose, so a new function each render does not re-run the open/close effect.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(trackFocusOutsideSheets, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    // Where focus was before opening: it goes back there on close.
    const opener = lastOutside;

    function focusables() {
      return Array.from(
        sheetRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter((element) => element.offsetParent !== null);
    }

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeRef.current();
        return;
      }
      // Keep Tab inside the sheet.
      if (event.key === "Tab" && sheetRef.current) {
        const items = focusables();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || !sheetRef.current.contains(active))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !sheetRef.current.contains(active))) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    // A field with autoFocus (like the amount) keeps it; otherwise focus the sheet itself.
    const focusTimer = window.setTimeout(() => {
      if (sheetRef.current && !sheetRef.current.contains(document.activeElement)) {
        sheetRef.current.focus();
      }
    }, 0);

    // iPhone: the keyboard covers the bottom of the screen. Fit the sheet to the visible part,
    // so the save button can always be reached.
    const viewport = window.visualViewport;
    function fit() {
      const backdrop = backdropRef.current;
      if (!backdrop || !viewport) return;
      backdrop.style.top = `${viewport.offsetTop}px`;
      backdrop.style.height = `${viewport.height}px`;
      backdrop.style.bottom = "auto";
    }
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);

    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.clearTimeout(focusTimer);
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      if (opener && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      ref={backdropRef}
      className="s-sheet-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section ref={sheetRef} className="s-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="s-sheet-grip" aria-hidden="true" />
        <div className="s-sheet-header">
          <h2>{title}</h2>
          <button type="button" className="s-icon-button" onClick={onClose} aria-label="סגירה">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="s-sheet-body">{children}</div>
      </section>
    </div>
  );
}

export function Empty({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="s-empty">
      <div className="s-empty-icon" aria-hidden="true">{icon}</div>
      <p className="s-empty-title">{title}</p>
      <p className="s-empty-text">{text}</p>
    </div>
  );
}

export function CheckCircle({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className="s-check"
      data-checked={checked ? "true" : undefined}
      onClick={onToggle}
      aria-pressed={checked}
      aria-label={label}
    >
      {checked && (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: ReactNode }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="s-chips" role="radiogroup">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          data-active={value === option.id ? "true" : undefined}
          onClick={() => onChange(option.id)}
          className="s-chip"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
