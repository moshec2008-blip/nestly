"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from "react";

const REVEAL = 84;

/**
 * A list row that slides sideways (either way) to show a delete button.
 * Vertical scrolling is untouched; a slide never counts as a tap. Keyboard and
 * screen-reader users keep the screen's regular "edit" mode.
 */
export default function SwipeRow({
  open,
  onOpenChange,
  onDelete,
  deleteLabel,
  selected,
  children,
}: {
  /** -1 slid left, 1 slid right, 0 closed. */
  open: -1 | 0 | 1;
  onOpenChange: (side: -1 | 0 | 1) => void;
  onDelete: () => void;
  deleteLabel: string;
  selected?: boolean;
  children: ReactNode;
}) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const dragging = useRef(false);
  const swallowClick = useRef(false);
  const [drag, setDrag] = useState<number | null>(null);

  const offset = drag ?? open * REVEAL;
  const side = offset > 0 ? 1 : offset < 0 ? -1 : open;

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
    dragging.current = false;
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const from = start.current;
    if (!from || from.id !== event.pointerId) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (!dragging.current) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.5) {
        if (Math.abs(dy) > 10) start.current = null; // a scroll, not a slide
        return;
      }
      dragging.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setDrag(Math.max(-REVEAL * 1.2, Math.min(REVEAL * 1.2, open * REVEAL + dx)));
  }

  function up() {
    if (dragging.current && drag !== null) {
      swallowClick.current = true;
      onOpenChange(drag > REVEAL / 2 ? 1 : drag < -REVEAL / 2 ? -1 : 0);
    }
    start.current = null;
    dragging.current = false;
    setDrag(null);
  }

  return (
    <li className="s-swipe">
      <button
        type="button"
        className="s-swipe-delete"
        data-side={side > 0 ? "left" : "right"}
        onClick={onDelete}
        tabIndex={open === 0 ? -1 : 0}
        aria-hidden={open === 0 ? true : undefined}
        style={{ visibility: offset === 0 ? "hidden" : "visible" }}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            d="M4 7h16M9 7V4.5h6V7m-8.5 0 1 12.5h9L17.5 7M10 11v5m4-5v5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="sr-only">{deleteLabel}</span>
      </button>
      <div
        className="s-row s-swipe-content"
        data-selected={selected ? "true" : undefined}
        data-dragging={drag !== null ? "true" : undefined}
        style={{ transform: offset ? `translateX(${offset}px)` : undefined }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(event) => {
          if (swallowClick.current) {
            swallowClick.current = false;
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          if (open !== 0) {
            // A tap on an open row just closes it.
            event.preventDefault();
            event.stopPropagation();
            onOpenChange(0);
          }
        }}
      >
        {children}
      </div>
    </li>
  );
}
