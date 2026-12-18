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

export function readTombstones(userId: string): TombstoneStore {
  const raw = safeStorage.get<Partial<TombstoneStore>>(getTombstonesKey(userId), {});
  return {
    routines: raw?.routines && typeof raw.routines === 'object' ? { ...raw.routines } : {},
    sessions: raw?.sessions && typeof raw.sessions === 'object' ? { ...raw.sessions } : {},
    measurements: raw?.measurements && typeof raw.measurements === 'object' ? { ...raw.measurements } : {},
  };
}

export function recordDeletedTombstone(userId: string, bucket: SyncBucket, id: string): void {
  if (!userId || !id) return;
  const store = readTombstones(userId);
  store[bucket][id] = new Date().toISOString();
  safeStorage.set(getTombstonesKey(userId), store);
  clearDirtySyncItem(userId, bucket, id);
}

export function recordDeletedTombstones(userId: string, bucket: SyncBucket, ids: string[]): void {
  if (!userId || !ids.length) return;
  const store = readTombstones(userId);
  const nowIso = new Date().toISOString();
  ids.forEach((id) => {
    if (id) store[bucket][id] = nowIso;
  });
  safeStorage.set(getTombstonesKey(userId), store);
  clearDirtySyncItems(userId, bucket, ids);
}

export function clearDeletedTombstone(userId: string, bucket: SyncBucket, id: string): void {
  if (!userId || !id) return;
  const store = readTombstones(userId);
  if (id in store[bucket]) {
    delete store[bucket][id];
    safeStorage.set(getTombstonesKey(userId), store);
  }
}

function normalizeDirtyId(bucket: SyncBucket, id: string): string {
  const prefix = bucket === 'sessions' ? 'session' : bucket === 'routines' ? 'routine' : 'm';
  return sanitizeFirestoreDocId(id, prefix);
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
