import type { Unit } from "@/components/simple/data";

/**
 * A pasted shopping list (a WhatsApp message, notes, a typed list) as separate products.
 * Plain lists need no AI: one product per line or comma, a count next to the name.
 */
export type ListItem = { name: string; quantity: number; unit: Unit };

// "[12:30, 1/2/2026] שרה: " or "1/2/26, 12:30 - שרה: " in front of a line of an exported chat.
const CHAT_PREFIX = /^\u200e?\[?\d{1,2}[./]\d{1,2}[./]\d{2,4},?\s*\d{1,2}:\d{2}(?::\d{2})?\]?\s*-?\s*[^:]{1,30}:\s*/;
const BULLET = /^[\s\u200e\u200f\-*•·▪️✓✔✅☐☑□◻️–—>]+|^\(?\d{1,2}[.)]\s+/u;
const KG = /^(ק"ג|ק״ג|קג|קילו|קילוגרם|kg)$/i;
const COUNT_WORDS = /^(יח'|יח׳|יחידות|יחידה|חבילות|חבילה|שקיות|בקבוקים|קופסאות|קופסה|שקית|בקבוק|x|×)$/i;
const NUMBER = "(\\d+(?:[.,]\\d+)?)";

function toNumber(raw: string) {
  return Number(raw.replace(",", "."));
}

const KG_WORD = "ק״ג";

/** Every way of writing kilos or grams, as "<number> ק״ג" so the rest of the parser sees one form. */
function normalizeWeight(input: string): string {
  let line = input
    // ק"ג written with any quote mark, dots or none (ק''ג, ק.ג, ק”ג, קג)
    .replace(/ק\s*[.'"״”“׳’‘`]*\s*ג(?![א-ת])/g, KG_WORD)
    .replace(/(?<![א-ת])(?:קילוגרם|קילו)(?![א-ת])/g, KG_WORD)
    .replace(/(\d)\s*kg\b/gi, `$1 ${KG_WORD}`);
  // Words: "חצי ק״ג גבינה", "רבע ק״ג", "ק״ג וחצי", "ק״ג עגבניות" (= 1)
  line = line
    .replace(new RegExp(`(?<![א-ת])חצי ${KG_WORD}`), `0.5 ${KG_WORD}`)
    .replace(new RegExp(`(?<![א-ת])רבע ${KG_WORD}`), `0.25 ${KG_WORD}`)
    .replace(new RegExp(`${KG_WORD} וחצי`), `1.5 ${KG_WORD}`)
    .replace(new RegExp(`^${KG_WORD}\\s+(?=\\S)`), `1 ${KG_WORD} `);
  // Fractions "1/2 ק״ג"
  line = line.replace(/(\d+)\/(\d+)(?=\s*ק״ג)/, (_, a, b) => String(Number(a) / (Number(b) || 1)));
  // Grams: "500 גרם" -> 0.5 ק״ג
  line = line.replace(/(\d+(?:[.,]\d+)?)\s*(?:גרם|גר׳|גר'|gr?)(?![א-ת])/gi, (_, n) => `${Math.round((toNumber(n) / 1000) * 1000) / 1000} ${KG_WORD}`);
  return line;
}

/** One cleaned line -> a product, or null when it is not one. */
function parseLine(raw: string): ListItem | null {
  let line = raw.replace(CHAT_PREFIX, "").replace(/[\u200e\u200f]/g, "").trim();
  line = line.replace(BULLET, "").trim();
  if (!line || /<.*(הושמט|omitted).*>/i.test(line) || /^(הודעה זו נמחקה|הצפנה)/.test(line)) return null;
  if (/[:：]$/.test(line)) return null; // a heading such as "סופר:"
  line = line.replace(/\p{Extended_Pictographic}/gu, "").replace(/\s+/g, " ").trim();
  if (!line) return null;

  line = normalizeWeight(line);

  let quantity = 1;
  let unit: Unit = "unit";
  const apply = (num: string, word?: string) => {
    const value = toNumber(num);
    if (!(value > 0) || value > 999) return false;
    quantity = value;
    if (word && KG.test(word)) unit = "kg";
    return true;
  };

  // "2 חלב", "2 ק״ג עגבניות", "x2 חלב"
  let match = line.match(new RegExp(`^[x×]?\\s*${NUMBER}\\s*(\\S+)?\\s+(.+)$`, "i"));
  if (match) {
    const word = match[2];
    const wordIsUnit = word && (KG.test(word) || COUNT_WORDS.test(word));
    const rest = wordIsUnit ? match[3] : [word, match[3]].filter(Boolean).join(" ");
    if (rest && !/^[%]/.test(rest) && apply(match[1], wordIsUnit ? word : undefined)) return { name: rest.trim(), quantity, unit };
  }
  // "חלב 2", "חלב - 2", "חלב x2", "עגבניות 1.5 ק״ג"
  match = line.match(new RegExp(`^(.+?)\\s*[-–:x×]?\\s*${NUMBER}\\s*(\\S+)?$`, "i"));
  if (match) {
    const word = match[3];
    const wordIsUnit = word && (KG.test(word) || COUNT_WORDS.test(word));
    if ((!word || wordIsUnit) && !/%$/.test(match[1]) && apply(match[2], wordIsUnit ? word : undefined)) {
      const name = match[1].replace(/[-–:x×\s]+$/i, "").trim();
      if (name) return { name, quantity, unit };
    }
  }
  return { name: line, quantity: 1, unit: "unit" };
}

export function parseShoppingList(text: string): ListItem[] {
  const lines = text.split(/\r?\n/).flatMap((line) => {
    // One line with several products: "חלב, לחם, ביצים". A comma inside a number (1,5) stays.
    const cleaned = line.replace(CHAT_PREFIX, "");
    return /[,،;]/.test(cleaned.replace(/\d,\d/g, "")) ? cleaned.split(/\s*[,،;]\s*(?!\d)/) : [line];
  });
  const merged = new Map<string, ListItem>();
  for (const line of lines) {
    const item = parseLine(line);
    if (!item) continue;
    const key = item.name.replace(/["'״׳.]/g, "");
    const existing = merged.get(key);
    if (existing && existing.unit === item.unit) existing.quantity += item.quantity;
    else if (!existing) merged.set(key, { ...item });
  }
  return [...merged.values()];
}
