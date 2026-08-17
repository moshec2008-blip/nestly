import {
  getActiveStorageUserScope,
  getScopedStorageKeyForScope,
} from "@/utils/storage";

export type FamilySpace = {
  id: string;
  name: string;
  ownerUserKey: string;
  createdAt: string;
};

const activeFamilySpaceStorageKey = "nestly-active-family-space";
const familySpaceEventName = "nestly-family-space-change";

function normalizeAccountKey(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "_");
}

function getAccountSpacesKey(accountKey: string) {
  return `nestly:account:${normalizeAccountKey(accountKey)}:family-spaces`;
}

function getScopedFamilySpaceStorageKey(key: string) {
  const scope = getActiveStorageUserScope();

  if (!scope) {
    return key;
  }

  return getScopedStorageKeyForScope(scope, key) ?? key;
}

function createSpaceId(accountKey: string) {
  return `space_${normalizeAccountKey(accountKey)}_${Date.now()}`;
}

function getDefaultFamilySpaceName(userName?: string | null) {
  if (!userName) {
    return "המרחב המשפחתי שלי";
  }

  const firstName = userName.trim().split(" ").filter(Boolean)[0];
  return firstName ? `המרחב המשפחתי של ${firstName}` : "המרחב המשפחתי שלי";
}

function readFamilySpaces(accountKey: string): FamilySpace[] {
  if (typeof window === "undefined") {
    return [];
  }

  const storageKey = getScopedFamilySpaceStorageKey(getAccountSpacesKey(accountKey));
  const rawValue = window.localStorage.getItem(storageKey);

  if (!rawValue) {
    return [];
  }

  try {
    const parsedValue = JSON.parse(rawValue);
    return Array.isArray(parsedValue) ? (parsedValue as FamilySpace[]) : [];
  } catch {
    return [];
  }
}

function writeFamilySpaces(accountKey: string, spaces: FamilySpace[]) {
  const storageKey = getScopedFamilySpaceStorageKey(getAccountSpacesKey(accountKey));
  window.localStorage.setItem(storageKey, JSON.stringify(spaces));
}

export function getFamilySpaceEventName() {
  return familySpaceEventName;
}

export function getActiveFamilySpace(): FamilySpace | null {
  if (typeof window === "undefined") {
    return null;
  }

  const storageKey = getScopedFamilySpaceStorageKey(activeFamilySpaceStorageKey);
  const rawValue = window.localStorage.getItem(storageKey);

  if (!rawValue) {
    return null;
  }

  try {
    return JSON.parse(rawValue) as FamilySpace;
  } catch {
    const storageKey = getScopedFamilySpaceStorageKey(activeFamilySpaceStorageKey);
    window.localStorage.removeItem(storageKey);
    return null;
  }
}

export function ensureDefaultFamilySpace(
  accountKey: string,
  userName?: string | null
) {
  if (typeof window === "undefined") {
    return null;
  }

  const spaces = readFamilySpaces(accountKey);
  const existingSpace = spaces[0];

  if (existingSpace) {
    const storageKey = getScopedFamilySpaceStorageKey(activeFamilySpaceStorageKey);
    window.localStorage.setItem(storageKey, JSON.stringify(existingSpace));
    window.dispatchEvent(new CustomEvent(familySpaceEventName));
    return existingSpace;
  }

  const createdSpace: FamilySpace = {
    id: createSpaceId(accountKey),
    name: getDefaultFamilySpaceName(userName),
    ownerUserKey: normalizeAccountKey(accountKey),
    createdAt: new Date().toISOString(),
  };

  writeFamilySpaces(accountKey, [createdSpace]);
  const storageKey = getScopedFamilySpaceStorageKey(activeFamilySpaceStorageKey);
  window.localStorage.setItem(storageKey, JSON.stringify(createdSpace));
  window.dispatchEvent(new CustomEvent(familySpaceEventName));
  return createdSpace;
}

export function clearActiveFamilySpace() {
  if (typeof window === "undefined") {
    return;
  }

  const storageKey = getScopedFamilySpaceStorageKey(activeFamilySpaceStorageKey);
  window.localStorage.removeItem(storageKey);
  window.dispatchEvent(new CustomEvent(familySpaceEventName));
}
