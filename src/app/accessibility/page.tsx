import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "הצהרת נגישות · Nestly",
  description: "מה נבדק בנגישות של Nestly, מה עדיין לא, ואיך לפנות אלינו.",
};

// Written to be true: it says what was checked and what was not. It does not claim to meet the standard.
const UPDATED = "דצמבר 2026";

export default function AccessibilityStatementPage() {
  return (
    <main id="main-content" dir="rtl" className="min-h-screen bg-[#f7f2e8] px-5 py-8 text-[#111827]">
      <article className="mx-auto w-full max-w-2xl rounded-[28px] border border-white/80 bg-white/90 p-6 shadow-[0_20px_55px_rgba(33,43,63,0.12)]">
        <h1 className="text-2xl font-black">הצהרת נגישות</h1>
        <p className="mt-1 text-xs font-semibold text-slate-500">עודכן: {UPDATED}</p>

        <p className="mt-4 text-sm font-semibold leading-7 text-slate-700">
          Nestly היא אפליקציה משפחתית בעברית. אנחנו רוצים שכל בני המשפחה יוכלו להשתמש בה, ועובדים על כך בהדרגה.
          ההצהרה הזו אומרת בפשטות מה כבר נבדק, מה עדיין לא, ואיך אפשר לפנות אלינו.
        </p>

        <h2 className="mt-6 text-lg font-black">מה נבדק ומה קיים</h2>
        <ul className="mt-2 list-disc space-y-1 pr-5 text-sm font-semibold leading-7 text-slate-700">
          <li>בדיקות אוטומטיות של ניגודיות צבעים וקריאות במסכים ובחלונות הראשיים, במצב בהיר ובמצב כהה.</li>
          <li>הפעלה במקלדת: מעבר בין אלמנטים, קישורי קפיצה שמעבירים את המיקוד לכותרת היעד, וסגירת חלונות עם Escape.</li>
          <li>תוויות לשדות ולכפתורים, כדי שתוכנת קריאת מסך תוכל להקריא אותם.</li>
          <li>כתיבה מימין לשמאל, בעברית, בכל המסכים.</li>
          <li>התאמות תצוגה בהגדרות, תחת &quot;תצוגה ונגישות&quot;.</li>
        </ul>

        <h2 className="mt-6 text-lg font-black">מה עדיין לא נבדק</h2>
        <ul className="mt-2 list-disc space-y-1 pr-5 text-sm font-semibold leading-7 text-slate-700">
          <li>
            לא עברנו עדיין ביקורת נגישות מלאה לפי התקן הישראלי (ת&quot;י 5568, רמה AA). לכן איננו מצהירים שהאפליקציה עומדת בו.
          </li>
          <li>לא בדקנו את האפליקציה עם קורא מסך במכשיר אמיתי (TalkBack או VoiceOver).</li>
          <li>ייתכן שבחלק מהמסכים הישנים יש ליקויים שעוד לא איתרנו.</li>
        </ul>

        <h2 className="mt-6 text-lg font-black">נתקלתם בקושי?</h2>
        <p className="mt-2 text-sm font-semibold leading-7 text-slate-700">
          אם משהו לא נגיש לכם, כתבו לנו מה היה, באיזה מסך ובאיזה מכשיר, ונתקן. אפשר לפנות לאדם ששלח לכם את הקישור
          לאפליקציה, והוא יעביר אלינו.
        </p>

        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#111827] px-5 text-sm font-black text-white"
        >
          חזרה לבית
        </Link>
      </article>
    </main>
  );
}
