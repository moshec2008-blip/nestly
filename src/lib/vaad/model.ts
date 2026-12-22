// The building committee's books: pure calculations, no React and no storage.
// Months are "YYYY-MM", days "YYYY-MM-DD", amounts whole or fractional shekels.

export type Rate = { from: string; amount: number };

export type Building = {
  id: string;
  name: string;
  /** Apartments per floor, for the drawing. */
  perFloor: number;
  /** First month that is charged. */
  start: string;
  /** Monthly dues with their history: a price change never rewrites past months. */
  fees: Rate[];
  opening: number;
  payInfo: string;
  /** The month is open until this day; only then is it a debt. */
  dueDay: number;
  /** What neighbours see besides the updates and their own account. */
  share: Share;
};

export type Share = {
  /** The master switch: closed, neighbours see no data at all, only their messages. */
  open: boolean;
  /** How the building stands: nothing, totals only, or which apartments paid (never names or amounts). */
  overview: "none" | "totals" | "apartments" | "names";
  cash: boolean;
  projects: boolean;
  faults: boolean;
};
export const SHARE_ALL: Share = { open: true, overview: "totals", cash: true, projects: true, faults: true };

export type Tenure = "" | "owner" | "renter";

/**
 * One resident's account in one apartment. When residents change, the old account
 * is closed (`end`) and a new one opens with the same `unit`, so each side keeps
 * its own debts and payments.
 */
export type Account = {
  id: string;
  unit: string;
  num: string;
  /** The number of another apartment that was made one with this: drawn, but not charged or counted. */
  joined?: string;
  name: string;
  /** The first number, also used for reminders. More of them in `phones`; read all with `numbersOf`. */
  phone?: string;
  phoneOf?: Whose;
  phones?: PhoneNumber[];
  tenure?: Tenure;
  landlord?: string;
  landlordPhone?: string;
  /** Debt from before the first charged month (negative = credit). */
  opening?: number;
  start: string;
  /** Last charged month of a former resident. */
  end?: string;
  movedIn?: string;
  movedOut?: string;
  /** Month charges that differ from the dues: the shared month of a changeover. */
  part?: Record<string, number>;
  fees?: Array<{ from: string; amount: number | null }>;
  /** The committee opened the neighbours' area to this resident. */
  access?: boolean;
  /** This resident is on the committee too. */
  committee?: boolean;
  /** Agreed that the neighbours see their name and the first number. */
  listed?: boolean;
};

export type Payment = { id: string; account: string; amount: number; date: string; how: string; by?: string; /** Paid on the debt from before the records, not on a month. */ old?: boolean };
export type Expense = { id: string; amount: number; date: string; category: string; note: string; project?: string; by?: string };
export type Project = { id: string; name: string; amount: number; date: string; payer: "landlord" | "resident" };
export type ProjectPayment = { id: string; project: string; unit: string; amount: number; date: string; how: string; by?: string };
export type Fault = { id: string; title: string; date: string; urgent: boolean; handler: string; status: "open" | "working" | "done"; reporter?: string; photo?: string; seen?: boolean };
/** A remark on a fault, by a neighbour ("דירה 4") or the committee. */
export type FaultNote = { id: string; fault: string; by: string; text: string; date: string; seen?: boolean };
/** "I paid", from a resident: counts only once the committee approves it. */
export type Claim = { id: string; account: string; amount: number; date: string; how: string };
/** Between one resident and the committee. Kept by account, so a newcomer never sees the former resident's. */
export type Message = { id: string; account: string; from: "committee" | "resident"; text: string; at: string; seen?: boolean };
export type Update = { id: string; title: string; text: string; date: string };

export type Books = {
  building: Building;
  accounts: Account[];
  payments: Payment[];
  expenses: Expense[];
  projects: Project[];
  projectPayments: ProjectPayment[];
  faults: Fault[];
  faultNotes: FaultNote[];
  updates: Update[];
  messages: Message[];
  claims: Claim[];
};

export const EXEMPT = "פטור";
export const COMMITTEE = "הוועד";
const HALF = 0.5;

export const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
export const monthOf = (index: number) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
export const round2 = (value: number) => Math.round(value * 100) / 100;
export const total = <T,>(items: T[], pick: (item: T) => number) => items.reduce((sum, item) => sum + pick(item), 0);

function rateAt<T extends { from: string }>(rates: T[] | undefined, month: string): T | undefined {
  let found: T | undefined;
  for (const rate of rates ?? []) if (rate.from <= month) found = rate;
  return found;
}

export function buildingFee(building: Building, month: string): number {
  return (rateAt(building.fees, month) ?? building.fees[0])?.amount ?? 0;
}

/** The last month that counts as a debt on this day: the current one joins after its due day. */
export function lateMonth(building: Building, today: string): string {
  const month = today.slice(0, 7);
  return Number(today.slice(8, 10)) > building.dueDay ? month : monthOf(monthIndex(month) - 1);
}

export function feeFor(account: Account, building: Building, month: string): number {
  return account.part?.[month] ?? rateAt(account.fees, month)?.amount ?? buildingFee(building, month);
}

/** New dues from this month on. */
export function withRate<T extends { from: string }>(rates: T[] | undefined, next: T): T[] {
  return [...(rates ?? []).filter((rate) => rate.from < next.from), next];
}

export const isCurrent = (account: Account) => !account.end;
export const paymentsOf = (books: Books, account: string) =>
  books.payments.filter((payment) => payment.account === account).sort((a, b) => b.date.localeCompare(a.date));

export function sortAccounts(accounts: Account[]): Account[] {
  return [...accounts].sort(
    (a, b) => a.num.localeCompare(b.num, "he", { numeric: true }) || (a.movedIn ?? "").localeCompare(b.movedIn ?? "")
  );
}

export type Coverage = { openingDebt: number; months: Array<{ month: string; fee: number; paid: number }> };

/**
 * Payments cover the oldest month first, whatever date they were made on. The debt from before the records
 * stands apart: a payment marked `old` goes to it, and so does whatever is left once the months are covered.
 */
export function coverage(books: Books, account: Account, through: string): Coverage {
  const payments = paymentsOf(books, account.id);
  const before = Math.max(0, account.opening ?? 0);
  const onOld = Math.min(before, total(payments.filter((payment) => payment.old), (payment) => payment.amount));
  let pool = total(payments, (payment) => payment.amount) - onOld - Math.min(0, account.opening ?? 0);
  const months: Coverage["months"] = [];
  const last = Math.min(monthIndex(through), account.end ? monthIndex(account.end) : Infinity);
  for (let index = monthIndex(account.start); index <= last; index += 1) {
    const month = monthOf(index);
    const fee = feeFor(account, books.building, month);
    const paid = round2(Math.min(fee, Math.max(0, pool)));
    pool -= paid;
    months.push({ month, fee, paid });
  }
  return { openingDebt: round2(Math.max(0, before - onOld - Math.max(0, pool))), months };
}

/** Positive = owes, negative = credit. */
export function balance(books: Books, account: Account, month: string): number {
  const charged = total(coverage(books, account, month).months, (item) => item.fee);
  return round2((account.opening ?? 0) + charged - total(paymentsOf(books, account.id), (payment) => payment.amount));
}

export const owes = (value: number) => value > HALF;

/** The debt from before the first month, and months. `part`: the rest of a month that was partly paid, or only some of it. */
export type Parts = { old: number; months: Array<{ month: string; amount: number; part?: "rest" | "some" }> };
/** What is still open. */
export function openParts(books: Books, account: Account, month: string): Parts {
  const { openingDebt, months } = coverage(books, account, month);
  const left = months.map((item) => ({ month: item.month, amount: round2(item.fee - item.paid), part: item.paid > 0 ? "rest" as const : undefined }));
  return { old: openingDebt > HALF ? openingDebt : 0, months: left.filter((item) => item.amount > HALF) };
}

/** What a payment would go to, if it were recorded now. */
export function paymentParts(books: Books, account: Account, month: string, draft: Pick<Payment, "amount" | "date" | "how" | "old">): Parts {
  const before = coverage(books, account, month);
  const after = coverage({ ...books, payments: [...books.payments, { ...draft, id: "draft", account: account.id }] }, account, month);
  const months = after.months.map((item, i) => ({ month: item.month, amount: round2(item.paid - before.months[i].paid), part: item.paid < item.fee - HALF ? "some" as const : before.months[i].paid > 0 ? "rest" as const : undefined }));
  return { old: round2(before.openingDebt - after.openingDebt), months: months.filter((item) => item.amount > 0) };
}

export function unpaidMonths(books: Books, account: Account, month: string): string[] {
  return coverage(books, account, month).months.filter((item) => item.paid < item.fee - HALF).map((item) => item.month);
}

/** What is missing for the months up to and including this one, without the older debt. */
export function dueThrough(books: Books, account: Account, month: string): number {
  return round2(total(coverage(books, account, month).months, (item) => item.fee - item.paid));
}

/** How the whole building stands this month. `late` is the last month whose due day has passed. */
export function overview(books: Books, month: string, late: string) {
  const current = books.accounts.filter(isCurrent);
  const due = total(current, (account) => feeFor(account, books.building, month));
  const missing = total(current, (account) => coverage(books, account, month).months.filter((item) => item.month === month).reduce((sum, item) => sum + item.fee - item.paid, 0));
  return {
    apartments: current.length,
    clear: current.filter((account) => !owes(balance(books, account, late))).length,
    due: round2(due),
    covered: round2(due - missing),
    debt: round2(total(debtors(books, late), (item) => item.amount)),
  };
}

/** What a neighbour may know about the others, by what the committee opened. Names and amounts only with "names". */
export type Summary = {
  overview: (ReturnType<typeof overview> & { house: Array<{ num: string; state: "debt" | "open" | "paid"; joined?: string; name?: string; /** Owed, or credit when negative. */ amount?: number }> | null }) | null;
  cash: { left: number; collected: number; spent: number } | null;
  projects: Array<{ id: string; name: string; collected: number; goal: number }> | null;
};

/** By link the database works this out itself (vaad_summary), with the same rules. */
export function neighbourSummary(books: Books, month: string, late: string): Summary {
  const { share } = books.building;
  if (!share.open) return { overview: null, cash: null, projects: null };
  const projects = new Set(books.projects.map((project) => project.id));
  const spent = books.expenses.filter((item) => item.date.startsWith(month) && !(item.project && projects.has(item.project)));
  return {
    overview: share.overview === "none" ? null : {
      ...overview(books, month, late),
      house: share.overview !== "apartments" && share.overview !== "names" ? null : books.accounts.filter(isCurrent).map((account) => ({
        num: account.num,
        ...(account.joined ? { joined: account.joined } : {}),
        state: owes(balance(books, account, late)) ? "debt" as const : owes(balance(books, account, month)) ? "open" as const : "paid" as const,
        ...(share.overview === "names" ? { name: account.name, amount: balance(books, account, month) } : {}),
      })),
    },
    cash: share.cash && fundKnown(books) ? { left: fund(books).left, collected: collectedIn(books, month), spent: round2(total(spent, (item) => item.amount)) } : null,
    projects: share.projects ? books.projects.map((project) => {
      const { collected, goal } = projectStatus(books, project);
      return { id: project.id, name: project.name, collected, goal };
    }) : null,
  };
}

export const unread = (books: Books, side: Message["from"]) => books.messages.filter((item) => item.from === side && !item.seen && books.accounts.some((account) => account.id === item.account));

/** Faults with something from a neighbour that the committee has not opened yet. */
export const freshFaults = (books: Books) =>
  books.faults.filter((fault) => (fault.reporter && !fault.seen) || books.faultNotes.some((note) => note.fault === fault.id && !note.seen && note.by !== COMMITTEE));

export type Debtor = { account: Account; amount: number; months: string[]; /** Something is left of the debt from before the records. */ old: boolean };

export function debtors(books: Books, month: string): Debtor[] {
  return sortAccounts(books.accounts)
    .map((account) => ({ account, amount: balance(books, account, month), months: unpaidMonths(books, account, month), old: owes(coverage(books, account, month).openingDebt) }))
    .filter((item) => owes(item.amount));
}

/** The running fund. Special collections are kept apart. */
export function fund(books: Books) {
  const projects = new Set(books.projects.map((project) => project.id));
  const collected = total(books.payments, (payment) => payment.amount);
  const spent = total(
    books.expenses.filter((expense) => !expense.project || !projects.has(expense.project)),
    (expense) => expense.amount
  );
  return { collected: round2(collected), spent: round2(spent), left: round2(books.building.opening + collected - spent) };
}

/** Without expenses or an opening sum, "what is in the fund" would only be what was collected. */
export const fundKnown = (books: Books) => books.building.opening !== 0 || books.expenses.length > 0;

export const collectedIn = (books: Books, month: string) =>
  round2(total(books.payments.filter((payment) => payment.date.startsWith(month)), (payment) => payment.amount));

export function projectStatus(books: Books, project: Project) {
  const units = new Map<string, Account[]>();
  for (const account of sortAccounts(books.accounts)) units.set(account.unit, [...(units.get(account.unit) ?? []), account]);
  const rows = [...units].map(([unit, accounts]) => {
    // Whoever held the apartment on the day the collection opened owes it, also after a later sale.
    const holder = accounts.filter((account) => (account.movedIn ?? "") <= project.date).at(-1) ?? accounts[0];
    const paid = books.projectPayments.filter((payment) => payment.project === project.id && payment.unit === unit);
    const exempt = paid.some((payment) => payment.how === EXEMPT);
    const sum = round2(total(paid, (payment) => payment.amount));
    const byLandlord = project.payer === "landlord" && holder.tenure === "renter" && holder.landlord;
    return {
      unit,
      num: holder.num,
      name: byLandlord ? holder.landlord! : holder.name,
      payments: paid,
      paid: sum,
      exempt,
      missing: exempt ? 0 : round2(Math.max(0, project.amount - sum)),
    };
  });
  const goal = total(rows.filter((row) => !row.exempt), () => project.amount);
  const collected = round2(total(rows, (row) => row.paid));
  const spent = round2(total(books.expenses.filter((expense) => expense.project === project.id), (expense) => expense.amount));
  return { rows, goal, collected, spent, left: round2(collected - spent) };
}

/* ---- Residents change (sale or rental) ---- */

export type Changeover = {
  /** The day the new resident enters. */
  date: string;
  newcomer: Pick<Account, "name" | "phone" | "tenure" | "landlord" | "landlordPhone">;
  /** Who is charged for the month of the change. */
  sharedMonth: "days" | "leaver" | "newcomer";
  /** Payments recorded from that day on belong to the newcomer. */
  movePayments: boolean;
};

export type ChangeoverResult = { error: "too-early" | "future" } | { closed: Account; opened: Account; moved: Payment[] };

const dayBefore = (iso: string) => {
  const date = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export function changeResidents(books: Books, account: Account, change: Changeover, today: string): ChangeoverResult {
  if (change.date > today) return { error: "future" };
  if (change.date <= (account.movedIn ?? `${account.start}-01`)) return { error: "too-early" };
  const month = change.date.slice(0, 7);
  const day = Number(change.date.slice(8, 10));
  // From the 1st there is nothing to share.
  const mode = change.sharedMonth === "days" && day === 1 ? "newcomer" : change.sharedMonth;
  const opened: Account = {
    ...change.newcomer,
    id: `${account.unit}~${change.date}`,
    unit: account.unit,
    num: account.num,
    ...(account.joined ? { joined: account.joined } : {}),
    start: mode === "leaver" ? monthOf(monthIndex(month) + 1) : month,
    movedIn: change.date,
    ...(account.fees ? { fees: account.fees } : {}),
    // Access is personal: the newcomer gets it only when the committee opens it.
    access: false,
  };
  const closed: Account = {
    ...account,
    access: false,
    committee: undefined,
    end: mode === "newcomer" ? monthOf(monthIndex(month) - 1) : month,
    movedOut: dayBefore(change.date),
  };
  if (mode === "days") {
    const fee = feeFor(account, books.building, month);
    const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
    const leaver = Math.round((fee * (day - 1)) / daysInMonth);
    closed.part = { ...account.part, [month]: leaver };
    opened.part = { [month]: round2(fee - leaver) };
  }
  const moved = change.movePayments
    ? paymentsOf(books, account.id).filter((payment) => payment.date >= change.date && !payment.old).map((payment) => ({ ...payment, account: opened.id }))
    : [];
  return { closed, opened, moved };
}

/** Takes back the latest change: the former resident's account reopens and gets every payment. */
export function undoChange(books: Books, account: Account): { reopened: Account; moved: Payment[] } | null {
  const former = sortAccounts(books.accounts).filter((item) => item.unit === account.unit && item.end).at(-1);
  if (!former || account.end) return null;
  const { end, movedOut: _movedOut, part, ...rest } = former;
  void _movedOut;
  const kept = { ...part };
  if (end && account.part?.[end] !== undefined && part?.[end] !== undefined) {
    // A month this resident had already shared with an earlier one goes back to that share.
    if (former.movedIn?.startsWith(end)) kept[end] = round2(part[end] + account.part[end]);
    else delete kept[end];
  }
  const reopened: Account = { ...rest, ...(Object.keys(kept).length ? { part: kept } : {}) };
  return { reopened, moved: paymentsOf(books, account.id).map((payment) => ({ ...payment, account: former.id })) };
}

/** One window for each number: a joined apartment has two, and `main` says which is the other. */
export const windows = <T extends { num: string; joined?: string }>(items: T[]): Array<T & { main?: string }> =>
  items.flatMap((item) => (item.joined ? [item, { ...item, num: item.joined, main: item.num }] : [item]));

/**
 * Apartments by floor, top floor first. A number that is missing (no apartment 10) keeps its place empty,
 * so the drawing matches the building. Other numbering is simply laid out in order.
 */
export function floors<T extends { num: string }>(accounts: T[], perFloor: number): Array<Array<T | null>> {
  const numbers = accounts.map((account) => Number(account.num));
  const last = Math.max(0, ...numbers);
  const real = numbers.every((num) => Number.isInteger(num) && num > 0) && new Set(numbers).size === numbers.length && last <= accounts.length + perFloor;
  const places: Array<T | null> = real ? Array.from({ length: last }, (_, i) => accounts[numbers.indexOf(i + 1)] ?? null) : accounts;
  const rows: Array<Array<T | null>> = [];
  for (let i = 0; i < places.length; i += perFloor) rows.unshift(places.slice(i, i + perFloor));
  return rows;
}

/** By part of a name, or by an exact apartment number. */
export function findResidents(accounts: Account[], query: string): Account[] {
  const text = query.trim().replace(/^דירה\s+/, "");
  if (!text) return accounts;
  return accounts.filter((account) => (/^\d+$/.test(text) ? account.num === text : account.name.includes(text) || account.num === text));
}

/* ---- Phone numbers: up to four in an apartment, each with its own consent ---- */

export type Whose = "husband" | "wife" | "home";
export type PhoneNumber = { phone: string; of?: Whose; listed?: boolean };
export const MAX_NUMBERS = 4;

export const numbersOf = (account: Account): PhoneNumber[] => [
  ...(account.phone ? [{ phone: account.phone, of: account.phoneOf, listed: account.listed }] : []),
  ...(account.phones ?? []),
];

/** Without the empty ones; the first that is left becomes the main number. */
export function withNumbers(account: Account, numbers: PhoneNumber[]): Account {
  const [first, ...more] = numbers.map((item) => ({ ...item, phone: item.phone.trim() })).filter((item) => item.phone);
  return { ...account, phone: first?.phone, phoneOf: first?.of, listed: Boolean(first?.listed), phones: more.length ? more : undefined };
}

/* ---- Pasted residents: "number, name, phone, earlier debt" ---- */

export function parseResidents(text: string) {
  const seen = new Set<string>();
  const rows: Array<{ num: string; name: string; phone: string; opening: number }> = [];
  for (const line of text.split("\n")) {
    const [num, name = "", phone = "", opening = ""] = line.split(/\t|,/).map((part) => part.trim());
    if (!num || seen.has(num)) continue;
    seen.add(num);
    rows.push({ num, name, phone, opening: Number(opening.replace(/[^\d.-]/g, "")) || 0 });
  }
  return rows;
}
