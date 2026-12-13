import { storageKeys } from "@/lib/storageKeys";
import { isMonthlyBudget } from "@/components/simple/budget";
import { isSetAsideItem } from "@/components/simple/setAside";
import {
  getActiveStorageUserScope,
  getScopedStorageKeyForScope,
  isUserScopedStorageKey,
} from "@/utils/storage";

// גיבוי ושחזור של נתוני Nestly במרחב הפעיל בלבד.
// חשוב לבטא: לא מייצאים נתונים של מרחבים או משתמשים אחרים מאותו דפדפן.
const backupKeyPrefixes = ["nestly", "beit-cohen-shor"] as const;

export type NestlyBackup = {
  app: "nestly";
  version: 1;
  exportedAt: string;
  scope?: string;
  entries: Record<string, string>;
};

function isAppStorageKey(key: string) {
  return backupKeyPrefixes.some((prefix) => key.startsWith(prefix));
}

function isScopedStorageKey(key: string) {
  return /^nestly:[^:]+:/.test(key);
}

function getScopedKeyParts(key: string) {
  const match = key.match(/^nestly:([^:]+):(.+)$/);

  if (!match) {
    return null;
  }

  return {
    scope: match[1],
    baseKey: match[2],
  };
}

function shouldExportKey(key: string, activeScope: string | null) {
  if (!isAppStorageKey(key) || key.endsWith(":corrupt-backup")) {
    return false;
  }

  if (!activeScope) {
    return !isScopedStorageKey(key) && !key.startsWith("nestly:account:");
  }

  return key.startsWith(`nestly:${activeScope}:`);
}

// Only family data areas can come back from a file. System and sync keys (scope, sync
// shadow, encryption state) and the permissions table never do.
const NOT_RESTORABLE = new Set(["beit-cohen-shor-permissions"]);

function restorableBaseKey(key: string): string | null {
  const base = getScopedKeyParts(key)?.baseKey ?? key;
  return isUserScopedStorageKey(base) && !NOT_RESTORABLE.has(base) ? base : null;
}

function getRestoreKey(key: string, activeScope: string | null) {
  const base = restorableBaseKey(key);
  if (!base || !activeScope) {
    return null;
  }

  // Older backups kept scoped keys globally; a backup from another space is mapped
  // into the active one (the UI warns about that before anything is written).
  return getScopedStorageKeyForScope(activeScope, base);
}

export function createBackup(): NestlyBackup {
  const entries: Record<string, string> = {};
  const activeScope = getActiveStorageUserScope();

  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);

    if (!key || !shouldExportKey(key, activeScope)) {
      continue;
    }

    const value = window.localStorage.getItem(key);

    if (value !== null) {
      entries[key] = value;
    }
  }

  return {
    app: "nestly",
    version: 1,
    exportedAt: new Date().toISOString(),
    scope: activeScope ?? undefined,
    entries,
  };
}

export function getBackupFileName() {
  const today = new Intl.DateTimeFormat("en-CA").format(new Date());
  return `nestly-backup-${today}.json`;
}

export function parseBackup(rawContent: string): NestlyBackup | null {
  let parsedValue: unknown;

  try {
    parsedValue = JSON.parse(rawContent);
  } catch {
    return null;
  }

  if (!parsedValue || typeof parsedValue !== "object") {
    return null;
  }

  const backup = parsedValue as Partial<NestlyBackup>;

  if (
    backup.app !== "nestly" ||
    backup.version !== 1 ||
    !backup.entries ||
    typeof backup.entries !== "object" ||
    Array.isArray(backup.entries)
  ) {
    return null;
  }

  const entries: Record<string, string> = {};

  for (const [key, value] of Object.entries(backup.entries)) {
    if (isAppStorageKey(key) && typeof value === "string") {
      entries[key] = value;
    }
  }

  return {
    app: "nestly",
    version: 1,
    exportedAt:
      typeof backup.exportedAt === "string" ? backup.exportedAt : "",
    scope: typeof backup.scope === "string" ? backup.scope : undefined,
    entries,
  };
}

export type RestoreMode = "replace" | "merge";

export type RestorePreviewArea = {
  /** Logical storage key (without the space prefix). */
  key: string;
  inFile: number;
  /** In the file and not here: added in both modes. */
  added: number;
  /** Exactly as here. */
  same: number;
  /** Same record, different content: merge keeps what is here, replace takes the file's. */
  changed: number;
  /** Here and not in the file: replace removes them. */
  removed: number;
  /** Repeated records inside the file (kept once). */
  duplicatesInFile: number;
  /** Photo links of another family that were left out of the restored receipts. */
  photoLinksDropped: number;
};

export type RestorePreview = {
  areas: RestorePreviewArea[];
  /** Areas whose content in the file is not valid data — nothing is restored then. */
  invalid: string[];
  /** Areas where the file holds two different records with the same id — nothing is restored then. */
  conflicting: string[];
  /** Keys in the file that are not family data and are ignored. */
  ignored: number;
  totalInFile: number;
  added: number;
  same: number;
  changed: number;
  removed: number;
  /** The file was made in another family space. */
  otherSpace: boolean;
  /** The file holds data of more than one space — nothing is restored then. */
  mixedSpaces: boolean;
  /** Photo links (to another family's storage) left out of the receipts. */
  photoLinksDropped: number;
  /** The space and the exact stored values this preview was made on (checked again before writing). */
  context: string;
};

export type RestoreResult =
  | { ok: true; written: number; added: number }
  | { ok: false; reason: "invalid" | "storage" | "changed"; rolledBack: boolean };

// The active space and what is stored now in every area the restore would touch. If any of it
// differs at write time (family switched, another tab or device wrote), the approval is stale.
function contextOf(planned: Array<{ storageKey: string; existingRaw: string | null }>, activeScope: string | null) {
  return JSON.stringify([activeScope, planned.map((item) => [item.storageKey, item.existingRaw])]);
}

// The same canonical form the family sync compares with: key order does not matter.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function parseJson(raw: string | null): { ok: true; value: unknown } | { ok: false } {
  if (raw === null) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

function recordId(item: unknown): string | null {
  if (item && typeof item === "object" && !Array.isArray(item) && "id" in item) {
    const id = (item as { id: unknown }).id;
    if ((typeof id === "string" && id.length > 0) || typeof id === "number") return String(id);
  }
  return null;
}

function itemKey(item: unknown): string {
  const id = recordId(item);
  return id !== null ? `id:${id}` : `json:${canonical(item)}`;
}

/** A real day on the calendar in YYYY-MM-DD ("2026-02-31" is not one). */
function isCalendarDate(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// Records the money screens count: a broken one must not replace a good list.
const isPositiveNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0;
const itemChecks: Record<string, (item: Record<string, unknown>) => boolean> = {
  [storageKeys.finance]: (item) =>
    typeof item.title === "string" &&
    typeof item.category === "string" &&
    isPositiveNumber(item.amount) &&
    (item.type === "income" || item.type === "expense") &&
    typeof item.date === "string" &&
    // Dates in the usual form must be real days; any other old form is left as it was.
    (!/^\d{4}-\d{2}-\d{2}$/.test(item.date) || isCalendarDate(item.date)),
  // Stored as lists (a budget is a one-item list), checked with the screens' own validators.
  [storageKeys.financeBudget]: (item) => isMonthlyBudget(item),
  [storageKeys.financeSetAside]: (item) => isSetAsideItem(item),
  [storageKeys.receipts]: (item) =>
    typeof item.merchant === "string" &&
    typeof item.date === "string" &&
    isCalendarDate(item.date) &&
    typeof item.total === "number" &&
    Number.isFinite(item.total) &&
    item.total >= 0 &&
    Array.isArray(item.items) &&
    item.items.every((line) => Boolean(line) && typeof (line as { name?: unknown }).name === "string") &&
    (item.expenseId === undefined || typeof item.expenseId === "string"),
};

// Areas that are always lists of records — checked even on an empty device.
const LIST_AREAS = new Set<string>([
  storageKeys.finance,
  storageKeys.receipts,
  storageKeys.tasks,
  storageKeys.shopping,
  storageKeys.shoppingRegulars,
  storageKeys.wealth,
  storageKeys.loans,
  storageKeys.financeTrips,
  storageKeys.financeFixed,
  storageKeys.financeBudget,
  storageKeys.financeSetAside,
]);

/** The file's value for one area, checked and without repeated records — or null when it is not valid. */
/**
 * A receipt's photo paths point at files of the family that made them (`<familyId>/…`). Restored
 * into another family they would point at someone else's storage, so only paths of the active
 * family stay. Photos are not part of the file, so a path that cannot be this family's is dropped.
 */
function ownPhotos(item: unknown, activeScope: string | null): { item: unknown; dropped: number } {
  if (!item || typeof item !== "object" || !Array.isArray((item as { photos?: unknown }).photos)) return { item, dropped: 0 };
  const record = item as Record<string, unknown> & { photos: unknown[] };
  const family = activeScope?.startsWith("family-") ? activeScope.slice("family-".length) : null;
  const kept = record.photos.filter(
    (path): path is string => typeof path === "string" && (path.startsWith("local:") || Boolean(family && path.startsWith(`${family}/`)))
  );
  if (kept.length === record.photos.length) return { item, dropped: 0 };
  const next: Record<string, unknown> = { ...record };
  if (kept.length > 0) next.photos = kept;
  else delete next.photos;
  return { item: next, dropped: record.photos.length - kept.length };
}

function readIncoming(base: string, raw: string, existing: unknown | undefined, activeScope: string | null) {
  const parsed = parseJson(raw);
  if (!parsed.ok) return null;
  const value = parsed.value;

  // A list stays a list and a setting stays a setting; known list areas must be lists.
  if (LIST_AREAS.has(base) && !Array.isArray(value)) return null;
  if (existing !== undefined && Array.isArray(existing) !== Array.isArray(value)) return null;
  if (!Array.isArray(value)) return { value, list: null as unknown[] | null, duplicates: 0, conflicts: 0, photoLinksDropped: 0 };

  const withIds = LIST_AREAS.has(base) || value.some((item) => recordId(item) !== null);
  const check = itemChecks[base];
  const seen = new Map<string, string>();
  const list: unknown[] = [];
  let conflicts = 0;
  let photoLinksDropped = 0;
  for (const original of value) {
    let item = original;
    if (base === storageKeys.receipts) {
      const cleaned = ownPhotos(original, activeScope);
      item = cleaned.item;
      photoLinksDropped += cleaned.dropped;
    }
    if (withIds) {
      if (recordId(item) === null) return null;
      if (check && !check(item as Record<string, unknown>)) return null;
    }
    const key = itemKey(item);
    const content = canonical(item);
    const earlier = seen.get(key);
    if (earlier !== undefined) {
      // Exact repeat: kept once. Same id, other content: which one is right is unknown.
      if (earlier !== content) conflicts += 1;
      continue;
    }
    seen.set(key, content);
    list.push(item);
  }
  return { value: list, list, duplicates: value.length - list.length - conflicts, conflicts, photoLinksDropped };
}

type PlannedArea = {
  storageKey: string;
  base: string;
  existingRaw: string | null;
  existing: unknown | undefined;
  incoming: unknown;
  incomingList: unknown[] | null;
  area: RestorePreviewArea;
};

function planRestore(backup: NestlyBackup) {
  const activeScope = getActiveStorageUserScope();
  const planned: PlannedArea[] = [];
  const invalid: string[] = [];
  const conflicting: string[] = [];
  let ignored = 0;
  const done = new Set<string>();

  // Where the file came from: its own scope, else the one space its keys carry. Keys from more
  // than one space (or from a space other than the file's) are never mixed into one restore.
  const keyScopes = new Set<string>();
  for (const key of Object.keys(backup.entries)) {
    const keyScope = getScopedKeyParts(key)?.scope;
    if (keyScope && restorableBaseKey(key)) keyScopes.add(keyScope);
  }
  const origin = backup.scope ?? (keyScopes.size === 1 ? [...keyScopes][0] : undefined);
  const mixedSpaces = keyScopes.size > 1 || [...keyScopes].some((keyScope) => origin !== undefined && keyScope !== origin);

  for (const [key, raw] of Object.entries(backup.entries)) {
    const storageKey = getRestoreKey(key, activeScope);
    const base = restorableBaseKey(key);
    if (!storageKey || !base || done.has(storageKey)) {
      ignored += 1;
      continue;
    }
    done.add(storageKey);

    const existingRaw = window.localStorage.getItem(storageKey);
    const existingParsed = parseJson(existingRaw);
    const existing = existingParsed.ok ? existingParsed.value : undefined;
    const incoming = readIncoming(base, raw, existing, activeScope);
    if (!incoming) {
      invalid.push(base);
      continue;
    }
    if (incoming.conflicts > 0) conflicting.push(base);

    const area: RestorePreviewArea = { key: base, inFile: 1, added: 0, same: 0, changed: 0, removed: 0, duplicatesInFile: incoming.duplicates, photoLinksDropped: incoming.photoLinksDropped };
    if (incoming.list) {
      const here = new Map<string, string>();
      (Array.isArray(existing) ? existing : []).forEach((item) => here.set(itemKey(item), canonical(item)));
      const inFile = new Set<string>();
      area.inFile = incoming.list.length;
      for (const item of incoming.list) {
        const key = itemKey(item);
        inFile.add(key);
        const current = here.get(key);
        if (current === undefined) area.added += 1;
        else if (current === canonical(item)) area.same += 1;
        else area.changed += 1;
      }
      area.removed = [...here.keys()].filter((key) => !inFile.has(key)).length;
    } else if (existing === undefined) {
      area.added = 1;
    } else if (canonical(existing) === canonical(incoming.value)) {
      area.same = 1;
    } else {
      area.changed = 1;
    }

    planned.push({ storageKey, base, existingRaw, existing, incoming: incoming.value, incomingList: incoming.list, area });
  }

  return { planned, invalid, conflicting, ignored, activeScope, origin, mixedSpaces };
}

/** What a restore would do, without writing anything. */
export function previewRestore(backup: NestlyBackup): RestorePreview {
  const { planned, invalid, conflicting, ignored, activeScope, origin, mixedSpaces } = planRestore(backup);
  const areas = planned.map((item) => item.area);
  const sum = (field: keyof Omit<RestorePreviewArea, "key">) => areas.reduce((total, area) => total + area[field], 0);
  return {
    areas,
    invalid,
    conflicting,
    ignored,
    totalInFile: sum("inFile"),
    added: sum("added"),
    same: sum("same"),
    changed: sum("changed"),
    removed: sum("removed"),
    otherSpace: Boolean(origin && activeScope && origin !== activeScope),
    mixedSpaces,
    photoLinksDropped: sum("photoLinksDropped"),
    context: contextOf(planned, activeScope),
  };
}

/** The areas a restore would write (logical keys), for checking sync before and sending after. */
export function restoreAreas(backup: NestlyBackup): string[] {
  return planRestore(backup).planned.map((item) => item.base);
}

function nextValue(item: PlannedArea, mode: RestoreMode): string | null {
  if (mode === "replace") return JSON.stringify(item.incoming);
  if (item.existing === undefined) return JSON.stringify(item.incoming);
  if (!item.incomingList || !Array.isArray(item.existing)) return null; // a setting that exists stays
  const known = new Set(item.existing.map(itemKey));
  const extra = item.incomingList.filter((entry) => !known.has(itemKey(entry)));
  return extra.length ? JSON.stringify([...item.existing, ...extra]) : null;
}

// merge = adds only records that are not here (by id; without id by content) and never
// changes or removes a record that is here. replace = the file's areas replace these areas.
// All or nothing: on a failed write everything written is taken back and checked.
export function restoreBackup(backup: NestlyBackup, mode: RestoreMode = "merge", approvedContext?: string): RestoreResult {
  const { planned, invalid, conflicting, mixedSpaces, activeScope } = planRestore(backup);
  if (invalid.length > 0 || conflicting.length > 0 || mixedSpaces) return { ok: false, reason: "invalid", rolledBack: true };
  if (approvedContext !== undefined && approvedContext !== contextOf(planned, activeScope)) {
    return { ok: false, reason: "changed", rolledBack: true };
  }

  const storage = window.localStorage;
  const written: PlannedArea[] = [];
  let added = 0;

  try {
    for (const item of planned) {
      const next = nextValue(item, mode);
      if (next === null || next === item.existingRaw) continue;
      storage.setItem(item.storageKey, next);
      // Only a write that really happened is taken back later (a failed setItem leaves the old value).
      written.push(item);
      added += item.area.added;
    }
  } catch {
    // Put the old values back, newest first. Nothing is removed first: if putting a value back
    // fails, the key keeps the restored value rather than losing both — and it is reported.
    for (const item of [...written].reverse()) {
      try {
        if (item.existingRaw === null) storage.removeItem(item.storageKey);
        else storage.setItem(item.storageKey, item.existingRaw);
      } catch {
        // checked below
      }
    }
    const rolledBack = written.every((item) => storage.getItem(item.storageKey) === item.existingRaw);
    return { ok: false, reason: "storage", rolledBack };
  }

  return { ok: true, written: written.length, added };
}

export function countBackupDataEntries(backup: NestlyBackup) {
  return Object.keys(backup.entries).length;
}
