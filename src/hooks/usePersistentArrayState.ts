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
      setItems(readStorageArray(storageKey, initialValue, itemValidator));
      setHasLoadedStorage(true);
    }

    window.addEventListener(getStorageScopeEventName(), reloadScopedStorage);
    window.addEventListener(getStorageDataChangeEventName(), reloadScopedStorage);

    return () => {
      window.removeEventListener(getStorageScopeEventName(), reloadScopedStorage);
      window.removeEventListener(
        getStorageDataChangeEventName(),
        reloadScopedStorage
      );
    };
  }, [initialValue, itemValidator, storageKey]);

  useEffect(() => {
    if (!hasLoadedStorage) {
      return;
    }

    writeStorage(storageKey, items);
  }, [hasLoadedStorage, items, storageKey]);

  return [items, setItems] as const;
}
