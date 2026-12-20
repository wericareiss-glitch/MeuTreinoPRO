/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Lightweight offline dirty-sync queue & deletion tombstones (zero Firebase imports).
 */

import { safeStorage } from './storage';
import { sanitizeFirestoreDocId } from './sessionRebuilder';

export type SyncBucket = 'routines' | 'sessions' | 'measurements';
export type TombstoneStore = Record<SyncBucket, Record<string, string>>;
export type DirtySyncQueue = Record<SyncBucket, string[]>;

export function getTombstonesKey(userId: string): string {
  return `alex_u_${userId}_deleted_tombstones`;
}

export function getDirtyQueueKey(userId: string): string {
  return `alex_u_${userId}_dirty_sync_queue`;
}

function normalizeBucketId(bucket: SyncBucket, id: string): string {
  const prefix = bucket === 'sessions' ? 'session' : bucket === 'routines' ? 'routine' : 'm';
  return sanitizeFirestoreDocId(id, prefix);
}

function normalizeTombstoneBucket(
  bucket: SyncBucket,
  rawMap: unknown
): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (!rawMap || typeof rawMap !== 'object') return normalized;
  for (const [rawId, ts] of Object.entries(rawMap as Record<string, unknown>)) {
    if (!rawId || typeof ts !== 'string' || !ts) continue;
    const key = normalizeBucketId(bucket, rawId);
    const existing = normalized[key];
    if (!existing || ts > existing) {
      normalized[key] = ts;
    }
  }
  return normalized;
}

export function readTombstones(userId: string): TombstoneStore {
  const raw = safeStorage.get<Partial<TombstoneStore>>(getTombstonesKey(userId), {});
  return {
    routines: normalizeTombstoneBucket('routines', raw?.routines),
    sessions: normalizeTombstoneBucket('sessions', raw?.sessions),
    measurements: normalizeTombstoneBucket('measurements', raw?.measurements),
  };
}

export function recordDeletedTombstone(userId: string, bucket: SyncBucket, id: string): void {
  if (!userId || !id) return;
  const store = readTombstones(userId);
  const key = normalizeBucketId(bucket, id);
  store[bucket][key] = new Date().toISOString();
  safeStorage.set(getTombstonesKey(userId), store);
  clearDirtySyncItem(userId, bucket, key);
}

export function recordDeletedTombstones(userId: string, bucket: SyncBucket, ids: string[]): void {
  if (!userId || !ids.length) return;
  const store = readTombstones(userId);
  const nowIso = new Date().toISOString();
  const normalizedIds: string[] = [];
  ids.forEach((id) => {
    if (!id) return;
    const key = normalizeBucketId(bucket, id);
    store[bucket][key] = nowIso;
    normalizedIds.push(key);
  });
  safeStorage.set(getTombstonesKey(userId), store);
  clearDirtySyncItems(userId, bucket, normalizedIds);
}

export function clearDeletedTombstone(userId: string, bucket: SyncBucket, id: string): void {
  if (!userId || !id) return;
  const store = readTombstones(userId);
  const key = normalizeBucketId(bucket, id);
  let changed = false;
  if (key in store[bucket]) {
    delete store[bucket][key];
    changed = true;
  }
  if (id in store[bucket]) {
    delete store[bucket][id];
    changed = true;
  }
  if (changed) {
    safeStorage.set(getTombstonesKey(userId), store);
  }
}

function normalizeDirtyId(bucket: SyncBucket, id: string): string {
  return normalizeBucketId(bucket, id);
}

export function readDirtySyncQueue(userId: string): DirtySyncQueue {
  const raw = safeStorage.get<Partial<DirtySyncQueue>>(getDirtyQueueKey(userId), {});
  return {
    routines: Array.isArray(raw?.routines) ? raw.routines.filter((v): v is string => typeof v === 'string' && v.length > 0) : [],
    sessions: Array.isArray(raw?.sessions) ? raw.sessions.filter((v): v is string => typeof v === 'string' && v.length > 0) : [],
    measurements: Array.isArray(raw?.measurements) ? raw.measurements.filter((v): v is string => typeof v === 'string' && v.length > 0) : [],
  };
}

export function recordDirtySyncItem(userId: string, bucket: SyncBucket, id: string): void {
  if (!userId || !id) return;
  recordDirtySyncItems(userId, bucket, [id]);
}

export const SYNC_QUEUE_CHANGED_EVENT = 'meutreino:sync-queue-changed';

export function getPendingSyncCount(userId: string): number {
  if (!userId) return 0;
  const q = readDirtySyncQueue(userId);
  return q.routines.length + q.sessions.length + q.measurements.length;
}

function emitSyncQueueChanged(userId: string, queue: DirtySyncQueue): void {
  if (typeof window === 'undefined') return;
  const pendingCount = queue.routines.length + queue.sessions.length + queue.measurements.length;
  window.dispatchEvent(
    new CustomEvent(SYNC_QUEUE_CHANGED_EVENT, {
      detail: { userId, pendingCount },
    })
  );
}

export function recordDirtySyncItems(userId: string, bucket: SyncBucket, ids: string[]): void {
  if (!userId || !ids.length) return;
  const queue = readDirtySyncQueue(userId);
  const nextSet = new Set(queue[bucket]);
  let changed = false;
  for (const rawId of ids) {
    if (!rawId) continue;
    const key = normalizeDirtyId(bucket, rawId);
    if (!nextSet.has(key)) {
      nextSet.add(key);
      changed = true;
    }
  }
  if (changed) {
    queue[bucket] = Array.from(nextSet);
    safeStorage.set(getDirtyQueueKey(userId), queue);
    emitSyncQueueChanged(userId, queue);
  }
}

export function clearDirtySyncItem(userId: string, bucket: SyncBucket, id: string): void {
  if (!userId || !id) return;
  clearDirtySyncItems(userId, bucket, [id]);
}

export function clearDirtySyncItems(userId: string, bucket: SyncBucket, ids: string[]): void {
  if (!userId || !ids.length) return;
  const queue = readDirtySyncQueue(userId);
  if (queue[bucket].length === 0) return;
  const toRemove = new Set(ids.filter(Boolean).map((rawId) => normalizeDirtyId(bucket, rawId)));
  const filtered = queue[bucket].filter((item) => !toRemove.has(item));
  if (filtered.length !== queue[bucket].length) {
    queue[bucket] = filtered;
    safeStorage.set(getDirtyQueueKey(userId), queue);
    emitSyncQueueChanged(userId, queue);
  }
}

export function clearAllDirtySyncQueue(userId: string): void {
  if (!userId) return;
  safeStorage.remove(getDirtyQueueKey(userId));
  emitSyncQueueChanged(userId, { routines: [], sessions: [], measurements: [] });
}
