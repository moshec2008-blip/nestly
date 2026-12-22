// Everything the committee copies, sends or hangs in the lobby.
import {
  fundKnown, balance, buildingFee, collectedIn, coverage, debtors, fund, isCurrent, monthIndex, owes, paymentsOf, projectStatus, total,
  type Account, type Books, type Debtor, type Parts,
} from "@/lib/vaad/model";

export const money = (value: number) => {
  const rounded = Math.round(value * 100) / 100;
  const text = Math.abs(rounded).toLocaleString("he-IL", { maximumFractionDigits: 2 });
  return `${rounded < 0 ? "\u200e-" : ""}${text} ₪`;
};
export const day = (iso?: string) => (iso ? iso.split("-").reverse().join(".") : "");
export const monthName = (month: string) =>
  new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric" }).format(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1));
export const monthShort = (month: string) =>
  new Intl.DateTimeFormat("he-IL", { month: "short" }).format(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1));

/** "10 בינואר" */
export const dueDate = (books: Books, month: string) =>
  new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "long" }).format(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, books.building.dueDay));

export const stay = (account: Account) =>
  [account.movedIn ? `מ־${day(account.movedIn)}` : "", account.movedOut ? `עד ${day(account.movedOut)}` : ""].filter(Boolean).join(" ");

/** The parts of a debt or a payment, a line each. Neighbouring months of the same sum are one line; `late` keeps a month that is not due yet apart. */
export function partLines({ old, months }: Parts, start: string, late = "9999-12"): Array<{ label: string; detail?: string; amount: number; pending: boolean }> {
  const groups: Array<{ first: string; last: string; count: number; each: number; part: Parts["months"][number]["part"] }> = [];
  for (const { month, amount, part } of months) {
    const last = groups.at(-1);
    if (last && !part && !last.part && last.each === amount && monthIndex(month) === monthIndex(last.last) + 1 && (month > late) === (last.last > late)) {
      last.last = month;
      last.count += 1;
    } else groups.push({ first: month, last: month, count: 1, each: amount, part });
  }
  return [
    ...(old ? [{ label: `חוב מלפני ${monthName(start)}`, amount: old, pending: false }] : []),
    ...groups.map(({ first, last, count, each, part }) => ({
      label: first === last ? `${part === "rest" ? "יתרת " : part ? "חלק מ" : ""}${monthName(first)}` : `${first.slice(0, 4) === last.slice(0, 4) ? monthName(first).replace(/ \d+$/, "") : monthName(first)}–${monthName(last)}`,
      ...(count > 1 ? { detail: `${count} חודשים, ${money(each)} כל חודש` } : {}),
      amount: Math.round(each * count * 100) / 100,
      pending: first > late,
    })),
  ];
}

export function debtSpan({ months, old }: Pick<Debtor, "months" | "old">) {
  if (!months.length) return "חוב קודם";
  const span = months.length === 1 ? monthName(months[0]) : `${months.length} חודשים, מ${monthName(months[0])}`;
  return old ? `חוב קודם ועוד ${span}` : span;
}

export function reminder(books: Books, account: Account, month: string) {
  const { building } = books;
  return [
    `שלום ${account.name || "שכן יקר"},`,
    `תזכורת לגבי ועד הבית, ${building.name} דירה ${account.num}.`,
    `יתרה לתשלום: ${money(balance(books, account, month))}.`,
    ...(building.payInfo ? [building.payInfo] : []),
    "אם כבר שילמת, אפשר להתעלם מההודעה. תודה רבה!",
  ].join("\n");
}

/** Israeli numbers to the international form WhatsApp needs; "" when it is not a usable number. */
export function whatsappNumber(phone?: string) {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `972${digits.slice(1)}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : "";
}

/** For a tel: link: digits, and a leading plus when there was one. */
export const dialNumber = (phone: string) => phone.trim().replace(/(?!^\+)\D/g, "");
/** WhatsApp is offered on mobiles; a foreign number may be one. */
export const WHOSE: Record<string, string> = { husband: "הבעל", wife: "האישה", home: "הבית" };

export const isMobile = (phone: string) => /^(9725|(?!972)\d)/.test(whatsappNumber(phone));
/** The demo's numbers, 050-000-00XX, belong to nobody. */
export const isMadeUp = (phone: string) => /^05000000\d\d$/.test(phone.replace(/\D/g, ""));

export function statement(books: Books, account: Account, month: string) {
  const cover = coverage(books, account, month);
  const left = balance(books, account, month);
  const payments = paymentsOf(books, account.id).reverse();
  return [
    "פירוט חשבון ועד בית",
    `${books.building.name}, דירה ${account.num}`,
    `${account.name}${stay(account) ? ` (${stay(account)})` : ""}`,
    "",
    "חיובים:",
    ...(account.opening ? [`- יתרה קודמת: ${money(account.opening)}`] : []),
    ...cover.months.map((item) => `- ${monthName(item.month)}: ${money(item.fee)}${account.part?.[item.month] !== undefined ? " (חלק יחסי)" : ""}`),
    "",
    "תשלומים:",
    ...(payments.length ? payments.map((payment) => `- ${day(payment.date)}: ${money(payment.amount)}${payment.old ? " (על חשבון חוב קודם)" : ""}`) : ["- לא נרשמו"]),
    "",
    owes(left) ? `יתרה לתשלום: ${money(left)}` : owes(-left) ? `יתרת זכות: ${money(-left)}` : "החשבון מאוזן",
  ].join("\n");
}

/** For all residents: sums only, no names. */
export function report(books: Books, month: string, late = month) {
  const projects = new Set(books.projects.map((project) => project.id));
  const spent = books.expenses.filter((expense) => expense.date.startsWith(month) && !(expense.project && projects.has(expense.project)));
  const byCategory = new Map<string, number>();
  for (const expense of spent) byCategory.set(expense.category, (byCategory.get(expense.category) ?? 0) + expense.amount);
  const open = debtors(books, late);
  return [
    `דוח ועד בית, ${books.building.name}`,
    monthName(month),
    "",
    `נגבה החודש: ${money(collectedIn(books, month))}`,
    `הוצאות החודש: ${money(total(spent, (expense) => expense.amount))}`,
    ...[...byCategory].map(([category, amount]) => `- ${category}: ${money(amount)}`),
    "",
    ...(fundKnown(books) ? [`יתרה בקופה: ${money(fund(books).left)}`] : []),
    `סך חובות פתוחים: ${money(total(open, (item) => item.amount))}, מ־${open.length} דיירים`,
    ...books.projects.flatMap((project) => {
      const status = projectStatus(books, project);
      return ["", `${project.name}: נאספו ${money(status.collected)} מתוך ${money(status.goal)}, הוצאו ${money(status.spent)}`];
    }),
  ].join("\n");
}

export type NoticeOptions = { title: string; names: boolean; message: string };
export const DEFAULT_NOTICE = "שכנים יקרים,\nנא להסדיר את התשלומים בהקדם האפשרי.\nבתודה מראש, ועד הבית.";

/** The lobby page. Former residents are never on it. */
export function noticeContent(books: Books, month: string, options: NoticeOptions, late = month) {
  const open = debtors(books, late).filter((item) => isCurrent(item.account));
  return {
    title: options.title,
    month: monthName(month),
    count: open.length,
    sum: total(open, (item) => item.amount),
    rows: options.names ? open.map((item) => ({ num: item.account.num, name: item.account.name, span: debtSpan(item), amount: item.amount })) : [],
    lines: [
      `ועד חודשי לדירה: ${money(buildingFee(books.building, month))}`,
      ...(books.building.payInfo ? [`איך משלמים: ${books.building.payInfo}`] : []),
      ...options.message.split("\n"),
    ],
  };
}

export function noticeText(books: Books, month: string, options: NoticeOptions, late = month) {
  const page = noticeContent(books, month, options, late);
  const from = page.count === 1 ? "מדירה אחת" : `מ־${page.count} דירות`;
  return [
    page.title,
    page.month,
    "",
    ...(!page.count
      ? ["כל הדיירים שילמו. תודה רבה!"]
      : options.names
        ? page.rows.map((row) => `דירה ${row.num}, ${row.name}: ${money(row.amount)} (${row.span})`)
        : [`תשלומי ועד שטרם הוסדרו: ${money(page.sum)}, ${from}`]),
    "",
    ...page.lines,
  ].join("\n");
}
