import {
  getActiveStorageUserScope,
  readStorageArray,
  writeStorage,
  type StorageValidator,
} from "@/utils/storage";

export type ScopedStorageService = {
  read<T>(key: string, fallback: T, validator?: StorageValidator<T>): T;
  write<T>(key: string, value: T): boolean;
  remove(key: string): boolean;
  readArray<T>(key: string, fallback: T[], validator?: StorageValidator<T>): T[];
};

export function createScopedStorageService(): ScopedStorageService {
  return {
    read<T>(key: string, fallback: T, validator?: StorageValidator<T>): T {
      const scopedKey = resolveScopedKey(key);
      return scopedKey
        ? readStorageValue<T>(scopedKey, fallback, validator)
        : fallback;
    },
    write<T>(key: string, value: T): boolean {
      const scopedKey = resolveScopedKey(key);
      return scopedKey ? writeStorage(scopedKey, value) : false;
    },
    remove(key: string): boolean {
      const scopedKey = resolveScopedKey(key);

      if (!scopedKey || typeof window === "undefined") {
        return false;
      }

      window.localStorage.removeItem(scopedKey);
      return true;
    },
    readArray<T>(key: string, fallback: T[], validator?: StorageValidator<T>): T[] {
      const scopedKey = resolveScopedKey(key);
      return scopedKey
        ? readStorageArray(scopedKey, fallback, validator)
        : fallback;
    },
  };
}

function resolveScopedKey(key: string) {
  const scope = getActiveStorageUserScope();

  if (!scope) {
    return key;
  }

  if (key.startsWith("nestly:")) {
    return key;
  }

  return `nestly:${scope}:${key}`;
}

function readStorageValue<T>(
  key: string,
  fallback: T,
  validator?: StorageValidator<T>
): T {
  if (typeof window === "undefined") {
    return fallback;
  }

  const rawValue = window.localStorage.getItem(key);

  if (!rawValue) {
    return fallback;
  }

  try {
    const parsedValue = JSON.parse(rawValue) as unknown;

    if (validator && !validator(parsedValue)) {
      return fallback;
    }

    return parsedValue as T;
  } catch {
    return fallback;
  }
}
