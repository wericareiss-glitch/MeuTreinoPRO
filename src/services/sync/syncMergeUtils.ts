/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  WorkoutSessionSummary,
  GeneratedWorkoutRoutine,
  BodyMeasurement,
} from '../../types/workout';
import {
  BatchWriteOp,
  buildSessionCloudOp,
  buildSessionTombstoneCloudOp,
  buildRoutineCloudOp,
  buildRoutineTombstoneCloudOp,
  buildMeasurementCloudOp,
  buildMeasurementTombstoneCloudOp,
} from '../firebase';
import {
  sanitizeFirestoreDocId,
  extractEventDateTimestamp,
} from '../../utils/sessionRebuilder';
import {
  buildConflictPreservedSessionId,
  SyncConflictResolution,
} from '../../utils/syncConflict';
import {
  preserveLocalMeasurementPhotos,
} from '../../utils/measurementPhotos';

/**
 * Converte valores de data/timestamp (Firestore Timestamp, Date, number ou string ISO) em ms epoch.
 */
export function parseTimestampValue(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? val : 0;
  }
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }
  if (typeof val === 'object') {
    const obj = val as { toDate?: () => Date; seconds?: number; nanoseconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        const ms = obj.toDate().getTime();
        if (Number.isFinite(ms) && ms > 0) return ms;
      } catch {
        // fallback
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const ms =
        obj.seconds * 1000 +
        Math.floor((typeof obj.nanoseconds === 'number' ? obj.nanoseconds : 0) / 1e6);
      if (ms > 0) return ms;
    }
  }
  if (typeof val === 'string') {
    const ms = new Date(val).getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }
  return 0;
}

/**
 * Extrai timestamp de última modificação (para resolução de conflitos / merge entre dispositivos).
 */
export function extractTimestamp(item: unknown): number {
  if (!item) return 0;

  const direct = parseTimestampValue(item);
  if (direct > 0) return direct;

  if (typeof item !== 'object') return 0;
  const rec = item as Record<string, unknown>;

  const updated = parseTimestampValue(rec.updatedAt);
  if (updated > 0) return updated;

  const eventDate = parseTimestampValue(rec.date);
  if (eventDate > 0) return eventDate;

  const created = parseTimestampValue(rec.createdAt);
  if (created > 0) return created;

  const ts = parseTimestampValue(rec.timestamp);
  if (ts > 0) return ts;

  return 0;
}

export interface CollectionMergeResult<T> {
  merged: T[];
  pushed: number;
  pulled: number;
  updatedFromRemote: number;
  hasLocalChanges: boolean;
  tombstonesChanged: boolean;
  batchOps: BatchWriteOp[];
}

export interface MergeSessionsParams {
  currentUid: string;
  nowIso: string;
  localSessions: WorkoutSessionSummary[];
  remoteSessions: (WorkoutSessionSummary & { deleted?: boolean; deletedAt?: string })[];
  sessionTombstones: Record<string, string>;
  dirtySessionKeys: Set<string>;
  resolution: SyncConflictResolution;
  sessionsReadFailed: boolean;
  sessionsIncremental: boolean;
  savedIncrementalCursorMs: number;
}

export function mergeSessionsCollection({
  currentUid,
  nowIso,
  localSessions,
  remoteSessions,
  sessionTombstones,
  dirtySessionKeys,
  resolution,
  sessionsReadFailed,
  sessionsIncremental,
  savedIncrementalCursorMs,
}: MergeSessionsParams): CollectionMergeResult<WorkoutSessionSummary> {
  const sessionsMap = new Map<string, WorkoutSessionSummary>();
  const batchOps: BatchWriteOp[] = [];
  let pushed = 0;
  let pulled = 0;
  let updatedFromRemote = 0;
  let hasLocalChanges = false;
  let tombstonesChanged = false;

  for (const lSession of localSessions) {
    const key = sanitizeFirestoreDocId(lSession.id, 'session', lSession.date);
    sessionsMap.set(key, { ...lSession, id: key });
  }

  for (const rSession of remoteSessions) {
    const key = sanitizeFirestoreDocId(rSession.id, 'session', rSession.date);
    const localItem = sessionsMap.get(key);
    const localDeletedAt = parseTimestampValue(sessionTombstones[key]);

    if (rSession.deleted) {
      const remoteDeletedAt =
        parseTimestampValue(rSession.deletedAt) || parseTimestampValue(rSession.updatedAt) || 0;
      const preserveLocalSession =
        localItem &&
        (extractTimestamp(localItem) > remoteDeletedAt ||
          resolution === 'keep_local' ||
          (resolution === 'smart_merge' && dirtySessionKeys.has(key)));
      if (preserveLocalSession && localItem) {
        const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
        sessionsMap.set(key, stampedLocal);
        batchOps.push(buildSessionCloudOp(currentUid, stampedLocal));
        pushed++;
        continue;
      }
      if (localItem && extractTimestamp(localItem) <= remoteDeletedAt) {
        sessionsMap.delete(key);
        hasLocalChanges = true;
        updatedFromRemote++;
      }
      if (remoteDeletedAt > localDeletedAt) {
        sessionTombstones[key] = new Date(remoteDeletedAt).toISOString();
        tombstonesChanged = true;
      }
      continue;
    }

    const remoteTs = extractTimestamp(rSession);
    if (localDeletedAt > 0 && localDeletedAt >= remoteTs && resolution !== 'use_cloud') {
      batchOps.push(buildSessionTombstoneCloudOp(currentUid, key, sessionTombstones[key]));
      pushed++;
      continue;
    }

    if (!localItem) {
      sessionsMap.set(key, { ...rSession, id: key });
      pulled++;
      hasLocalChanges = true;
    } else {
      const localTs = extractTimestamp(localItem);
      if (remoteTs > localTs) {
        if (resolution === 'keep_local') {
          const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
          sessionsMap.set(key, stampedLocal);
          batchOps.push(buildSessionCloudOp(currentUid, stampedLocal));
          pushed++;
        } else if (resolution === 'smart_merge' && dirtySessionKeys.has(key)) {
          // Preserva AMBAS as sessões: a da nuvem e uma cópia segura do treino editado offline
          sessionsMap.set(key, { ...rSession, id: key });
          const preservedId = buildConflictPreservedSessionId(key);
          const preservedOffline: WorkoutSessionSummary = {
            ...localItem,
            id: preservedId,
            updatedAt: nowIso,
          };
          sessionsMap.set(preservedId, preservedOffline);
          batchOps.push(buildSessionCloudOp(currentUid, preservedOffline));
          updatedFromRemote++;
          pushed++;
          hasLocalChanges = true;
        } else {
          sessionsMap.set(key, { ...rSession, id: key });
          updatedFromRemote++;
          hasLocalChanges = true;
        }
      } else if (localTs > remoteTs) {
        if (resolution === 'use_cloud') {
          sessionsMap.set(key, { ...rSession, id: key });
          updatedFromRemote++;
          hasLocalChanges = true;
        } else {
          batchOps.push(buildSessionCloudOp(currentUid, { ...localItem, id: key }));
          pushed++;
        }
      } else {
        const localSets =
          localItem.completedExercises?.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0) || 0;
        const remoteSets =
          rSession.completedExercises?.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0) || 0;
        if (remoteSets > localSets && resolution !== 'keep_local') {
          sessionsMap.set(key, { ...rSession, id: key });
          updatedFromRemote++;
          hasLocalChanges = true;
        } else if (localSets > remoteSets && resolution !== 'use_cloud') {
          batchOps.push(buildSessionCloudOp(currentUid, { ...localItem, id: key }));
          pushed++;
        }
      }
    }
  }

  if (!sessionsReadFailed) {
    const remoteSessionKeys = new Set(
      remoteSessions.map((s) => sanitizeFirestoreDocId(s.id, 'session', s.date))
    );
    for (const lSession of localSessions) {
      const key = sanitizeFirestoreDocId(lSession.id, 'session', lSession.date);
      if (!remoteSessionKeys.has(key) && sessionsMap.has(key)) {
        if (
          !sessionsIncremental ||
          extractTimestamp(lSession) > savedIncrementalCursorMs ||
          dirtySessionKeys.has(key)
        ) {
          batchOps.push(buildSessionCloudOp(currentUid, { ...lSession, id: key }));
          pushed++;
        }
      }
    }
    if (sessionsIncremental) {
      for (const [sId, deletedAt] of Object.entries(sessionTombstones)) {
        const key = sanitizeFirestoreDocId(sId, 'session');
        if (
          !remoteSessionKeys.has(key) &&
          !sessionsMap.has(key) &&
          parseTimestampValue(deletedAt) > savedIncrementalCursorMs
        ) {
          batchOps.push(buildSessionTombstoneCloudOp(currentUid, key, deletedAt));
          pushed++;
        }
      }
    }
  }

  const merged = Array.from(sessionsMap.values()).sort(
    (a, b) => extractEventDateTimestamp(b) - extractEventDateTimestamp(a)
  );

  return {
    merged,
    pushed,
    pulled,
    updatedFromRemote,
    hasLocalChanges,
    tombstonesChanged,
    batchOps,
  };
}

export interface MergeRoutinesParams {
  currentUid: string;
  nowIso: string;
  localRoutines: (GeneratedWorkoutRoutine & { order?: number })[];
  remoteRoutines: (GeneratedWorkoutRoutine & { deleted?: boolean; deletedAt?: string; order?: number })[];
  routineTombstones: Record<string, string>;
  dirtyRoutineKeys: Set<string>;
  resolution: SyncConflictResolution;
  routinesReadFailed: boolean;
  routinesIncremental: boolean;
  savedIncrementalCursorMs: number;
}

export function mergeRoutinesCollection({
  currentUid,
  nowIso,
  localRoutines,
  remoteRoutines,
  routineTombstones,
  dirtyRoutineKeys,
  resolution,
  routinesReadFailed,
  routinesIncremental,
  savedIncrementalCursorMs,
}: MergeRoutinesParams): CollectionMergeResult<GeneratedWorkoutRoutine & { order?: number }> {
  const routinesMap = new Map<string, GeneratedWorkoutRoutine & { order?: number }>();
  const localOrderMap = new Map<string, number>();
  const batchOps: BatchWriteOp[] = [];
  let pushed = 0;
  let pulled = 0;
  let updatedFromRemote = 0;
  let hasLocalChanges = false;
  let tombstonesChanged = false;

  localRoutines.forEach((lRoutine, idx) => {
    const key = sanitizeFirestoreDocId(lRoutine.id, 'routine', String(lRoutine.letter || idx));
    localOrderMap.set(key, typeof lRoutine.order === 'number' ? lRoutine.order : idx);
    routinesMap.set(key, { ...lRoutine, id: key });
  });

  for (const rRoutine of remoteRoutines) {
    const key = sanitizeFirestoreDocId(rRoutine.id, 'routine', String(rRoutine.letter || 'A'));
    const localItem = routinesMap.get(key);
    const localDeletedAt = parseTimestampValue(routineTombstones[key]);

    if (rRoutine.deleted) {
      const remoteDeletedAt =
        parseTimestampValue(rRoutine.deletedAt) || parseTimestampValue(rRoutine.updatedAt) || 0;
      const preserveLocalRoutine =
        localItem &&
        (extractTimestamp(localItem) > remoteDeletedAt ||
          resolution === 'keep_local' ||
          (resolution === 'smart_merge' && dirtyRoutineKeys.has(key)));
      if (preserveLocalRoutine && localItem) {
        const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
        routinesMap.set(key, stampedLocal);
        batchOps.push(
          buildRoutineCloudOp(currentUid, {
            ...stampedLocal,
            order: localOrderMap.get(key),
          } as GeneratedWorkoutRoutine)
        );
        pushed++;
        continue;
      }
      if (localItem && extractTimestamp(localItem) <= remoteDeletedAt) {
        routinesMap.delete(key);
        hasLocalChanges = true;
        updatedFromRemote++;
      }
      if (remoteDeletedAt > localDeletedAt) {
        routineTombstones[key] = new Date(remoteDeletedAt).toISOString();
        tombstonesChanged = true;
      }
      continue;
    }

    const remoteTs = extractTimestamp(rRoutine);
    if (localDeletedAt > 0 && localDeletedAt >= remoteTs && resolution !== 'use_cloud') {
      batchOps.push(buildRoutineTombstoneCloudOp(currentUid, key, routineTombstones[key]));
      pushed++;
      continue;
    }

    if (!localItem) {
      routinesMap.set(key, { ...rRoutine, id: key });
      pulled++;
      hasLocalChanges = true;
    } else {
      const localTs = extractTimestamp(localItem);
      const remoteVer = rRoutine.version || 1;
      const localVer = localItem.version || 1;

      if (remoteTs > localTs || (remoteTs === localTs && remoteVer > localVer)) {
        if (resolution === 'keep_local' || (resolution === 'smart_merge' && dirtyRoutineKeys.has(key))) {
          const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
          routinesMap.set(key, stampedLocal);
          batchOps.push(
            buildRoutineCloudOp(currentUid, {
              ...stampedLocal,
              order: localOrderMap.get(key),
            } as GeneratedWorkoutRoutine)
          );
          pushed++;
        } else {
          routinesMap.set(key, { ...rRoutine, id: key });
          updatedFromRemote++;
          hasLocalChanges = true;
        }
      } else if (localTs > remoteTs || (localTs === remoteTs && localVer > remoteVer)) {
        if (resolution === 'use_cloud') {
          routinesMap.set(key, { ...rRoutine, id: key });
          updatedFromRemote++;
          hasLocalChanges = true;
        } else {
          batchOps.push(
            buildRoutineCloudOp(currentUid, {
              ...localItem,
              id: key,
              order: localOrderMap.get(key),
            } as GeneratedWorkoutRoutine)
          );
          pushed++;
        }
      }
    }
  }

  if (!routinesReadFailed) {
    const remoteRoutineKeys = new Set(
      remoteRoutines.map((r) => sanitizeFirestoreDocId(r.id, 'routine', String(r.letter || 'A')))
    );
    for (let idx = 0; idx < localRoutines.length; idx++) {
      const lRoutine = localRoutines[idx];
      const key = sanitizeFirestoreDocId(lRoutine.id, 'routine', String(lRoutine.letter || idx));
      if (!remoteRoutineKeys.has(key) && routinesMap.has(key)) {
        if (
          !routinesIncremental ||
          extractTimestamp(lRoutine) > savedIncrementalCursorMs ||
          dirtyRoutineKeys.has(key)
        ) {
          batchOps.push(
            buildRoutineCloudOp(currentUid, {
              ...lRoutine,
              id: key,
              order: localOrderMap.get(key),
            } as GeneratedWorkoutRoutine)
          );
          pushed++;
        }
      }
    }
    if (routinesIncremental) {
      for (const [rId, deletedAt] of Object.entries(routineTombstones)) {
        const key = sanitizeFirestoreDocId(rId, 'routine');
        if (
          !remoteRoutineKeys.has(key) &&
          !routinesMap.has(key) &&
          parseTimestampValue(deletedAt) > savedIncrementalCursorMs
        ) {
          batchOps.push(buildRoutineTombstoneCloudOp(currentUid, key, deletedAt));
          pushed++;
        }
      }
    }
  }

  const merged = Array.from(routinesMap.values()).sort((a, b) => {
    const aOrder = typeof a.order === 'number' ? a.order : localOrderMap.get(a.id);
    const bOrder = typeof b.order === 'number' ? b.order : localOrderMap.get(b.id);
    if (aOrder !== undefined && bOrder !== undefined && aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    if (aOrder !== undefined && bOrder === undefined) return -1;
    if (aOrder === undefined && bOrder !== undefined) return 1;
    return String(a.letter || '').localeCompare(String(b.letter || ''));
  });

  return {
    merged,
    pushed,
    pulled,
    updatedFromRemote,
    hasLocalChanges,
    tombstonesChanged,
    batchOps,
  };
}

export interface MergeMeasurementsParams {
  currentUid: string;
  nowIso: string;
  localOnlyPhotos: boolean;
  localMeasurements: BodyMeasurement[];
  remoteMeasurements: (BodyMeasurement & { deleted?: boolean; deletedAt?: string })[];
  measurementTombstones: Record<string, string>;
  dirtyMeasurementKeys: Set<string>;
  resolution: SyncConflictResolution;
  measurementsReadFailed: boolean;
  measurementsIncremental: boolean;
  savedIncrementalCursorMs: number;
}

export function mergeMeasurementsCollection({
  currentUid,
  nowIso,
  localOnlyPhotos,
  localMeasurements,
  remoteMeasurements,
  measurementTombstones,
  dirtyMeasurementKeys,
  resolution,
  measurementsReadFailed,
  measurementsIncremental,
  savedIncrementalCursorMs,
}: MergeMeasurementsParams): CollectionMergeResult<BodyMeasurement> {
  const measurementsMap = new Map<string, BodyMeasurement>();
  const batchOps: BatchWriteOp[] = [];
  let pushed = 0;
  let pulled = 0;
  let updatedFromRemote = 0;
  let hasLocalChanges = false;
  let tombstonesChanged = false;

  for (const lM of localMeasurements) {
    const key = sanitizeFirestoreDocId(lM.id, 'm', lM.date);
    measurementsMap.set(key, { ...lM, id: key });
  }

  for (const rM of remoteMeasurements) {
    const key = sanitizeFirestoreDocId(rM.id, 'm', rM.date);
    const localItem = measurementsMap.get(key);
    const localDeletedAt = parseTimestampValue(measurementTombstones[key]);

    if (rM.deleted) {
      const remoteDeletedAt =
        parseTimestampValue(rM.deletedAt) || parseTimestampValue(rM.updatedAt) || 0;
      const preserveLocalMeasurement =
        localItem &&
        (extractTimestamp(localItem) > remoteDeletedAt ||
          resolution === 'keep_local' ||
          (resolution === 'smart_merge' && dirtyMeasurementKeys.has(key)));
      if (preserveLocalMeasurement && localItem) {
        const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
        measurementsMap.set(key, stampedLocal);
        batchOps.push(buildMeasurementCloudOp(currentUid, stampedLocal));
        pushed++;
        continue;
      }
      if (localItem && extractTimestamp(localItem) <= remoteDeletedAt) {
        measurementsMap.delete(key);
        hasLocalChanges = true;
        updatedFromRemote++;
      }
      if (remoteDeletedAt > localDeletedAt) {
        measurementTombstones[key] = new Date(remoteDeletedAt).toISOString();
        tombstonesChanged = true;
      }
      continue;
    }

    const remoteTs = extractTimestamp(rM);
    if (localDeletedAt > 0 && localDeletedAt >= remoteTs && resolution !== 'use_cloud') {
      batchOps.push(buildMeasurementTombstoneCloudOp(currentUid, key, measurementTombstones[key]));
      pushed++;
      continue;
    }

    if (!localItem) {
      measurementsMap.set(key, { ...rM, id: key });
      pulled++;
      hasLocalChanges = true;
    } else {
      const localTs = extractTimestamp(localItem);
      if (remoteTs > localTs) {
        if (resolution === 'keep_local' || (resolution === 'smart_merge' && dirtyMeasurementKeys.has(key))) {
          const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
          measurementsMap.set(key, stampedLocal);
          batchOps.push(buildMeasurementCloudOp(currentUid, stampedLocal));
          pushed++;
        } else {
          const mergedMeasurement = preserveLocalMeasurementPhotos(
            { ...rM, id: key },
            localItem,
            localOnlyPhotos
          );
          measurementsMap.set(key, mergedMeasurement);
          updatedFromRemote++;
          hasLocalChanges = true;
        }
      } else if (localTs > remoteTs) {
        if (resolution === 'use_cloud') {
          const mergedMeasurement = preserveLocalMeasurementPhotos(
            { ...rM, id: key },
            localItem,
            localOnlyPhotos
          );
          measurementsMap.set(key, mergedMeasurement);
          updatedFromRemote++;
          hasLocalChanges = true;
        } else {
          batchOps.push(buildMeasurementCloudOp(currentUid, { ...localItem, id: key }));
          pushed++;
        }
      }
    }
  }

  if (!measurementsReadFailed) {
    const remoteMeasurementKeys = new Set(
      remoteMeasurements.map((m) => sanitizeFirestoreDocId(m.id, 'm', m.date))
    );
    for (const lM of localMeasurements) {
      const key = sanitizeFirestoreDocId(lM.id, 'm', lM.date);
      if (!remoteMeasurementKeys.has(key) && measurementsMap.has(key)) {
        if (
          !measurementsIncremental ||
          extractTimestamp(lM) > savedIncrementalCursorMs ||
          dirtyMeasurementKeys.has(key)
        ) {
          batchOps.push(buildMeasurementCloudOp(currentUid, { ...lM, id: key }));
          pushed++;
        }
      }
    }
    if (measurementsIncremental) {
      for (const [mId, deletedAt] of Object.entries(measurementTombstones)) {
        const key = sanitizeFirestoreDocId(mId, 'm');
        if (
          !remoteMeasurementKeys.has(key) &&
          !measurementsMap.has(key) &&
          parseTimestampValue(deletedAt) > savedIncrementalCursorMs
        ) {
          batchOps.push(buildMeasurementTombstoneCloudOp(currentUid, key, deletedAt));
          pushed++;
        }
      }
    }
  }

  const merged = Array.from(measurementsMap.values()).sort(
    (a, b) => extractEventDateTimestamp(b) - extractEventDateTimestamp(a)
  );

  return {
    merged,
    pushed,
    pulled,
    updatedFromRemote,
    hasLocalChanges,
    tombstonesChanged,
    batchOps,
  };
}
