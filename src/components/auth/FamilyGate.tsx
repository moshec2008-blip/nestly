"use client";

import { enterPeek } from "@/lib/peekMode";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import {
  getSupabase,
  isGoogleSignInEnabled,
  signInWithGoogle,
  signOutEverywhere,
} from "@/lib/supabase/client";

function Frame({ children }: { children: ReactNode }) {
  return (
    <main
      id="main-content"
      dir="rtl"
      lang="he"
      className="nestly-gate relative grid min-h-[100dvh] place-items-center overflow-hidden px-5 py-10"
    >
      <div className="nestly-gate-glow" aria-hidden="true" />
      <section className="relative w-full max-w-[380px] text-center">
        <Image
          src="/nestly-mark.png"
          alt="Nestly"
          width={192}
          height={192}
          className="nestly-mark mx-auto mb-4 h-20 w-20"
          priority
        />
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

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function subscribeOnline(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}
const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

function GoogleButton() {
  const online = useOnline();
  // Hidden only when the server says it is off, never because of a weak network.
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void isGoogleSignInEnabled().then((value) => {
      if (active) setEnabled(value);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!enabled) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        disabled={busy || !online}
        aria-describedby="nestly-google-hint"
        onClick={() => {
          setBusy(true);
          void signInWithGoogle().then((started) => { if (!started) setBusy(false); }).catch(() => setBusy(false));
        }}
        className="nestly-google-white mt-6 flex min-h-[56px] w-full items-center justify-center gap-3 rounded-2xl text-[16px] font-bold"
      >
        <GoogleGlyph />
        {busy ? "פותחים את Google…" : "המשך עם Google"}
      </button>
      <p id="nestly-google-hint" className="mt-2 text-[13px] font-medium text-[#676d7b]">
        גם לכניסה וגם לפתיחת חשבון חדש, בלי סיסמה.
      </p>
      <div className="mt-5 flex items-center gap-3 text-[13px] font-semibold text-[#676d7b]">
        <span className="h-px flex-1 bg-black/10" />
        או עם מייל וסיסמה
        <span className="h-px flex-1 bg-black/10" />
      </div>
    </>
  );
}

function Onboarding() {
  const { finishOnboarding } = useFamily();
  // Starts empty: the family picks any name, or none (then the app shows Nestly).
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    await finishOnboarding(name);
  }

  return (
    <Frame>
      <p className="text-[13px] font-bold tracking-wide text-[#8a5c10]">ברוכים הבאים</p>
      <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight text-[#14161c]">
        איך לקרוא למשפחה שלכם?
      </h1>
      <p className="mx-auto mt-2 max-w-[300px] text-[15px] font-medium leading-6 text-[#5b6170]">
        כל שם שתרצו, או להשאיר ריק. אפשר לשנות אחר כך בתפריט, ב״בני המשפחה״.
      </p>
      <p className="mx-auto mt-2 max-w-[300px] text-[15px] font-medium leading-6 text-[#8a5c10]">
        בחלק מהתחומים האפליקציה מתאימה את עצמה לכל אחד, וכל אחד רואה את מה שקשור אליו.
      </p>
      <form onSubmit={submit} className="mt-7 space-y-3 text-right">
        <input
          id="nestly-family-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="nestly-gate-input"
          placeholder="למשל: הבית שלנו"
          aria-label="שם לבית"
          autoFocus
        />
        <button
          type="submit"
          disabled={busy}
          className="nestly-google-button min-h-[56px] w-full rounded-2xl text-[16px] font-bold"
        >
          {busy ? "רגע…" : "מתחילים"}
        </button>
      </form>
    </Frame>
  );
}

type Mode = "signin" | "signup" | "check-email" | "reset-sent";

function translateAuthError(message: string): string {
  const text = message.toLowerCase();

  if (text.includes("invalid login credentials")) {
    return "המייל או הסיסמה לא נכונים. אם זו הפעם הראשונה שלך, בחר למעלה ״חשבון חדש״.";
  }
  if (text.includes("email not confirmed")) {
    return "עוד לא אישרת את המייל. פתח את המייל שקיבלת ולחץ על הכפתור שבו, ואז נסה שוב.";
  }
  if (text.includes("not_invited") || text.includes("hook")) {
    return "ההרשמה לא הצליחה. נסו שוב בעוד רגע.";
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

type FieldError = { field: "email" | "password" | "form"; text: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function SignIn() {
  const online = useOnline();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FieldError | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const [notice] = useState<string | null>(() => {
    if (typeof window === "undefined") {
      return null;
    }
    const params = new URLSearchParams(window.location.search);
    return params.get("confirmed") === "1"
      ? "המייל אושר. עכשיו היכנס עם המייל והסיסמה שבחרת."
      : null;
  });

  /** Show the message next to the field it is about, and move the cursor there. */
  function fail(field: FieldError["field"], text: string) {
    setProblem({ field, text });
    if (field === "email") emailRef.current?.focus();
    if (field === "password") passwordRef.current?.focus();
  }

  function setError(text: string) {
    setProblem({ field: "form", text });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const cleanEmail = email.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(cleanEmail)) {
      fail("email", cleanEmail ? "כדאי לבדוק שכתובת המייל נכונה." : "כתבו כאן את כתובת המייל.");
      return;
    }

    if (password.length < 8) {
      fail("password", "הסיסמה צריכה להיות באורך 8 תווים לפחות.");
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
    setProblem(null);
    const cleanEmail = email.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(cleanEmail)) {
      fail(
        "email",
        cleanEmail
          ? "כדאי לבדוק את כתובת המייל וללחוץ שוב ״שכחתי סיסמה״."
          : "כתבו כאן את המייל שלכם ולחצו שוב ״שכחתי סיסמה״."
      );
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
        <p className="mx-auto mt-3 max-w-[300px] text-[13px] font-medium leading-6 text-[#676d7b]">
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
  const emailError = problem?.field === "email" ? problem.text : null;
  const passwordError = problem?.field === "password" ? problem.text : null;
  const formError = problem?.field === "form" ? problem.text : null;

  return (
    <Frame>
      <p className="text-[13px] font-bold tracking-wide text-[#8a5c10]">Nestly</p>
      <h1 className="mt-1.5 text-[30px] font-extrabold leading-tight tracking-tight text-[#14161c]">
        כל המשפחה. במקום אחד.
      </h1>
      <p className="mx-auto mt-2 max-w-[310px] text-[16px] font-medium leading-6 text-[#4b5160]">
        אחד מוסיף חלב לרשימה — השני כבר רואה אותו בדרך הביתה.
      </p>
      <p className="mt-1.5 text-[13px] font-semibold text-[#676d7b]">
        קניות · משימות ותורים · כספים
      </p>

      {notice && !problem && (
        <p className="mt-5 rounded-2xl bg-[#e3f3ea] px-4 py-3 text-[14px] font-semibold text-[#1f7a4d]" role="status">
          {notice}
        </p>
      )}

      {!online && (
        <p className="mt-5 rounded-2xl bg-[#fff4e0] px-4 py-3 text-[14px] font-semibold leading-6 text-[#6b4708]" role="status">
          אין חיבור לאינטרנט, ולכן אי אפשר להתחבר כרגע. בחו״ל כדאי לבדוק שנדידת הנתונים פועלת, או להתחבר ל־WiFi.
        </p>
      )}

      <GoogleButton />

      {/* A look with a fictional family, before any account. */}
      <button type="button" className="nestly-peek-button mt-3" onClick={() => enterPeek()}>
        להציץ בלי להתחבר
      </button>
      <p className="mt-1 text-[13px] font-medium text-[#676d7b]">אפשר לנסות עם נתוני דוגמה, בלי לפתוח חשבון</p>

      <div className="nestly-gate-switch mt-4" role="group" aria-label="כניסה או חשבון חדש">
        <button
          type="button"
          aria-pressed={!isSignup}
          onClick={() => {
            setMode("signin");
            setProblem(null);
          }}
        >
          יש לי חשבון
        </button>
        <button
          type="button"
          aria-pressed={isSignup}
          onClick={() => {
            setMode("signup");
            setProblem(null);
          }}
        >
          חשבון חדש
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3 text-right">
        <div>
          <label htmlFor="nestly-email" className="mb-1.5 block text-[13px] font-bold text-[#5b6170]">
            מייל
          </label>
          <input
            ref={emailRef}
            id="nestly-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            dir="ltr"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (emailError) setProblem(null);
            }}
            className="nestly-gate-input"
            placeholder="name@gmail.com"
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? "nestly-email-error" : undefined}
          />
          {emailError && (
            <p id="nestly-email-error" className="nestly-field-error" role="alert">
              {emailError}
            </p>
          )}
        </div>
        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <label htmlFor="nestly-password" className="text-[13px] font-bold text-[#5b6170]">
              {isSignup ? "סיסמה חדשה (8 תווים לפחות)" : "סיסמה"}
            </label>
            {!isSignup && (
              <button
                type="button"
                onClick={() => void handleForgot()}
                disabled={busy}
                className="nestly-gate-link text-[13px]"
              >
                שכחתי סיסמה
              </button>
            )}
          </div>
          <input
            ref={passwordRef}
            id="nestly-password"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            dir="ltr"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (passwordError) setProblem(null);
            }}
            className="nestly-gate-input"
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={passwordError ? "nestly-password-error" : undefined}
          />
          {passwordError && (
            <p id="nestly-password-error" className="nestly-field-error" role="alert">
              {passwordError}
            </p>
          )}
        </div>

        {formError && (
          <p className="nestly-field-error" role="alert">
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="nestly-google-button mt-2 flex min-h-[56px] w-full items-center justify-center rounded-2xl text-[16px] font-bold"
        >
          {busy ? "רגע…" : isSignup ? "פתיחת חשבון" : "כניסה"}
        </button>
      </form>

      <p className="mx-auto mt-6 max-w-[290px] text-[12.5px] font-medium leading-5 text-[#676d7b]">
        כל משפחה מקבלת מרחב פרטי משלה. רק מי שתזמינו יוכל לראות את המידע שלכם.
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
  const { phase, session, retry, recovering, membership } = useFamily();
  const pathname = usePathname();

  // /216, the building committee: an app of its own, without an account. It reads no family data.
  if (pathname === "/216") {
    return <>{children}</>;
  }

  if (recovering && session) {
    return <SetNewPassword />;
  }

  if (phase === "ready" && membership?.isNew) {
    return <Onboarding />;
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
