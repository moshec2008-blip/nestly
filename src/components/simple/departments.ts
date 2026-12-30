// Supermarket departments, in the order a typical Israeli store is walked.
export const DEPARTMENTS = [
  "ירקות ופירות",
  "לחם ומאפים",
  "מוצרי חלב וביצים",
  "בשר עוף ודגים",
  "יבשים",
  "קפואים",
  "שתייה",
  "חטיפים ומתוקים",
  "ניקיון",
  "טיפוח ותינוקות",
  "אחר",
] as const;

export type Department = (typeof DEPARTMENTS)[number];

const RULES: Array<[Department, string[]]> = [
  ["קפואים", ["קפוא", "גלידה", "שניצל תירס", "בורקס קפוא", "פיצה קפואה", "אפונה קפואה", "ירקות קפואים"]],
  [
    "ירקות ופירות",
    [
      "עגבני", "מלפפו", "בצל", "שום", "תפוח", "תפוז", "בננ", "גזר", "פלפל", "חסה", "כרוב", "קישוא",
      "חציל", "לימון", "אבוקדו", "ענב", "אגס", "אפרסק", "שזיף", "אבטיח", "מלון", "תות", "פטרוזיליה",
      "כוסברה", "שמיר", "נענע", "ירק", "פטריות", "בטטה", "דלעת", "סלק", "צנון", "קלמנטינ", "מנגו",
      "פירות", "ירקות",
    ],
  ],
  ["לחם ומאפים", ["לחם", "פית", "לחמני", "חלה", "חלות", "באגט", "מאפה", "עוגה", "עוגות", "קרואסון", "טורטיי", "בייגל"]],
  [
    "מוצרי חלב וביצים",
    ["חלב", "גבינ", "יוגורט", "לבן", "שמנת", "חמאה", "קוטג", "ביצ", "מעדן", "לאבנה", "בולגרית", "צפתית", "מוצרלה", "פודינג", "אשל"],
  ],
  ["בשר עוף ודגים", ["בשר", "עוף", "חזה", "שניצל", "כרעיים", "פרגית", "הודו", "דג", "סלמון", "טונה טרי", "נקניק", "קבב", "המבורגר", "כבד", "אמנון"]],
  ["שתייה", ["מים", "סודה", "קולה", "מיץ", "בירה", "יין", "שתייה", "משקה", "פריגת", "תה", "קפה"]],
  ["חטיפים ומתוקים", ["במבה", "ביסלי", "חטיף", "שוקולד", "עוגיות", "וופל", "סוכריות", "צ'יפס", "קרקר", "פופקורן", "גומי"]],
  [
    "ניקיון",
    ["נייר טואלט", "מגבות נייר", "סבון כלים", "אקונומיקה", "נוזל", "מרכך כביסה", "אבקת כביסה", "שקיות", "ספוג", "מטליות", "ניקוי", "מנקה", "כביסה", "נייר כסף", "ניילון"],
  ],
  ["טיפוח ותינוקות", ["שמפו", "מרכך שיער", "סבון", "משחת שיניים", "מברשת", "דאודורנט", "חיתול", "מגבונים", "קרם", "תחבושות", "טמפונ", "גילוח"]],
  [
    "יבשים",
    [
      "אורז", "פסטה", "קמח", "סוכר", "מלח", "שמן", "טחינה", "קטשופ", "מיונז", "חומוס", "שימורי", "שימור",
      "טונה", "תירס", "קוסקוס", "פתיתים", "עדשים", "שעועית", "דגני", "קורנפלקס", "ריבה", "דבש", "תבלין",
      "פפריקה", "פלפל שחור", "אבקת", "שקדי מרק", "רסק", "רוטב", "חומץ", "קקאו", "שיבולת", "גרנולה", "מרק",
    ],
  ],
];

/** Best guess from the product name; "אחר" when nothing matches. */
export function guessDepartment(title: string): Department {
  const text = title.trim();
  // A Hebrew product name opens with what it is: "מיץ ענבים" is a drink and "רסק עגבניות" is a can, not vegetables.
  // Frozen is the exception: it is written at the end.
  if (!text.includes("קפוא")) {
    let best: { department: Department; length: number } | null = null;
    for (const [department, words] of RULES) {
      for (const word of words) {
        if (text.startsWith(word) && word.length > (best?.length ?? 0)) best = { department, length: word.length };
      }
    }
    if (best) return best.department;
  }
  for (const [department, words] of RULES) {
    if (words.some((word) => text.includes(word))) {
      return department;
    }
  }
  return "אחר";
}

/** The words open with something sold in a supermarket. A two-letter word ("תה", "דג") must stand alone. */
export function startsLikeProduct(title: string): boolean {
  const text = title.trim();
  return RULES.some(([, words]) =>
    words.some((word) => (word.length > 2 ? text.startsWith(word) : text === word || text.startsWith(`${word} `)))
  );
}

export function normalizeDepartment(value: string | undefined, title: string): Department {
  return (DEPARTMENTS as readonly string[]).includes(value ?? "")
    ? (value as Department)
    : guessDepartment(title);
}

export function departmentOrder(value: string | undefined): number {
  const index = (DEPARTMENTS as readonly string[]).indexOf(value ?? "");
  return index === -1 ? DEPARTMENTS.length : index;
}

/** Group any list by department, in store order. */
export function groupByDepartment<T>(items: T[], getDepartment: (item: T) => string): Array<[string, T[]]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const department = getDepartment(item);
    const list = groups.get(department) ?? [];
    list.push(item);
    groups.set(department, list);
  }
  return Array.from(groups.entries()).sort((a, b) => departmentOrder(a[0]) - departmentOrder(b[0]));
}

/** Departments where people buy by weight as often as by count. */
export const WEIGHABLE_DEPARTMENTS = new Set<string>(["ירקות ופירות", "בשר עוף ודגים"]);
