"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/simple/icons";
import type { Saved } from "@/components/simple/QuickAdd";

const SHOW_MS = 10_000;
const UNDONE_MS = 3_000;

/**
 * Says what the "+" just saved, without leaving the screen: where to see it, and one tap to take it back.
 * Always in the page, so a screen reader hears it when the words arrive.
 */
export default function SavedStrip({ saved, onHide }: { saved: Saved | null; onHide: () => void }) {
  const pathname = usePathname();
  const [undone, setUndone] = useState<Saved | null>(null);
  const isUndone = saved !== null && undone === saved;
  // Kept while it is touched or focused, for whoever needs more time.
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!saved || (held && !isUndone)) return;
    const timer = window.setTimeout(onHide, isUndone ? UNDONE_MS : SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [saved, held, isUndone, onHide]);

  return (
    <div role="status">
      {saved && (
        <div
          className="q-strip"
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          {!isUndone && <Icon name="tick" size={24} />}
          <span className="q-strip-text">{isUndone ? "בוטל" : saved.text}</span>
          {!isUndone && pathname !== saved.href && (
            <Link href={saved.href} onClick={onHide}>
              הצגה
            </Link>
          )}
          {!isUndone && (
            <button
              type="button"
              onClick={() => {
                saved.undo();
                setUndone(saved);
              }}
            >
              ביטול
            </button>
          )}
        </div>
      )}
    </div>
  );
}
