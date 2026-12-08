"use client";

import { IN_APP_BROWSER_EVENT, isInAppBrowser } from "@/lib/inAppBrowser";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Public project URL and publishable key. These are safe to ship to the
// browser: every table is protected by Row Level Security, and the
// publishable key grants nothing beyond what those policies allow.
const DEFAULT_SUPABASE_URL = "https://zrbfjhhvxtbjqmcpcwyx.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_W9N-ei8C_WGGv-AQkmNPzw_K0XhUEX1";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL;
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || DEFAULT_SUPABASE_PUBLISHABLE_KEY;

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createClient(
      SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: "pkce",
        },
      }
    );
  }

  return client;
}

/** Returns false (and asks to open a real browser) when Google sign-in cannot work here. */
export async function signInWithGoogle(): Promise<boolean> {
  if (typeof window !== "undefined" && isInAppBrowser(navigator.userAgent)) {
    window.dispatchEvent(new Event(IN_APP_BROWSER_EVENT));
    return false;
  }
  const redirectTo =
    typeof window === "undefined" ? undefined : `${window.location.origin}/`;

  await getSupabase().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: { prompt: "select_account" },
    },
  });
  return true;
}

export async function signOutEverywhere() {
  await getSupabase().auth.signOut();

  if (typeof window !== "undefined") {
    window.location.assign("/");
  }
}

/** Whether "Sign in with Google" is switched on for this project. */
export async function isGoogleSignInEnabled(): Promise<boolean> {
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
    });
    if (!response.ok) return false;
    const settings = (await response.json()) as { external?: { google?: boolean } };
    return Boolean(settings.external?.google);
  } catch {
    return false;
  }
}
