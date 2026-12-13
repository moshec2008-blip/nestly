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

export default function Welcome({
  onDone,
  signedIn,
  encrypted,
}: {
  onDone: () => void;
  /** Signed in with a Google account (not a guest on this device). */
  signedIn: boolean;
  /** This family's money data is end-to-end encrypted (only then is it said). */
  encrypted: boolean;
}) {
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
      {signedIn && (
        <p className="s-welcome-safe">
          <span aria-hidden="true">🔒</span> נכנסתם עם חשבון Google אישי. רק בני המשפחה שתזמינו רואים את המידע של הבית.
          {encrypted && " ההוצאות, ההכנסות והקבלות (כולל הצילומים) מוצפנות מקצה לקצה במכשירים שלכם — גם אנחנו לא יכולים לקרוא אותן. שאר המידע, כמו קניות, הלוואות ותקציבים, מוגן בהרשאות."}
        </p>
      )}
      <p className="s-hint">מתחילים בקטן: מוסיפים דבר אחד, והשאר כבר יסתדר.</p>
      <button type="button" className="s-primary" autoFocus onClick={done}>
        בואו נתחיל
      </button>
    </dialog>
  );
}
