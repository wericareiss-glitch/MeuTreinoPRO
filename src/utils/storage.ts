/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { logger } from './logger';
import {
  LEGACY_SALT_KEY,
  safeJsonParse,
  decodeLegacyIfEncrypted,
  isLegacyEncrypted,
} from './storage/legacyDecode';
import {
  requestPersistentStorage,
  bindPersistentStorageGuard,
} from './storage/persistentStorage';
import {
  parseDecimalNumber,
  calculateVolumeLoad,
  calculate1RM,
  calculate6RM,
  estimateNextSetWeight,
  getStartOfCurrentWeekMs,
} from './storage/workoutMath';

export {
  safeJsonParse,
  decodeLegacyIfEncrypted,
  requestPersistentStorage,
  bindPersistentStorageGuard,
  parseDecimalNumber,
  calculateVolumeLoad,
  calculate1RM,
  calculate6RM,
  estimateNextSetWeight,
  getStartOfCurrentWeekMs,
};

// ============================================================================
// IndexedDB Primary Offline Persistence Engine + Automatic localStorage Migration
// Eliminates the 5MB mobile localStorage ceiling for multi-year workout histories
// ============================================================================
const IDB_NAME = 'meutreino_pro_idb';
const IDB_VERSION = 2;
const IDB_STORE = 'kv_vault';
const IDB_MIGRATION_FLAG = 'meutreino_idb_migrated_v2';

// Heavy keys that grow indefinitely over months/years of workouts
const HEAVY_KEY_SUFFIXES = [
  '_sessions',
  '_history_logs',
  '_routines',
  '_measurements',
  '_current_logs',
  '_workout',
];

function isHeavyStorageKey(key: string): boolean {
  return HEAVY_KEY_SUFFIXES.some((suffix) => key.endsWith(suffix));
}

const APP_OWNED_KEY_PREFIXES = [
  'alex_',
  'meutreino_',
  'mtp_',
  'firebase_last_',
  'pwa_',
];

function isAppOwnedStorageKey(key: string): boolean {
  return APP_OWNED_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

const memoryCache = new Map<string, unknown>();
const pendingDiskWrites = new Map<string, unknown>();
const keysFromLocalStorage = new Set<string>();
const removedKeysDuringHydration = new Set<string>();
const writtenKeysDuringHydration = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let idbPromise: Promise<IDBDatabase | null> | null = null;
let idbHydrationPromise: Promise<void> | null = null;
let idbReady = false;
let idbHydrated = false;
let idbKeysCount = 0;

function cloneSafe<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  try {
    return typeof structuredClone === 'function'
      ? structuredClone(value)
      : (JSON.parse(JSON.stringify(value)) as T);
  } catch {
    return value;
  }
}

function openVaultDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (!idbPromise) {
    idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => {
          idbReady = true;
          resolve(req.result);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return idbPromise;
}

async function idbSet(key: string, encryptedPayload: string): Promise<void> {
  const db = await openVaultDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(encryptedPayload, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbRemove(key: string): Promise<void> {
  const db = await openVaultDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * When localStorage reaches its ~5MB mobile quota, evicts heavy keys from localStorage
 * (since they are safely persisted in IndexedDB + memoryCache) to make room for lightweight flags.
 */
function freeLocalStorageQuotaForKey(targetKey: string, encodedPayload: string): void {
  try {
    // Always persist the newest target payload to IndexedDB first
    idbSet(targetKey, encodedPayload).catch(() => {});

    const keysToEvict: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k !== targetKey && isHeavyStorageKey(k)) {
        keysToEvict.push(k);
      }
    }
    for (const heavyKey of keysToEvict) {
      const existingRaw = localStorage.getItem(heavyKey);
      if (existingRaw) {
        idbSet(heavyKey, existingRaw).catch(() => {});
        localStorage.removeItem(heavyKey);
        keysFromLocalStorage.delete(heavyKey);
      }
    }

    if (isHeavyStorageKey(targetKey)) {
      // Remove stale localStorage copy of targetKey first so it can never overwrite newer IndexedDB data on reload
      localStorage.removeItem(targetKey);
      keysFromLocalStorage.delete(targetKey);
      try {
        localStorage.setItem(targetKey, encodedPayload);
        keysFromLocalStorage.add(targetKey);
      } catch {
        // Leave out of localStorage; IndexedDB holds the authoritative newest value
      }
    } else {
      localStorage.setItem(targetKey, encodedPayload);
      keysFromLocalStorage.add(targetKey);
    }
  } catch {
    // Ensure stale copy of targetKey is removed if localStorage is full
    if (isHeavyStorageKey(targetKey)) {
      try {
        localStorage.removeItem(targetKey);
        keysFromLocalStorage.delete(targetKey);
      } catch {
        // Ignore removal errors
      }
    }
  }
}

const lastWrittenJsonByKey = new Map<string, string>();

function flushPendingWritesToLocalStorageSync(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (pendingDiskWrites.size === 0) return;

  const entries = Array.from(pendingDiskWrites.entries());
  pendingDiskWrites.clear();

  for (const [key, value] of entries) {
    try {
      const json = JSON.stringify(value);
      if (typeof json !== 'string') {
        lastWrittenJsonByKey.delete(key);
        continue;
      }
      if (lastWrittenJsonByKey.get(key) === json) continue;
      lastWrittenJsonByKey.set(key, json);
      // Dispara persistência assíncrona no IDB em melhor esforço
      idbSet(key, json).catch(() => {});
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(key, json);
          keysFromLocalStorage.add(key);
        } catch {
          freeLocalStorageQuotaForKey(key, json);
        }
      }
    } catch (e) {
      logger.warn(`Failed to sync-save storage key "${key}":`, e);
    }
  }
}

async function flushPendingWrites(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (idbHydrationPromise && !idbHydrated) {
    await idbHydrationPromise;
  }
  if (pendingDiskWrites.size === 0) return;

  const entries = Array.from(pendingDiskWrites.entries());
  pendingDiskWrites.clear();

  const idbPromises: Promise<void>[] = [];

  for (const [key, value] of entries) {
    try {
      const json = JSON.stringify(value);
      if (typeof json !== 'string') {
        lastWrittenJsonByKey.delete(key);
        continue;
      }
      if (lastWrittenJsonByKey.get(key) === json) continue;
      lastWrittenJsonByKey.set(key, json);
      // Armazenamento primário no IndexedDB (capacidade ilimitada offline)
      idbPromises.push(idbSet(key, json).catch(() => {}));
      try {
        localStorage.setItem(key, json);
        keysFromLocalStorage.add(key);
      } catch {
        // QuotaExceededError no localStorage: migra chaves pesadas para o IndexedDB
        freeLocalStorageQuotaForKey(key, json);
      }
    } catch (e) {
      logger.warn(`Failed to save storage key "${key}":`, e);
    }
  }

  await Promise.all(idbPromises);
}

/**
 * Migra dados legados e hidrata o cache em memória a partir do IndexedDB.
 */
async function migrateAndHydrateIndexedDB(): Promise<void> {
  const db = await openVaultDB();
  if (!db) {
    idbHydrated = true;
    return;
  }

  try {
    // 1. Migra chaves existentes do localStorage para o IndexedDB e aguarda txWrite.oncomplete antes de marcar flag
    const alreadyMigrated = localStorage.getItem(IDB_MIGRATION_FLAG);
    if (!alreadyMigrated) {
      await new Promise<void>((resolve) => {
        try {
          const txWrite = db.transaction(IDB_STORE, 'readwrite');
          const storeWrite = txWrite.objectStore(IDB_STORE);
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k || k === IDB_MIGRATION_FLAG || k === LEGACY_SALT_KEY || !isAppOwnedStorageKey(k)) continue;
            const raw = localStorage.getItem(k);
            if (raw) {
              const cleanJson = isLegacyEncrypted(raw) ? decodeLegacyIfEncrypted(raw) : raw;
              storeWrite.put(cleanJson, k);
              if (cleanJson !== raw) {
                try {
                  localStorage.setItem(k, cleanJson);
                } catch {}
              }
            }
          }
          txWrite.oncomplete = () => {
            try {
              localStorage.setItem(IDB_MIGRATION_FLAG, new Date().toISOString());
            } catch {
              // Ignore if quota full
            }
            resolve();
          };
          txWrite.onerror = () => resolve();
          txWrite.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    // 2. Hidrata memoryCache a partir do IndexedDB e decodifica eventuais entradas legadas
    await new Promise<void>((resolve) => {
      try {
        const txRead = db.transaction(IDB_STORE, 'readonly');
        const storeRead = txRead.objectStore(IDB_STORE);
        const getAllKeysReq = storeRead.getAllKeys();

        getAllKeysReq.onsuccess = () => {
          const keys = getAllKeysReq.result || [];
          idbKeysCount = keys.length;
          let hydratedNewData = false;
          let pendingCount = keys.length;

          const finishHydration = () => {
            idbHydrated = true;
            removedKeysDuringHydration.clear();
            writtenKeysDuringHydration.clear();
            // Só remove o salt legado depois de concluir a migração e decodificação de todas as chaves
            try {
              localStorage.removeItem(LEGACY_SALT_KEY);
            } catch {}
            if (hydratedNewData && typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('meutreino:idb-hydrated'));
            }
            resolve();
          };

          if (pendingCount === 0) {
            finishHydration();
            return;
          }

          const markDone = () => {
            pendingCount--;
            if (pendingCount <= 0) {
              finishHydration();
            }
          };

          keys.forEach((k) => {
            const keyStr = String(k);
            const getReq = storeRead.get(k);
            getReq.onsuccess = () => {
              const rawVal = getReq.result;
              if (removedKeysDuringHydration.has(keyStr)) {
                // Usuário removeu esta chave durante a hidratação — não ressuscitar do IDB
                idbRemove(keyStr).catch(() => {});
                markDone();
                return;
              }
              const isEmptyCollection = (v: unknown): boolean =>
                (Array.isArray(v) && v.length === 0) ||
                Boolean(
                  v &&
                    typeof v === 'object' &&
                    !Array.isArray(v) &&
                    Object.keys(v as Record<string, unknown>).length === 0
                );
              const writtenDuringHydration = writtenKeysDuringHydration.has(keyStr);
              const isEvictedHeavyEmptyPlaceholder =
                writtenDuringHydration &&
                isHeavyStorageKey(keyStr) &&
                !keysFromLocalStorage.has(keyStr) &&
                isEmptyCollection(memoryCache.get(keyStr));
              if (writtenDuringHydration && !isEvictedHeavyEmptyPlaceholder) {
                // Usuário já gravou dados mais recentes nesta sessão — não sobrescrever com IDB antigo
                markDone();
                return;
              }
              if (typeof rawVal === 'string') {
                try {
                  const wasEncrypted = isLegacyEncrypted(rawVal);
                  const decoded = wasEncrypted ? decodeLegacyIfEncrypted(rawVal) : rawVal;
                  if (wasEncrypted && decoded !== rawVal) {
                    idbSet(keyStr, decoded).catch(() => {});
                  }
                  const parsed = safeJsonParse<unknown>(decoded);
                  const hadLocalStorageCopy = keysFromLocalStorage.has(keyStr);
                  if (!memoryCache.has(keyStr)) {
                    memoryCache.set(keyStr, parsed);
                    hydratedNewData = true;
                  } else if (isHeavyStorageKey(keyStr) && !hadLocalStorageCopy) {
                    // Se o localStorage não tinha essa chave pesada (foi expulsa por cota) e o app criou um default antes do IDB terminar,
                    // preserva os dados reais do IndexedDB e cancela a escrita pendente do default!
                    const isParsedNonEmpty =
                      (Array.isArray(parsed) && parsed.length > 0) ||
                      (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0);
                    if (isParsedNonEmpty) {
                      memoryCache.set(keyStr, parsed);
                      pendingDiskWrites.delete(keyStr);
                      hydratedNewData = true;
                    }
                  }
                } catch {
                  // Ignore malformed entry
                }
              }
              markDone();
            };
            getReq.onerror = () => {
              markDone();
            };
          });
        };
        getAllKeysReq.onerror = () => {
          idbHydrated = true;
          resolve();
        };
      } catch {
        idbHydrated = true;
        resolve();
      }
    });
  } catch {
    idbHydrated = true;
  }
}

if (typeof window !== 'undefined') {
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        // flushPendingWritesToLocalStorageSync persiste sincronamente no localStorage e dispara idbSet para cada chave pendente
        flushPendingWritesToLocalStorageSync();
      }
    });
  }
  window.addEventListener('pagehide', () => {
    flushPendingWritesToLocalStorageSync();
  });
  window.addEventListener('beforeunload', () => {
    flushPendingWritesToLocalStorageSync();
  });
  idbHydrationPromise = migrateAndHydrateIndexedDB().catch(() => {
    idbHydrated = true;
    removedKeysDuringHydration.clear();
    writtenKeysDuringHydration.clear();
  });
}

export function isIdbHydrated(): boolean {
  return idbHydrated;
}

export function waitForIdbHydration(): Promise<void> {
  if (idbHydrated || !idbHydrationPromise) {
    return Promise.resolve();
  }
  return idbHydrationPromise;
}

export function getIndexedDBStatus(): {
  isReady: boolean;
  cachedKeysCount: number;
  idbKeysCount: number;
} {
  return {
    isReady: idbReady,
    cachedKeysCount: memoryCache.size,
    idbKeysCount: Math.max(idbKeysCount, memoryCache.size),
  };
}

/**
 * Ponto unificado e seguro de persistência local apoiado por IndexedDB + cache síncrono em memória.
 * Dados sensíveis de autenticação e permissões são validados no servidor (Firebase / Google Auth).
 */
export const safeStorage = {
  get<T>(key: string, defaultValue: T): T {
    if (memoryCache.has(key)) {
      return cloneSafe(memoryCache.get(key) as T);
    }
    if (typeof localStorage === 'undefined') {
      return defaultValue;
    }
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return defaultValue;
      const isEncrypted = isLegacyEncrypted(raw);
      const decoded = isEncrypted ? decodeLegacyIfEncrypted(raw) : raw;
      const parsed = safeJsonParse<T>(decoded);
      keysFromLocalStorage.add(key);
      memoryCache.set(key, parsed);

      // Se estava no formato legado com ofuscação, converte imediatamente para JSON limpo
      if (isEncrypted) {
        try {
          localStorage.setItem(key, decoded);
        } catch {
          // Ignore quota errors on upgrade
        }
      }
      idbSet(key, decoded).catch(() => {});
      return cloneSafe(parsed);
    } catch (e) {
      logger.warn(`Failed to read storage key "${key}":`, e);
      return defaultValue;
    }
  },

  set<T>(key: string, value: T): void {
    if (value === undefined) {
      this.remove(key);
      return;
    }
    const clonedValue = cloneSafe(value);
    if (!idbHydrated) {
      writtenKeysDuringHydration.add(key);
    }
    removedKeysDuringHydration.delete(key);
    memoryCache.set(key, clonedValue);
    pendingDiskWrites.set(key, clonedValue);

    const isHighFreqKey = key.endsWith('_current_logs') || key.endsWith('_workout_notes');
    const delayMs = isHighFreqKey ? 240 : 80;
    if (isHighFreqKey && flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!flushTimer) {
      flushTimer = setTimeout(flushPendingWrites, delayMs);
    }
  },

  remove(key: string): void {
    if (!idbHydrated) {
      removedKeysDuringHydration.add(key);
      writtenKeysDuringHydration.delete(key);
    }
    keysFromLocalStorage.delete(key);
    memoryCache.delete(key);
    pendingDiskWrites.delete(key);
    lastWrittenJsonByKey.delete(key);
    idbRemove(key).catch(() => {});
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      }
    } catch (e) {
      logger.warn(`Failed to remove storage key "${key}":`, e);
    }
  },

  keys(prefix?: string): string[] {
    const keySet = new Set<string>();
    memoryCache.forEach((_val, k) => {
      if (!prefix || k.startsWith(prefix)) keySet.add(k);
    });
    try {
      if (typeof localStorage !== 'undefined') {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (!prefix || k.startsWith(prefix))) keySet.add(k);
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return Array.from(keySet);
  },

  removeByPrefix(prefix: string): void {
    if (!prefix) return;
    const matched = this.keys(prefix);
    matched.forEach((k) => this.remove(k));
    // Also purge any matching keys directly from IndexedDB even if not yet cached in memory
    openVaultDB()
      .then((db) => {
        if (!db) return;
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          const store = tx.objectStore(IDB_STORE);
          const req = store.getAllKeys();
          req.onsuccess = () => {
            const allKeys = req.result || [];
            allKeys.forEach((k) => {
              const keyStr = String(k);
              if (keyStr.startsWith(prefix)) {
                store.delete(k);
              }
            });
          };
        } catch {
          // Ignore IDB errors
        }
      })
      .catch(() => {});
  },

  flush(): Promise<void> {
    return flushPendingWrites();
  },
};
