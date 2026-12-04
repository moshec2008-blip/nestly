"use client";

import { useEffect, useState } from "react";
import { getSyncStatus, getSyncedFamilyId, subscribeSyncStatus, type SyncStatus } from "@/lib/familySync/syncEngine";

type Shown = "offline" | "error" | "back" | null;

/**
 * Says whether what you did reached the family: "saved on this device" while offline,
 * and a short "sent to the family" once it gets through. Silent when all is well.
 */
export default function SyncBadge() {
  const [shown, setShown] = useState<Shown>(null);

  useEffect(() => {
    let backTimer = 0;
    let wasDown = false;

    function show(status: SyncStatus) {
      // Only for a family that syncs (not guest / preview on one device).
      if (!getSyncedFamilyId()) return setShown(null);
      const offline = !navigator.onLine || status === "offline";
      if (offline || status === "error") {
        wasDown = true;
        window.clearTimeout(backTimer);
        setShown(offline ? "offline" : "error");
      } else if (status === "synced" && wasDown) {
        wasDown = false;
        setShown("back");
        backTimer = window.setTimeout(() => setShown(null), 3000);
      } else if (!wasDown) {
        setShown(null);
      }
    }

    const onNetwork = () => show(getSyncStatus());
    const unsubscribe = subscribeSyncStatus(show);
    window.addEventListener("offline", onNetwork);
    window.addEventListener("online", onNetwork);
    const first = window.setTimeout(onNetwork, 0);
    return () => {
      unsubscribe();
      window.removeEventListener("offline", onNetwork);
      window.removeEventListener("online", onNetwork);
      window.clearTimeout(first);
      window.clearTimeout(backTimer);
    };
  }, []);

  if (!shown) return null;
  return (
    <p className="s-sync-badge" data-state={shown} role="status">
      {shown === "offline"
        ? "אין חיבור · מה שתוסיפו נשמר במכשיר, ויישלח למשפחה כשהחיבור יחזור"
        : shown === "error"
          ? "עוד לא נשלח למשפחה · נשמר במכשיר, ננסה שוב"
          : "נשלח למשפחה ✓"}
    </p>
  );
}
