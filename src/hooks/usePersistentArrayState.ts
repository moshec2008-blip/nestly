"use client";

import {
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  demoStorageScope,
  getActiveStorageUserScope,
  getScopedStorageKey,
  guestStorageScope,
  getStorageDataChangeEventName,
  getStorageScopeEventName,
  hasStoredValue,
  isUserScopedStorageKey,
  readStorageArray,
  writeStorage,
  type StorageValidator,
} from "@/utils/storage";

type PersistentArrayState<T> = readonly [
  T[],
  Dispatch<SetStateAction<T[]>>
];

export function usePersistentArrayState<T>(
  storageKey: string,
  initialValue: T[],
  itemValidator?: StorageValidator<T>
): PersistentArrayState<T> {
  const [items, setItems] = useState<T[]>(() => {
    if (isUserScopedStorageKey(storageKey)) {
      if (typeof window === "undefined") {
        return [];
      }

      if (!hasStoredValue(storageKey)) {
        const activeScope = getActiveStorageUserScope();
        return activeScope === demoStorageScope || activeScope === guestStorageScope
          ? initialValue
          : [];
      }

      return hasStoredValue(storageKey)
        ? readStorageArray(storageKey, [], itemValidator)
        : [];
    }

    return initialValue;
  });
  const [hasLoadedStorage, setHasLoadedStorage] = useState(false);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setItems(readStorageArray(storageKey, initialValue, itemValidator));
      setHasLoadedStorage(true);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [initialValue, itemValidator, storageKey]);

  useEffect(() => {
    function reloadScopedStorage() {
      const next = readStorageArray(storageKey, initialValue, itemValidator);
      // Keep the same array when nothing changed. A new identity would
      // trigger the write effect, which notifies every screen again — an
      // endless loop in which stale copies overwrite fresh saves.
      setItems((current) =>
        JSON.stringify(current) === JSON.stringify(next) ? current : next
      );
      setHasLoadedStorage(true);
    }

    function onDataChange(event: Event) {
      const changedKey = (event as CustomEvent<{ key?: string }>).detail?.key;

      if (changedKey && changedKey !== storageKey) {
        return;
      }

      reloadScopedStorage();
    }

    window.addEventListener(getStorageScopeEventName(), reloadScopedStorage);
    window.addEventListener(getStorageDataChangeEventName(), onDataChange);

    return () => {
      window.removeEventListener(getStorageScopeEventName(), reloadScopedStorage);
      window.removeEventListener(getStorageDataChangeEventName(), onDataChange);
    };
  }, [initialValue, itemValidator, storageKey]);

  useEffect(() => {
    if (!hasLoadedStorage) {
      return;
    }

    // Only write real changes; rewriting identical data re-notifies everyone.
    const scopedKey = getScopedStorageKey(storageKey);
    const serialized = JSON.stringify(items);

    if (scopedKey && window.localStorage.getItem(scopedKey) === serialized) {
      return;
    }

    writeStorage(storageKey, items);
  }, [hasLoadedStorage, items, storageKey]);

  return [items, setItems] as const;
}
