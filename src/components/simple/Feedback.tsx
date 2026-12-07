"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { Chips, Empty, Sheet, handOverSheet } from "@/components/simple/ui";
import { getSupabase } from "@/lib/supabase/client";

type Kind = "idea" | "bug" | "love";

const KINDS: Array<{ id: Kind; label: string }> = [
  { id: "idea", label: "💡 הצעה" },
  { id: "bug", label: "🐞 משהו לא עובד" },
  { id: "love", label: "❤️ מחמאה" },
];

const SCREEN_NAMES: Record<string, string> = {
  "/": "בית",
  "/shopping": "קניות",
  "/finance": "כספים",
  "/tasks": "משימות",
  "/permissions": "בני המשפחה",
};

/** Send a suggestion to the people who build the app. */
export function FeedbackSheet({
  open,
  onClose,
  mineFirst = false,
  onOpenInbox,
}: {
  open: boolean;
  onClose: () => void;
  /** App admin only: the inbox of everything people sent, inside this same entry. */
  onOpenInbox?: () => void;
  /** Opened from "יש תגובה חדשה למשוב שלך": the answers come first. */
  mineFirst?: boolean;
}) {
  const { session, membership } = useFamily();
  const pathname = usePathname();
  const [kind, setKind] = useState<Kind>("idea");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function send() {
    if (!session || !message.trim()) return;
    setState("sending");
    const metadata = session.user.user_metadata ?? {};
    const { error } = await getSupabase()
      .from("feedback")
      .insert({
        user_id: session.user.id,
        family_id: membership?.familyId ?? null,
        email: session.user.email,
        name: (metadata.full_name as string) || (metadata.name as string) || null,
        kind,
        message: message.trim(),
        screen: SCREEN_NAMES[pathname] ?? pathname,
      });
    setState(error ? "error" : "sent");
    if (!error) setMessage("");
  }

  function close() {
    onClose();
    window.setTimeout(() => setState("idle"), 300);
  }

  return (
    <Sheet open={open} title={mineFirst ? "💬 התגובות למשוב שלך" : "💬 הצעות ושיפורים"} onClose={close}>
      {state === "sent" ? (
        <div className="s-form">
          <p className="s-detail">תודה רבה! 🙏 ההערה נשלחה ותיקרא בהקדם.</p>
          <button type="button" className="s-primary" onClick={close}>
            סגירה
          </button>
        </div>
      ) : (
        <div className="s-form">
          {mineFirst && <MyMessages open={open} />}
          <p className="s-detail">יש רעיון לשיפור? משהו לא עובד? כל הערה עוזרת לנו לעשות את האפליקציה טובה יותר.</p>
          <p className="s-hint">
            <strong>דיווח פרטי לצוות:</strong> ההודעה נשלחת רק לצוות Nestly ולא מוצגת למשתמשים אחרים. התשובה תופיע כאן.
          </p>
          <Chips options={KINDS} value={kind} onChange={setKind} />
          <textarea
            id="feedback-message"
            className="s-input s-textarea"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={
              kind === "bug" ? "מה קרה? באיזה מסך?" : kind === "love" ? "מה הכי אהבתם?" : "מה היה עוזר לכם?"
            }
            rows={5}
            maxLength={4000}
          />
          {state === "error" && <p className="s-msg-err">השליחה לא הצליחה. נסו שוב.</p>}
          <button
            type="button"
            className="s-primary"
            onClick={() => void send()}
            disabled={!message.trim() || state === "sending"}
          >
            {state === "sending" ? "שולחים…" : "שליחה"}
          </button>
          {!mineFirst && <MyMessages open={open} />}
          {onOpenInbox && (
            <button
              type="button"
              className="s-secondary-button"
              onClick={() => {
                handOverSheet();
                close();
                onOpenInbox();
              }}
            >
              📥 ניהול ההודעות שהתקבלו (מנהל)
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

type FeedbackRow = {
  id: string;
  kind: Kind;
  message: string;
  name: string | null;
  email: string | null;
  screen: string | null;
  handled: boolean;
  created_at: string;
  reply: string | null;
  replied_at: string | null;
};

const dateTime = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Admin inbox: everything people sent, newest first. */
export function FeedbackInbox({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showHandled, setShowHandled] = useState(false);

  const load = useCallback(async () => {
    const { data } = await getSupabase()
      .from("feedback")
      .select("id,kind,message,name,email,screen,handled,created_at,reply,replied_at")
      .order("created_at", { ascending: false })
      .limit(200);
    setRows((data ?? []) as FeedbackRow[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, open]);

  async function toggleHandled(row: FeedbackRow) {
    setRows((current) => current.map((item) => (item.id === row.id ? { ...item, handled: !item.handled } : item)));
    await getSupabase().from("feedback").update({ handled: !row.handled }).eq("id", row.id);
  }

  const visible = rows.filter((row) => showHandled || !row.handled);
  const icon = (kind: Kind) => (kind === "bug" ? "🐞" : kind === "love" ? "❤️" : "💡");

  return (
    <Sheet open={open} title="📥 הצעות שהתקבלו" onClose={onClose}>
      <div className="s-form">
        <Chips
          options={[
            { id: "open", label: `ממתינות (${rows.filter((row) => !row.handled).length})` },
            { id: "all", label: `הכול (${rows.length})` },
          ]}
          value={showHandled ? "all" : "open"}
          onChange={(value) => setShowHandled(value === "all")}
        />
        {loading ? (
          <p className="s-detail">טוען…</p>
        ) : visible.length === 0 ? (
          <Empty icon="📭" title="אין הצעות חדשות" text="כשמישהו ישלח הערה, תקבלו התראה והיא תופיע כאן." />
        ) : (
          <ul className="s-feedback-list">
            {visible.map((row) => (
              <li key={row.id} className="s-feedback" data-handled={row.handled ? "true" : undefined}>
                <p className="s-feedback-head">
                  <span>{icon(row.kind)}</span>
                  <strong>{row.name || row.email?.split("@")[0] || "משתמש"}</strong>
                  <span>· {dateTime.format(new Date(row.created_at))}</span>
                  {row.screen && <span>· {row.screen}</span>}
                </p>
                <p className="s-feedback-text">{row.message}</p>
                <ReplyBox
                  row={row}
                  onSaved={(reply) =>
                    setRows((current) =>
                      current.map((item) =>
                        item.id === row.id ? { ...item, reply, replied_at: new Date().toISOString(), handled: true } : item
                      )
                    )
                  }
                />
                <div className="s-feedback-actions">
                  {row.email && (
                    <span dir="ltr" className="s-feedback-email">
                      {row.email}
                    </span>
                  )}
                  <button type="button" className="s-text-button" onClick={() => void toggleHandled(row)}>
                    {row.handled ? "החזרה לממתינות" : "✓ טופל"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

/** The admin's answer to one message: written here, shown to the sender in the app. */
function ReplyBox({ row, onSaved }: { row: FeedbackRow; onSaved: (reply: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(row.reply ?? "");
  const [state, setState] = useState<"idle" | "sending" | "error">("idle");

  async function send() {
    const reply = text.trim();
    if (!reply) return;
    setState("sending");
    const { error } = await getSupabase()
      .from("feedback")
      .update({ reply, replied_at: new Date().toISOString(), reply_seen: false, handled: true })
      .eq("id", row.id);
    if (error) {
      setState("error");
      return;
    }
    setState("idle");
    setEditing(false);
    onSaved(reply);
  }

  if (!editing) {
    return (
      <>
        {row.reply && (
          <p className="s-feedback-reply">
            <strong>התשובה שלך:</strong> {row.reply}
          </p>
        )}
        <button type="button" className="s-text-button" onClick={() => setEditing(true)}>
          {row.reply ? "עריכת התשובה" : "↩ השבה"}
        </button>
      </>
    );
  }
  return (
    <div className="s-form">
      <textarea
        className="s-input s-textarea"
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={3}
        maxLength={4000}
        aria-label={`תשובה ל${row.name || "שולח ההצעה"}`}
        placeholder="התשובה תופיע לשולח באפליקציה"
        autoFocus
      />
      {state === "error" && <p className="s-msg-err">השליחה לא הצליחה. נסו שוב.</p>}
      <button type="button" className="s-primary" onClick={() => void send()} disabled={!text.trim() || state === "sending"}>
        {state === "sending" ? "שולחים…" : "שליחת התשובה"}
      </button>
    </div>
  );
}

type MyRow = { id: string; kind: Kind; message: string; created_at: string; reply: string | null; replied_at: string | null; reply_seen: boolean };

/** What I sent, with the answers I got (marked as read once seen). */
function MyMessages({ open }: { open: boolean }) {
  const { session } = useFamily();
  const [rows, setRows] = useState<MyRow[]>([]);

  useEffect(() => {
    if (!open || !session) return;
    let active = true;
    void getSupabase()
      .from("feedback")
      .select("id,kind,message,created_at,reply,replied_at,reply_seen")
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => {
        if (!active) return;
        const list = (data ?? []) as MyRow[];
        setRows(list);
        if (list.some((row) => row.reply && !row.reply_seen)) {
          void getSupabase()
            .rpc("nestly_feedback_seen")
            .then(() => window.dispatchEvent(new Event(REPLIES_EVENT)));
        }
      });
    return () => {
      active = false;
    };
  }, [open, session]);

  if (rows.length === 0) return null;
  return (
    <section aria-label="ההודעות שלי">
      <p className="s-label">ההודעות שלי</p>
      <ul className="s-feedback-list">
        {rows.map((row) => (
          <li key={row.id} className="s-feedback">
            <p className="s-feedback-head">
              <span>{row.kind === "bug" ? "🐞" : row.kind === "love" ? "❤️" : "💡"}</span>
              <span>{dateTime.format(new Date(row.created_at))}</span>
              {row.reply && !row.reply_seen && <span className="s-new-pill">תשובה חדשה</span>}
            </p>
            <p className="s-feedback-text">{row.message}</p>
            {row.reply ? (
              <p className="s-feedback-reply">
                <strong>תשובה:</strong> {row.reply}
              </p>
            ) : (
              <p className="s-hint">עוד לא נענה</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const REPLIES_EVENT = "nestly-feedback-replies";

/** How many answers to my messages I have not read yet (for the menu badge). */
export function useUnreadReplies() {
  const { session } = useFamily();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!session) return;
    let active = true;
    const check = () => {
      void getSupabase()
        .from("feedback")
        .select("id", { count: "exact", head: true })
        .eq("user_id", session.user.id)
        .not("reply", "is", null)
        .eq("reply_seen", false)
        .then(({ count: unread }) => {
          if (active) setCount(unread ?? 0);
        });
    };
    const timer = window.setTimeout(check, 0);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    window.addEventListener(REPLIES_EVENT, check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener(REPLIES_EVENT, check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session]);
  return count;
}

const FIRST_SEEN_KEY = "nestly-first-seen";
const ASKED_KEY = "nestly-feedback-asked";

/** A single gentle invitation on the home screen, after two weeks of use. */
export function FeedbackInvite({ onOpen }: { onOpen: () => void }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(ASKED_KEY)) return;
      const first = Number(window.localStorage.getItem(FIRST_SEEN_KEY));
      if (!first) {
        window.localStorage.setItem(FIRST_SEEN_KEY, String(Date.now()));
        return;
      }
      if (Date.now() - first > 14 * 24 * 60 * 60 * 1000) {
        const timer = window.setTimeout(() => setShow(true), 0);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // ignore
    }
  }, []);

  function dismiss() {
    try {
      window.localStorage.setItem(ASKED_KEY, "1");
    } catch {
      // ignore
    }
    setShow(false);
  }

  if (!show) return null;

  return (
    <div className="s-promo s-invite" role="note">
      <span className="s-promo-icon" aria-hidden="true">💬</span>
      <span className="s-promo-text">
        <strong>איך האפליקציה עד עכשיו?</strong>
        <span>נשמח לשמוע מה לשפר. כל הערה נקראת.</span>
        <span className="s-invite-actions">
          <button
            type="button"
            className="s-text-button"
            onClick={() => {
              dismiss();
              onOpen();
            }}
          >
            לכתוב הצעה
          </button>
          <button type="button" className="s-text-button s-muted" onClick={dismiss}>
            לא עכשיו
          </button>
        </span>
      </span>
    </div>
  );
}

/** Whether the signed-in user receives feedback (an app admin). */
export function useIsAppAdmin() {
  const { session } = useFamily();
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    if (!session) return;
    let active = true;
    void getSupabase()
      .rpc("nestly_am_i_admin")
      .then(({ data }) => {
        if (active) setAdmin(data === true);
      });
    return () => {
      active = false;
    };
  }, [session]);

  return admin;
}
