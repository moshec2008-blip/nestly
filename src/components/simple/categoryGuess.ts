import type { FinanceTransaction } from "@/data/finance";
import { businessKey } from "@/components/simple/monthSummary";

/**
 * The category for a typed expense ("פלאפל", "דלק", "חברת החשמל"):
 * first what the family chose before for the same business, then common words.
 * Null when nothing fits — the form then asks instead of guessing.
 */
const WORDS: Array<[string, RegExp]> = [
  ["בריאות", /רופא|רוקח|תרופ|מרקחת|סופר.?פארם|קופת חולים|כללית|מכבי|מאוחדת|לאומית|שיניים|משקפיים|בדיק/],
  ["סופר", /סופר|שופרסל|רמי לוי|יוחננוף|ויקטורי|אושר עד|יש חסד|מכולת|ירקות|פירות|חלב|לחם|מאפי|קצב|שוק|פלאפל|פיצה|שווארמה|מסעד|קפה|אוכל/],
  ["רכב", /דלק|פז|סונול|דור אלון|ten|yellow|חני|טסט|מוסך|צמיגים|ביטוח רכב|רב.?קו|רכבת|אוטובוס|מונית|נסיעה|כביש 6/i],
  ["חשבונות", /חשמל|מים|ארנונה|גז|טלפון|סלולר|פלאפון|סלקום|פרטנר|הוט|בזק|אינטרנט|ביטוח|מנוי/],
  ["דירה", /שכירות|שכר דירה|ועד בית|משכנתא|תיקון|אינסטלטור|חשמלאי|רהיט|כלי בית/],
  ["ילדים", /גן|מעון|צהרון|חיידר|תלמוד תורה|ישיבה|בית ספר|שכר לימוד|ספרים|מחברות|צעצוע|חיתול|בייביסיטר|קייטנה/],
  ["ביגוד", /בגד|נעל|חולצ|חליפ|כובע|גרבי|מעיל|ביגוד/],
  ["מתנות", /מתנה|מתנות|חתונה|בר מצווה|ברית|שמחה/],
  ["הלוואות", /הלוואה|החזר הלוואה|גמ"ח|גמח/],
];

export function guessExpenseCategory(title: string, history: FinanceTransaction[]): string | null {
  const key = businessKey(title);
  if (!key) return null;

  const past = history
    .filter((item) => item.type === "expense" && businessKey(item.title) === key)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (past) return past.category;

  return WORDS.find(([, pattern]) => pattern.test(title))?.[0] ?? null;
}
