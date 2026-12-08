"use client";

import { useEffect, useState } from "react";
import { IN_APP_BROWSER_EVENT, chromeIntentUrl } from "@/lib/inAppBrowser";

/** Shown instead of the Google sign-in when the page is open inside another app. */
export default function InAppBrowserNotice() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(IN_APP_BROWSER_EVENT, show);
    return () => window.removeEventListener(IN_APP_BROWSER_EVENT, show);
  }, []);

  if (!open) return null;
  const href = window.location.origin + "/";
  const android = /Android/i.test(navigator.userAgent);

  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="s-sheet-backdrop" role="presentation" onClick={() => setOpen(false)}>
      <div className="s-sheet" role="alertdialog" aria-modal="true" aria-labelledby="inapp-title" dir="rtl" onClick={(event) => event.stopPropagation()}>
        <header className="s-sheet-header">
          <h2 id="inapp-title">צריך לפתוח בדפדפן</h2>
        </header>
        <div className="s-form">
          <p className="s-detail">
            האתר פתוח בתוך אפליקציה אחרת, ושם ההתחברות עם Google לא עובדת. פותחים את Nestly ב־{android ? "Chrome" : "דפדפן"} וממשיכים משם.
          </p>
          {android && (
            <a className="s-primary" href={chromeIntentUrl(href)}>
              פתיחה ב־Chrome
            </a>
          )}
          <button type="button" className="s-primary" onClick={() => void copy()}>
            {copied ? "הקישור הועתק ✓" : "העתקת הקישור"}
          </button>
          <p className="s-hint">אפשר גם להתחבר כאן עם אימייל וסיסמה, בלי Google.</p>
          <button type="button" className="s-text-button s-center" onClick={() => setOpen(false)}>
            סגירה
          </button>
        </div>
      </div>
    </div>
  );
}
