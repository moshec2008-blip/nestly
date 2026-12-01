"use client";

import { useEffect, type ReactNode } from "react";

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
  useEffect(() => {
    if (!open) {
      return;
    }

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="s-sheet-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section className="s-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="s-sheet-grip" aria-hidden="true" />
        <header className="s-sheet-header">
          <h2>{title}</h2>
          <button type="button" className="s-icon-button" onClick={onClose} aria-label="סגירה">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        </header>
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
  options: Array<{ id: T; label: string }>;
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
