"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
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

const MODULES: Array<{ id: string; label: string }> = [
  { id: "shopping", label: "קניות" },
  { id: "tasks", label: "משימות" },
  { id: "finance", label: "כספים" },
  { id: "documents", label: "מסמכים" },
  { id: "health", label: "בריאות" },
  { id: "vehicles", label: "רכבים" },
  { id: "family", label: "משפחה ואירועים" },
  { id: "general", label: "שאר האזורים" },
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

export default function FamilyMembersManager() {
  const { membership } = useFamily();
  const isOwner = membership?.role === "owner";
  const familyId = membership?.familyId;
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [openMemberId, setOpenMemberId] = useState<string | null>(null);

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
    setMessage({
      tone: "ok",
      text: "נוסף בהצלחה. עכשיו אפשר להיכנס לאפליקציה עם חשבון ה-Google הזה.",
    });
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
    <div className="nestly-members space-y-4">
      <section className="nestly-surface">
        <header className="nestly-surface-header">
          <h2 className="nestly-section-title">בני המשפחה</h2>
          <p className="nestly-section-note">
            {isOwner
              ? "רק מי שמופיע כאן יכול להיכנס. לחצו על אדם כדי לקבוע מה הוא רואה."
              : "רק מנהל המשפחה יכול להוסיף אנשים ולשנות הרשאות."}
          </p>
        </header>

        {loading ? (
          <p className="px-4 pb-4 text-sm text-[#8b909c]">טוען…</p>
        ) : (
          <ul className="nestly-list">
            {members.map((member) => {
              const open = openMemberId === member.id;
              const canEditThis = isOwner && member.role !== "owner";

              return (
                <li key={member.id} className="nestly-list-item flex-col items-stretch">
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 text-right"
                    onClick={() => canEditThis && setOpenMemberId(open ? null : member.id)}
                    aria-expanded={canEditThis ? open : undefined}
                  >
                    <span className="nestly-avatar">{initials(member)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold text-[#14161c]">
                        {member.display_name || member.email}
                      </span>
                      <span dir="ltr" className="block truncate text-right text-[12.5px] text-[#8b909c]">
                        {member.email}
                      </span>
                    </span>
                    <span
                      className={
                        member.role === "owner" ? "nestly-chip nestly-chip-gold" : "nestly-chip"
                      }
                    >
                      {member.role === "owner" ? "מנהל" : member.user_id ? "פעיל" : "הוזמן"}
                    </span>
                  </button>

                  {open && canEditThis && (
                    <div className="mt-3 space-y-2 border-t border-black/5 pt-3">
                      {MODULES.map((module) => {
                        const current = member.permissions[module.id] ?? "edit";

                        return (
                          <div key={module.id} className="flex items-center justify-between gap-3">
                            <span className="text-[14px] font-semibold text-[#14161c]">
                              {module.label}
                            </span>
                            <div className="nestly-segmented" role="radiogroup" aria-label={module.label}>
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
                        className="mt-2 w-full rounded-xl py-2.5 text-[14px] font-bold text-[#b42318] active:bg-[#b42318]/5"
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

      {isOwner && (
        <section className="nestly-surface">
          <header className="nestly-surface-header">
            <h2 className="nestly-section-title">הוספת בן משפחה</h2>
            <p className="nestly-section-note">
              מספיק כתובת Gmail. בכניסה הראשונה הוא יקבל גישה לפי ההרשאות שתקבעו.
            </p>
          </header>
          <form onSubmit={invite} className="space-y-2.5 px-4 pb-4">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="שם (לא חובה)"
              className="nestly-input"
            />
            <input
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@gmail.com"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              dir="ltr"
              className="nestly-input text-left"
              required
            />
            <button type="submit" className="nestly-google-button min-h-[50px] w-full rounded-2xl text-[15px] font-bold">
              הוספה למשפחה
            </button>
            {message && (
              <p
                role="status"
                className={`text-[13px] font-semibold ${message.tone === "ok" ? "text-[#1f7a4d]" : "text-[#b42318]"}`}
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
