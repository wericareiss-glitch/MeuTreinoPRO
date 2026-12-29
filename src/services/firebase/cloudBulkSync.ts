/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, doc, Firestore, getDoc } from 'firebase/firestore';
import {
  UserProfile,
  GeneratedWorkoutRoutine,
  WorkoutSessionSummary,
  BodyMeasurement,
} from '../../types/workout';
import { safeStorage } from '../../utils/storage';
import { logger } from '../../utils/logger';
import { sanitizeFirestoreDocId } from '../../utils/sessionRebuilder';
import { clearAllDirtySyncQueue, recordDeletedTombstones } from '../../utils/syncQueue';
import { resolveSingleMeasurementPhotosFromIdb } from '../../utils/photoVaultIdb';
import {
  deepCleanForFirestore,
  normalizeRemoteProfile,
  normalizeRemoteMeasurement,
} from './firebaseSanitizers';
import {
  FIRESTORE_SESSIONS_LIMIT,
  FIRESTORE_ROUTINES_LIMIT,
  FIRESTORE_MEASUREMENTS_LIMIT,
  isOfflineError,
  fetchAllSubcollectionDocs,
  BatchWriteOp,
  BatchCommitResult,
} from './firebaseBatch';
import { createCloudOpBuilders } from './cloudOpBuilders';

interface BulkSyncDeps {
  db: Firestore;
  getCurrentUid: () => string | null;
  isSyncAvailable: (userId?: string) => boolean;
  commitBatchWrites: (ops: BatchWriteOp[]) => Promise<BatchCommitResult>;
  builders: ReturnType<typeof createCloudOpBuilders>;
}

export function createCloudBulkSyncHelpers({
  db,
  getCurrentUid,
  isSyncAvailable,
  commitBatchWrites,
  builders,
}: BulkSyncDeps) {
  const syncAllToFirebase = async (userId: string, userProfile: UserProfile): Promise<boolean> => {
    if (userProfile.isVisitor || !isSyncAvailable(userId)) return false;
    const currentUid = getCurrentUid();
    if (!currentUid) return false;
    const ops: BatchWriteOp[] = [];

    ops.push(builders.buildProfileCloudOp({ ...userProfile, id: currentUid }, currentUid));

    const routines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${userId}_routines`, []);
    const routineIds = new Set(routines.map((r) => sanitizeFirestoreDocId(r.id, 'routine', r.letter || 'A')));
    routines.forEach((routine, idx) => {
      const routineWithOrder = routine as GeneratedWorkoutRoutine & { order?: number };
      ops.push(
        builders.buildRoutineCloudOp(currentUid, {
          ...routine,
          order: typeof routineWithOrder.order === 'number' ? routineWithOrder.order : idx,
        } as GeneratedWorkoutRoutine)
      );
    });

    const sessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${userId}_sessions`, []);
    const sessionIds = new Set(sessions.map((s) => sanitizeFirestoreDocId(s.id, 'session', s.date)));
    sessions.forEach((session) => ops.push(builders.buildSessionCloudOp(currentUid, session)));

    const rawMeasurements = safeStorage.get<BodyMeasurement[]>(`alex_u_${userId}_measurements`, []);
    const measurements = await Promise.all(
      rawMeasurements.map((m) => resolveSingleMeasurementPhotosFromIdb(userId, m))
    );
    const measurementIds = new Set(measurements.map((m) => sanitizeFirestoreDocId(m.id, 'm', m.date)));
    measurements.forEach((m) => ops.push(builders.buildMeasurementCloudOp(currentUid, m)));

    const tombstones = safeStorage.get<{
      routines?: Record<string, string>;
      sessions?: Record<string, string>;
      measurements?: Record<string, string>;
    }>(`alex_u_${userId}_deleted_tombstones`, {});

    for (const [rId, deletedAt] of Object.entries(tombstones?.routines || {})) {
      const safeId = sanitizeFirestoreDocId(rId, 'routine');
      if (!routineIds.has(safeId)) ops.push(builders.buildRoutineTombstoneCloudOp(currentUid, safeId, deletedAt));
    }
    for (const [sId, deletedAt] of Object.entries(tombstones?.sessions || {})) {
      const safeId = sanitizeFirestoreDocId(sId, 'session');
      if (!sessionIds.has(safeId)) ops.push(builders.buildSessionTombstoneCloudOp(currentUid, safeId, deletedAt));
    }
    for (const [mId, deletedAt] of Object.entries(tombstones?.measurements || {})) {
      const safeId = sanitizeFirestoreDocId(mId, 'm');
      if (!measurementIds.has(safeId)) ops.push(builders.buildMeasurementTombstoneCloudOp(currentUid, safeId, deletedAt));
    }

    const res = await commitBatchWrites(ops);
    const ok = !res.offline && res.failed === 0;
    if (ok) {
      safeStorage.set(`firebase_last_sync_${currentUid}`, new Date().toISOString());
      clearAllDirtySyncQueue(userId);
    }
    return ok;
  };

  const purgeMeasurementPhotosFromCloud = async (userId: string): Promise<boolean> => {
    if (!isSyncAvailable(userId)) return false;
    const currentUid = getCurrentUid();
    if (!currentUid) return false;
    const nowIso = new Date().toISOString();
    try {
      const remoteDocs = await fetchAllSubcollectionDocs(
        collection(db, 'users', currentUid, 'measurements'),
        FIRESTORE_MEASUREMENTS_LIMIT
      );
      const ops: BatchWriteOp[] = [];
      for (const docItem of remoteDocs) {
        const data = docItem.data() as Record<string, unknown>;
        if (data.deleted === true) continue;
        if (!data.photoFront && !data.photoBack && !data.photoSide) continue;
        ops.push({
          type: 'set',
          ref: doc(db, 'users', currentUid, 'measurements', docItem.id),
          data: deepCleanForFirestore({
            id: docItem.id,
            userId: currentUid,
            date: typeof data.date === 'string' && data.date ? data.date : nowIso,
            photoFront: null,
            photoBack: null,
            photoSide: null,
            updatedAt: nowIso,
          }),
          merge: true,
          label: `limpar fotos medida ${docItem.id}`,
        });
      }
      if (ops.length === 0) return true;
      const res = await commitBatchWrites(ops);
      return !res.offline && res.failed === 0;
    } catch (err) {
      if (isOfflineError(err)) return false;
      logger.warn('Erro ao limpar fotos das medições no Firestore:', err);
      return false;
    }
  };

  const reconcileBackupToFirebase = async (userId: string, userProfile: UserProfile): Promise<boolean> => {
    if (userProfile.isVisitor || !isSyncAvailable(userId)) return false;
    const currentUid = getCurrentUid();
    if (!currentUid) return false;
    try {
      const routines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${userId}_routines`, []);
      const sessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${userId}_sessions`, []);
      const measurements = safeStorage.get<BodyMeasurement[]>(`alex_u_${userId}_measurements`, []);

      const localRoutineIds = new Set(routines.map((r) => sanitizeFirestoreDocId(r.id, 'routine', r.letter || 'A')));
      const localSessionIds = new Set(sessions.map((s) => sanitizeFirestoreDocId(s.id, 'session', s.date)));
      const localMeasurementIds = new Set(measurements.map((m) => sanitizeFirestoreDocId(m.id, 'm', m.date)));

      const [remoteRoutines, remoteSessions, remoteMeasurements] = await Promise.all([
        fetchAllSubcollectionDocs(collection(db, 'users', currentUid, 'routines'), FIRESTORE_ROUTINES_LIMIT),
        fetchAllSubcollectionDocs(collection(db, 'users', currentUid, 'sessions'), FIRESTORE_SESSIONS_LIMIT),
        fetchAllSubcollectionDocs(collection(db, 'users', currentUid, 'measurements'), FIRESTORE_MEASUREMENTS_LIMIT),
      ]);

      const extraRoutineIds = remoteRoutines
        .filter((d) => !(d.data() as { deleted?: boolean })?.deleted && !localRoutineIds.has(d.id))
        .map((d) => d.id);
      const extraSessionIds = remoteSessions
        .filter((d) => !(d.data() as { deleted?: boolean })?.deleted && !localSessionIds.has(d.id))
        .map((d) => d.id);
      const extraMeasurementIds = remoteMeasurements
        .filter((d) => !(d.data() as { deleted?: boolean })?.deleted && !localMeasurementIds.has(d.id))
        .map((d) => d.id);

      if (extraRoutineIds.length > 0) recordDeletedTombstones(userId, 'routines', extraRoutineIds);
      if (extraSessionIds.length > 0) recordDeletedTombstones(userId, 'sessions', extraSessionIds);
      if (extraMeasurementIds.length > 0) recordDeletedTombstones(userId, 'measurements', extraMeasurementIds);

      safeStorage.remove(`firebase_last_incremental_sync_${currentUid}`);
      return await syncAllToFirebase(userId, userProfile);
    } catch (err) {
      if (isOfflineError(err)) return false;
      logger.warn('Erro ao reconciliar backup com o Firestore:', err);
      return false;
    }
  };

  const fetchUserDataFromFirebase = async (userId: string): Promise<{
    profile?: UserProfile;
    routines?: GeneratedWorkoutRoutine[];
    sessions?: WorkoutSessionSummary[];
    measurements?: BodyMeasurement[];
  } | null> => {
    if (!isSyncAvailable(userId)) return null;
    const currentUid = getCurrentUid();
    if (!currentUid) return null;
    try {
      const userDocSnap = await getDoc(doc(db, 'users', currentUid));
      const profile: UserProfile | undefined = userDocSnap.exists()
        ? normalizeRemoteProfile(userDocSnap.data())
        : undefined;

      const routinesDocs = await fetchAllSubcollectionDocs(
        collection(db, 'users', currentUid, 'routines'),
        FIRESTORE_ROUTINES_LIMIT
      );
      const routines: GeneratedWorkoutRoutine[] = [];
      routinesDocs.forEach((docItem) => {
        const data = docItem.data() as GeneratedWorkoutRoutine & { deleted?: boolean };
        if (!data.deleted) routines.push(data);
      });
      routines.sort((a, b) => {
        const aOrder = (a as GeneratedWorkoutRoutine & { order?: number }).order;
        const bOrder = (b as GeneratedWorkoutRoutine & { order?: number }).order;
        const aHasOrder = typeof aOrder === 'number';
        const bHasOrder = typeof bOrder === 'number';
        if (aHasOrder && bHasOrder) return aOrder - bOrder;
        if (aHasOrder) return -1;
        if (bHasOrder) return 1;
        return String(a.letter || '').localeCompare(String(b.letter || ''));
      });

      const sessionsDocs = await fetchAllSubcollectionDocs(
        collection(db, 'users', currentUid, 'sessions'),
        FIRESTORE_SESSIONS_LIMIT
      );
      const sessions: WorkoutSessionSummary[] = [];
      sessionsDocs.forEach((docItem) => {
        const data = docItem.data() as WorkoutSessionSummary & { deleted?: boolean };
        if (!data.deleted) sessions.push(data);
      });
      sessions.sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));

      const measurementsDocs = await fetchAllSubcollectionDocs(
        collection(db, 'users', currentUid, 'measurements'),
        FIRESTORE_MEASUREMENTS_LIMIT
      );
      const measurements: BodyMeasurement[] = [];
      measurementsDocs.forEach((docItem) => {
        const data = normalizeRemoteMeasurement(docItem.data()) as BodyMeasurement & { deleted?: boolean };
        if (!data.deleted) measurements.push(data);
      });
      measurements.sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));

      return { profile, routines, sessions, measurements };
    } catch (err) {
      if (isOfflineError(err)) {
        logger.warn('Firebase Firestore offline ou sem conexão: mantendo dados locais do dispositivo.');
        return null;
      }
      logger.error('Erro ao baixar dados do Firestore:', err);
      return null;
    }
  };

  return {
    syncAllToFirebase,
    purgeMeasurementPhotosFromCloud,
    reconcileBackupToFirebase,
    fetchUserDataFromFirebase,
  };
}
