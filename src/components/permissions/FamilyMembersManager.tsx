"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { copyText, inviteMessage, whatsappShareUrl } from "@/components/simple/family";
import { getSupabase } from "@/lib/supabase/client";

type Access = "none" | "view" | "edit";

type Member = {
  id: string;
  email: string;
  display_name: string | null;
  role: "owner" | "member";
  user_id: string | null;
  permissions: Record<string, Access>;
};

// The areas the app has today. Other stored permissions are kept as they are.
const MODULES: Array<{ id: string; label: string; fallback: Access }> = [
  { id: "shopping", label: "קניות", fallback: "edit" },
  { id: "tasks", label: "משימות ותורים", fallback: "edit" },
  { id: "finance", label: "כספים", fallback: "edit" },
  // Balances, loans and private debts stay private until the owner opens them.
  { id: "wealth", label: "יתרות וחובות", fallback: "none" },
];

const ACCESS_OPTIONS: Array<{ id: Access; label: string }> = [
  { id: "edit", label: "עריכה" },
  { id: "view", label: "צפייה" },
  { id: "none", label: "מוסתר" },
];

function initials(member: Member) {
  const source = member.display_name || member.email;
  return source.trim().charAt(0).toUpperCase();
}

/** Send the invitation: WhatsApp on the phone, or copy it anywhere. */
function InviteShare({ email, familyName, compact = false }: { email: string; familyName: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = inviteMessage(familyName, email, typeof window === "undefined" ? "" : window.location.origin);

  return (
    <div className={compact ? "s-invite-actions s-invite-compact" : "s-invite-actions"}>
      <a className="s-whatsapp-button" href={whatsappShareUrl(text)} target="_blank" rel="noreferrer">
        שליחה בוואטסאפ
      </a>
      <button
        type="button"
        className="s-secondary-button"
        onClick={async () => {
          setCopied(await copyText(text));
          window.setTimeout(() => setCopied(false), 2500);
        }}
      >
        {copied ? "הועתק ✓" : "העתקת ההזמנה"}
      </button>
    </div>
  );
}

export default function FamilyMembersManager() {
  const { membership, finishOnboarding } = useFamily();
  const [familyName, setFamilyName] = useState(membership?.familyName ?? "");
  const [nameSaved, setNameSaved] = useState(false);
  const isOwner = membership?.role === "owner";
  const familyId = membership?.familyId;
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [openMemberId, setOpenMemberId] = useState<string | null>(null);
  const [invited, setInvited] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);

  // "Add a family member" on the home screen lands here with ?invite=1.
  useEffect(() => {
    if (!isOwner || new URLSearchParams(window.location.search).get("invite") !== "1") return;
    window.history.replaceState(null, "", window.location.pathname);
    const timer = window.setTimeout(() => {
      emailRef.current?.scrollIntoView({ block: "center" });
      emailRef.current?.focus();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [isOwner]);

  const load = useCallback(async () => {
    if (!familyId) {
      return;
    }

    const { data, error } = await getSupabase()
      .from("family_members")
      .select("id,email,display_name,role,user_id,permissions")
      .eq("family_id", familyId)
      .order("created_at");

    if (!error && data) {
      setMembers(data as Member[]);
    }
    setLoading(false);
  }, [familyId]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [load]);

  async function invite(event: FormEvent) {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();

    if (!familyId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setMessage({ tone: "error", text: "כדאי לבדוק שכתובת המייל נכונה." });
      return;
    }

    const { error } = await getSupabase().from("family_members").insert({
      family_id: familyId,
      email: cleanEmail,
      display_name: name.trim() || null,
      role: "member",
    });

    if (error) {
      setMessage({
        tone: "error",
        text: error.code === "23505" ? "הכתובת הזו כבר במשפחה." : "ההוספה לא הצליחה. נסו שוב.",
      });
      return;
    }

    setEmail("");
    setName("");
    setMessage(null);
    setInvited(cleanEmail);
    void load();
  }

  async function setAccess(member: Member, moduleId: string, access: Access) {
    const permissions = { ...member.permissions, [moduleId]: access };
    setMembers((current) =>
      current.map((item) => (item.id === member.id ? { ...item, permissions } : item))
    );
    const { error } = await getSupabase()
      .from("family_members")
      .update({ permissions })
      .eq("id", member.id);

    if (error) {
      setMessage({ tone: "error", text: "השינוי לא נשמר. נסו שוב." });
      void load();
    }
  }

  async function remove(member: Member) {
    if (!window.confirm(`להסיר את ${member.display_name || member.email} מהמשפחה?`)) {
      return;
    }

    const { error } = await getSupabase().from("family_members").delete().eq("id", member.id);

    if (error) {
      setMessage({ tone: "error", text: "ההסרה לא הצליחה." });
      return;
    }

    void load();
  }

  return (
    <div className="s-stack">
      {isOwner && (
        <section className="s-card">
          <header className="s-card-header s-card-header-stack">
            <h2>איך לקרוא לבית?</h2>
            <p className="s-hint">מופיע בראש מסך הבית. כל שם שתרצו, או להשאיר ריק ואז יופיע Nestly.</p>
          </header>
          <form
            className="s-form s-pad"
            onSubmit={async (event) => {
              event.preventDefault();
              await finishOnboarding(familyName);
              setNameSaved(true);
            }}
          >
            <input
              id="family-name"
              aria-label="שם לבית"
              placeholder="למשל: הבית שלנו"
              className="s-input"
              value={familyName}
              onChange={(event) => {
                setFamilyName(event.target.value);
                setNameSaved(false);
              }}
            />
            <button type="submit" className="s-primary">
              {nameSaved ? "נשמר ✓" : "שמירת השם"}
            </button>
          </form>
        </section>
      )}
      <section className="s-card">
        <header className="s-card-header s-card-header-stack">
          <h2>בני המשפחה</h2>
          <p className="s-hint">
            {isOwner
              ? "רק מי שמופיע כאן יכול להיכנס. לחצו על אדם כדי לקבוע מה הוא רואה."
              : "רק מנהל המשפחה יכול להוסיף אנשים ולשנות הרשאות."}
          </p>
        </header>

        {loading ? (
          <p className="s-calm">טוען…</p>
        ) : (
          <ul className="s-list">
            {members.map((member) => {
              const open = openMemberId === member.id;
              const canEditThis = isOwner && member.role !== "owner";

              return (
                <li key={member.id} className="s-member">
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 text-right"
                    onClick={() => canEditThis && setOpenMemberId(open ? null : member.id)}
                    aria-expanded={canEditThis ? open : undefined}
                  >
                    <span className="nestly-avatar">{initials(member)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="s-row-title">
                        {member.display_name || member.email}
                      </span>
                      {member.display_name && (
                        <span dir="ltr" className="s-row-sub">
                          {member.email}
                        </span>
                      )}
                    </span>
                    <span
                      className={
                        member.role === "owner" ? "s-pill s-pill-gold" : "s-pill"
                      }
                    >
                      {member.role === "owner" ? "מנהל" : member.user_id ? "פעיל" : "הוזמן"}
                    </span>
                  </button>

                  {isOwner && member.role !== "owner" && !member.user_id && (
                    <div className="s-invite-pending">
                      <p className="s-hint">עוד לא נכנס. שלחו לו את ההזמנה:</p>
                      <InviteShare email={member.email} familyName={membership?.familyName ?? ""} compact />
                    </div>
                  )}

                  {open && canEditThis && (
                    <div className="mt-3 space-y-2 border-t border-black/5 pt-3">
                      {MODULES.map((module) => {
                        const current = member.permissions[module.id] ?? module.fallback;

                        return (
                          <div key={module.id} className="flex items-center justify-between gap-3">
                            <span className="s-row-title">
                              {module.label}
                            </span>
                            <div className="s-segmented" role="radiogroup" aria-label={module.label}>
                              {ACCESS_OPTIONS.map((option) => (
                                <button
                                  key={option.id}
                                  type="button"
                                  role="radio"
                                  aria-checked={current === option.id}
                                  data-active={current === option.id ? "true" : undefined}
                                  onClick={() => void setAccess(member, module.id, option.id)}
                                >
                                  {option.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => void remove(member)}
                        className="s-danger"
                      >
                        הסרה מהמשפחה
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {isOwner && invited && (
        <section className="s-card s-invite-next" role="status" aria-labelledby="invite-next-title">
          <header className="s-card-header s-card-header-stack">
            <h2 id="invite-next-title">✓ נוסף. מה עכשיו?</h2>
          </header>
          <ol className="s-invite-steps">
            <li>שלחו את ההזמנה בוואטסאפ, או העתיקו אותה לכל מקום אחר.</li>
            <li>
              בן המשפחה נכנס לאפליקציה עם הכתובת <strong dir="ltr">{invited}</strong> — בכפתור Google, או עם מייל
              וסיסמה.
            </li>
            <li>זהו. מה שמוסיפים לרשימה מופיע מיד אצל שניכם. אפשר להתחיל להוסיף כבר עכשיו.</li>
          </ol>
          <div className="s-pad">
            <InviteShare email={invited} familyName={membership?.familyName ?? ""} />
          </div>
        </section>
      )}

      {isOwner && (
        <section className="s-card">
          <header className="s-card-header s-card-header-stack">
            <h2>הוספת בן משפחה</h2>
            <p className="s-hint">
              מספיק כתובת מייל — זו שאיתה הוא נכנס ל-Google. כשהוא ייכנס עם הכתובת הזו, הוא יצטרף למשפחה שלכם לפי ההרשאות שתקבעו.
            </p>
          </header>
          <form onSubmit={invite} className="s-form s-pad">
            <input
              aria-label="שם (לא חובה)"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="שם (לא חובה)"
              className="s-input"
            />
            <input
              ref={emailRef}
              aria-label="כתובת המייל של בן המשפחה"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@gmail.com"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              dir="ltr"
              className="s-input s-ltr"
              required
            />
            <button type="submit" className="s-primary">
              הוספה למשפחה
            </button>
            {message && (
              <p
                role="status"
                className={message.tone === "ok" ? "s-msg-ok" : "s-msg-err"}
              >
                {message.text}
              </p>
            )}
          </form>
        </section>
      )}
    </div>
  );
}
