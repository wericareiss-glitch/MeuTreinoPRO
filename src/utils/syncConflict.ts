/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Smart multi-device conflict detection & safe offline-preserving merge helpers (zero Firebase imports).
 */

import {
  BodyMeasurement,
  GeneratedWorkoutRoutine,
  UserProfile,
  WorkoutSessionSummary,
} from '../types/workout';
import { sanitizeFirestoreDocId } from './sessionRebuilder';
import type { DirtySyncQueue, TombstoneStore } from './syncQueue';

export type SyncConflictResolution = 'smart_merge' | 'keep_local' | 'use_cloud';
export type SyncConflictBucket = 'sessions' | 'routines' | 'measurements' | 'profile';

export interface SyncConflictItem {
  bucket: SyncConflictBucket;
  id: string;
  label: string;
  localUpdatedAt: number;
  remoteUpdatedAt: number;
  kind: 'divergent_edit' | 'local_pending' | 'remote_newer';
}

export interface SyncConflictReport {
  userId: string;
  detectedAt: string;
  localPendingCount: number;
  remoteNewerCount: number;
  directConflictCount: number;
  hasLocalPendingSessions: boolean;
  items: SyncConflictItem[];
}

export interface DetectMultiDeviceConflictsParams {
  userId: string;
  localSessions: WorkoutSessionSummary[];
  remoteSessions: Array<WorkoutSessionSummary & { deleted?: boolean; deletedAt?: string }>;
  localRoutines: GeneratedWorkoutRoutine[];
  remoteRoutines: Array<GeneratedWorkoutRoutine & { deleted?: boolean; deletedAt?: string; order?: number }>;
  localMeasurements: BodyMeasurement[];
  remoteMeasurements: Array<BodyMeasurement & { deleted?: boolean; deletedAt?: string }>;
  localProfile: UserProfile | null | undefined;
  remoteProfile: UserProfile | null | undefined;
  dirtyQueue: DirtySyncQueue;
  tombstones: TombstoneStore;
  savedIncrementalCursorMs: number;
  sessionsIncremental: boolean;
  routinesIncremental: boolean;
  measurementsIncremental: boolean;
  extractTimestamp: (item: unknown) => number;
  parseTimestampValue: (val: unknown) => number;
}

/**
 * Generates a non-colliding sibling session ID so a conflicting offline workout
 * is preserved instead of overwritten during a Smart Merge.
 */
let conflictIdSeq = 0;

export function buildConflictPreservedSessionId(originalId: string): string {
  const base = sanitizeFirestoreDocId(originalId, 'session').slice(0, 64);
  conflictIdSeq = (conflictIdSeq + 1) % 46656;
  const suffix = `${Date.now().toString(36)}_${conflictIdSeq.toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  return sanitizeFirestoreDocId(`${base}_offline_${suffix}`, 'session');
}

/**
 * Detects whether the user has BOTH pending local offline changes AND newer cloud changes
 * from another device so the UI can offer a discreet, zero-data-loss merge choice before overwriting.
 */
export function detectMultiDeviceConflicts(
  params: DetectMultiDeviceConflictsParams
): SyncConflictReport | null {
  const {
    userId,
    localSessions,
    remoteSessions,
    localRoutines,
    remoteRoutines,
    localMeasurements,
    remoteMeasurements,
    localProfile,
    remoteProfile,
    dirtyQueue,
    tombstones,
    savedIncrementalCursorMs,
    sessionsIncremental,
    routinesIncremental,
    measurementsIncremental,
    extractTimestamp,
    parseTimestampValue,
  } = params;

  const dirtySessions = new Set(dirtyQueue?.sessions || []);
  const dirtyRoutines = new Set(dirtyQueue?.routines || []);
  const dirtyMeasurements = new Set(dirtyQueue?.measurements || []);
  const sessionTombstones = tombstones?.sessions || {};
  const routineTombstones = tombstones?.routines || {};
  const measurementTombstones = tombstones?.measurements || {};

  let localPendingCount = 0;
  let remoteNewerCount = 0;
  let directConflictCount = 0;
  let hasLocalPendingSessions = false;
  const items: SyncConflictItem[] = [];

  const pushItem = (item: SyncConflictItem) => {
    if (items.length < 12) {
      items.push(item);
    }
  };

  // 1. Sessions
  const localSessionMap = new Map<string, WorkoutSessionSummary>();
  for (const s of localSessions) {
    const key = sanitizeFirestoreDocId(s.id, 'session', s.date);
    localSessionMap.set(key, s);
  }
  const remoteSessionKeys = new Set<string>();
  for (const r of remoteSessions) {
    const key = sanitizeFirestoreDocId(r.id, 'session', r.date);
    remoteSessionKeys.add(key);
    const local = localSessionMap.get(key);
    const isDirty = dirtySessions.has(key);
    const localDeletedAt = parseTimestampValue(sessionTombstones[key]);
    const label = r.splitName || local?.splitName || 'Treino';

    if (r.deleted) {
      const remoteDeletedAt = parseTimestampValue(r.deletedAt) || parseTimestampValue(r.updatedAt) || 0;
      if (local) {
        const localTs = extractTimestamp(local);
        if (localTs > remoteDeletedAt) {
          localPendingCount++;
          hasLocalPendingSessions = true;
          pushItem({ bucket: 'sessions', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteDeletedAt, kind: 'local_pending' });
        } else {
          remoteNewerCount++;
          if (isDirty) {
            localPendingCount++;
            directConflictCount++;
            hasLocalPendingSessions = true;
            pushItem({ bucket: 'sessions', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteDeletedAt, kind: 'divergent_edit' });
          } else {
            pushItem({ bucket: 'sessions', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteDeletedAt, kind: 'remote_newer' });
          }
        }
      }
      continue;
    }

    const remoteTs = extractTimestamp(r);
    if (localDeletedAt > 0 && localDeletedAt >= remoteTs) {
      localPendingCount++;
      continue;
    }

    if (!local) {
      remoteNewerCount++;
      pushItem({ bucket: 'sessions', id: key, label, localUpdatedAt: 0, remoteUpdatedAt: remoteTs, kind: 'remote_newer' });
    } else {
      const localTs = extractTimestamp(local);
      if (remoteTs > localTs) {
        remoteNewerCount++;
        if (isDirty) {
          localPendingCount++;
          directConflictCount++;
          hasLocalPendingSessions = true;
          pushItem({ bucket: 'sessions', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteTs, kind: 'divergent_edit' });
        } else {
          pushItem({ bucket: 'sessions', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteTs, kind: 'remote_newer' });
        }
      } else if (localTs > remoteTs) {
        localPendingCount++;
        hasLocalPendingSessions = true;
        pushItem({ bucket: 'sessions', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteTs, kind: 'local_pending' });
      }
    }
  }
  for (const [key, local] of localSessionMap.entries()) {
    if (!remoteSessionKeys.has(key)) {
      const localTs = extractTimestamp(local);
      if (dirtySessions.has(key) || (!sessionsIncremental && localTs > 0) || (sessionsIncremental && localTs > savedIncrementalCursorMs)) {
        localPendingCount++;
        hasLocalPendingSessions = true;
        pushItem({ bucket: 'sessions', id: key, label: local.splitName || 'Treino', localUpdatedAt: localTs, remoteUpdatedAt: 0, kind: 'local_pending' });
      }
    }
  }

  // 2. Routines
  const localRoutineMap = new Map<string, GeneratedWorkoutRoutine>();
  localRoutines.forEach((r, idx) => {
    const key = sanitizeFirestoreDocId(r.id, 'routine', String(r.letter || idx));
    localRoutineMap.set(key, r);
  });
  const remoteRoutineKeys = new Set<string>();
  for (const r of remoteRoutines) {
    const key = sanitizeFirestoreDocId(r.id, 'routine', String(r.letter || 'A'));
    remoteRoutineKeys.add(key);
    const local = localRoutineMap.get(key);
    const isDirty = dirtyRoutines.has(key);
    const localDeletedAt = parseTimestampValue(routineTombstones[key]);
    const label = r.name || local?.name || 'Rotina';

    if (r.deleted) {
      const remoteDeletedAt = parseTimestampValue(r.deletedAt) || parseTimestampValue(r.updatedAt) || 0;
      if (local) {
        const localTs = extractTimestamp(local);
        if (localTs > remoteDeletedAt) {
          localPendingCount++;
          pushItem({ bucket: 'routines', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteDeletedAt, kind: 'local_pending' });
        } else {
          remoteNewerCount++;
          if (isDirty) {
            localPendingCount++;
            directConflictCount++;
            pushItem({ bucket: 'routines', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteDeletedAt, kind: 'divergent_edit' });
          } else {
            pushItem({ bucket: 'routines', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteDeletedAt, kind: 'remote_newer' });
          }
        }
      }
      continue;
    }

    const remoteTs = extractTimestamp(r);
    if (localDeletedAt > 0 && localDeletedAt >= remoteTs) {
      localPendingCount++;
      continue;
    }

    if (!local) {
      remoteNewerCount++;
      pushItem({ bucket: 'routines', id: key, label, localUpdatedAt: 0, remoteUpdatedAt: remoteTs, kind: 'remote_newer' });
    } else {
      const localTs = extractTimestamp(local);
      const remoteVer = r.version || 1;
      const localVer = local.version || 1;
      if (remoteTs > localTs || (remoteTs === localTs && remoteVer > localVer)) {
        remoteNewerCount++;
        if (isDirty) {
          localPendingCount++;
          directConflictCount++;
          pushItem({ bucket: 'routines', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteTs, kind: 'divergent_edit' });
        } else {
          pushItem({ bucket: 'routines', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteTs, kind: 'remote_newer' });
        }
      } else if (localTs > remoteTs || (localTs === remoteTs && localVer > remoteVer)) {
        localPendingCount++;
        pushItem({ bucket: 'routines', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteTs, kind: 'local_pending' });
      }
    }
  }
  for (const [key, local] of localRoutineMap.entries()) {
    if (!remoteRoutineKeys.has(key)) {
      const localTs = extractTimestamp(local);
      if (dirtyRoutines.has(key) || (!routinesIncremental && localTs > 0) || (routinesIncremental && localTs > savedIncrementalCursorMs)) {
        localPendingCount++;
        pushItem({ bucket: 'routines', id: key, label: local.name || 'Rotina', localUpdatedAt: localTs, remoteUpdatedAt: 0, kind: 'local_pending' });
      }
    }
  }

  // 3. Measurements
  const localMeasurementMap = new Map<string, BodyMeasurement>();
  for (const m of localMeasurements) {
    const key = sanitizeFirestoreDocId(m.id, 'm', m.date);
    localMeasurementMap.set(key, m);
  }
  const remoteMeasurementKeys = new Set<string>();
  for (const r of remoteMeasurements) {
    const key = sanitizeFirestoreDocId(r.id, 'm', r.date);
    remoteMeasurementKeys.add(key);
    const local = localMeasurementMap.get(key);
    const isDirty = dirtyMeasurements.has(key);
    const localDeletedAt = parseTimestampValue(measurementTombstones[key]);
    const label = r.date || local?.date || 'Medida';

    if (r.deleted) {
      const remoteDeletedAt = parseTimestampValue(r.deletedAt) || parseTimestampValue(r.updatedAt) || 0;
      if (local) {
        const localTs = extractTimestamp(local);
        if (localTs > remoteDeletedAt) {
          localPendingCount++;
        } else {
          remoteNewerCount++;
          if (isDirty) {
            localPendingCount++;
            directConflictCount++;
            pushItem({ bucket: 'measurements', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteDeletedAt, kind: 'divergent_edit' });
          }
        }
      }
      continue;
    }

    const remoteTs = extractTimestamp(r);
    if (localDeletedAt > 0 && localDeletedAt >= remoteTs) {
      localPendingCount++;
      continue;
    }

    if (!local) {
      remoteNewerCount++;
      pushItem({ bucket: 'measurements', id: key, label, localUpdatedAt: 0, remoteUpdatedAt: remoteTs, kind: 'remote_newer' });
    } else {
      const localTs = extractTimestamp(local);
      if (remoteTs > localTs) {
        remoteNewerCount++;
        if (isDirty) {
          localPendingCount++;
          directConflictCount++;
          pushItem({ bucket: 'measurements', id: key, label, localUpdatedAt: localTs, remoteUpdatedAt: remoteTs, kind: 'divergent_edit' });
        }
      } else if (localTs > remoteTs) {
        localPendingCount++;
      }
    }
  }
  for (const [key, local] of localMeasurementMap.entries()) {
    if (!remoteMeasurementKeys.has(key)) {
      const localTs = extractTimestamp(local);
      if (dirtyMeasurements.has(key) || (!measurementsIncremental && localTs > 0) || (measurementsIncremental && localTs > savedIncrementalCursorMs)) {
        localPendingCount++;
      }
    }
  }

  // 4. Profile
  if (localProfile && remoteProfile) {
    const localTs = extractTimestamp(localProfile);
    const remoteTs = extractTimestamp(remoteProfile);
    if (remoteTs > localTs) {
      remoteNewerCount++;
      pushItem({ bucket: 'profile', id: userId, label: localProfile.name || 'Perfil', localUpdatedAt: localTs, remoteUpdatedAt: remoteTs, kind: 'remote_newer' });
    } else if (localTs > remoteTs) {
      localPendingCount++;
    }
  }

  // Only prompt when the user truly has BOTH local pending changes AND newer cloud updates
  if (localPendingCount <= 0 || remoteNewerCount <= 0) {
    return null;
  }

  return {
    userId,
    detectedAt: new Date().toISOString(),
    localPendingCount,
    remoteNewerCount,
    directConflictCount,
    hasLocalPendingSessions,
    items,
  };
}
