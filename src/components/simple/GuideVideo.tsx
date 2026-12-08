"use client";

import { useEffect, useRef, useState } from "react";
import { SCAN_EVENT } from "@/components/simple/QuickAdd";
import { Sheet, handOverSheet, leavingSheet } from "@/components/simple/ui";
import { enterPeek, isPeeking } from "@/lib/peekMode";

/** The 30-second guide (recorded from the real UI with sample data: e2e/record-guide.js). Links to it show only while this is true. */
export const GUIDE_VIDEO_READY = true;
export const GUIDE_VIDEO_SRC = "/guide/scan-receipt.mp4";
const GUIDE_POSTER = "/guide/scan-receipt-poster.jpg";
export const GUIDE_EVENT = "nestly:guide";
/** Set before entering the demo from the guide: the sample receipt opens by itself once there. */
export const GUIDE_TRY_KEY = "nestly-guide-try";

export function openGuide() {
  window.dispatchEvent(new Event(GUIDE_EVENT));
}

/** One instance in the app shell. The file loads only when the sheet is opened. */
export default function GuideVideo() {
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  /** The file did not load or play: say so briefly; the sample receipt below stays available. */
  const [failed, setFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(GUIDE_EVENT, show);
    return () => window.removeEventListener(GUIDE_EVENT, show);
  }, []);

  function close() {
    setOpen(false);
    setPlaying(false);
    setFailed(false);
  }

  function play() {
    const video = videoRef.current;
    if (!video) return;
    setFailed(false);
    // After a failed load the element has to start over before it can play.
    if (video.error) video.load();
    void video.play().catch(() => {
      setPlaying(false);
      setFailed(true);
    });
  }

  function tryIt() {
    // The sheet is replaced by the scan (in the demo) or the page reloads into the demo.
    if (isPeeking()) {
      handOverSheet();
      close();
      window.dispatchEvent(new Event(SCAN_EVENT));
      return;
    }
    leavingSheet();
    close();
    try {
      window.sessionStorage.setItem(GUIDE_TRY_KEY, "1");
    } catch {
      // the demo still opens; only the automatic start is lost
    }
    enterPeek();
  }

  if (!GUIDE_VIDEO_READY) return null;
  return (
    <Sheet open={open} title="איך זה עובד? · 30 שניות" onClose={close}>
      {open && (
        <div className="s-guide">
          <p className="s-hint">סרטון קצר, בלי קול. הכיתובים על המסך מסבירים.</p>
          <div className="s-guide-frame">
            <video
              ref={videoRef}
              className="s-guide-video"
              src={GUIDE_VIDEO_SRC}
              poster={GUIDE_POSTER}
              controls={playing}
              playsInline
              preload="none"
              aria-label="סרטון הדרכה: סריקת קבלה"
              onPlay={() => setPlaying(true)}
              onEnded={() => setPlaying(false)}
              onError={() => {
                setPlaying(false);
                setFailed(true);
              }}
            />
            {!playing && (
              <button
                type="button"
                className="s-guide-play"
                aria-label="הפעלת הסרטון"
                onClick={play}
              >
                <span aria-hidden="true">▶</span>
              </button>
            )}
          </div>
          {failed && (
            <p className="s-msg-err" role="alert">
              הסרטון לא נטען כרגע. אפשר ללחוץ שוב על ההפעלה, או לנסות ישר עם קבלה לדוגמה.
            </p>
          )}
          <button type="button" className="s-primary" onClick={tryIt}>
            נסו עם קבלה לדוגמה
          </button>
          <p className="s-hint">
            {isPeeking()
              ? "הקבלה תיקרא במשפחה לדוגמה. אתם בודקים ומאשרים לפני שמירה."
              : "נפתח במצב הדגמה עם משפחה לדוגמה. הנתונים שלכם לא משתנים."}
          </p>
          <button type="button" className="s-text-button" onClick={close}>
            סגירה
          </button>
        </div>
      )}
    </Sheet>
  );
}
