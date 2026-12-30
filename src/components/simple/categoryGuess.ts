import type { FinanceTransaction } from "@/data/finance";
import { businessKey } from "@/components/simple/monthSummary";

/**
 * The category for a typed expense ("פלאפל", "דלק", "חברת החשמל"):
 * first what the family chose before for the same business, then common words.
 * Null when nothing fits — the form then asks instead of guessing.
 * Eating out (פיצה, מסעדה) goes to "אוכל בחוץ", not to "סופר".
 */
const WORDS: Array<[string, RegExp]> = [
  ["צדקה", /צדקה|מעשר|תרומ|קופת העיר|קופת רבי מאיר/],
  ["בריאות", /רופא|רוקח|תרופ|מרקחת|סופר.?פארם|קופת חולים|כללית|מכבי|מאוחדת|לאומית|שיניים|משקפיים|בדיק/],
  ["אוכל בחוץ", /פלאפל|פיצ|שווארמ|מסעד|קפה|המבורגר|סושי|מזנון|טייק.?אוו?יי?|אוכל בחוץ|וולט|wolt|תן ביס/i],
  ["סופר", /סופר|שופרסל|רמי לוי|יוחננוף|ויקטורי|אושר עד|יש חסד|מכולת|ירקות|פירות|חלב|לחם|מאפי|קצב|שוק/],
  ["רכב", /דלק|פז|סונול|דור אלון|ten|yellow|חני|טסט|מוסך|צמיגים|ביטוח רכב|רב.?קו|רכבת|אוטובוס|מונית|נסיעה|כביש 6/i],
  ["חשבונות", /חשמל|מים|ארנונה|גז|טלפון|סלולר|פלאפון|סלקום|פרטנר|הוט|בזק|אינטרנט|ביטוח|מנוי/],
  ["דירה", /שכירות|שכר דירה|ועד בית|משכנתא|תיקון|אינסטלטור|חשמלאי|רהיט|כלי בית/],
  ["ילדים", /(?:^|\s)גן(?:\s|$)|גן ילדים|מעון|צהרון|חיידר|תלמוד תורה|ישיבה|בית ספר|שכר לימוד|ספרים|מחברות|צעצוע|חיתול|בייביסיטר|קייטנה/],
  ["ביגוד", /בגד|נעל|חולצ|חליפ|כובע|גרבי|מעיל|ביגוד/],
  ["מתנות", /מתנה|מתנות|חתונה|בר מצווה|ברית|שמחה/],
  ["הלוואות", /הלוואה|החזר הלוואה|גמ"ח|גמח/],
];

/**
 * What the family chose before for the same business (most recent), or null.
 * An expense of a trip is always filed under "טיולים", so it says nothing about ordinary days.
 */
export function familyCategory(title: string, history: FinanceTransaction[]): string | null {
  const key = businessKey(title);
  if (!key) return null;
  const past = history
    .filter((item) => item.type === "expense" && !item.tripId && businessKey(item.title) === key)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return past?.category ?? null;
}

/** Was there ever an expense with this name, on a trip or not? */
export function paidBefore(title: string, history: FinanceTransaction[]): boolean {
  const key = businessKey(title);
  return Boolean(key) && history.some((item) => item.type === "expense" && businessKey(item.title) === key);
}

/** A category from common words, or null. */
export function keywordCategory(title: string): string | null {
  return WORDS.find(([, pattern]) => pattern.test(title))?.[0] ?? null;
}

export function guessExpenseCategory(title: string, history: FinanceTransaction[]): string | null {
  if (!businessKey(title)) return null;
  return familyCategory(title, history) ?? keywordCategory(title);
}

/**
 * A category for an imported statement line, on top of what the AI read:
 * the family's own earlier choice for that business wins; giving ("צדקה")
 * is recognised by its words (the reader does not know this category);
 * other words only fill in when the AI said "אחר".
 */
export function refineImportedCategory(title: string, aiCategory: string, history: FinanceTransaction[]): string {
  const family = familyCategory(title, history);
  if (family) return family;
  const words = keywordCategory(title);
  if (words === "צדקה") return words;
  return aiCategory === "אחר" && words ? words : aiCategory;
}

/**
 * One line, the way people say it: "דלק 120", "120 פלאפל", "שופרסל 350.5".
 * Returns the amount and the words without it, or null when there is no number.
 */
export function splitAmountLine(line: string): { amount: string; title: string } | null {
  const match = line.match(/(?:^|\s)₪?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:₪|ש"ח|שח|שקל(?:ים)?)?(?=\s|$)/);
  if (!match) return null;
  const amount = match[1].replace(",", ".");
  const title = (line.slice(0, match.index) + " " + line.slice((match.index ?? 0) + match[0].length)).replace(/\s+/g, " ").trim();
  return { amount, title };
}

const PAYMENT = /לשלם|תשלום|לחדש|חשבון|ארנונה|ועד בית|שכר לימוד|ביטוח|קנס|אגרה|טסט|מנוי/;

/**
 * A task that is really a payment ("לשלם ארנונה", "חשבון חשמל", "לחדש ביטוח"):
 * returns the name to record it under, or null for an ordinary task.
 */
export function paymentFromTask(title: string): string | null {
  if (!PAYMENT.test(title)) return null;
  const name = title
    .replace(/^(?:ל?שלם|תשלום|לחדש|חידוש)\s+(?:את\s+|על\s+)?/, "")
    .replace(/\s+/g, " ")
    .trim();
  return name || title.trim();
}

/** Income words: "החזר" / "זיכוי" is a refund; otherwise no guess. */
export function guessIncomeCategory(title: string): string | null {
  return /החזר|זיכוי/.test(title) ? "החזר" : null;
}
