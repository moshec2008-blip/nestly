"use client";

import { useEffect, useState } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { claimVaad } from "@/lib/vaad/supabaseBackend";

const RETURN_KEY = "nestly-return-to";

/** Whether to show the committee's link in the menu: committee members, and whoever may open a building. */
export function useVaadLink() {
  const { session, phase } = useFamily();
  const userId = session?.user.id;
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!userId || phase !== "ready") return;
    let active = true;
    claimVaad().then(
      (access) => active && setVisible(access.buildings > 0 || access.canCreate),
      () => undefined // not set up, or offline: no link
    );
    return () => {
      active = false;
    };
  }, [userId, phase]);
  return visible && Boolean(userId);
}

/** Google sign-in always comes back to "/": remember that it started here. */
export function rememberVaadReturn() {
  try {
    if (window.location.pathname === "/vaad") window.sessionStorage.setItem(RETURN_KEY, "/vaad");
  } catch {
    // The person lands on the home screen instead.
  }
}

/** The remembered page, once. Only /vaad is ever accepted. */
export function takeVaadReturn(): string | null {
  try {
    const path = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    return path === "/vaad" ? path : null;
  } catch {
    return null;
  }
}
