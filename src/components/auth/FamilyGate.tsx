"use client";

import Image from "next/image";
import { useState, type FormEvent, type ReactNode } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { getSupabase, signOutEverywhere } from "@/lib/supabase/client";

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

type Mode = "signin" | "signup" | "check-email" | "reset-sent";

function translateAuthError(message: string): string {
  const text = message.toLowerCase();

  if (text.includes("invalid login credentials")) {
    return "המייל או הסיסמה לא נכונים. אם זו הפעם הראשונה שלך, לחץ למטה על \"פעם ראשונה כאן?\".";
  }
  if (text.includes("email not confirmed")) {
    return "עוד לא אישרת את המייל. פתח את המייל שקיבלת ולחץ על הכפתור שבו, ואז נסה שוב.";
  }
  if (text.includes("not_invited") || text.includes("hook")) {
    return "הכתובת הזו לא נמצאת ברשימת המשפחה. מנהל המשפחה צריך להוסיף אותה קודם.";
  }
  if (text.includes("already registered") || text.includes("already been registered")) {
    return "כבר יש לך סיסמה. היכנס עם המייל והסיסמה שבחרת.";
  }
  if (text.includes("password") && (text.includes("6") || text.includes("8") || text.includes("short"))) {
    return "הסיסמה צריכה להיות באורך 8 תווים לפחות.";
  }
  if (text.includes("rate limit") || text.includes("too many")) {
    return "היו יותר מדי ניסיונות. כדאי לחכות קצת ולנסות שוב.";
  }
  if (text.includes("fetch") || text.includes("network")) {
    return "אין חיבור לאינטרנט כרגע. בדוק את החיבור ונסה שוב.";
  }
  return "משהו לא הצליח. נסה שוב בעוד רגע.";
}

function SignIn() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice] = useState<string | null>(() => {
    if (typeof window === "undefined") {
      return null;
    }
    const params = new URLSearchParams(window.location.search);
    return params.get("confirmed") === "1"
      ? "המייל אושר. עכשיו היכנס עם המייל והסיסמה שבחרת."
      : null;
  });

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const cleanEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("כדאי לבדוק שכתובת המייל נכונה.");
      return;
    }

    if (password.length < 8) {
      setError("הסיסמה צריכה להיות באורך 8 תווים לפחות.");
      return;
    }

    setBusy(true);
    const supabase = getSupabase();

    if (mode === "signup") {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: { emailRedirectTo: `${window.location.origin}/?confirmed=1` },
      });
      setBusy(false);

      if (signUpError) {
        setError(translateAuthError(signUpError.message));
        return;
      }

      // Supabase hides "already registered" by returning a user without identities.
      if (data.user && (data.user.identities?.length ?? 0) === 0) {
        setMode("signin");
        setError("כבר יש לך סיסמה. היכנס עם המייל והסיסמה שבחרת.");
        return;
      }

      if (!data.session) {
        setMode("check-email");
      }
      return;
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    setBusy(false);

    if (signInError) {
      setError(translateAuthError(signInError.message));
    }
  }

  async function handleForgot() {
    setError(null);
    const cleanEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("כתוב קודם את כתובת המייל שלך בשדה למעלה.");
      return;
    }

    setBusy(true);
    const { error: resetError } = await getSupabase().auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/?reset=1`,
    });
    setBusy(false);

    if (resetError) {
      setError(translateAuthError(resetError.message));
      return;
    }

    setMode("reset-sent");
  }

  if (mode === "check-email" || mode === "reset-sent") {
    return (
      <Frame>
        <h1 className="text-[26px] font-extrabold tracking-tight text-[#14161c]">
          כמעט סיימנו
        </h1>
        <p className="mx-auto mt-3 max-w-[310px] text-[15px] font-medium leading-7 text-[#5b6170]">
          שלחנו מייל אל
          <span dir="ltr" className="mx-1 font-bold text-[#14161c]">{email.trim()}</span>
          .
          <br />
          {mode === "check-email"
            ? "פתח אותו ולחץ על הכפתור שבו (הוא באנגלית — פשוט לוחצים עליו). אחר כך חזור לכאן והיכנס עם הסיסמה שבחרת."
            : "פתח אותו ולחץ על הכפתור שבו, ותוכל לבחור סיסמה חדשה."}
        </p>
        <p className="mx-auto mt-3 max-w-[300px] text-[13px] font-medium leading-6 text-[#8b909c]">
          לא מוצא את המייל? כדאי לבדוק גם בתיקיית הספאם.
        </p>
        <button
          type="button"
          onClick={() => {
            setMode("signin");
            setPassword("");
          }}
          className="nestly-google-button mt-8 min-h-[52px] w-full rounded-2xl text-[15px] font-bold"
        >
          חזרה לכניסה
        </button>
      </Frame>
    );
  }

  const isSignup = mode === "signup";

  return (
    <Frame>
      <p className="text-[13px] font-bold tracking-wide text-[#b8862f]">
        בית כהן שור
      </p>
      <h1 className="mt-2 text-[30px] font-extrabold leading-tight tracking-tight text-[#14161c]">
        {isSignup ? "בחירת סיסמה" : "כל המשפחה. במקום אחד."}
      </h1>
      <p className="mx-auto mt-2 max-w-[300px] text-[15px] font-medium leading-6 text-[#5b6170]">
        {isSignup
          ? "פעם ראשונה כאן? כתוב את המייל שלך ובחר סיסמה שתזכור."
          : "קניות, משימות, כספים ומסמכים — משותפים ומסונכרנים."}
      </p>

      {notice && !error && (
        <p className="mt-5 rounded-2xl bg-[#e3f3ea] px-4 py-3 text-[14px] font-semibold text-[#1f7a4d]" role="status">
          {notice}
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-7 space-y-3 text-right">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-bold text-[#5b6170]">מייל</span>
          <input
            id="nestly-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            dir="ltr"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="nestly-gate-input"
            placeholder="name@gmail.com"
            required
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-bold text-[#5b6170]">
            {isSignup ? "סיסמה חדשה (8 תווים לפחות)" : "סיסמה"}
          </span>
          <input
            id="nestly-password"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            dir="ltr"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="nestly-gate-input"
            required
          />
        </label>

        {error && (
          <p className="text-[14px] font-semibold leading-6 text-[#b42318]" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="nestly-google-button mt-2 flex min-h-[56px] w-full items-center justify-center rounded-2xl text-[16px] font-bold"
        >
          {busy ? "רגע…" : isSignup ? "יצירת סיסמה" : "כניסה"}
        </button>
      </form>

      <div className="mt-5 flex flex-col items-center gap-2 text-[14px] font-semibold">
        <button
          type="button"
          onClick={() => {
            setMode(isSignup ? "signin" : "signup");
            setError(null);
          }}
          className="text-[#7a5212] underline-offset-4 hover:underline"
        >
          {isSignup ? "כבר יש לי סיסמה — לכניסה" : "פעם ראשונה כאן? לבחירת סיסמה"}
        </button>
        {!isSignup && (
          <button
            type="button"
            onClick={() => void handleForgot()}
            className="text-[#8b909c] underline-offset-4 hover:underline"
          >
            שכחתי סיסמה
          </button>
        )}
      </div>

      <p className="mx-auto mt-6 max-w-[290px] text-[12.5px] font-medium leading-5 text-[#8b909c]">
        הכניסה פתוחה רק לבני המשפחה שהמנהל הוסיף. המידע שלכם פרטי ומוגן.
      </p>
    </Frame>
  );
}

function SetNewPassword() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError("הסיסמה צריכה להיות באורך 8 תווים לפחות.");
      return;
    }
    setBusy(true);
    const { error: updateError } = await getSupabase().auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(translateAuthError(updateError.message));
      return;
    }
    window.location.assign("/");
  }

  return (
    <Frame>
      <h1 className="text-[26px] font-extrabold tracking-tight text-[#14161c]">סיסמה חדשה</h1>
      <form onSubmit={handleSubmit} className="mt-6 space-y-3 text-right">
        <input
          id="nestly-new-password"
          type="password"
          autoComplete="new-password"
          dir="ltr"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="nestly-gate-input"
          placeholder="8 תווים לפחות"
        />
        {error && (
          <p className="text-[14px] font-semibold text-[#b42318]" role="alert">{error}</p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="nestly-google-button min-h-[56px] w-full rounded-2xl text-[16px] font-bold"
        >
          {busy ? "רגע…" : "שמירת הסיסמה"}
        </button>
      </form>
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
  const { phase, session, retry, recovering } = useFamily();

  if (recovering && session) {
    return <SetNewPassword />;
  }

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
