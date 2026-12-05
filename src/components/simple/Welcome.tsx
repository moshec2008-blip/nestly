"use client";

import { useEffect, useRef } from "react";
import { storageKeys } from "@/lib/storageKeys";

/** Shown once, to someone who opens Nestly for the first time (before the short tour). */
export function shouldWelcome() {
  try {
    return (
      window.localStorage.getItem(storageKeys.firstRunWelcome) !== "true" &&
      window.localStorage.getItem("nestly-tour-home") !== "done"
    );
  } catch {
    return false;
  }
}

export default function Welcome({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function done() {
    try {
      window.localStorage.setItem(storageKeys.firstRunWelcome, "true");
    } catch {
      // ignore
    }
    ref.current?.close();
    onDone();
  }

  return (
    <dialog ref={ref} className="s-welcome" aria-labelledby="s-welcome-title" onCancel={done}>
      <p className="s-welcome-mark" aria-hidden="true">
        ✦
      </p>
      <h2 id="s-welcome-title">ברוכים הבאים ל־Nestly</h2>
      <p>
        שמחים שהגעתם. כאן כל מה שהבית צריך — קניות, משימות ותורים, וכספים — במקום אחד, רגוע ופשוט.
      </p>
      <p className="s-hint">מתחילים בקטן: מוסיפים דבר אחד, והשאר כבר יסתדר.</p>
      <button type="button" className="s-primary" autoFocus onClick={done}>
        בואו נתחיל
      </button>
    </dialog>
  );
}
