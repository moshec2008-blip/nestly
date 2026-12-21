"use client";

import { useEffect, useRef, useState } from "react";
import { isLockOn, isLocked, markOpen, shouldRelock, unlock } from "@/lib/appLock";

/** A full-screen lock while the app is locked: the content behind stays hidden (see globals: html[data-applock]). */
export default function AppLockGate() {
  const [locked, setLocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  async function ask() {
    if (busy.current) return;
    busy.current = true;
    setFailed(false);
    const ok = await unlock();
    busy.current = false;
    if (ok) setLocked(false);
    else setFailed(true);
  }

  useEffect(() => {
    // Not in an effect body directly: the lint rule wants state set from a callback.
    const timer = window.setTimeout(() => {
      if (isLocked()) {
        setLocked(true);
        void ask();
      }
    }, 0);
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (isLockOn() && shouldRelock(hiddenAt, Date.now())) {
        markOpen(false);
        setLocked(true);
        void ask();
      }
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  if (!locked) return null;
  return (
    <div
      id="applock"
      role="dialog"
      aria-modal="true"
      aria-label="Nestly נעולה"
      dir="rtl"
      className="fixed inset-0 z-[9999] grid place-items-center bg-[#f7f2e8] px-6 text-center text-[#111827]"
    >
      <div className="w-full max-w-xs">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-[22px] bg-[#1f2340] text-3xl font-black text-[#d9b45a]">N</div>
        <h1 className="mt-4 text-xl font-black">Nestly נעולה</h1>
        <p className="mt-1 text-sm font-semibold text-slate-600">פתחו עם זיהוי פנים, טביעת אצבע או קוד המכשיר.</p>
        <button type="button" onClick={() => void ask()} style={{ color: "#fff" }} className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-[#1f2340] px-5 text-base font-black text-white">
          פתיחה
        </button>
        {failed && (
          <p className="mt-3 text-sm font-semibold text-red-700" role="alert">
            לא הצלחנו לאמת. אפשר לנסות שוב.
          </p>
        )}
      </div>
    </div>
  );
}
