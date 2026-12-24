"use client";

import { PEEK_SCOPE, isPeeking } from "@/lib/peekMode";
import { brand } from "@/lib/branding";
import { SessionContext } from "next-auth/react";
import type { Session as SupabaseSession } from "@supabase/supabase-js";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import FamilyGate from "@/components/auth/FamilyGate";
import { startFamilySync, stopFamilySync } from "@/lib/familySync/syncEngine";
import { getSupabase, storedSession } from "@/lib/supabase/client";
import { setActiveStorageUserScope } from "@/utils/storage";

type AuthSessionProviderProps = {
  children: ReactNode;
};

export type FamilyMembership = {
  familyId: string;
  familyName: string;
  role: "owner" | "member";
  isNew?: boolean;
};

export type FamilyPhase =
  | "loading"
  | "signed-out"
  | "no-access"
  | "ready"
  | "error";

type FamilyContextValue = {
  phase: FamilyPhase;
  session: SupabaseSession | null;
  membership: FamilyMembership | null;
  recovering: boolean;
  retry: () => void;
  finishOnboarding: (familyName: string) => Promise<void>;
};

const FamilyContext = createContext<FamilyContextValue>({
  phase: "loading",
  session: null,
  membership: null,
  recovering: false,
  retry: () => undefined,
  finishOnboarding: async () => undefined,
});

export function useFamily() {
  return useContext(FamilyContext);
}

const cachedMembershipKey = "nestly-cached-membership";

function readCachedMembership(userId: string): FamilyMembership | null {
  try {
    const raw = window.localStorage.getItem(cachedMembershipKey);
    const parsed = raw ? (JSON.parse(raw) as FamilyMembership & { userId: string }) : null;
    return parsed && parsed.userId === userId ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedMembership(userId: string, membership: FamilyMembership | null) {
  try {
    if (membership) {
      window.localStorage.setItem(
        cachedMembershipKey,
        JSON.stringify({ ...membership, userId })
      );
    } else {
      window.localStorage.removeItem(cachedMembershipKey);
    }
  } catch {
    // ignore
  }
}

/**
 * Supabase-backed session. It also feeds next-auth's SessionContext so the
 * existing screens that call `useSession()` keep working unchanged.
 */
export default function AuthSessionProvider({
  children,
}: AuthSessionProviderProps) {
  const [session, setSession] = useState<SupabaseSession | null>(null);
  const [phase, setPhase] = useState<FamilyPhase>("loading");
  const [membership, setMembership] = useState<FamilyMembership | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [recovering, setRecovering] = useState(false);
  /** Signed in on this device, but the sign-in could not be renewed yet (no network). */
  const offlineRef = useRef(false);

  useEffect(() => {
    // Local screenshot preview only (never set in production builds).
    if (process.env.NEXT_PUBLIC_NESTLY_PREVIEW === "1") {
      const timeoutId = window.setTimeout(() => {
        setActiveStorageUserScope("preview");
        setMembership({ familyId: "preview", familyName: "", role: "owner" });
        setPhase("ready");
      }, 0);
      return () => window.clearTimeout(timeoutId);
    }

    // "להציץ בלי להתחבר": a fictional family in this tab only. No session, no sync, no server —
    // even if this browser is signed in, the real family is not read or changed here.
    if (isPeeking()) {
      const timeoutId = window.setTimeout(() => {
        setMembership({ familyId: PEEK_SCOPE, familyName: brand.demoWorkspaceName, role: "owner" });
        setPhase("ready");
      }, 0);
      return () => window.clearTimeout(timeoutId);
    }

    const supabase = getSupabase();
    let active = true;

    // No valid session: either nobody is signed in, or there is no network to renew the sign-in.
    const withoutSession = () => {
      const kept = storedSession();
      if (kept) {
        offlineRef.current = true;
        setSession((current) => current ?? kept);
        return;
      }
      setSession(null);
      setPhase("signed-out");
    };

    // Renewing can take half a minute on a dead network: open from the device meanwhile.
    const timer = window.setTimeout(
      () => {
        const kept = storedSession();
        if (kept && (kept.expires_at ?? 0) * 1000 < Date.now()) withoutSession();
      },
      navigator.onLine ? 4_000 : 0
    );

    supabase.auth.getSession().then(({ data }) => {
      if (!active) {
        return;
      }
      window.clearTimeout(timer);
      if (data.session) setSession(data.session);
      else withoutSession();
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (event === "PASSWORD_RECOVERY") {
          setRecovering(true);
        }
        if (!nextSession && event !== "SIGNED_OUT") {
          window.clearTimeout(timer);
          withoutSession();
          return;
        }
        if (nextSession && offlineRef.current) {
          // Back online: check the family membership again.
          offlineRef.current = false;
          setAttempt((value) => value + 1);
        }
        setSession(nextSession);
        if (!nextSession) {
          offlineRef.current = false;
          stopFamilySync();
          setMembership(null);
          setPhase("signed-out");
        }
      }
    );

    return () => {
      active = false;
      window.clearTimeout(timer);
      listener.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) {
      return;
    }

    let cancelled = false;

    async function connect(currentUserId: string) {
      setPhase((current) => (current === "ready" ? current : "loading"));
      const cached = readCachedMembership(currentUserId);
      const offline = offlineRef.current;
      const { data, error } = offline
        ? { data: null, error: "offline" }
        : await getSupabase()
            .rpc("nestly_claim_membership")
            .abortSignal(AbortSignal.timeout(cached ? 6_000 : 25_000));

      if (cancelled) {
        return;
      }

      let nextMembership: FamilyMembership | null = null;

      if (error) {
        // Offline or server hiccup: keep working from the last known family.
        nextMembership = cached;
        if (!nextMembership) {
          setPhase("error");
          return;
        }
      } else {
        const rows = (data ?? []) as Array<{
          family_id: string;
          family_name: string;
          role: "owner" | "member";
          is_new?: boolean;
        }>;
        const first = rows[0];
        nextMembership = first
          ? {
              familyId: first.family_id,
              familyName: first.family_name,
              role: first.role,
              isNew: Boolean(first.is_new),
            }
          : null;
        writeCachedMembership(currentUserId, nextMembership);
      }

      if (!nextMembership) {
        stopFamilySync();
        setMembership(null);
        setPhase("no-access");
        return;
      }

      setMembership(nextMembership);
      await startFamilySync(nextMembership.familyId, { offline });

      if (!cancelled) {
        setPhase("ready");
      }
    }

    void connect(userId);

    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  const nextAuthValue = useMemo(() => {
    if (!session) {
      return {
        data: null,
        status: phase === "loading" ? ("loading" as const) : ("unauthenticated" as const),
        update: async (): Promise<null> => null,
      };
    }

    const metadata = session.user.user_metadata ?? {};

    return {
      data: {
        user: {
          id: session.user.id,
          name: (metadata.full_name as string) || (metadata.name as string) || null,
          email: session.user.email ?? null,
          image: (metadata.avatar_url as string) || (metadata.picture as string) || null,
        },
        expires: new Date((session.expires_at ?? 0) * 1000).toISOString(),
      },
      status: "authenticated" as const,
      update: async (): Promise<null> => null,
    };
  }, [phase, session]);

  const familyValue = useMemo<FamilyContextValue>(
    () => ({
      phase,
      session,
      membership,
      recovering,
      retry: () => setAttempt((value) => value + 1),
      finishOnboarding: async (familyName: string) => {
        const name = familyName.trim();
        // Any name, or none at all (the title then shows the app name).
        if (membership) {
          await getSupabase().from("families").update({ name }).eq("id", membership.familyId);
        }
        setMembership((current) => (current ? { ...current, familyName: name, isNew: false } : current));
      },
    }),
    [membership, phase, recovering, session]
  );

  return (
    <FamilyContext.Provider value={familyValue}>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <SessionContext.Provider value={nextAuthValue as any}>
        <FamilyGate>{children}</FamilyGate>
      </SessionContext.Provider>
    </FamilyContext.Provider>
  );
}
