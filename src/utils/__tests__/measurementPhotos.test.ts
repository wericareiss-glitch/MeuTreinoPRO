import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  getLocalOnlyPhotosKey,
  getLocalOnlyPhotosPref,
  setLocalOnlyPhotosPref,
  estimateMeasurementsPhotoBytes,
  formatPhotoByteSize,
  preserveLocalMeasurementPhotos,
  getEffectivePhotoBudgetBytes,
  LOCAL_PHOTO_SOFT_BUDGET_BYTES,
  IDB_PHOTO_SOFT_BUDGET_BYTES,
} from '../measurementPhotos';
import {
  saveMeasurementPhotosToIdb,
  hydrateMeasurementsWithIdbPhotos,
  resolveSingleMeasurementPhotosFromIdb,
  deleteMeasurementPhotosFromIdb,
  clearUserPhotosFromIdb,
  migrateUserPhotosInIdb,
  isIdbPhotoRef,
  makePhotoRef,
  _resetPhotoVaultForTesting,
} from '../photoVaultIdb';
import { safeStorage } from '../storage';
import { BodyMeasurement } from '../../types/workout';

function installMockIndexedDB() {
  const stores = new Map<string, Map<string, unknown>>();
  const originalIdb = (globalThis as { indexedDB?: unknown }).indexedDB;

  const mockIdb = {
    open: (_name: string, _version?: number) => {
      const req: Record<string, unknown> = {
        result: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };

      const db = {
        objectStoreNames: {
          contains: (storeName: string) => stores.has(storeName),
        },
        createObjectStore: (storeName: string) => {
          if (!stores.has(storeName)) {
            stores.set(storeName, new Map());
          }
          return {};
        },
        close: () => {},
        transaction: (storeName: string) => {
          if (!stores.has(storeName)) {
            stores.set(storeName, new Map());
          }
          const storeMap = stores.get(storeName)!;
          const tx: Record<string, unknown> = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore: () => ({
              put: (record: { key: string }) => {
                storeMap.set(record.key, record);
                queueMicrotask(() => {
                  if (typeof tx.oncomplete === 'function') (tx.oncomplete as () => void)();
                });
                return {};
              },
              get: (key: string) => {
                const getReq: Record<string, unknown> = {
                  result: storeMap.get(key),
                  onsuccess: null,
                  onerror: null,
                };
                queueMicrotask(() => {
                  if (typeof getReq.onsuccess === 'function') (getReq.onsuccess as () => void)();
                });
                return getReq;
              },
              delete: (key: string) => {
                storeMap.delete(key);
                queueMicrotask(() => {
                  if (typeof tx.oncomplete === 'function') (tx.oncomplete as () => void)();
                });
                return {};
              },
              getAllKeys: () => {
                const keysReq: Record<string, unknown> = {
                  result: Array.from(storeMap.keys()),
                  onsuccess: null,
                  onerror: null,
                };
                queueMicrotask(() => {
                  if (typeof keysReq.onsuccess === 'function') (keysReq.onsuccess as () => void)();
                  if (typeof tx.oncomplete === 'function') (tx.oncomplete as () => void)();
                });
                return keysReq;
              },
              getAll: () => {
                const allReq: Record<string, unknown> = {
                  result: Array.from(storeMap.values()),
                  onsuccess: null,
                  onerror: null,
                };
                queueMicrotask(() => {
                  if (typeof allReq.onsuccess === 'function') (allReq.onsuccess as () => void)();
                  if (typeof tx.oncomplete === 'function') (tx.oncomplete as () => void)();
                });
                return allReq;
              },
            }),
          };
          return tx;
        },
      };

      req.result = db;
      queueMicrotask(() => {
        if (typeof req.onupgradeneeded === 'function') (req.onupgradeneeded as () => void)();
        if (typeof req.onsuccess === 'function') (req.onsuccess as () => void)();
      });

      return req;
    },
  };

  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    writable: true,
    value: mockIdb,
  });

  return {
    stores,
    restore: () => {
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        writable: true,
        value: originalIdb,
      });
    },
  };
}

describe('measurementPhotos utilities & IndexedDB photo vault', () => {
  const userId = 'test_user_photos';

  beforeEach(() => {
    safeStorage.remove(getLocalOnlyPhotosKey(userId));
    _resetPhotoVaultForTesting();
  });

  afterEach(() => {
    _resetPhotoVaultForTesting();
  });

  it('persists and reads local-only photos preference per user', () => {
    expect(getLocalOnlyPhotosPref(userId)).toBe(false);
    setLocalOnlyPhotosPref(userId, true);
    expect(getLocalOnlyPhotosPref(userId)).toBe(true);
    setLocalOnlyPhotosPref(userId, false);
    expect(getLocalOnlyPhotosPref(userId)).toBe(false);
  });

  it('estimates total photo byte usage and formats sizes cleanly', () => {
    const measurements: BodyMeasurement[] = [
      {
        id: 'm1',
        date: '2026-05-01',
        weightKg: 80,
        photoFront: 'data:image/webp;base64,' + 'A'.repeat(1000),
        photoSide: 'data:image/webp;base64,' + 'B'.repeat(500),
      },
      {
        id: 'm2',
        date: '2026-05-08',
        weightKg: 79.4,
      },
    ];

    const stats = estimateMeasurementsPhotoBytes(measurements);
    expect(stats.photoCount).toBe(2);
    expect(stats.totalBytes).toBe(1500 + 23 * 2);
    expect(formatPhotoByteSize(0)).toBe('0 KB');
    expect(formatPhotoByteSize(512)).toBe('512 B');
    expect(formatPhotoByteSize(42 * 1024)).toBe('42 KB');
    expect(formatPhotoByteSize(1.5 * 1024 * 1024)).toBe('1,50 MB');
  });

  it('preserves local progress photos during remote merge when local-only mode is active', () => {
    const local: BodyMeasurement = {
      id: 'm1',
      date: '2026-05-01',
      weightKg: 80,
      waistCm: 84,
      photoFront: 'data:image/webp;base64,LOCALFRONT',
      photoBack: 'data:image/webp;base64,LOCALBACK',
    };
    const remote: BodyMeasurement = {
      id: 'm1',
      date: '2026-05-01',
      weightKg: 79.5,
      waistCm: 83,
    };

    const mergedLocalOnly = preserveLocalMeasurementPhotos(remote, local, true);
    expect(mergedLocalOnly.weightKg).toBe(79.5);
    expect(mergedLocalOnly.waistCm).toBe(83);
    expect(mergedLocalOnly.photoFront).toBe('data:image/webp;base64,LOCALFRONT');
    expect(mergedLocalOnly.photoBack).toBe('data:image/webp;base64,LOCALBACK');

    const mergedCloudMode = preserveLocalMeasurementPhotos(remote, local, false);
    expect(mergedCloudMode.photoFront).toBeUndefined();
    expect(mergedCloudMode.photoBack).toBeUndefined();
  });

  it('stores photos as binary Blobs in IndexedDB, strips localStorage to tiny pointers, and hydrates on cold start', async () => {
    const mock = installMockIndexedDB();
    try {
      expect(getEffectivePhotoBudgetBytes()).toBe(IDB_PHOTO_SOFT_BUDGET_BYTES);

      const sampleFront = 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4TAYAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
      const sampleSide = 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4TAYAAAAvAAAAAAfQ//73v/+BiOh/AQA=';

      const original: BodyMeasurement = {
        id: 'checkin_01',
        date: '2026-06-10',
        weightKg: 78.2,
        photoFront: sampleFront,
        photoSide: sampleSide,
      };

      const stripped = await saveMeasurementPhotosToIdb(userId, original);
      expect(isIdbPhotoRef(stripped.photoFront)).toBe(true);
      expect(stripped.photoFront).toBe(makePhotoRef('checkin_01', 'front'));
      expect(stripped.photoSide).toBe(makePhotoRef('checkin_01', 'side'));

      // Pointer-aware usage estimator still counts both photos via cached byte metadata
      const statsWithPointers = estimateMeasurementsPhotoBytes([stripped], userId);
      expect(statsWithPointers.photoCount).toBe(2);
      expect(statsWithPointers.totalBytes).toBeGreaterThan(0);

      // Simulate cold start (clear in-memory cache, keep IndexedDB records)
      _resetPhotoVaultForTesting();

      const resolvedSingle = await resolveSingleMeasurementPhotosFromIdb(userId, stripped);
      expect(resolvedSingle.photoFront).toBe(sampleFront);
      expect(resolvedSingle.photoSide).toBe(sampleSide);

      // Deletion removes all photo slots for that check-in
      await deleteMeasurementPhotosFromIdb(userId, 'checkin_01');
      _resetPhotoVaultForTesting();
      const afterDelete = await resolveSingleMeasurementPhotosFromIdb(userId, stripped);
      expect(afterDelete.photoFront).toBeUndefined();
      expect(afterDelete.photoSide).toBeUndefined();
    } finally {
      mock.restore();
    }
  });

  it('automatically migrates legacy inline base64 photos into IndexedDB and purges user vault on profile deletion', async () => {
    const mock = installMockIndexedDB();
    try {
      const legacyFront = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';
      const legacyBack = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAB==';

      const legacyList: BodyMeasurement[] = [
        {
          id: 'legacy_m1',
          date: '2026-04-01',
          weightKg: 81.5,
          photoFront: legacyFront,
          photoBack: legacyBack,
        },
      ];

      const { hydrated, strippedForStorage, migratedCount } = await hydrateMeasurementsWithIdbPhotos(
        userId,
        legacyList
      );

      expect(migratedCount).toBe(2);
      expect(hydrated[0].photoFront).toBe(legacyFront);
      expect(hydrated[0].photoBack).toBe(legacyBack);
      expect(strippedForStorage[0].photoFront).toBe(makePhotoRef('legacy_m1', 'front'));
      expect(strippedForStorage[0].photoBack).toBe(makePhotoRef('legacy_m1', 'back'));

      // Clear all photos for user (profile deletion flow)
      await clearUserPhotosFromIdb(userId);
      _resetPhotoVaultForTesting();

      const afterClear = await hydrateMeasurementsWithIdbPhotos(userId, strippedForStorage);
      expect(afterClear.resolvedFromIdbCount).toBe(0);
      expect(afterClear.hydrated[0].photoFront).toBeUndefined();
    } finally {
      mock.restore();
    }
  });

  it('falls back to legacy localStorage soft budget when IndexedDB is unavailable', () => {
    const originalIdb = (globalThis as { indexedDB?: unknown }).indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    try {
      expect(getEffectivePhotoBudgetBytes()).toBe(LOCAL_PHOTO_SOFT_BUDGET_BYTES);
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        writable: true,
        value: originalIdb,
      });
    }
  });

  it('migrates IndexedDB progress photos from oldUid to newUid without losing data', async () => {
    const mock = installMockIndexedDB();
    try {
      const sampleFront = 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4TAYAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
      const oldUid = 'visitor_123';
      const newUid = 'google_uid_456';
      const stripped = await saveMeasurementPhotosToIdb(oldUid, {
        id: 'm_migrate_1',
        date: '2026-07-01',
        weightKg: 77,
        photoFront: sampleFront,
      });

      const migratedCount = await migrateUserPhotosInIdb(oldUid, newUid);
      expect(migratedCount).toBe(1);

      _resetPhotoVaultForTesting();
      const resolvedNew = await resolveSingleMeasurementPhotosFromIdb(newUid, stripped);
      expect(resolvedNew.photoFront).toBe(sampleFront);

      const resolvedOld = await resolveSingleMeasurementPhotosFromIdb(oldUid, stripped);
      expect(resolvedOld.photoFront).toBeUndefined();
    } finally {
      mock.restore();
    }
  });
});
