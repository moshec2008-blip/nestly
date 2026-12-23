"use client";

import { useSyncExternalStore } from "react";
import { THEME_KEY } from "@/lib/vaad/theme";

type Theme = "light" | "dark";

const device = () => window.matchMedia("(prefers-color-scheme: dark)");
const now = (): Theme => (document.documentElement.dataset.vaadTheme as Theme | undefined) ?? (device().matches ? "dark" : "light");
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  const media = device();
  listeners.add(listener);
  media.addEventListener("change", listener);
  return () => { listeners.delete(listener); media.removeEventListener("change", listener); };
}

/** Choosing what the device already has goes back to following the device. */
function choose(theme: Theme) {
  const follow = theme === (device().matches ? "dark" : "light");
  if (follow) delete document.documentElement.dataset.vaadTheme;
  else document.documentElement.dataset.vaadTheme = theme;
  try {
    if (follow) localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch {}
  listeners.forEach((listener) => listener());
}

export function ThemeButton() {
  const theme = useSyncExternalStore(subscribe, now, () => "light" as Theme);
  const other = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" className="v-theme" onClick={() => choose(other)}>
      <svg className="v-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {other === "dark" ? <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" /> : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></>}
      </svg>
      {other === "dark" ? "מצב כהה" : "מצב בהיר"}
    </button>
  );
}
