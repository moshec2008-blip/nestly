/**
 * What the family typed in an amount field → a number in agorot precision, or NaN.
 * Decimal point or decimal comma ("24.50", "24,50"); thousands separators only in groups of three
 * ("1,200", "1,200.50", "1.200,50"). Rejected (NaN): a minus sign, more than two decimals,
 * mixed or misplaced separators, letters — so nothing is silently turned into another amount.
 */
export function parseMoneyInput(text: string): number {
  // Invisible direction marks (from copied amounts) go anywhere; spaces and the currency only
  // at the ends — "2₪4", "1 2" or two pasted lines are not one amount.
  const raw = String(text ?? "")
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .trim()
    .replace(/^(?:₪|ILS|NIS|ש״ח|ש"ח|שח)\s*/i, "")
    .replace(/\s*(?:₪|ILS|NIS|ש״ח|ש"ח|שח)$/i, "");
  if (!raw || /[-−–]/.test(raw) || /[^\d.,]/.test(raw)) return NaN;

  const lastComma = raw.lastIndexOf(",");
  const lastDot = raw.lastIndexOf(".");
  let whole = raw;
  let fraction = "";

  if (lastComma >= 0 && lastDot >= 0) {
    // Both used: the later one is the decimal mark, the other separates thousands.
    const decimal = lastComma > lastDot ? "," : ".";
    const at = raw.lastIndexOf(decimal);
    whole = raw.slice(0, at);
    fraction = raw.slice(at + 1);
    if (whole.includes(decimal)) return NaN;
    const thousands = decimal === "," ? "." : ",";
    if (!groupsOfThree(whole, thousands)) return NaN;
    whole = whole.split(thousands).join("");
  } else if (lastComma >= 0 || lastDot >= 0) {
    const mark = lastComma >= 0 ? "," : ".";
    const parts = raw.split(mark);
    const tail = parts[parts.length - 1];
    if (parts.length === 2 && tail.length >= 1 && tail.length <= 2) {
      [whole, fraction] = parts; // "24,50" / "24.5"
    } else if (mark === "," && groupsOfThree(raw, ",")) {
      whole = parts.join(""); // "1,200" / "12,345,678"
    } else {
      return NaN; // "1.200", "12.345", "1,2,3", "5,"
    }
  }

  if (!/^\d+$/.test(whole) || (fraction && !/^\d{1,2}$/.test(fraction))) return NaN;
  const value = Number(fraction ? `${whole}.${fraction}` : whole);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : NaN;
}

function groupsOfThree(text: string, separator: string) {
  const parts = text.split(separator);
  // The first group never starts with 0: "0,125" is not 125.
  return parts.length > 1 && /^[1-9]\d{0,2}$/.test(parts[0]) && parts.slice(1).every((part) => /^\d{3}$/.test(part));
}

/** Same, but an empty field is 0 (as before), so optional amount fields keep working. */
export function parseMoneyField(text: string): number {
  return String(text ?? "").trim() === "" ? 0 : parseMoneyInput(text);
}

/** Something was typed in an amount field but it is not a clear amount (blocks saving). */
export function amountUnclear(text: string): boolean {
  return String(text ?? "").trim() !== "" && !Number.isFinite(parseMoneyInput(text));
}

export const UNCLEAR_AMOUNT = "הסכום לא ברור. כתבו למשל 1200 או 24,50";
