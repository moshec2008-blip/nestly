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

function getRestoreKey(key: string, activeScope: string | null) {
  if (!activeScope) {
    return key;
  }

  const scopedParts = getScopedKeyParts(key);

  if (!scopedParts) {
    // גיבויים ישנים שמרו מפתחות תלויי-מרחב בצורה גלובלית (לפני תיקון הבידוד) —
    // ממפים אותם אל המרחב הפעיל כדי שהנתונים יופיעו מיד אחרי השחזור.
    if (isUserScopedStorageKey(key)) {
      return getScopedStorageKeyForScope(activeScope, key) ?? key;
    }

    return key;
  }

  if (!isUserScopedStorageKey(scopedParts.baseKey)) {
    return null;
  }

  return getScopedStorageKeyForScope(activeScope, scopedParts.baseKey) ?? key;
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
  // שם המפתח הלוגי (בלי מרחב), לשימוש בתצוגה
  key: string;
  inFile: number;
  existing: number;
  // כמה רשומות ייכנסו בכל מצב
  addedInMerge: number;
  // רשומות שקיימות במכשיר וייעלמו בשחזור מלא
  lostInReplace: number;
};

export type RestorePreview = {
  areas: RestorePreviewArea[];
  totalInFile: number;
  totalAddedInMerge: number;
  totalLostInReplace: number;
};

function parseList(raw: string | null): unknown[] | null {
  if (raw === null) return null;

  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function itemId(item: unknown): string {
  if (item && typeof item === "object" && "id" in item) {
    const id = (item as { id: unknown }).id;
    if (typeof id === "string" || typeof id === "number") return `id:${id}`;
  }

  // בלי מזהה: משווים לפי התוכן המלא, כדי לא להכפיל רשומה זהה
  return `json:${JSON.stringify(item)}`;
}

// מיזוג: רשימות — מוסיפים רק רשומות שמזהה שלהן עדיין לא קיים. ערך שאינו
// רשימה (הגדרה בודדת) — נשאר כמו שהוא; ורק אם המפתח חסר לגמרי הוא נכנס.
function mergeValue(existing: string | null, incoming: string) {
  if (existing === null) {
    return { value: incoming, added: parseList(incoming)?.length ?? 1 };
  }

  const existingList = parseList(existing);
  const incomingList = parseList(incoming);

  if (!existingList || !incomingList) {
    return { value: existing, added: 0 };
  }

  const known = new Set(existingList.map(itemId));
  const extra = incomingList.filter((item) => {
    const id = itemId(item);
    if (known.has(id)) return false;
    known.add(id);
    return true;
  });

  return {
    value: extra.length ? JSON.stringify([...existingList, ...extra]) : existing,
    added: extra.length,
  };
}

function buildRestorePlan(backup: NestlyBackup, activeScope: string | null) {
  const plan = new Map<string, string>();

  for (const [key, value] of Object.entries(backup.entries)) {
    const restoreKey = getRestoreKey(key, activeScope);

    if (restoreKey) {
      plan.set(restoreKey, value);
    }
  }

  return plan;
}

function logicalKey(restoreKey: string) {
  return getScopedKeyParts(restoreKey)?.baseKey ?? restoreKey;
}

// תצוגה מקדימה בלי לכתוב כלום: כמה יש בקובץ, כמה כבר קיים,
// כמה ייכנס במיזוג וכמה יימחק בשחזור מלא.
export function previewRestore(backup: NestlyBackup): RestorePreview {
  const plan = buildRestorePlan(backup, getActiveStorageUserScope());
  const areas: RestorePreviewArea[] = [];

  for (const [restoreKey, incoming] of plan) {
    const existing = window.localStorage.getItem(restoreKey);
    const incomingList = parseList(incoming);
    const existingList = parseList(existing);
    const inFile = incomingList ? incomingList.length : 1;
    const existingCount = existingList ? existingList.length : existing === null ? 0 : 1;
    const addedInMerge = mergeValue(existing, incoming).added;
    const incomingIds = new Set((incomingList ?? []).map(itemId));
    const lostInReplace = existingList
      ? existingList.filter((item) => !incomingIds.has(itemId(item))).length
      : 0;

    areas.push({
      key: logicalKey(restoreKey),
      inFile,
      existing: existingCount,
      addedInMerge,
      lostInReplace,
    });
  }

  return {
    areas,
    totalInFile: areas.reduce((sum, area) => sum + area.inFile, 0),
    totalAddedInMerge: areas.reduce((sum, area) => sum + area.addedInMerge, 0),
    totalLostInReplace: areas.reduce((sum, area) => sum + area.lostInReplace, 0),
  };
}

// משחזר את הרשומות מהגיבוי אל המרחב הפעיל.
// replace = כמו קודם (מחליף מפתחות שלמים); merge = מוסיף רק מה שחסר ולא נוגע בקיים.
// אם הגיבוי נוצר תחת scope אחר, המפתחות מותאמים למרחב הפעיל כדי לא לדרוס משפחה אחרת.
export function restoreBackup(
  backup: NestlyBackup,
  mode: RestoreMode = "replace"
): number | null {
  const plan = buildRestorePlan(backup, getActiveStorageUserScope());

  // הכל או כלום: שומרים את הערכים הקודמים, וכשכתיבה נכשלת באמצע
  // מחזירים את מה שכבר נכתב, כדי שלא יישאר שחזור חלקי.
  const previous = new Map<string, string | null>();
  const storage = window.localStorage;
  let written = 0;

  try {
    for (const [restoreKey, incoming] of plan) {
      const existing = storage.getItem(restoreKey);
      const next =
        mode === "merge" ? mergeValue(existing, incoming).value : incoming;

      if (next === existing) continue;

      previous.set(restoreKey, existing);
      storage.setItem(restoreKey, next);
      written += 1;
    }
  } catch {
    for (const [restoreKey, oldValue] of previous) {
      try {
        if (oldValue === null) {
          storage.removeItem(restoreKey);
        } else {
          storage.setItem(restoreKey, oldValue);
        }
      } catch {
        // ממשיכים לשחזר את שאר המפתחות
      }
    }

    return null;
  }

  return written;
}

export function countBackupDataEntries(backup: NestlyBackup) {
  return Object.keys(backup.entries).length;
}
