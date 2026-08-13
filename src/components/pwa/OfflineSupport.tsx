"use client";

import { useEffect, useState } from "react";

export default function OfflineSupport() {
  const [connectionState, setConnectionState] = useState<"online" | "offline" | "restored">(
    () =>
      typeof navigator !== "undefined" && !navigator.onLine
        ? "offline"
        : "online"
  );

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" });
    }

    function handleOffline() {
      setConnectionState("offline");
    }

    function handleOnline() {
      setConnectionState("restored");
      window.setTimeout(() => setConnectionState("online"), 3000);
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (connectionState === "online") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-x-3 top-3 z-[150] mx-auto max-w-md rounded-2xl px-4 py-2.5 text-center text-xs font-black shadow-[0_14px_36px_rgba(15,23,42,0.18)] backdrop-blur-xl ${
        connectionState === "offline"
          ? "bg-[#111827]/94 text-white"
          : "bg-emerald-100/95 text-emerald-950"
      }`}
    >
      {connectionState === "offline"
        ? "אין חיבור — ממשיכים לעבוד עם המידע שבמכשיר"
        : "החיבור חזר"}
    </div>
  );
}
