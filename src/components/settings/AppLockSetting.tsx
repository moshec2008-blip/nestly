"use client";

import { useEffect, useState } from "react";
import { disableLock, enableLock, isLockOn, isLockSupported } from "@/lib/appLock";

/** "נעילה עם זיהוי פנים": off by default, on this device only. */
export default function AppLockSetting() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [on, setOn] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setOn(isLockOn());
      void isLockSupported().then(setSupported);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (supported === null) return null;

  return (
    <section className="mt-4 rounded-[22px] border border-[#eadfcd] bg-white/90 p-4 text-[#111827]" aria-labelledby="applock-title">
      <h2 id="applock-title" className="text-base font-black">
        נעילה עם זיהוי פנים
      </h2>
      {supported ? (
        <>
          <p className="mt-1 text-sm font-semibold leading-6 text-slate-600">
            בכל פתיחה של Nestly במכשיר הזה יתבקש זיהוי פנים, טביעת אצבע או קוד המכשיר. הנעילה חלה רק על המכשיר הזה, ואיננה הצפנה של המידע.
          </p>
          <button
            type="button"
            style={{ color: "#fff" }}
            className="mt-3 inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#1f2340] px-5 text-sm font-black text-white"
            onClick={async () => {
              setMessage("");
              if (on) {
                disableLock();
                setOn(false);
                setMessage("הנעילה כובתה במכשיר הזה.");
              } else if (await enableLock()) {
                setOn(true);
                setMessage("הנעילה פועלת. בפתיחה הבאה תתבקשו לאמת.");
              } else {
                setMessage("לא הצלחנו להפעיל את הנעילה. בדקו שזיהוי הפנים מוגדר במכשיר ונסו שוב.");
              }
            }}
          >
            {on ? "כיבוי הנעילה" : "הפעלת נעילה"}
          </button>
          {message && (
            <p className="mt-2 text-sm font-semibold text-slate-700" role="status">
              {message}
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm font-semibold leading-6 text-slate-600">המכשיר או הדפדפן הזה לא תומכים בנעילה עם זיהוי פנים או אצבע.</p>
      )}
    </section>
  );
}
