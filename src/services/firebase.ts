/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  setDoc,
  getDoc,
  collection,
  getDocFromServer,
} from 'firebase/firestore';
import { app, auth, resolvedDatabaseId, loginWithGoogle, logoutFirebase } from './firebaseAuth';
import {
  UserProfile,
  GeneratedWorkoutRoutine,
  WorkoutSessionSummary,
  BodyMeasurement,
} from '../types/workout';
import { safeStorage } from '../utils/storage';
import { logger } from '../utils/logger';
import { sanitizeFirestoreDocId } from '../utils/sessionRebuilder';
import { clearAllDirtySyncQueue, recordDeletedTombstones } from '../utils/syncQueue';
import { resolveSingleMeasurementPhotosFromIdb } from '../utils/photoVaultIdb';
import {
  deepCleanForFirestore,
  normalizeRemoteProfile,
  normalizeRemoteMeasurement,
  buildAllowedUserProfilePayload,
  buildAllowedRoutinePayload,
  buildAllowedSessionPayload,
  buildAllowedMeasurementPayload,
} from './firebase/firebaseSanitizers';
import {
  FIRESTORE_SESSIONS_LIMIT,
  FIRESTORE_ROUTINES_LIMIT,
  FIRESTORE_MEASUREMENTS_LIMIT,
  isOfflineError,
  fetchAllSubcollectionDocs,
  fetchIncrementalSubcollectionDocs,
  BatchWriteOp,
  BatchCommitResult,
  commitBatchWritesWithDb,
} from './firebase/firebaseBatch';

export {
  app,
  auth,
  loginWithGoogle,
  logoutFirebase,
  deepCleanForFirestore,
  normalizeRemoteProfile,
  normalizeRemoteMeasurement,
  FIRESTORE_SESSIONS_LIMIT,
  FIRESTORE_ROUTINES_LIMIT,
  FIRESTORE_MEASUREMENTS_LIMIT,
  isOfflineError,
  fetchAllSubcollectionDocs,
  fetchIncrementalSubcollectionDocs,
};
export type { BatchWriteOp, BatchCommitResult };

// CRITICAL: Firestore com databaseId explícito + cache offline persistente multi-aba
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      resolvedDatabaseId
    );
  } catch {
    return getFirestore(app, resolvedDatabaseId);
  }
})();

export async function commitBatchWrites(ops: BatchWriteOp[]): Promise<BatchCommitResult> {
  return commitBatchWritesWithDb(db, ops);
}

// Teste de conexão mandatório com Firestore (deduplicado com TTL de 2min)
const CONNECTION_CHECK_TTL_MS = 120_000;
let lastConnectedAt = 0;
let inFlightConnectionCheck: Promise<boolean> | null = null;

export async function testConnection(force = false): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    lastConnectedAt = 0;
    return false;
  }
  if (!force && lastConnectedAt > 0 && Date.now() - lastConnectedAt < CONNECTION_CHECK_TTL_MS) {
    return true;
  }
  if (inFlightConnectionCheck) {
    return inFlightConnectionCheck;
  }

  inFlightConnectionCheck = (async () => {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      lastConnectedAt = Date.now();
      return true;
    } catch (error) {
      if (isOfflineError(error)) {
        lastConnectedAt = 0;
        logger.warn('Firebase Firestore: cliente offline ou aguardando conexão.');
        return false;
      }
      const code = (error as { code?: string } | null)?.code || '';
      if (code === 'permission-denied' || code === 'not-found') {
        lastConnectedAt = Date.now();
        return true;
      }
      lastConnectedAt = 0;
      return false;
    } finally {
      inFlightConnectionCheck = null;
    }
  })();

  return inFlightConnectionCheck;
}
if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => {
    lastConnectedAt = 0;
  });
  testConnection().catch(() => {});
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function redactEmailForLog(email?: string | null): string | null {
  return email ? '[redacted]' : null;
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: redactEmailForLog(auth.currentUser?.email),
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: redactEmailForLog(provider.email),
        })) || [],
    },
    operationType,
    path,
  };
  logger.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isFirebaseCloudSyncAvailable(userId?: string): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser) return false;
  if (userId && (userId.startsWith('user_guest_') || userId.startsWith('alex_guest_'))) {
    return false;
  }
  if (userId && auth.currentUser.uid !== userId) {
    return false;
  }
  return true;
}

export function buildProfileCloudOp(profile: UserProfile, currentUid: string): BatchWriteOp {
  return {
    type: 'set',
    ref: doc(db, 'users', currentUid),
    data: buildAllowedUserProfilePayload(profile, currentUid),
    merge: true,
    label: `perfil ${currentUid}`,
  };
}

export function buildRoutineCloudOp(currentUid: string, routine: GeneratedWorkoutRoutine): BatchWriteOp {
  const safeDocId = sanitizeFirestoreDocId(routine.id, 'routine', routine.letter || 'A');
  return {
    type: 'set',
    ref: doc(db, 'users', currentUid, 'routines', safeDocId),
    data: buildAllowedRoutinePayload({ ...routine, id: safeDocId }, currentUid),
    merge: true,
    label: `rotina ${safeDocId}`,
  };
}

export function buildRoutineTombstoneCloudOp(
  currentUid: string,
  routineId: string,
  deletedAtIso?: string
): BatchWriteOp {
  const safeDocId = sanitizeFirestoreDocId(routineId, 'routine');
  const nowIso = deletedAtIso || new Date().toISOString();
  return {
    type: 'set',
    ref: doc(db, 'users', currentUid, 'routines', safeDocId),
    data: deepCleanForFirestore({
      id: safeDocId,
      userId: currentUid,
      name: 'deleted',
      deleted: true,
      deletedAt: nowIso,
      updatedAt: nowIso,
    }),
    label: `exclusão rotina ${safeDocId}`,
  };
}

export function buildSessionCloudOp(currentUid: string, session: WorkoutSessionSummary): BatchWriteOp {
  const safeDocId = sanitizeFirestoreDocId(session.id, 'session', session.date);
  return {
    type: 'set',
    ref: doc(db, 'users', currentUid, 'sessions', safeDocId),
    data: buildAllowedSessionPayload({ ...session, id: safeDocId }, currentUid),
    merge: true,
    label: `sessão ${safeDocId}`,
  };
}

export function buildSessionTombstoneCloudOp(
  currentUid: string,
  sessionId: string,
  deletedAtIso?: string
): BatchWriteOp {
  const safeDocId = sanitizeFirestoreDocId(sessionId, 'session');
  const nowIso = deletedAtIso || new Date().toISOString();
  return {
    type: 'set',
    ref: doc(db, 'users', currentUid, 'sessions', safeDocId),
    data: deepCleanForFirestore({
      id: safeDocId,
      userId: currentUid,
      date: nowIso,
      deleted: true,
      deletedAt: nowIso,
      updatedAt: nowIso,
    }),
    label: `exclusão sessão ${safeDocId}`,
  };
}

export function buildMeasurementCloudOp(currentUid: string, measurement: BodyMeasurement): BatchWriteOp {
  const safeDocId = sanitizeFirestoreDocId(measurement.id, 'm', measurement.date);
  return {
    type: 'set',
    ref: doc(db, 'users', currentUid, 'measurements', safeDocId),
    data: buildAllowedMeasurementPayload({ ...measurement, id: safeDocId }, currentUid),
    merge: true,
    label: `medida ${safeDocId}`,
  };
}

export function buildMeasurementTombstoneCloudOp(
  currentUid: string,
  measurementId: string,
  deletedAtIso?: string
): BatchWriteOp {
  const safeDocId = sanitizeFirestoreDocId(measurementId, 'm');
  const nowIso = deletedAtIso || new Date().toISOString();
  return {
    type: 'set',
    ref: doc(db, 'users', currentUid, 'measurements', safeDocId),
    data: deepCleanForFirestore({
      id: safeDocId,
      userId: currentUid,
      date: nowIso,
      deleted: true,
      deletedAt: nowIso,
      updatedAt: nowIso,
    }),
    label: `exclusão medida ${safeDocId}`,
  };
}

export async function syncUserProfileToCloud(profile: UserProfile): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || !profile.id || profile.isVisitor || profile.id.startsWith('user_guest_')) {
    return false;
  }
  if (auth.currentUser.uid !== profile.id) return false;
  const currentUid = auth.currentUser.uid;
  const path = `users/${currentUid}`;
  try {
    const sanitized = buildAllowedUserProfilePayload(profile, currentUid);
    await setDoc(doc(db, 'users', currentUid), sanitized, { merge: true });
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      logger.warn('Firebase Firestore offline: perfil salvo apenas localmente.');
      return false;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function syncRoutineToCloud(userId: string, routine: GeneratedWorkoutRoutine): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
  const safeDocId = sanitizeFirestoreDocId(routine.id, 'routine', routine.letter || 'A');
  const path = `users/${currentUid}/routines/${safeDocId}`;
  try {
    const sanitized = buildAllowedRoutinePayload({ ...routine, id: safeDocId }, currentUid);
    await setDoc(doc(db, 'users', currentUid, 'routines', safeDocId), sanitized, { merge: true });
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      logger.warn('Firebase Firestore offline: rotina salva apenas localmente.');
      return false;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function syncRoutinesToCloud(userId: string, routines: GeneratedWorkoutRoutine[]): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  if (routines.length === 0) return true;
  const currentUid = auth.currentUser!.uid;
  const ops: BatchWriteOp[] = routines.map((routine, i) => {
    const routineWithOrder = routine as GeneratedWorkoutRoutine & { order?: number };
    return buildRoutineCloudOp(currentUid, {
      ...routine,
      order: typeof routineWithOrder.order === 'number' ? routineWithOrder.order : i,
    } as GeneratedWorkoutRoutine);
  });
  const res = await commitBatchWrites(ops);
  return !res.offline && res.failed === 0;
}

export async function deleteRoutineFromCloud(userId: string, routineId: string): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
  const safeDocId = sanitizeFirestoreDocId(routineId, 'routine');
  const path = `users/${currentUid}/routines/${safeDocId}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'users', currentUid, 'routines', safeDocId),
      deepCleanForFirestore({
        id: safeDocId,
        userId: currentUid,
        name: 'deleted',
        deleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
      })
    );
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      logger.warn('Firebase Firestore offline: exclusão da rotina será sincronizada mais tarde.');
      return false;
    }
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

export async function syncSessionToCloud(userId: string, session: WorkoutSessionSummary): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
  const safeDocId = sanitizeFirestoreDocId(session.id, 'session', session.date);
  const path = `users/${currentUid}/sessions/${safeDocId}`;
  try {
    const sanitized = buildAllowedSessionPayload({ ...session, id: safeDocId }, currentUid);
    await setDoc(doc(db, 'users', currentUid, 'sessions', safeDocId), sanitized, { merge: true });
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      logger.warn('Firebase Firestore offline: sessão salva apenas localmente.');
      return false;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function deleteSessionFromCloud(userId: string, sessionId: string): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
  const safeDocId = sanitizeFirestoreDocId(sessionId, 'session');
  const path = `users/${currentUid}/sessions/${safeDocId}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'users', currentUid, 'sessions', safeDocId),
      deepCleanForFirestore({
        id: safeDocId,
        userId: currentUid,
        date: nowIso,
        deleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
      })
    );
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      logger.warn('Firebase Firestore offline: exclusão da sessão será sincronizada mais tarde.');
      return false;
    }
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

export async function clearAllSessionsFromCloud(userId: string): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
  const path = `users/${currentUid}/sessions`;
  const nowIso = new Date().toISOString();
  try {
    const sessionDocs = await fetchAllSubcollectionDocs(
      collection(db, 'users', currentUid, 'sessions'),
      FIRESTORE_SESSIONS_LIMIT
    );
    const ops: BatchWriteOp[] = sessionDocs.map((docItem) => ({
      type: 'set',
      ref: doc(db, 'users', currentUid, 'sessions', docItem.id),
      data: deepCleanForFirestore({
        id: docItem.id,
        userId: currentUid,
        date: (docItem.data() as { date?: string })?.date || nowIso,
        deleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
      }),
      label: `limpar sessão ${docItem.id}`,
    }));
    const res = await commitBatchWrites(ops);
    return !res.offline && res.failed === 0;
  } catch (err) {
    if (isOfflineError(err)) {
      logger.warn('Firebase Firestore offline: limpeza de sessões será sincronizada mais tarde.');
      return false;
    }
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

export async function deleteAllUserDataFromCloud(userId: string): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
  try {
    const subcollections: Array<{ name: 'routines' | 'sessions' | 'measurements'; max: number }> = [
      { name: 'routines', max: FIRESTORE_ROUTINES_LIMIT },
      { name: 'sessions', max: FIRESTORE_SESSIONS_LIMIT },
      { name: 'measurements', max: FIRESTORE_MEASUREMENTS_LIMIT },
    ];
    const deleteOps: BatchWriteOp[] = [];
    for (const sub of subcollections) {
      const subDocs = await fetchAllSubcollectionDocs(collection(db, 'users', currentUid, sub.name), sub.max);
      subDocs.forEach((docItem) => {
        deleteOps.push({
          type: 'delete',
          ref: doc(db, 'users', currentUid, sub.name, docItem.id),
          label: `excluir ${sub.name}/${docItem.id}`,
        });
      });
    }
    deleteOps.push({
      type: 'delete',
      ref: doc(db, 'users', currentUid),
      label: `excluir perfil ${currentUid}`,
    });
    const res = await commitBatchWrites(deleteOps);
    return !res.offline && res.failed === 0;
  } catch (err) {
    if (isOfflineError(err)) {
      logger.warn('Firebase Firestore offline: exclusão em nuvem não pôde ser concluída agora.');
      return false;
    }
    logger.warn('Erro ao excluir dados do usuário no Firestore:', err);
    return false;
  }
}

export async function syncMeasurementToCloud(userId: string, measurement: BodyMeasurement): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
  const safeDocId = sanitizeFirestoreDocId(measurement.id, 'm', measurement.date);
  const path = `users/${currentUid}/measurements/${safeDocId}`;
  try {
    const sanitized = buildAllowedMeasurementPayload({ ...measurement, id: safeDocId }, currentUid);
    await setDoc(doc(db, 'users', currentUid, 'measurements', safeDocId), sanitized, { merge: true });
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      logger.warn('Firebase Firestore offline: medida salva apenas localmente.');
      return false;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function deleteMeasurementFromCloud(userId: string, measurementId: string): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
  const safeDocId = sanitizeFirestoreDocId(measurementId, 'm');
  const path = `users/${currentUid}/measurements/${safeDocId}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'users', currentUid, 'measurements', safeDocId),
      deepCleanForFirestore({
        id: safeDocId,
        userId: currentUid,
        date: nowIso,
        deleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
      })
    );
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      logger.warn('Firebase Firestore offline: exclusão da medida será sincronizada mais tarde.');
      return false;
    }
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

export async function syncAllToFirebase(userId: string, userProfile: UserProfile): Promise<boolean> {
  if (userProfile.isVisitor || !isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
  const ops: BatchWriteOp[] = [];

  ops.push(buildProfileCloudOp({ ...userProfile, id: currentUid }, currentUid));

  const routines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${userId}_routines`, []);
  const routineIds = new Set(routines.map((r) => sanitizeFirestoreDocId(r.id, 'routine', r.letter || 'A')));
  routines.forEach((routine, idx) => {
    const routineWithOrder = routine as GeneratedWorkoutRoutine & { order?: number };
    ops.push(
      buildRoutineCloudOp(currentUid, {
        ...routine,
        order: typeof routineWithOrder.order === 'number' ? routineWithOrder.order : idx,
      } as GeneratedWorkoutRoutine)
    );
  });

  const sessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${userId}_sessions`, []);
  const sessionIds = new Set(sessions.map((s) => sanitizeFirestoreDocId(s.id, 'session', s.date)));
  sessions.forEach((session) => ops.push(buildSessionCloudOp(currentUid, session)));

  const rawMeasurements = safeStorage.get<BodyMeasurement[]>(`alex_u_${userId}_measurements`, []);
  const measurements = await Promise.all(
    rawMeasurements.map((m) => resolveSingleMeasurementPhotosFromIdb(userId, m))
  );
  const measurementIds = new Set(measurements.map((m) => sanitizeFirestoreDocId(m.id, 'm', m.date)));
  measurements.forEach((m) => ops.push(buildMeasurementCloudOp(currentUid, m)));

  const tombstones = safeStorage.get<{
    routines?: Record<string, string>;
    sessions?: Record<string, string>;
    measurements?: Record<string, string>;
  }>(`alex_u_${userId}_deleted_tombstones`, {});

  for (const [rId, deletedAt] of Object.entries(tombstones?.routines || {})) {
    const safeId = sanitizeFirestoreDocId(rId, 'routine');
    if (!routineIds.has(safeId)) ops.push(buildRoutineTombstoneCloudOp(currentUid, safeId, deletedAt));
  }
  for (const [sId, deletedAt] of Object.entries(tombstones?.sessions || {})) {
    const safeId = sanitizeFirestoreDocId(sId, 'session');
    if (!sessionIds.has(safeId)) ops.push(buildSessionTombstoneCloudOp(currentUid, safeId, deletedAt));
  }
  for (const [mId, deletedAt] of Object.entries(tombstones?.measurements || {})) {
    const safeId = sanitizeFirestoreDocId(mId, 'm');
    if (!measurementIds.has(safeId)) ops.push(buildMeasurementTombstoneCloudOp(currentUid, safeId, deletedAt));
  }

  const res = await commitBatchWrites(ops);
  const ok = !res.offline && res.failed === 0;
  if (ok) {
    safeStorage.set(`firebase_last_sync_${currentUid}`, new Date().toISOString());
    clearAllDirtySyncQueue(userId);
  }
  return ok;
}

export async function purgeMeasurementPhotosFromCloud(userId: string): Promise<boolean> {
  if (!isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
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
}

export async function reconcileBackupToFirebase(userId: string, userProfile: UserProfile): Promise<boolean> {
  if (userProfile.isVisitor || !isFirebaseCloudSyncAvailable(userId)) return false;
  const currentUid = auth.currentUser!.uid;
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
}

export async function fetchUserDataFromFirebase(userId: string): Promise<{
  profile?: UserProfile;
  routines?: GeneratedWorkoutRoutine[];
  sessions?: WorkoutSessionSummary[];
  measurements?: BodyMeasurement[];
} | null> {
  if (!isFirebaseCloudSyncAvailable(userId)) return null;
  const currentUid = auth.currentUser!.uid;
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
}
