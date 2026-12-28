import { groupByDepartment, normalizeDepartment } from "@/components/simple/departments";

const SUGGESTED_ON_SHELF = 3;
const SHELVES_WHEN_EMPTY = 5;

type ListItem = { id: string; title: string; department?: string; purchased: boolean };
type Suggestion = { title: string; department?: string };

export type Shelf<T extends ListItem> = { department: string; items: T[]; suggested: string[] };

/**
 * The cupboard: a shelf for every department on the list, in store order. Products keep their place
 * when they are bought. What the family usually buys waits outside the shelves (`more`), so it never
 * mixes with what is missing; only an empty list offers it on the shelves.
 */
export function buildShelves<T extends ListItem>(items: T[], suggestions: Suggestion[]): { shelves: Shelf<T>[]; more: string[] } {
  const taken = new Set(items.map((item) => item.title.trim()));
  const free = suggestions.filter((one) => !taken.has(one.title.trim()));

  if (items.length === 0) {
    const shelves = groupByDepartment(free, (one) => normalizeDepartment(one.department, one.title))
      .slice(0, SHELVES_WHEN_EMPTY)
      .map(([department, list]) => ({
        department,
        items: [],
        suggested: list.slice(0, SUGGESTED_ON_SHELF).map((one) => one.title),
      }));
    return { shelves, more: [] };
  }

  return {
    shelves: groupByDepartment(items, (item) => normalizeDepartment(item.department, item.title)).map(
      ([department, list]) => ({ department, items: list, suggested: [] })
    ),
    more: free.map((one) => one.title),
  };
}

/** How many products stand side by side on a shelf of `count` products, when there is room for `columns`. */
export function sideBySide(count: number, columns: number) {
  if (columns < 3) return columns;
  return count === 4 ? 2 : Math.min(columns, Math.max(1, count));
}

/** Rows of `perRow` products; a product whose name needs the room gets a row of its own, and leaves no hole behind. */
export function packRows<T>(items: T[], perRow: number, needsRow: (item: T) => boolean): T[][] {
  const rows: T[][] = [];
  let open: T[] | null = null;
  for (const item of items) {
    if (needsRow(item)) {
      rows.push([item]);
      continue;
    }
    if (!open) rows.push((open = []));
    open.push(item);
    if (open.length === perRow) open = null;
  }
  return rows;
}
