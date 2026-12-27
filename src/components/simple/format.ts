// Small Hebrew-first formatting helpers for the simple screens.

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  if (!match) {
    return null;
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function addDays(iso: string, days: number): string {
  const date = parseIsoDate(iso) ?? new Date();
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

const shekel = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
  maximumFractionDigits: 0,
});

export function formatMoney(value: number): string {
  return shekel.format(Math.round(value));
}

const shekelExact = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** One transaction's real amount: 24.50 stays 24.50, a whole amount has no agorot. For details; summaries keep formatMoney. */
export function formatMoneyExact(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? shekel.format(rounded) : shekelExact.format(rounded);
}

/** An amount with its sign. The sign stays right before the number in Hebrew, and the shekel sign after it. */
export function formatSigned(sign: "+" | "−", value: number, format: (value: number) => string = formatMoneyExact): string {
  return `\u2067\u200e${sign}${format(Math.abs(value)).replace(/^[\u200e\u200f]+/, "")}\u2069`;
}

const monthFormatter = new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric" });

export function formatMonth(year: number, monthIndex: number): string {
  return monthFormatter.format(new Date(year, monthIndex, 1));
}

const dayFormatter = new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long" });

export function formatFriendlyDate(iso: string): string {
  if (!iso) {
    return "";
  }
  const today = todayIso();
  if (iso === today) {
    return "היום";
  }
  if (iso === addDays(today, 1)) {
    return "מחר";
  }
  if (iso === addDays(today, -1)) {
    return "אתמול";
  }
  const date = parseIsoDate(iso);
  return date ? dayFormatter.format(date) : iso;
}

export function formatLongToday(): string {
  return new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "לילה טוב";
  if (hour < 12) return "בוקר טוב";
  if (hour < 17) return "צהריים טובים";
  if (hour < 21) return "ערב טוב";
  return "לילה טוב";
}
