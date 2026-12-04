"use client";

import { useState } from "react";
import { resetFamilyData } from "@/lib/familySync/syncEngine";
import { Sheet } from "@/components/simple/ui";

const CONFIRM_WORD = "אני מאשר";

/**
 * "Reset": a clean app for the whole family, in two steps (what will be deleted → type "אני מאשר").
 * Shown only to the owner, and the server refuses anyone else. Accounts and family members stay.
 */
export default function StartOver({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function reset() {
    setBusy(true);
    setProblem("");
    const result = await resetFamilyData();
    if (result === "saved" || result === "local") {
      window.location.assign("/");
      return;
    }
    setBusy(false);
    setProblem(
      result === "read-only"
        ? "רק מנהל המשפחה יכול לאפס את האפליקציה."
        : "האיפוס לא הצליח (אין חיבור?). שום דבר לא נמחק — נסו שוב."
    );
  }

  return (
    <Sheet
      open={open}
      title="איפוס האפליקציה"
      onClose={() => {
        setStep(1);
        setTyped("");
        setProblem("");
        onClose();
      }}
    >
      {step === 1 ? (
        <div className="s-form">
          <p className="s-label">שלב 1 מתוך 2 · מה יימחק</p>
          <p className="s-detail">
            כל הנתונים של המשפחה, בכל המכשירים: רשימת הקניות והמחירים, משימות ותורים, הוצאות והכנסות, תקציב,
            הפרשות, תשלומים קבועים, קבלות וטיולים.
          </p>
          <p className="s-hint">נשארים: החשבונות ובני המשפחה. אי אפשר לבטל את האיפוס אחרי שהוא נעשה.</p>
          <button type="button" className="s-primary" onClick={() => setStep(2)}>
            הבנתי, להמשך
          </button>
        </div>
      ) : (
        <div className="s-form">
          <p className="s-label">שלב 2 מתוך 2 · אישור</p>
          <label className="s-field">
            <span className="s-label">כדי לאפס, כתבו ״{CONFIRM_WORD}״</span>
            <input
              className="s-input"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              autoFocus
            />
          </label>
          {problem && (
            <p className="s-hint" role="alert">
              {problem}
            </p>
          )}
          <button
            type="button"
            className="s-primary s-danger-fill"
            disabled={typed.trim() !== CONFIRM_WORD || busy}
            onClick={() => void reset()}
          >
            {busy ? "מאפסים…" : "איפוס"}
          </button>
          <button type="button" className="s-text-button" onClick={() => setStep(1)}>
            חזרה
          </button>
        </div>
      )}
    </Sheet>
  );
}
