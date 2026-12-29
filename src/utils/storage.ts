/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutLogs } from '../types/workout';
import { logger } from './logger';

// Legacy prefixes kept strictly for migrating older sessions without data loss
const LEGACY_PREFIX_V1 = '__mtp_sec_v1__:';
const LEGACY_PREFIX_V2 = '__mtp_sec_v2__:';
const LEGACY_CIPHER_KEY = 'MTP_PRO_2026_PRIVATE_VAULT_KEY_#9812';
const LEGACY_SALT_KEY = '__mtp_device_vault_salt_v2__';

const sharedEncoder = new TextEncoder();
const sharedDecoder = new TextDecoder();
const LEGACY_KEY_BYTES = sharedEncoder.encode(LEGACY_CIPHER_KEY);

function getLegacyDeviceKeyBytes(): Uint8Array {
  try {
    if (typeof localStorage !== 'undefined') {
      const saltHex = localStorage.getItem(LEGACY_SALT_KEY);
      if (saltHex && saltHex.length >= 32) {
        return sharedEncoder.encode(`${LEGACY_CIPHER_KEY}::${saltHex}`);
      }
    }
  } catch {}
  return LEGACY_KEY_BYTES;
}

/**
 * Parses JSON while stripping dangerous prototype-pollution keys (__proto__, constructor, prototype)
 */
export function safeJsonParse<T>(rawJson: string): T {
  return JSON.parse(rawJson, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  }) as T;
}

/**
 * Decodes legacy XOR-obfuscated records from older versions if present.
 * Standard records are saved as clean JSON without client-side fake encryption.
 */
export function decodeLegacyIfEncrypted(stored: string): string {
  if (stored.startsWith(LEGACY_PREFIX_V2)) {
    try {
      const payload = stored.slice(LEGACY_PREFIX_V2.length);
      const sepIdx = payload.indexOf(':');
      if (sepIdx !== 16) return stored;
      const nonceHex = payload.slice(0, 16);
      const b64 = payload.slice(17);
      const nonceBytes = new Uint8Array(8);
      for (let j = 0; j < 8; j++) {
        nonceBytes[j] = parseInt(nonceHex.slice(j * 2, j * 2 + 2), 16) || 0;
      }
      const binary = atob(b64);
      const keyBytes = getLegacyDeviceKeyBytes();
      const keyLen = keyBytes.length;
      const len = binary.length;
      const out = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        const nonceByte = nonceBytes[i & 7] ^ ((i * 53) & 0xff);
        out[i] = binary.charCodeAt(i) ^ keyBytes[i % keyLen] ^ nonceByte;
      }
      return sharedDecoder.decode(out);
    } catch {
      return stored;
    }
  }

  if (stored.startsWith(LEGACY_PREFIX_V1)) {
    try {
      const b64 = stored.slice(LEGACY_PREFIX_V1.length);
      const binary = atob(b64);
      const keyLen = LEGACY_KEY_BYTES.length;
      const len = binary.length;
      const out = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        out[i] = binary.charCodeAt(i) ^ LEGACY_KEY_BYTES[i % keyLen] ^ ((i * 31) & 0xff);
      }
      return sharedDecoder.decode(out);
    } catch {
      return stored;
    }
  }

  return stored;
}

function isLegacyEncrypted(raw: string): boolean {
  return raw.startsWith(LEGACY_PREFIX_V2) || raw.startsWith(LEGACY_PREFIX_V1);
}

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

let persistentStorageGranted = false;
let persistentStorageInFlight: Promise<boolean> | null = null;

/**
 * Solicita ao navegador (iOS Safari/WebKit e Android Chrome) armazenamento persistente
 * para evitar limpeza automática de localStorage/IndexedDB após inatividade.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (persistentStorageGranted) return true;
  if (typeof navigator === 'undefined' || !navigator.storage) return false;
  if (persistentStorageInFlight) return persistentStorageInFlight;

  persistentStorageInFlight = (async () => {
    try {
      if (typeof navigator.storage.persisted === 'function') {
        const alreadyPersisted = await navigator.storage.persisted();
        if (alreadyPersisted) {
          persistentStorageGranted = true;
          return true;
        }
      }
      if (typeof navigator.storage.persist === 'function') {
        const granted = await navigator.storage.persist();
        if (granted) {
          persistentStorageGranted = true;
        }
        return Boolean(granted);
      }
      return false;
    } catch {
      return false;
    } finally {
      persistentStorageInFlight = null;
    }
  })();

  return persistentStorageInFlight;
}

/**
 * Tenta ativar armazenamento persistente no início e, caso o navegador exija gesto do usuário,
 * tenta novamente silenciosamente na primeira interação.
 */
export function bindPersistentStorageGuard(): () => void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.storage) {
    return () => {};
  }

  let disposed = false;
  let gestureListenerBound = false;

  const removeGestureListeners = () => {
    if (!gestureListenerBound) return;
    gestureListenerBound = false;
    window.removeEventListener('pointerdown', onFirstInteraction);
    window.removeEventListener('keydown', onFirstInteraction);
  };

  const onFirstInteraction = () => {
    removeGestureListeners();
    if (!disposed) {
      void requestPersistentStorage();
    }
  };

  void requestPersistentStorage().then((granted) => {
    if (disposed || granted) return;
    gestureListenerBound = true;
    window.addEventListener('pointerdown', onFirstInteraction, { passive: true, once: true });
    window.addEventListener('keydown', onFirstInteraction, { passive: true, once: true });
  });

  return () => {
    disposed = true;
    removeGestureListeners();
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

/**
 * Parses numeric strings supporting both dot (22.5) and Brazilian comma (22,5) decimal separators.
 */
export function parseDecimalNumber(val: string | number | undefined | null): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  if (typeof val !== 'string') return NaN;
  const normalized = val.trim().replace(',', '.');
  if (!normalized) return NaN;
  return parseFloat(normalized);
}

/**
 * Calculates total Volume Load (Sets * Reps * Weight in kg) for completed sets
 */
export function calculateVolumeLoad(logs: WorkoutLogs): number {
  let totalVolume = 0;
  Object.values(logs).forEach((entry) => {
    if (entry.done && entry.setType !== 'warmup') {
      const w = parseDecimalNumber(entry.weight) || 0;
      const r = parseInt(entry.reps, 10) || 0;
      if (w > 0 && r > 0) {
        totalVolume += w * r;
      }
    }
  });
  return Math.round(totalVolume);
}

/**
 * Estimates 1RM (One Rep Max) using standard Epley formula
 */
export function calculate1RM(
  weight: string | number,
  reps: string | number
): number | null {
  const w = parseDecimalNumber(weight);
  const r = typeof reps === 'number' ? reps : parseInt(reps, 10);
  if (isNaN(w) || isNaN(r) || w <= 0 || r <= 0) return null;

  if (r <= 1) return Math.round(w * 10) / 10;
  const cappedReps = Math.min(r, 30);
  const est = w * (1 + cappedReps / 30);
  return Math.round(est * 10) / 10;
}

/**
 * Estimates 6RM (~85% of 1RM) for hypertrophy working weight calibration
 */
export function calculate6RM(
  weight: string | number,
  reps: string | number
): number | null {
  const oneRm = calculate1RM(weight, reps);
  if (!oneRm || oneRm <= 0) return null;
  const sixRm = oneRm / (1 + 6 / 30);
  return Math.round(sixRm * 2) / 2;
}

/**
 * Estimates recommended weight for the next set based on current weight and reps
 */
export function estimateNextSetWeight(
  currentWeight: number,
  currentReps: number,
  targetReps = currentReps
): number | null {
  const oneRm = calculate1RM(currentWeight, currentReps);
  if (!oneRm || oneRm <= 0) return null;
  const safeTargetReps = Number.isFinite(targetReps)
    ? Math.min(30, Math.max(1, targetReps))
    : Math.min(30, Math.max(1, currentReps));
  const nextWeight = oneRm / (1 + safeTargetReps / 30);
  return Math.round(nextWeight * 2) / 2;
}

/**
 * Returns the Unix timestamp (ms) for Monday 00:00:00.000 of the current calendar week (local time).
 * Used uniformly across WorkoutContext, cloud sync, and notifications so weekly volume always matches.
 */
export function getStartOfCurrentWeekMs(referenceDate: Date = new Date()): number {
  const start = new Date(referenceDate);
  const day = start.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diffToMonday);
  start.setHours(0, 0, 0, 0);
  return start.getTime();
}
