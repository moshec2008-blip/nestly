"use client";

import { useEffect, useState } from "react";
import { clearPeek, exitPeek, isPeeking } from "@/lib/peekMode";
import { isGoogleSignInEnabled, signInWithGoogle } from "@/lib/supabase/client";

/** A small, steady mark while peeking, with the way to start for real. */
export default function PeekBanner() {
  const [peeking, setPeeking] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setPeeking(isPeeking()), 0);
    return () => window.clearTimeout(timer);
  }, []);
  if (!peeking) return null;

  return (
    <div className="s-peek-banner" role="region" aria-label="מצב הדגמה">
      <span className="s-peek-label">מצב הדגמה · משפחה לדוגמה</span>
      <div className="s-peek-actions">
        <button type="button" className="s-text-button" onClick={() => exitPeek()}>
          למסך הכניסה
        </button>
        <button
          type="button"
          className="s-peek-start"
          onClick={() => {
            // Leave the look first: nothing from it moves to the new account.
            clearPeek();
            void isGoogleSignInEnabled()
              .then((enabled) => (enabled ? signInWithGoogle() : window.location.assign("/")))
              .catch(() => window.location.assign("/"));
          }}
        >
          להתחיל עם Google
        </button>
      </div>
    </div>
  );
}
