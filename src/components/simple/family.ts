"use client";

import { isPeeking } from "@/lib/peekMode";
import { useEffect, useState } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { getSupabase } from "@/lib/supabase/client";

/**
 * The invitation a family member receives. It carries no secret: joining
 * still requires signing in with the invited address, so forwarding it is safe.
 */
export function inviteMessage(familyName: string, email: string, appUrl: string) {
  const family = familyName.trim() ? ` של ${familyName.trim()}` : "";
  return [
    `היי! הוספתי אותך ל-Nestly${family} — רשימת קניות, משימות ותורים משותפים לכל הבית.`,
    `נכנסים כאן: ${appUrl}`,
    `חשוב להיכנס עם הכתובת ${email} (בכפתור Google, או עם מייל וסיסמה).`,
  ].join("\n");
}

export function whatsappShareUrl(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

/** How many people are in the family (invited ones included). null = unknown. */
export function useFamilySize(): number | null {
  const { membership } = useFamily();
  const familyId = membership?.familyId;
  const [size, setSize] = useState<number | null>(null);

  useEffect(() => {
    if (!familyId) return;
    // Preview build or peeking (no account): never ask the server.
    if (process.env.NEXT_PUBLIC_NESTLY_PREVIEW === "1" || isPeeking()) {
      const timer = window.setTimeout(() => setSize(Number(window.localStorage.getItem("nestly-preview-family-size") ?? 1)), 0);
      return () => window.clearTimeout(timer);
    }
    let active = true;
    async function load() {
      const { count, error } = await getSupabase()
        .from("family_members")
        .select("id", { count: "exact", head: true })
        .eq("family_id", familyId as string);
      if (active && !error) setSize(count ?? null);
    }
    void load();
    window.addEventListener("focus", load);
    return () => {
      active = false;
      window.removeEventListener("focus", load);
    };
  }, [familyId]);

  return size;
}

/** Open the central "add" sheet from anywhere, on a given form. */
export function openQuickAdd(kind: "shopping" | "expense" | "income" | "task" | "appointment" | "choose") {
  window.dispatchEvent(new CustomEvent("nestly:quick-add", { detail: kind }));
}
