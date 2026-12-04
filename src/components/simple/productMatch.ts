import type { ShoppingRegular } from "@/components/simple/data";

/**
 * A list item and a receipt line rarely have the same name: "קטשופ אסם" on
 * the list, "קטשופ" on the receipt; "ציפס אמריקאי 24.90" copied with its
 * price. Prices are matched on the words that name the product — numbers,
 * sizes and units left out.
 */

const UNITS = new Set(["גרם", "גר", "ג", "קג", "קילו", "ליטר", "ל", "מל", "יח", "יחידות", "יחידה", "אריזה", "מארז", "ת"]);

export function productWords(title: string): string[] {
  return title
    .replace(/["'״׳`]/g, "")
    .replace(/\d+([.,]\d+)?%?/g, " ")
    .split(/[^\p{L}]+/u)
    .map((word) => word.trim())
    .filter((word) => word.length > 0 && !UNITS.has(word));
}

const contains = (big: string[], small: string[]) => small.every((word) => big.includes(word));

/**
 * The learned product whose price fits this list item: the same name, or the
 * same words, or one name inside the other when they start alike
 * ("קטשופ" ↔ "קטשופ אסם"). The most recent price wins among equals.
 */
export function priceSourceFor(title: string, regulars: ShoppingRegular[]): ShoppingRegular | undefined {
  const priced = regulars.filter((regular) => regular.prices?.length);
  const clean = title.trim();
  const exact = priced.find((regular) => regular.title === clean);
  if (exact) return exact;
  const words = productWords(clean);
  if (words.length === 0) return undefined;
  let best: { regular: ShoppingRegular; score: number; date: string } | undefined;
  for (const regular of priced) {
    const other = productWords(regular.title);
    if (other.length === 0 || other[0] !== words[0]) continue;
    const score = other.join(" ") === words.join(" ") ? 2 : contains(words, other) || contains(other, words) ? 1 : 0;
    if (score === 0) continue;
    const date = regular.prices?.[regular.prices.length - 1]?.date ?? "";
    if (!best || score > best.score || (score === best.score && date > best.date)) best = { regular, score, date };
  }
  return best?.regular;
}

/** "ציפס אמריקאי 24.90" → the name, and the price that was stuck to it. */
export function splitStuckPrice(name: string): { name: string; price?: number } {
  const found = name.match(/^(.*\S)\s+(\d{1,4}[.,]\d{2})$/);
  if (!found) return { name };
  return { name: found[1], price: Number(found[2].replace(",", ".")) };
}
