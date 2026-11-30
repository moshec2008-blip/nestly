"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Public project URL and publishable key. These are safe to ship to the
// browser: every table is protected by Row Level Security, and the
// publishable key grants nothing beyond what those policies allow.
const DEFAULT_SUPABASE_URL = "https://zrbfjhhvxtbjqmcpcwyx.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_W9N-ei8C_WGGv-AQkmNPzw_K0XhUEX1";

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        DEFAULT_SUPABASE_PUBLISHABLE_KEY,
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

export async function signInWithGoogle() {
  const redirectTo =
    typeof window === "undefined" ? undefined : `${window.location.origin}/`;

  await getSupabase().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: { prompt: "select_account" },
    },
  });
}

export async function signOutEverywhere() {
  await getSupabase().auth.signOut();

  if (typeof window !== "undefined") {
    window.location.assign("/");
  }
}
