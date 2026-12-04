import { storageKeys } from "@/lib/storageKeys";
import { getScopedStorageKeyForScope } from "@/utils/storage";

/**
 * "להציץ בלי להתחבר": a look at the app with a fictional family, before signing in.
 * It lives in this browser tab only (sessionStorage), in its own storage space ("peek"):
 * no account, no sync, no server. Another tab with a real account is not affected,
 * and nothing done here moves to a real account. Closing the tab or leaving ends it.
 */
export const PEEK_SCOPE = "peek";
const PEEK_FLAG = "nestly-peek";

export function isPeeking() {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(PEEK_FLAG) === "1";
  } catch {
    return false;
  }
}

function peekKey(key: string) {
  return getScopedStorageKeyForScope(PEEK_SCOPE, key);
}

function clearPeekData() {
  for (const key of Object.values(storageKeys)) {
    const scoped = peekKey(key);
    if (scoped && scoped !== key) window.localStorage.removeItem(scoped);
  }
}

function iso(daysFromToday: number) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/** The fictional "משפחת ישראלי": a week that looks like a real home. */
function seed() {
  const write = (key: string, value: unknown) => {
    const scoped = peekKey(key);
    if (scoped) window.localStorage.setItem(scoped, JSON.stringify(value));
  };
  const now = new Date().toISOString();
  const task = (id: string, title: string, dueDate: string, extra: Record<string, unknown> = {}) => ({
    id, title, description: "", owner: "", category: "בית", priority: "medium", status: "open", dueDate, ...extra,
  });
  write(storageKeys.tasks, [
    task("p-t1", "רופא שיניים לנועם", iso(1), { time: "16:30", place: "מרפאת השיניים בשכונה", kind: "appointment" }),
    task("p-t2", "לשלם חשבון חשמל", iso(0)),
    task("p-t3", "אסיפת הורים", iso(3), { time: "19:00", place: "בית הספר" }),
    task("p-t4", "להחזיר ספרים לספרייה", iso(5)),
  ]);
  const item = (id: string, title: string, department: string, quantity = "1") => ({
    id, listName: "", title, quantity, department, estimatedPrice: 0, buyer: "", notes: "", purchased: false,
  });
  write(storageKeys.shopping, [
    item("p-s1", "חלב", "חלב וביצים", "2"),
    item("p-s2", "לחם", "מאפים"),
    item("p-s3", "ביצים", "חלב וביצים"),
    item("p-s4", "עגבניות", "ירקות ופירות"),
    item("p-s5", "קפה", "שתייה"),
    item("p-s6", "נייר טואלט", "ניקיון"),
  ]);
  const regular = (id: string, title: string, price: number) => ({
    id, title, timesBought: 3, usualQuantity: 1, lastBoughtAt: iso(-7), prices: [{ price, date: iso(-7), store: "הסופר השכונתי" }],
  });
  write(storageKeys.shoppingRegulars, [
    regular("p-r1", "חלב", 6.9), regular("p-r2", "לחם", 9.5), regular("p-r3", "ביצים", 13.9), regular("p-r4", "קפה", 24.9),
  ]);
  const tx = (id: string, type: string, title: string, amount: number, category: string, date: string) => ({
    id, type, title, amount, category, date, status: "done", owner: "", createdAt: now,
  });
  const month = iso(0).slice(0, 8);
  write(storageKeys.finance, [
    tx("p-f1", "income", "משכורת", 11800, "משכורת", `${month}01`),
    tx("p-f2", "expense", "הסופר השכונתי", 642.4, "סופר", iso(-2) < `${month}01` ? `${month}01` : iso(-2)),
    tx("p-f3", "expense", "חשמל", 412, "חשבונות", `${month}01`),
    tx("p-f4", "expense", "דלק", 250, "רכב", iso(-1) < `${month}01` ? `${month}01` : iso(-1)),
  ]);
}

/** Start a fresh look (sample data, this tab only) and open the home screen. */
export function enterPeek() {
  clearPeekData();
  seed();
  try {
    window.sessionStorage.setItem(PEEK_FLAG, "1");
  } catch {
    // without sessionStorage there is no safe way to keep it to this tab
  }
  window.location.assign("/");
}

/** End the look here: its data is erased and this tab is back to normal. */
export function clearPeek() {
  clearPeekData();
  try {
    window.sessionStorage.removeItem(PEEK_FLAG);
  } catch {
    // ignore
  }
}

/** Leave the look: its data is erased, and the sign-in screen opens. */
export function exitPeek() {
  clearPeek();
  window.location.assign("/");
}

/** A receipt "read" by the AI in the look, so the scan can be tried without a real photo. */
export const PEEK_RECEIPT = {
  isReceipt: true,
  merchant: "הסופר השכונתי",
  date: iso(0),
  total: 87.3,
  category: "סופר",
  items: [
    { name: "חלב 3%", quantity: 2, price: 6.9, department: "חלב וביצים" },
    { name: "לחם אחיד", quantity: 1, price: 9.5, department: "מאפים" },
    { name: "ביצים L", quantity: 1, price: 13.9, department: "חלב וביצים" },
    { name: "קפה טורקי", quantity: 1, price: 24.9, department: "שתייה" },
    { name: "עגבניות", quantity: 1.2, price: 7.9, department: "ירקות ופירות", unit: "kg" as const },
    { name: "גבינה לבנה", quantity: 2, price: 5.9, department: "חלב וביצים" },
  ],
};
