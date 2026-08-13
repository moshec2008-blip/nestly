import Link from "next/link";

export default function OfflinePage() {
  return (
    <main dir="rtl" className="grid min-h-screen place-items-center bg-[#f7f2e8] px-5 text-[#111827]">
      <section className="w-full max-w-md rounded-[28px] border border-white/80 bg-white/90 p-6 text-center shadow-[0_20px_55px_rgba(33,43,63,0.12)]">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-[20px] bg-gradient-to-br from-sky-200 via-cyan-100 to-white text-2xl shadow-sm">
          ⌂
        </div>
        <h1 className="mt-4 text-2xl font-black">Nestly זמין גם בלי חיבור</h1>
        <p className="mt-2 text-sm font-semibold leading-6 text-slate-600">
          אפשר להמשיך לעבוד עם מסכים ומידע שכבר נשמרו במכשיר. התחברות, AI וסנכרון יחזרו כשהאינטרנט יחזור.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#111827] px-5 text-sm font-black text-white shadow-[0_10px_24px_rgba(17,24,39,0.16)]"
        >
          חזרה לבית
        </Link>
      </section>
    </main>
  );
}
