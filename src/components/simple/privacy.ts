import type { E2EEState } from "@/lib/e2ee/familyKeys";

/** Opens the privacy sheet (SimpleShell listens) from any screen, e.g. the home line. */
export const OPEN_PRIVACY_EVENT = "nestly:open-privacy";

export function openPrivacy() {
  window.dispatchEvent(new Event(OPEN_PRIVACY_EVENT));
}

function encryptedDone(e2ee: E2EEState) {
  return "row" in e2ee && e2ee.row.phase === "done";
}

/** The calm one-liner on the home screen. Never promises encryption that is not really on. */
export function privacyLine(e2ee: E2EEState, demo: boolean): string {
  if (demo) return "מי רואה את המידע שלכם?";
  return encryptedDone(e2ee)
    ? "רק בני המשפחה רואים את המידע · הכספים מוצפנים"
    : "רק בני המשפחה שהזמנתם רואים את המידע";
}

export type PrivacyAnswer = { question: string; answer: string };

/** Three short, true answers to the three fears: where it lives, who sees it, what if the phone is lost. */
export function privacyAnswers(e2ee: E2EEState): PrivacyAnswer[] {
  const done = encryptedDone(e2ee);
  return [
    {
      question: "איפה המידע נשמר?",
      answer:
        "בטלפון שלכם, ועוד עותק בשרת של Nestly. כך כל בני המשפחה רואים את אותו מידע, ושום דבר לא הולך לאיבוד.",
    },
    {
      question: "מי רואה אותו?",
      answer: done
        ? "רק מי שהזמנתם למשפחה. הכספים והקבלות גם מוצפנים, כך שאפילו מי שמנהל את השרת לא יכול לקרוא אותם."
        : "באפליקציה רואים אותו רק מי שהזמנתם למשפחה. מי שמנהל את השרת יכול לקרוא אותו, כי הוא עוד לא מוצפן. הפרטים המלאים למטה.",
    },
    {
      question: "ומה אם הטלפון הולך לאיבוד?",
      answer: done
        ? "נכנסים עם אותו חשבון Google בטלפון אחר, והמידע חוזר. את הכספים המוצפנים פותחים ממכשיר מאושר נוסף או עם קוד השחזור."
        : "נכנסים עם אותו חשבון Google בטלפון אחר, והמידע חוזר.",
    },
  ];
}
