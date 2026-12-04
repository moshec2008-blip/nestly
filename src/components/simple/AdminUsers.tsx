"use client";

import { useCallback, useEffect, useState } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { Sheet } from "@/components/simple/ui";
import { getSupabase } from "@/lib/supabase/client";

const TOUCH_KEY = "nestly-last-touch";
const TOUCH_EVERY_MS = 5 * 60 * 1000;

/** Tells the server "this person is using the app now" — at most every few minutes. */
export function usePresence() {
  const { session } = useFamily();
  useEffect(() => {
    if (!session) return;
    const touch = () => {
      if (document.visibilityState !== "visible") return;
      let last = 0;
      try {
        last = Number(window.localStorage.getItem(TOUCH_KEY) || 0);
      } catch {
        last = 0;
      }
      if (Date.now() - last < TOUCH_EVERY_MS) return;
      try {
        window.localStorage.setItem(TOUCH_KEY, String(Date.now()));
      } catch {
        // ignore
      }
      void getSupabase().rpc("nestly_touch");
    };
    const timer = window.setTimeout(touch, 0);
    const interval = window.setInterval(touch, TOUCH_EVERY_MS);
    document.addEventListener("visibilitychange", touch);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", touch);
    };
  }, [session]);
}

type UserRow = {
  name: string | null;
  email: string | null;
  family: string | null;
  role: string | null;
  joined_at: string;
  last_sign_in_at: string | null;
  last_seen_at: string | null;
  visits: number;
};

const NOW_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const when = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function ago(iso: string | null, now: number) {
  if (!iso) return "עוד לא נכנס";
  const ms = now - new Date(iso).getTime();
  if (ms < NOW_MS) return "מחובר עכשיו";
  if (ms < 60 * 60 * 1000) return `לפני ${Math.round(ms / 60000)} דק׳`;
  if (ms < DAY_MS) return `לפני ${Math.round(ms / 3600000)} שע׳`;
  return when.format(new Date(iso));
}

/** Admin: how many signed up, who is connected now, who used the app today / this week. */
export function AdminUsers({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [problem, setProblem] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().rpc("nestly_admin_users");
    setNow(Date.now());
    if (error) {
      setProblem("לא ניתן לטעון כרגע. נסו שוב.");
      return;
    }
    setProblem("");
    setRows((data ?? []) as UserRow[]);
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, open]);

  const seen = (row: UserRow) => row.last_seen_at ?? row.last_sign_in_at;
  const within = (row: UserRow, ms: number) => {
    const at = seen(row);
    return at ? now - new Date(at).getTime() < ms : false;
  };
  const list = rows ?? [];
  const families = new Set(list.map((row) => row.family).filter(Boolean)).size;

  return (
    <Sheet open={open} title="📊 משתמשים וכניסות" onClose={onClose}>
      <div className="s-form">
        {problem ? (
          <p className="s-msg-err">{problem}</p>
        ) : rows === null ? (
          <p className="s-detail">טוען…</p>
        ) : (
          <>
            <div className="s-stats">
              <div>
                <strong>{list.filter((row) => within(row, NOW_MS)).length}</strong>
                <span>מחוברים עכשיו</span>
              </div>
              <div>
                <strong>{list.filter((row) => within(row, DAY_MS)).length}</strong>
                <span>היום</span>
              </div>
              <div>
                <strong>{list.filter((row) => within(row, 7 * DAY_MS)).length}</strong>
                <span>השבוע</span>
              </div>
              <div>
                <strong>{list.length}</strong>
                <span>נרשמו · {families} משפחות</span>
              </div>
            </div>
            <ul className="s-feedback-list">
              {list.map((row, index) => (
                <li key={(row.email ?? "") + index} className="s-feedback">
                  <p className="s-feedback-head">
                    {within(row, NOW_MS) && <span className="s-online-dot" aria-hidden="true" />}
                    <strong>{row.name || row.email?.split("@")[0] || "משתמש"}</strong>
                    {row.family && <span>· {row.family}</span>}
                    {row.role === "owner" && <span>· מנהל</span>}
                  </p>
                  <p className="s-hint">
                    {ago(seen(row), now)} · {row.visits > 0 ? `${row.visits} כניסות` : "בלי כניסות מאז הספירה"} · הצטרף{" "}
                    {when.format(new Date(row.joined_at))}
                  </p>
                  {row.email && (
                    <span dir="ltr" className="s-feedback-email">
                      {row.email}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <p className="s-hint">״מחובר עכשיו״ = השתמש באפליקציה ב־10 הדקות האחרונות. הכניסות נספרות מהיום.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
