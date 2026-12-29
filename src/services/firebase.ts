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
import { logger } from '../utils/logger';
import { sanitizeFirestoreDocId } from '../utils/sessionRebuilder';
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
import { createCloudOpBuilders } from './firebase/cloudOpBuilders';
import { createCloudBulkSyncHelpers } from './firebase/cloudBulkSync';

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

const cloudOpBuilders = createCloudOpBuilders(db);
export const {
  buildProfileCloudOp,
  buildRoutineCloudOp,
  buildRoutineTombstoneCloudOp,
  buildSessionCloudOp,
  buildSessionTombstoneCloudOp,
  buildMeasurementCloudOp,
  buildMeasurementTombstoneCloudOp,
} = cloudOpBuilders;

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

export const {
  syncAllToFirebase,
  purgeMeasurementPhotosFromCloud,
  reconcileBackupToFirebase,
  fetchUserDataFromFirebase,
} = createCloudBulkSyncHelpers({
  db,
  getCurrentUid: () => auth.currentUser?.uid || null,
  isSyncAvailable: isFirebaseCloudSyncAvailable,
  commitBatchWrites,
  builders: cloudOpBuilders,
});
