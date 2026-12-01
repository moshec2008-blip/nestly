"use client";

import { useCallback, useEffect, useState } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { Sheet } from "@/components/simple/ui";
import { getSupabase } from "@/lib/supabase/client";

// Public half of the push key pair (the private half lives only on the server).
const VAPID_PUBLIC_KEY =
  "BG9DrZVAFrTGjwnakqMf3xOHcjBNbVh5vIygd7Tza_-n7t4lWoKVCcLN71hDjYcWghvHu3ceniYTMQEEVbuXWDQ";

type Prefs = { appointments: boolean; morning: boolean; receipts: boolean };
const DEFAULT_PREFS: Prefs = { appointments: true, morning: true, receipts: true };

type Status = "checking" | "unsupported" | "install-first" | "blocked" | "off" | "on";

function toKey(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export default function NotificationsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, membership } = useFamily();
  const [status, setStatus] = useState<Status>("checking");
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setStatus(isIos() && !isInstalled() ? "install-first" : "unsupported");
      return;
    }
    if (isIos() && !isInstalled()) {
      setStatus("install-first");
      return;
    }
    if (Notification.permission === "denied") {
      setStatus("blocked");
      return;
    }

    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      setStatus("off");
      return;
    }

    setEndpoint(subscription.endpoint);
    const { data } = await getSupabase()
      .from("push_subscriptions")
      .select("prefs")
      .eq("endpoint", subscription.endpoint)
      .maybeSingle();
    if (data?.prefs) setPrefs({ ...DEFAULT_PREFS, ...(data.prefs as Partial<Prefs>) });
    setStatus(data ? "on" : "off");
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [open, refresh]);

  async function enable() {
    if (!session || !membership) return;
    setBusy(true);
    setMessage("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "blocked" : "off");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: toKey(VAPID_PUBLIC_KEY),
        }));
      const keys = subscription.toJSON().keys ?? {};
      const { error } = await getSupabase()
        .from("push_subscriptions")
        .upsert(
          {
            user_id: session.user.id,
            family_id: membership.familyId,
            endpoint: subscription.endpoint,
            p256dh: keys.p256dh,
            auth: keys.auth,
            prefs,
          },
          { onConflict: "endpoint" }
        );
      if (error) {
        setMessage("לא הצלחנו להפעיל. נסו שוב.");
        return;
      }
      setEndpoint(subscription.endpoint);
      setStatus("on");
      setMessage("ההתראות הופעלו במכשיר הזה.");
    } catch {
      setMessage("לא הצלחנו להפעיל. נסו שוב.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await getSupabase().from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
        await subscription.unsubscribe();
      }
      setEndpoint(null);
      setStatus("off");
      setMessage("ההתראות כובו במכשיר הזה.");
    } finally {
      setBusy(false);
    }
  }

  async function changePref(key: keyof Prefs, value: boolean) {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    if (endpoint) {
      await getSupabase().from("push_subscriptions").update({ prefs: next }).eq("endpoint", endpoint);
    }
  }

  async function test() {
    setBusy(true);
    setMessage("");
    const { data, error } = await getSupabase().functions.invoke("send-reminders", { body: {} });
    setBusy(false);
    setMessage(
      !error && data?.sent > 0 ? "נשלחה התראת ניסיון. היא אמורה להופיע בעוד רגע." : "ההתראה לא נשלחה. נסו לכבות ולהפעיל שוב."
    );
  }

  return (
    <Sheet open={open} title="🔔 התראות במכשיר הזה" onClose={onClose}>
      <div className="s-form">
        {status === "checking" && <p className="s-detail">בודקים…</p>}

        {status === "install-first" && (
          <>
            <p className="s-detail">באייפון, התראות עובדות רק כשהאפליקציה מותקנת על מסך הבית:</p>
            <ol className="s-steps">
              <li>פותחים את האפליקציה בספארי.</li>
              <li>לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה).</li>
              <li>בוחרים ״הוסף למסך הבית״.</li>
              <li>פותחים את Nestly מהאייקון החדש, וחוזרים לכאן.</li>
            </ol>
          </>
        )}

        {status === "unsupported" && (
          <p className="s-detail">
            הדפדפן הזה לא תומך בהתראות. במחשב אפשר להשתמש בכרום, אדג׳, פיירפוקס או ספארי. בטלפון, מתוך
            האפליקציה שבמסך הבית.
          </p>
        )}

        {status === "blocked" && (
          <p className="s-detail">
            {isIos() || /android/i.test(navigator.userAgent)
              ? "ההתראות חסומות במכשיר. כדי לאפשר: הגדרות הטלפון ← התראות ← Nestly ← אפשר התראות."
              : "ההתראות חסומות בדפדפן. כדי לאפשר: לוחצים על סמל המנעול שליד כתובת האתר ← התראות ← אפשר. אחר כך חוזרים לכאן."}
          </p>
        )}

        {status === "off" && (
          <>
            <p className="s-detail">
              קבלו תזכורת לפני כל תור, סיכום בוקר, ותזכורת שבועית לסרוק קבלות. אפשר להפעיל בכל מכשיר:
              טלפון, טאבלט או מחשב. כל מכשיר מופעל בנפרד.
            </p>
            <button type="button" className="s-primary" onClick={() => void enable()} disabled={busy}>
              {busy ? "רגע…" : "הפעלת התראות במכשיר הזה"}
            </button>
          </>
        )}

        {status === "on" && (
          <>
            <label className="s-toggle">
              <input
                type="checkbox"
                checked={prefs.appointments}
                onChange={(event) => void changePref("appointments", event.target.checked)}
              />
              <span>שעה לפני תור או משימה עם שעה</span>
            </label>
            <label className="s-toggle">
              <input
                type="checkbox"
                checked={prefs.morning}
                onChange={(event) => void changePref("morning", event.target.checked)}
              />
              <span>סיכום בוקר ב-8:00, מה יש היום</span>
            </label>
            <label className="s-toggle">
              <input
                type="checkbox"
                checked={prefs.receipts}
                onChange={(event) => void changePref("receipts", event.target.checked)}
              />
              <span>ביום ראשון בערב: לסרוק את הקבלות של השבוע</span>
            </label>
            <p className="s-hint">משימה של אחד מבני הבית נשלחת רק אליו. משימה של כולם נשלחת לכולם. בשבת לא נשלחות התראות.</p>
            <button type="button" className="s-big-action s-wide" onClick={() => void test()} disabled={busy}>
              שליחת התראת ניסיון
            </button>
            <button type="button" className="s-text-button s-text-danger" onClick={() => void disable()} disabled={busy}>
              כיבוי ההתראות במכשיר הזה
            </button>
          </>
        )}

        {message && <p className="s-msg-ok">{message}</p>}
      </div>
    </Sheet>
  );
}
