"use client";

import { useEffect, useState } from "react";

const manualOfflineStorageKey = "nestly-manual-offline";

export default function OfflineSupport() {
  const [manualOffline, setManualOffline] = useState(false);
  const [serverAvailable, setServerAvailable] = useState(true);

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

    const storedManualMode =
      window.localStorage.getItem(manualOfflineStorageKey) === "true";
    const restoreTimer = window.setTimeout(() => {
      setManualOffline(storedManualMode);
      notifyServiceWorker(storedManualMode);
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
      window.clearTimeout(restoreTimer);
      window.clearInterval(checkInterval);
      window.removeEventListener("offline", handleConnectionChange);
      window.removeEventListener("online", handleConnectionChange);
    };
  }, []);

  const isOffline = manualOffline || !serverAvailable;

  function toggleManualOffline() {
    const nextValue = !manualOffline;
    setManualOffline(nextValue);
    window.localStorage.setItem(manualOfflineStorageKey, String(nextValue));
    notifyServiceWorker(nextValue);
  }

  return (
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
  );
}
