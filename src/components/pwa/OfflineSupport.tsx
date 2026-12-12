"use client";

import { useEffect, useState } from "react";

export default function OfflineSupport() {
  const [manualOffline, setManualOffline] = useState(false);
  const [serverAvailable, setServerAvailable] = useState(true);
  const [stale, setStale] = useState(false);

  function notifyServiceWorker(offline: boolean) {
    navigator.serviceWorker?.controller?.postMessage({
      type: "SET_OFFLINE_MODE",
      offline,
    });
  }

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" });
    }

    // After a server error the service worker may have shown a saved copy: say so.
    function onMessage(event: MessageEvent) {
      if (event.data?.type === "STALE_PAGE") setStale(Boolean(event.data.stale));
    }
    navigator.serviceWorker?.addEventListener("message", onMessage);
    navigator.serviceWorker?.controller?.postMessage({ type: "ASK_STALE", path: window.location.pathname });

    const resetTimer = window.setTimeout(() => {
      setManualOffline(false);
      window.localStorage.removeItem("nestly-manual-offline");
      notifyServiceWorker(false);
    }, 0);

    async function checkServer() {
      try {
        const response = await fetch(`/api/connectivity?t=${Date.now()}`, {
          cache: "no-store",
        });
        setServerAvailable(response.ok);
      } catch {
        setServerAvailable(false);
      }
    }

    function handleConnectionChange() {
      void checkServer();
    }

    void checkServer();
    const checkInterval = window.setInterval(checkServer, 30_000);
    window.addEventListener("offline", handleConnectionChange);
    window.addEventListener("online", handleConnectionChange);

    return () => {
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      window.clearTimeout(resetTimer);
      window.clearInterval(checkInterval);
      window.removeEventListener("offline", handleConnectionChange);
      window.removeEventListener("online", handleConnectionChange);
    };
  }, []);

  const isOffline = manualOffline || !serverAvailable;

  const staleBanner = stale ? (
    <div
      role="status"
      data-stale-banner="true"
      dir="rtl"
      className="fixed inset-x-3 top-3 z-[95] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-[#fff8e6] px-4 py-3 text-sm font-bold text-[#5b4300] shadow-[0_10px_26px_rgba(15,23,42,0.14)]"
    >
      <span>מוצג עותק שמור, ייתכן שהוא לא מעודכן. השרת לא זמין כרגע.</span>
      <button type="button" className="min-h-10 shrink-0 rounded-xl bg-[#1f2340] px-4 text-white" onClick={() => window.location.reload()}>
        נסו שוב
      </button>
    </div>
  ) : null;

  function toggleManualOffline() {
    const nextValue = !manualOffline;
    setManualOffline(nextValue);
    notifyServiceWorker(nextValue);
  }

  // The connection pill is only shown when something is wrong (or the user
  // forced offline mode). A permanent "online" badge is noise.
  if (!isOffline) {
    return staleBanner;
  }

  return (
    <>
      {staleBanner}
    <button
      type="button"
      onClick={toggleManualOffline}
      aria-pressed={manualOffline}
      className={`fixed bottom-[calc(var(--nestly-bottom-nav-height,0px)+var(--nestly-safe-bottom-gap,0px)+0.75rem)] left-3 z-[90] inline-flex min-h-10 items-center gap-2 rounded-2xl border px-3 text-xs font-black shadow-[0_10px_26px_rgba(15,23,42,0.14)] backdrop-blur-xl transition active:scale-[0.98] lg:bottom-4 ${
        isOffline
          ? "border-slate-700 bg-[#111827]/94 text-white"
          : "border-emerald-200 bg-white/92 text-emerald-800"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${isOffline ? "bg-amber-300" : "bg-emerald-500"}`}
      />
      {isOffline
        ? manualOffline
          ? "מצב אופליין"
          : "אין חיבור"
        : "אונליין"}
    </button>
    </>
  );
}
