"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { signInWithGoogle, signOutEverywhere } from "@/lib/supabase/client";

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <main
      dir="rtl"
      lang="he"
      className="nestly-gate relative grid min-h-[100dvh] place-items-center overflow-hidden px-5 py-10"
    >
      <div className="nestly-gate-glow" aria-hidden="true" />
      <section className="relative w-full max-w-[380px] text-center">
        <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-[26px] bg-white shadow-[0_18px_40px_rgba(20,22,28,0.12)] ring-1 ring-black/5">
          <Image
            src="/nestly-logo.png"
            alt="Nestly"
            width={64}
            height={64}
            className="h-14 w-14 object-contain"
            priority
          />
        </div>
        {children}
      </section>
    </main>
  );
}

function Splash() {
  return (
    <Frame>
      <h1 className="text-[28px] font-extrabold tracking-tight text-[#14161c]">
        Nestly
      </h1>
      <p className="mt-2 text-[15px] font-medium text-[#5b6170]">
        מכינים את הבית שלכם…
      </p>
      <div className="mx-auto mt-8 h-1 w-32 overflow-hidden rounded-full bg-black/5">
        <div className="nestly-gate-progress h-full w-1/3 rounded-full bg-[#b8862f]" />
      </div>
    </Frame>
  );
}

function SignIn() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleSignIn() {
    setBusy(true);
    setFailed(false);
    try {
      await signInWithGoogle();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Frame>
      <p className="text-[13px] font-bold tracking-wide text-[#b8862f]">
        בית כהן שור
      </p>
      <h1 className="mt-2 text-[32px] font-extrabold leading-tight tracking-tight text-[#14161c]">
        כל המשפחה.
        <br />
        במקום אחד.
      </h1>
      <p className="mx-auto mt-3 max-w-[300px] text-[15px] font-medium leading-6 text-[#5b6170]">
        קניות, משימות, כספים ומסמכים — משותפים, מסונכרנים ומסודרים.
      </p>

      <button
        type="button"
        onClick={handleSignIn}
        disabled={busy}
        className="nestly-google-button mt-9 flex min-h-[56px] w-full items-center justify-center gap-3 rounded-2xl text-[16px] font-bold"
      >
        <GoogleGlyph />
        {busy ? "מעבירים לגוגל…" : "כניסה עם חשבון Google"}
      </button>

      {failed && (
        <p className="mt-3 text-sm font-semibold text-[#b42318]" role="alert">
          הכניסה לא הצליחה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.
        </p>
      )}

      <p className="mx-auto mt-6 max-w-[290px] text-[12.5px] font-medium leading-5 text-[#8b909c]">
        הכניסה פתוחה רק לבני המשפחה שהמנהל הוסיף. המידע שלכם פרטי ומוגן.
      </p>
    </Frame>
  );
}

function NoAccess({ email }: { email: string | undefined }) {
  return (
    <Frame>
      <h1 className="text-[26px] font-extrabold tracking-tight text-[#14161c]">
        החשבון הזה עוד לא הוזמן
      </h1>
      <p className="mx-auto mt-3 max-w-[310px] text-[15px] font-medium leading-6 text-[#5b6170]">
        נכנסת עם <span dir="ltr" className="font-bold text-[#14161c]">{email}</span>.
        כדי להיכנס, מנהל המשפחה צריך להוסיף את הכתובת הזו במסך ההרשאות.
      </p>
      <button
        type="button"
        onClick={() => void signOutEverywhere()}
        className="nestly-secondary-button mt-8 min-h-[52px] w-full rounded-2xl text-[15px] font-bold"
      >
        כניסה עם חשבון אחר
      </button>
    </Frame>
  );
}

function ConnectionError({ onRetry }: { onRetry: () => void }) {
  return (
    <Frame>
      <h1 className="text-[26px] font-extrabold tracking-tight text-[#14161c]">
        אין חיבור כרגע
      </h1>
      <p className="mx-auto mt-3 max-w-[300px] text-[15px] font-medium leading-6 text-[#5b6170]">
        לא הצלחנו להגיע לשרת. כדאי לבדוק את האינטרנט ולנסות שוב.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="nestly-google-button mt-8 min-h-[52px] w-full rounded-2xl text-[15px] font-bold"
      >
        נסו שוב
      </button>
    </Frame>
  );
}

export default function FamilyGate({ children }: { children: ReactNode }) {
  const { phase, session, retry } = useFamily();

  if (phase === "ready") {
    return <>{children}</>;
  }

  if (phase === "signed-out") {
    return <SignIn />;
  }

  if (phase === "no-access") {
    return <NoAccess email={session?.user.email} />;
  }

  if (phase === "error") {
    return <ConnectionError onRetry={retry} />;
  }

  return <Splash />;
}
