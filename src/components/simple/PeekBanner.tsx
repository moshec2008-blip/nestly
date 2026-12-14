"use client";

import { useEffect, useRef, useState } from "react";
import { GUIDE_VIDEO_READY, openGuide } from "@/components/simple/GuideVideo";
import { clearPeek, exitPeek, isPeeking } from "@/lib/peekMode";
import { isGoogleSignInEnabled, signInWithGoogle } from "@/lib/supabase/client";

/** A small, steady mark while peeking, with the way to start for real. */
export default function PeekBanner() {
  const [peeking, setPeeking] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setPeeking(isPeeking()), 0);
    return () => window.clearTimeout(timer);
  }, []);
  const barRef = useRef<HTMLDivElement>(null);
  // Sheets open below the bar (it stays on top and usable), so they need its height.
  useEffect(() => {
    const bar = barRef.current;
    if (!peeking || !bar) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--s-peek-h", `${bar.getBoundingClientRect().bottom}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    window.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", measure);
      root.style.removeProperty("--s-peek-h");
    };
  }, [peeking]);
  if (!peeking) return null;

  return (
    <div ref={barRef} className="s-peek-banner" role="region" aria-label="מצב הדגמה">
      {/* On a phone the long words fold away (s-peek-long), so the bar stays one line. */}
      <span className="s-peek-label">
        <span className="s-peek-long">מצב </span>הדגמה<span className="s-peek-long"> · משפחה לדוגמה</span>
      </span>
      {GUIDE_VIDEO_READY && (
        <button
          type="button"
          className="s-text-button s-peek-guide"
          onClick={openGuide}
          aria-label="איך זה עובד? · 30 שניות"
        >
          איך זה עובד?<span className="s-peek-long"> · 30 שניות</span>
        </button>
      )}
      <div className="s-peek-actions">
        <button type="button" className="s-text-button" onClick={() => exitPeek()} aria-label="למסך הכניסה">
          <span className="s-peek-long">למסך ה</span>כניסה
        </button>
        <button
          type="button"
          aria-label="להתחיל עם Google"
          className="s-peek-start"
          onClick={() => {
            // Leave the look first: nothing from it moves to the new account.
            clearPeek();
            void isGoogleSignInEnabled()
              .then((enabled) => {
                if (enabled) return signInWithGoogle();
                window.location.assign("/");
              })
              .catch(() => window.location.assign("/"));
          }}
        >
          להתחיל<span className="s-peek-long"> עם Google</span>
        </button>
      </div>
    </div>
  );
}
