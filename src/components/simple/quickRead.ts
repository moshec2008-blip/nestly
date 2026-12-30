import type { FinanceTransaction } from "@/data/finance";
import { familyCategory, keywordCategory, splitAmountLine } from "@/components/simple/categoryGuess";
import { startsLikeProduct } from "@/components/simple/departments";
import { addDays, parseIsoDate, toIsoDate } from "@/components/simple/format";

/**
 * What one written line most likely is ("חלב", "דלק 120", "רופא שיניים מחר 17:00").
 * Words and dates only, no AI and nothing leaves the device. Unsure → `kind` is null and
 * `maybe` holds the choices to ask about: it never settles a doubt by itself.
 */
export type LineKind = "shopping" | "expense" | "income" | "task" | "appointment";

export type QuickLine = {
  kind: LineKind | null;
  maybe: LineKind[];
  question: string;
  /** The words without the amount, for money. */
  moneyTitle: string;
  amount: number;
  /** The words without the day and the hour, for a task or an appointment. */
  title: string;
  /** ISO day, or "". */
  day: string;
  time: string;
  products: Array<{ title: string; quantity: number }>;
  /** Another currency, or installments: the full form has to be filled. */
  special: boolean;
};

const END = "(?=\\s|$|[,.])";
const DAY_NAMES: Array<[RegExp, number]> = [
  ["ראשון|א['׳]", 0],
  ["שני|ב['׳]", 1],
  ["שלישי|ג['׳]", 2],
  ["רביעי|ד['׳]", 3],
  ["חמישי|ה['׳]", 4],
  ["שישי|ו['׳]", 5],
].map(([names, day]) => [new RegExp(`(^|\\s)(?:ב?יום)\\s+(?:${names})${END}`), day as number]);
const RELATIVE: Array<[RegExp, number]> = [
  [new RegExp(`(^|\\s)ל?מחרתיים${END}`), 2],
  [new RegExp(`(^|\\s)ל?מחר${END}`), 1],
  [new RegExp(`(^|\\s)ל?היום${END}`), 0],
  [new RegExp(`(^|\\s)מ?אתמול${END}`), -1],
];

const APPOINTMENT = /(^|\s)ה?(תור|פגישה|פגישת|אסיפה|אסיפת|רופא|רופאת|רופאה|שיננית|אורתודונט|פיזיותרפיה|חיסון|מספרה|וועדה|ועדה)(?=\s|$)/;
const INCOME = /(^|\s)(משכורת|קצבה|קצבת|מענק|מלגה|מלגת|זיכוי|החזר|קיבלנו|קיבלתי)(?=\s|$)/;
const FOREIGN = /[$€£]|דולר|אירו|יורו|פאונד|לירות?/;
const SPLIT_PAYMENTS = /תשלומים/;
const BUY = /^(?:צריך\s+)?ל(?:קנות|רכוש)\s+(?:את\s+)?/;

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

function takeDay(line: string, today: string): { day: string; rest: string } {
  for (const [pattern, days] of RELATIVE) {
    if (pattern.test(line)) return { day: addDays(today, days), rest: tidy(line.replace(pattern, " ")) };
  }
  for (const [pattern, weekday] of DAY_NAMES) {
    if (pattern.test(line)) {
      const ahead = (weekday - (parseIsoDate(today) as Date).getDay() + 7) % 7 || 7;
      return { day: addDays(today, ahead), rest: tidy(line.replace(pattern, " ")) };
    }
  }
  // "24.5" alone may be a price: a dot is a date only after "ב", or with a year.
  const match =
    line.match(/(?:^|\s)(?:ב-?|ל-?)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s|$)/) ??
    line.match(/(?:^|\s)(?:ב-?|ל-?)(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?=\s|$)/) ??
    line.match(/(?:^|\s)(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?=\s|$)/);
  if (match) {
    const [, d, m, y] = match;
    const thisYear = Number(today.slice(0, 4));
    const make = (year: number) => new Date(year, Number(m) - 1, Number(d));
    let date = make(y ? (y.length === 2 ? 2000 + Number(y) : Number(y)) : thisYear);
    if (!y && toIsoDate(date) < today) date = make(thisYear + 1);
    if (date.getDate() === Number(d) && date.getMonth() === Number(m) - 1) {
      return { day: toIsoDate(date), rest: tidy(line.replace(match[0], " ")) };
    }
  }
  return { day: "", rest: line };
}

function takeTime(line: string): { time: string; rest: string } {
  const exact = line.match(/(?:^|\s)(?:בשעה\s+|ב-?|ב־)?(\d{1,2}):(\d{2})(?=\s|$|[,.])/);
  const round = exact ? null : line.match(/(?:^|\s)בשעה\s+(\d{1,2})(?=\s|$|[,.])/);
  const match = exact ?? round;
  if (!match) return { time: "", rest: line };
  // "בשעה 5" is the afternoon; the hour is shown before saving.
  const hour = Number(match[1]) + (round && Number(match[1]) >= 1 && Number(match[1]) <= 6 ? 12 : 0);
  const minutes = exact ? exact[2] : "00";
  if (hour > 23 || Number(minutes) > 59) return { time: "", rest: line };
  return { time: `${String(hour).padStart(2, "0")}:${minutes}`, rest: tidy(line.replace(match[0], " ")) };
}

/** "חלב 3" and "3 חלב" are three; "קולה 1.5" and "חלב 3%" stay as written. */
function readProduct(part: string): { title: string; quantity: number } {
  const match = part.match(/^(\d{1,2})\s+(\D.*)$/) ?? part.match(/^(.*\D)\s+(\d{1,2})$/);
  if (!match) return { title: part, quantity: 1 };
  const first = /^\d+$/.test(match[1]);
  const quantity = Number(first ? match[1] : match[2]);
  return quantity > 0 ? { title: (first ? match[2] : match[1]).trim(), quantity } : { title: part, quantity: 1 };
}

export function readQuickLine(
  text: string,
  { today, known, history }: { today: string; known: string[]; history: FinanceTransaction[] }
): QuickLine {
  // 7,500 is one number, not two products.
  const line = tidy(text.replace(/(\d),(?=\d{3}(?:\D|$))/g, "$1"));
  const timed = takeTime(line);
  const { day, rest: title } = takeDay(timed.rest, today);
  const time = timed.time;
  const products = line
    .replace(BUY, "")
    .split(/[,\n،]+/)
    .map(tidy)
    .filter(Boolean)
    .map(readProduct);

  const money = splitAmountLine(title.replace(/([$€£])\s*(\d)/g, "$2").replace(/(\d)\s*(?:[$€£]|דולר|אירו|יורו|פאונד)/g, "$1 "));
  const amount = Number(money?.amount ?? 0);
  const moneyTitle = tidy((money?.title ?? title).replace(/(^|\s)(?:דולר|אירו|יורו)(?=\s|$)/g, " "));
  const result = (kind: LineKind | null, maybe: LineKind[] = [], question = ""): QuickLine => ({
    kind, maybe, question, moneyTitle, amount, title, day, time, products,
    special: amount > 0 && (FOREIGN.test(line) || SPLIT_PAYMENTS.test(line)),
  });
  if (!line) return result(null);

  const isKnown = (name: string) => known.some((item) => item.trim() === name);
  const isProduct = (name: string) => isKnown(name) || startsLikeProduct(name);
  const product = products.some((item) => isProduct(item.title));
  const later = day > today;

  if (BUY.test(line)) return result("shopping");
  if (INCOME.test(title) && !later) return result("income");
  if (products.length > 1 && !day && !time) {
    return product ? result("shopping") : result(null, ["shopping", "task"], "לקנות, או לעשות?");
  }
  // "להחליף נורה", "לשלם 200 ליוסי": something to do. Products such as "לחם" also open with ל.
  if (/^ל[א-ת]{3,}(?=\s|$)/.test(title) && !product) return result("task");
  if (APPOINTMENT.test(title) && !(amount > 0 && !time && !later)) return result("appointment");
  if (time) return result("appointment");

  const category = familyCategory(moneyTitle, history) ?? keywordCategory(moneyTitle);
  if (amount > 0) {
    if (later) return result(null, ["expense", "task"], "כבר שילמתם, או לעשות?");
    if (product && !familyCategory(moneyTitle, history)) {
      return result(null, ["shopping", "expense"], "לקנות, או כבר שילמתם?");
    }
    return category ? result("expense") : result(null, ["expense", "income"], "זו הוצאה או הכנסה?");
  }
  if (product) return result("shopping");
  if (later) return result("task");
  if (category) return result(null, ["expense", "task"], "כבר שילמתם, או לעשות?");
  return result(null, ["shopping", "task"], "לקנות, או לעשות?");
}
