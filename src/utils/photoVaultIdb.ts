/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Dedicated IndexedDB binary photo vault for body progress check-in photos.
 * Keeps localStorage lean by replacing multi-hundred-KB base64 strings with tiny `idb-photo:` pointers.
 */

import { BodyMeasurement } from '../types/workout';

export const PHOTO_VAULT_DB_NAME = 'meutreino_progress_photos_idb';
export const PHOTO_VAULT_DB_VERSION = 1;
export const PHOTO_VAULT_STORE = 'photos';
export const PHOTO_REF_PREFIX = 'idb-photo:';
export const IDB_PHOTO_SOFT_BUDGET_BYTES = 50_000_000; // 50 MB generous IndexedDB budget

export type PhotoSlot = 'front' | 'back' | 'side';

const PHOTO_SLOTS: ReadonlyArray<{ slot: PhotoSlot; field: 'photoFront' | 'photoBack' | 'photoSide' }> = [
  { slot: 'front', field: 'photoFront' },
  { slot: 'back', field: 'photoBack' },
  { slot: 'side', field: 'photoSide' },
];

interface StoredPhotoRecord {
  key: string;
  userId: string;
  measurementId: string;
  slot: PhotoSlot;
  blob?: Blob;
  dataUrl?: string;
  mimeType: string;
  bytes: number;
  updatedAt: string;
}

const MAX_MEMORY_PHOTO_CACHE_ENTRIES = 36;
const memoryPhotoCache = new Map<string, string>();
const memoryPhotoBytes = new Map<string, number>();
let vaultDbPromise: Promise<IDBDatabase | null> | null = null;
let cachedDbInstance: IDBDatabase | null = null;

function setMemoryPhotoCacheLru(key: string, dataUrl: string): void {
  if (memoryPhotoCache.has(key)) {
    memoryPhotoCache.delete(key);
  }
  memoryPhotoCache.set(key, dataUrl);
  while (memoryPhotoCache.size > MAX_MEMORY_PHOTO_CACHE_ENTRIES) {
    const oldestKey = memoryPhotoCache.keys().next().value;
    if (oldestKey === undefined) break;
    memoryPhotoCache.delete(oldestKey);
  }
}

function getMemoryPhotoCacheLru(key: string): string | undefined {
  const hit = memoryPhotoCache.get(key);
  if (hit !== undefined) {
    memoryPhotoCache.delete(key);
    memoryPhotoCache.set(key, hit);
  }
  return hit;
}

function buildVaultKey(userId: string, measurementId: string, slot: PhotoSlot): string {
  return `${userId}::${measurementId}::${slot}`;
}

export function makePhotoRef(measurementId: string, slot: PhotoSlot): string {
  return `${PHOTO_REF_PREFIX}${measurementId}:${slot}`;
}

export function isIdbPhotoRef(val?: string | null): val is `idb-photo:${string}` {
  return typeof val === 'string' && val.startsWith(PHOTO_REF_PREFIX);
}

export function isInlineDataUrlPhoto(val?: string | null): val is string {
  return typeof val === 'string' && val.startsWith('data:image/');
}

export function parsePhotoRef(ref: string): { measurementId: string; slot: PhotoSlot } | null {
  if (!isIdbPhotoRef(ref)) return null;
  const body = ref.slice(PHOTO_REF_PREFIX.length);
  const lastColon = body.lastIndexOf(':');
  if (lastColon <= 0) return null;
  const measurementId = body.slice(0, lastColon);
  const slot = body.slice(lastColon + 1) as PhotoSlot;
  if (slot !== 'front' && slot !== 'back' && slot !== 'side') return null;
  return { measurementId, slot };
}

export function isPhotoVaultIndexedDbSupported(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  if (typeof Blob === 'undefined' || !dataUrl.startsWith('data:')) return null;
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(5, commaIdx);
    const mimeMatch = header.match(/^([^;]+)/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/webp';
    const isBase64 = header.includes(';base64');
    const payload = dataUrl.slice(commaIdx + 1);
    if (isBase64) {
      const binary = atob(payload);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mimeType });
    }
    return new Blob([decodeURIComponent(payload)], { type: mimeType });
  } catch {
    return null;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to decode photo blob'));
        }
      };
      reader.onerror = () => reject(reader.error || new Error('FileReader error'));
      reader.readAsDataURL(blob);
      return;
    }

    blob
      .arrayBuffer()
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        const chunkSize = 0x8000;
        let binary = '';
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        const mime = blob.type || 'image/webp';
        resolve(`data:${mime};base64,${btoa(binary)}`);
      })
      .catch(reject);
  });
}

function openPhotoVaultDB(): Promise<IDBDatabase | null> {
  if (!isPhotoVaultIndexedDbSupported()) {
    return Promise.resolve(null);
  }
  if (cachedDbInstance) {
    return Promise.resolve(cachedDbInstance);
  }
  if (!vaultDbPromise) {
    vaultDbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(PHOTO_VAULT_DB_NAME, PHOTO_VAULT_DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(PHOTO_VAULT_STORE)) {
            db.createObjectStore(PHOTO_VAULT_STORE, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => {
          cachedDbInstance = req.result;
          cachedDbInstance.onclose = () => {
            cachedDbInstance = null;
            vaultDbPromise = null;
          };
          resolve(cachedDbInstance);
        };
        req.onerror = () => {
          vaultDbPromise = null;
          resolve(null);
        };
      } catch {
        vaultDbPromise = null;
        resolve(null);
      }
    });
  }
  return vaultDbPromise;
}

async function putPhotoRecord(
  userId: string,
  measurementId: string,
  slot: PhotoSlot,
  dataUrl: string
): Promise<boolean> {
  const key = buildVaultKey(userId, measurementId, slot);
  const blob = dataUrlToBlob(dataUrl);
  const mimeMatch = dataUrl.match(/^data:([^;]+);/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/webp';
  const bytes = blob ? blob.size : dataUrl.length;

  setMemoryPhotoCacheLru(key, dataUrl);
  memoryPhotoBytes.set(key, bytes);

  const db = await openPhotoVaultDB();
  if (!db) return false;

  const record: StoredPhotoRecord = {
    key,
    userId,
    measurementId,
    slot,
    ...(blob ? { blob } : { dataUrl }),
    mimeType,
    bytes,
    updatedAt: new Date().toISOString(),
  };

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(PHOTO_VAULT_STORE, 'readwrite');
      tx.objectStore(PHOTO_VAULT_STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function getPhotoDataUrlFromIdb(
  userId: string,
  measurementId: string,
  slot: PhotoSlot
): Promise<string | undefined> {
  const key = buildVaultKey(userId, measurementId, slot);
  const cached = getMemoryPhotoCacheLru(key);
  if (cached) return cached;

  const db = await openPhotoVaultDB();
  if (!db) return undefined;

  const record = await new Promise<StoredPhotoRecord | undefined>((resolve) => {
    try {
      const tx = db.transaction(PHOTO_VAULT_STORE, 'readonly');
      const req = tx.objectStore(PHOTO_VAULT_STORE).get(key);
      req.onsuccess = () => resolve(req.result as StoredPhotoRecord | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });

  if (!record) return undefined;

  let resolvedUrl: string | undefined;
  if (typeof record.dataUrl === 'string' && record.dataUrl.startsWith('data:')) {
    resolvedUrl = record.dataUrl;
  } else if (record.blob) {
    try {
      resolvedUrl = await blobToDataUrl(record.blob);
    } catch {
      resolvedUrl = undefined;
    }
  }

  if (resolvedUrl) {
    setMemoryPhotoCacheLru(key, resolvedUrl);
    memoryPhotoBytes.set(key, record.bytes || resolvedUrl.length);
  }
  return resolvedUrl;
}

async function deletePhotoRecord(
  userId: string,
  measurementId: string,
  slot: PhotoSlot
): Promise<void> {
  const key = buildVaultKey(userId, measurementId, slot);
  memoryPhotoCache.delete(key);
  memoryPhotoBytes.delete(key);

  const db = await openPhotoVaultDB();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(PHOTO_VAULT_STORE, 'readwrite');
      tx.objectStore(PHOTO_VAULT_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Returns cached byte size for a photo slot (or estimates from dataUrl length).
 */
export function getCachedPhotoBytes(
  userId: string | null | undefined,
  measurementId: string,
  slot: PhotoSlot,
  value?: string
): number {
  if (userId) {
    const cachedBytes = memoryPhotoBytes.get(buildVaultKey(userId, measurementId, slot));
    if (typeof cachedBytes === 'number' && cachedBytes > 0) {
      return cachedBytes;
    }
  }
  if (isInlineDataUrlPhoto(value)) {
    const commaIdx = value.indexOf(',');
    const b64Len = commaIdx >= 0 ? value.length - commaIdx - 1 : value.length;
    return Math.round((b64Len * 3) / 4);
  }
  return 0;
}

/**
 * Persists a measurement's progress photos to IndexedDB (binary Blob) and returns a
 * lightweight copy where inline base64 photo fields are replaced with `idb-photo:` pointers.
 * Falls back gracefully to keeping inline dataUrls if IndexedDB is unavailable.
 */
export async function saveMeasurementPhotosToIdb(
  userId: string,
  measurement: BodyMeasurement
): Promise<BodyMeasurement> {
  if (!userId || !measurement.id) return measurement;

  const stripped: BodyMeasurement = { ...measurement };
  const idbSupported = isPhotoVaultIndexedDbSupported();

  for (const { slot, field } of PHOTO_SLOTS) {
    const val = measurement[field];
    if (isInlineDataUrlPhoto(val)) {
      const storedInIdb = await putPhotoRecord(userId, measurement.id, slot, val);
      if (storedInIdb && idbSupported) {
        stripped[field] = makePhotoRef(measurement.id, slot);
      }
    } else if (isIdbPhotoRef(val)) {
      // Keep existing pointer intact
      stripped[field] = val;
    } else if (val === undefined) {
      // Remove stale photo slot if cleared on update
      await deletePhotoRecord(userId, measurement.id, slot);
    }
  }

  return stripped;
}

/**
 * Batch-saves photos for multiple measurements into IndexedDB and returns the lightweight
 * stripped list suitable for localStorage / safeStorage persistence.
 */
export async function saveMeasurementsPhotosBatchToIdb(
  userId: string,
  measurements: BodyMeasurement[]
): Promise<BodyMeasurement[]> {
  if (!userId || measurements.length === 0) return measurements;
  return Promise.all(measurements.map((m) => saveMeasurementPhotosToIdb(userId, m)));
}

/**
 * Synchronously strips inline base64 photos into `idb-photo:` pointers when IndexedDB is supported,
 * while priming the in-memory cache and kicking off background IndexedDB persistence.
 */
export function stripMeasurementsPhotosForStorageSync(
  userId: string,
  measurements: BodyMeasurement[]
): BodyMeasurement[] {
  if (!userId || !isPhotoVaultIndexedDbSupported()) {
    return measurements;
  }

  return measurements.map((m) => {
    let changed = false;
    const next: BodyMeasurement = { ...m };
    for (const { slot, field } of PHOTO_SLOTS) {
      const val = m[field];
      if (isInlineDataUrlPhoto(val)) {
        const key = buildVaultKey(userId, m.id, slot);
        if (memoryPhotoCache.get(key) !== val) {
          setMemoryPhotoCacheLru(key, val);
          const commaIdx = val.indexOf(',');
          const b64Len = commaIdx >= 0 ? val.length - commaIdx - 1 : val.length;
          memoryPhotoBytes.set(key, Math.round((b64Len * 3) / 4));
          void putPhotoRecord(userId, m.id, slot, val);
        }
        next[field] = makePhotoRef(m.id, slot);
        changed = true;
      }
    }
    return changed ? next : m;
  });
}

/**
 * Synchronously hydrates any `idb-photo:` references that are already warm in memory cache.
 */
export function hydrateMeasurementsSyncFromCache(
  userId: string,
  measurements: BodyMeasurement[]
): BodyMeasurement[] {
  if (!userId || measurements.length === 0) return measurements;

  return measurements.map((m) => {
    let changed = false;
    const next: BodyMeasurement = { ...m };
    for (const { slot, field } of PHOTO_SLOTS) {
      const val = m[field];
      if (isIdbPhotoRef(val)) {
        const parsed = parsePhotoRef(val);
        const targetId = parsed?.measurementId || m.id;
        const targetSlot = parsed?.slot || slot;
        const cached = getMemoryPhotoCacheLru(buildVaultKey(userId, targetId, targetSlot));
        if (cached) {
          next[field] = cached;
          changed = true;
        }
      }
    }
    return changed ? next : m;
  });
}

/**
 * Resolves a single measurement's `idb-photo:` pointers into full data URLs from IndexedDB.
 */
export async function resolveSingleMeasurementPhotosFromIdb(
  userId: string,
  measurement: BodyMeasurement
): Promise<BodyMeasurement> {
  if (!userId || !measurement.id) return measurement;

  let changed = false;
  const resolved: BodyMeasurement = { ...measurement };

  for (const { slot, field } of PHOTO_SLOTS) {
    const val = measurement[field];
    if (isIdbPhotoRef(val)) {
      const parsed = parsePhotoRef(val);
      const targetId = parsed?.measurementId || measurement.id;
      const targetSlot = parsed?.slot || slot;
      const dataUrl = await getPhotoDataUrlFromIdb(userId, targetId, targetSlot);
      if (dataUrl) {
        resolved[field] = dataUrl;
        changed = true;
      } else {
        // Unresolvable pointer should not leak into <img src="idb-photo:...">
        resolved[field] = undefined;
        changed = true;
      }
    }
  }

  return changed ? resolved : measurement;
}

/**
 * Hydrates all measurements from IndexedDB AND transparently migrates any legacy inline
 * base64 photos found in localStorage into the dedicated IndexedDB photo vault.
 */
export async function hydrateMeasurementsWithIdbPhotos(
  userId: string,
  measurements: BodyMeasurement[]
): Promise<{
  hydrated: BodyMeasurement[];
  strippedForStorage: BodyMeasurement[];
  migratedCount: number;
  resolvedFromIdbCount: number;
}> {
  if (!userId || measurements.length === 0) {
    return {
      hydrated: measurements,
      strippedForStorage: measurements,
      migratedCount: 0,
      resolvedFromIdbCount: 0,
    };
  }

  const idbSupported = isPhotoVaultIndexedDbSupported();
  let migratedCount = 0;
  let resolvedFromIdbCount = 0;

  const hydrated: BodyMeasurement[] = [];
  const strippedForStorage: BodyMeasurement[] = [];

  for (const m of measurements) {
    const hydratedItem: BodyMeasurement = { ...m };
    const strippedItem: BodyMeasurement = { ...m };

    for (const { slot, field } of PHOTO_SLOTS) {
      const val = m[field];
      if (isInlineDataUrlPhoto(val)) {
        // Legacy inline base64 photo in localStorage -> migrate into IndexedDB!
        const saved = await putPhotoRecord(userId, m.id, slot, val);
        hydratedItem[field] = val;
        if (saved && idbSupported) {
          strippedItem[field] = makePhotoRef(m.id, slot);
          migratedCount += 1;
        } else {
          strippedItem[field] = val;
        }
      } else if (isIdbPhotoRef(val)) {
        const parsed = parsePhotoRef(val);
        const targetId = parsed?.measurementId || m.id;
        const targetSlot = parsed?.slot || slot;
        const dataUrl = await getPhotoDataUrlFromIdb(userId, targetId, targetSlot);
        if (dataUrl) {
          hydratedItem[field] = dataUrl;
          strippedItem[field] = makePhotoRef(targetId, targetSlot);
          resolvedFromIdbCount += 1;
        } else {
          hydratedItem[field] = undefined;
          strippedItem[field] = undefined;
        }
      }
    }

    hydrated.push(hydratedItem);
    strippedForStorage.push(strippedItem);
  }

  return {
    hydrated,
    strippedForStorage,
    migratedCount,
    resolvedFromIdbCount,
  };
}

/**
 * Deletes all 3 photo slots for a single measurement from IndexedDB and memory cache.
 */
export async function deleteMeasurementPhotosFromIdb(
  userId: string,
  measurementId: string
): Promise<void> {
  if (!userId || !measurementId) return;
  await Promise.all(
    PHOTO_SLOTS.map(({ slot }) => deletePhotoRecord(userId, measurementId, slot))
  );
}

/**
 * Migrates all stored progress photos from one userId namespace to another
 * (e.g., when linking a guest/local account to a Google account).
 * Updates the in-memory cache synchronously and migrates IndexedDB records asynchronously.
 */
export async function migrateUserPhotosInIdb(
  oldUserId: string,
  newUserId: string,
  preserveExistingTarget = false
): Promise<number> {
  if (!oldUserId || !newUserId || oldUserId === newUserId) return 0;

  const oldPrefix = `${oldUserId}::`;
  const newPrefix = `${newUserId}::`;
  let migratedCount = 0;

  for (const [key, dataUrl] of Array.from(memoryPhotoCache.entries())) {
    if (key.startsWith(oldPrefix)) {
      const targetKey = `${newPrefix}${key.slice(oldPrefix.length)}`;
      if (!preserveExistingTarget || !memoryPhotoCache.has(targetKey)) {
        memoryPhotoCache.set(targetKey, dataUrl);
        const bytes = memoryPhotoBytes.get(key);
        if (bytes !== undefined) {
          memoryPhotoBytes.set(targetKey, bytes);
        }
        migratedCount += 1;
      }
      memoryPhotoCache.delete(key);
      memoryPhotoBytes.delete(key);
    }
  }

  const db = await openPhotoVaultDB();
  if (!db) return migratedCount;

  const idbMigrated = await new Promise<number>((resolve) => {
    try {
      const tx = db.transaction(PHOTO_VAULT_STORE, 'readwrite');
      const store = tx.objectStore(PHOTO_VAULT_STORE);
      const req = store.getAll();
      let moved = 0;

      req.onsuccess = () => {
        const records = (req.result || []) as StoredPhotoRecord[];
        const existingTargetKeys = new Set<string>();
        if (preserveExistingTarget) {
          for (const rec of records) {
            if (rec && typeof rec.key === 'string' && rec.key.startsWith(newPrefix)) {
              existingTargetKeys.add(rec.key);
            }
          }
        }
        for (const rec of records) {
          if (!rec || typeof rec.key !== 'string' || !rec.key.startsWith(oldPrefix)) continue;
          const targetKey = `${newPrefix}${rec.key.slice(oldPrefix.length)}`;
          if (!preserveExistingTarget || !existingTargetKeys.has(targetKey)) {
            store.put({
              ...rec,
              key: targetKey,
              userId: newUserId,
            });
            moved += 1;
          }
          store.delete(rec.key);
        }
      };

      tx.oncomplete = () => resolve(moved);
      tx.onerror = () => resolve(0);
      tx.onabort = () => resolve(0);
    } catch {
      resolve(0);
    }
  });

  return Math.max(migratedCount, idbMigrated);
}

/**
 * Purges every stored photo belonging to a user (e.g. on profile deletion).
 */
export async function clearUserPhotosFromIdb(userId: string): Promise<void> {
  if (!userId) return;
  const prefix = `${userId}::`;
  for (const key of Array.from(memoryPhotoCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryPhotoCache.delete(key);
      memoryPhotoBytes.delete(key);
    }
  }

  const db = await openPhotoVaultDB();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(PHOTO_VAULT_STORE, 'readwrite');
      const store = tx.objectStore(PHOTO_VAULT_STORE);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = req.result || [];
        for (const k of keys) {
          if (String(k).startsWith(prefix)) {
            store.delete(k);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Test-only reset helper to clear in-memory caches and cached DB handle between unit tests.
 */
export function _resetPhotoVaultForTesting(): void {
  memoryPhotoCache.clear();
  memoryPhotoBytes.clear();
  if (cachedDbInstance) {
    try {
      cachedDbInstance.close();
    } catch {
      // ignore
    }
  }
  cachedDbInstance = null;
  vaultDbPromise = null;
}
