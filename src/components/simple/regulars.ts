import type { ShoppingRegular } from "@/components/simple/data";

const NOT_LATELY_DAYS = 60;

/** Bought before, but not in the last two months. */
export function isNotBoughtLately(
  regular: Pick<ShoppingRegular, "timesBought" | "lastBoughtAt">,
  now = Date.now()
): boolean {
  if (regular.timesBought < 1 || !regular.lastBoughtAt) return false;
  const last = Date.parse(regular.lastBoughtAt);
  return Number.isFinite(last) && now - last > NOT_LATELY_DAYS * 86_400_000;
}

/**
 * One field searches and adds. `found` is what to show, `missing` is what can be added:
 * the names that are not among the regulars yet. Several names are separated by a comma.
 */
export function findOrAdd<T extends { title: string }>(text: string, regulars: T[]): { found: T[]; missing: string[] } {
  const names = [...new Set(text.split(/[,\n،]+/).map((name) => name.trim()).filter(Boolean))];
  if (names.length === 0) return { found: regulars, missing: [] };
  const known = new Set(regulars.map((regular) => regular.title.trim()));
  return {
    found: regulars.filter((regular) => names.some((name) => regular.title.includes(name))),
    missing: names.filter((name) => !known.has(name)),
  };
}
