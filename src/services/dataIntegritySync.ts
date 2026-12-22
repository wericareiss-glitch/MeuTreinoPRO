/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { 
  collection, 
  doc, 
  getDoc, 
} from 'firebase/firestore';
import { 
  db, 
  auth, 
  testConnection, 
  normalizeRemoteProfile,
  normalizeRemoteMeasurement,
  fetchAllSubcollectionDocs,
  fetchIncrementalSubcollectionDocs,
  commitBatchWrites,
  buildProfileCloudOp,
  buildRoutineCloudOp,
  buildRoutineTombstoneCloudOp,
  buildSessionCloudOp,
  buildSessionTombstoneCloudOp,
  buildMeasurementCloudOp,
  buildMeasurementTombstoneCloudOp,
  BatchWriteOp,
  FIRESTORE_SESSIONS_LIMIT,
  FIRESTORE_ROUTINES_LIMIT,
  FIRESTORE_MEASUREMENTS_LIMIT,
} from './firebase';
import { 
  UserProfile, 
  WorkoutSessionSummary, 
  GeneratedWorkoutRoutine, 
  BodyMeasurement,
} from '../types/workout';
import { safeStorage } from '../utils/storage';
import { authStorage } from '../utils/auth';
import {
  sanitizeFirestoreDocId,
  extractEventDateTimestamp,
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
} from '../utils/sessionRebuilder';

import {
  getTombstonesKey,
  readTombstones,
  recordDeletedTombstone,
  recordDeletedTombstones,
  readDirtySyncQueue,
  clearDirtySyncItems,
} from '../utils/syncQueue';
import {
  getLocalOnlyPhotosPref,
  preserveLocalMeasurementPhotos,
} from '../utils/measurementPhotos';
import {
  resolveSingleMeasurementPhotosFromIdb,
  saveMeasurementsPhotosBatchToIdb,
} from '../utils/photoVaultIdb';
import {
  buildConflictPreservedSessionId,
  detectMultiDeviceConflicts,
  SyncConflictReport,
  SyncConflictResolution,
} from '../utils/syncConflict';
import {
  reportSyncStarted,
  reportSyncFinished,
  reportPendingSyncConflict,
} from '../utils/syncStatus';
import {
  mergeCustomExercises,
  syncCustomExercisesFromProfile,
} from '../utils/exerciseFilters';
import {
  mergeExerciseGoals,
  syncExerciseGoalsFromProfile,
  mergeAchievedGoals,
  syncAchievedGoalsFromProfile,
} from '../utils/exerciseGoals';
import { syncWeightUnitFromProfile } from '../utils/weightUnit';

export {
  extractEventDateTimestamp,
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
  recordDeletedTombstone,
  recordDeletedTombstones,
};
export type { SyncConflictReport, SyncConflictResolution };

export interface IntegrityReport {
  timestamp: string;
  isOnline: boolean;
  firestoreConnected: boolean;
  userAuthId: string | null;
  status: 'healthy' | 'merged' | 'offline' | 'error' | 'conflict_pending';
  summaryMessage: string;
  discrepanciesResolved: number;
  hasLocalUpdates: boolean;
  conflictReport?: SyncConflictReport;
  details: {
    sessions: {
      localCount: number;
      remoteCount: number;
      mergedTotal: number;
      pulledFromCloud: number;
      pushedToCloud: number;
      updatedFromRemoteTimestamp: number;
    };
    routines: {
      localCount: number;
      remoteCount: number;
      mergedTotal: number;
      pulledFromCloud: number;
      pushedToCloud: number;
      updatedFromRemoteTimestamp: number;
    };
    measurements: {
      localCount: number;
      remoteCount: number;
      mergedTotal: number;
      pulledFromCloud: number;
      pushedToCloud: number;
      updatedFromRemoteTimestamp: number;
    };
    profile: {
      localFound: boolean;
      remoteFound: boolean;
      status: 'in_sync' | 'merged_to_local' | 'pushed_to_cloud' | 'unchanged';
    };
  };
}

// Throttle e deduplicação por usuário para sincronização automática em segundo plano
const lastAutoSyncByUser = new Map<string, number>();
const AUTO_SYNC_THROTTLE_MS = 15000; // 15 segundos
const inFlightSyncByUser = new Map<string, Promise<IntegrityReport>>();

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
      const ms = obj.seconds * 1000 + Math.floor((typeof obj.nanoseconds === 'number' ? obj.nanoseconds : 0) / 1e6);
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

// Helpers rebuildHistoryLogsFromSessions, recalculateWeeklyVolumeFromSessions e extractEventDateTimestamp
// são importados de ../utils/sessionRebuilder e re-exportados acima para evitar dependências circulares.

/**
 * Executa a verificação completa de integridade comparando as chaves salvas no safeStorage com o Firestore.
 */
export async function verifyAndMergeDatabase(
  userId: string,
  options?: { force?: boolean; silent?: boolean; resolution?: SyncConflictResolution }
): Promise<IntegrityReport> {
  const existingInFlight = inFlightSyncByUser.get(userId);
  if (existingInFlight) {
    return existingInFlight;
  }
  const promise = runVerifyAndMergeDatabase(userId, options).finally(() => {
    inFlightSyncByUser.delete(userId);
  });
  inFlightSyncByUser.set(userId, promise);
  return promise;
}

async function runVerifyAndMergeDatabase(
  userId: string,
  options?: { force?: boolean; silent?: boolean; resolution?: SyncConflictResolution }
): Promise<IntegrityReport> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const activeUser = authStorage.getActiveUser();
  const localUser =
    activeUser && activeUser.id === userId
      ? activeUser
      : authStorage.getUsers().find((u) => u.id === userId);
  const currentUid = auth.currentUser?.uid || null;
  const isGuest =
    !userId ||
    userId.startsWith('user_guest_') ||
    userId.startsWith('alex_guest_') ||
    localUser?.isVisitor ||
    !currentUid ||
    currentUid !== userId;
  const nowIso = new Date().toISOString();

  const report: IntegrityReport = {
    timestamp: nowIso,
    isOnline,
    firestoreConnected: false,
    userAuthId: currentUid,
    status: 'healthy',
    summaryMessage: isGuest
      ? 'Modo visitante/local ativo. Dados mantidos com segurança no dispositivo.'
      : 'Verificando sincronização e integridade dos seus dados...',
    discrepanciesResolved: 0,
    hasLocalUpdates: false,
    details: {
      sessions: { localCount: 0, remoteCount: 0, mergedTotal: 0, pulledFromCloud: 0, pushedToCloud: 0, updatedFromRemoteTimestamp: 0 },
      routines: { localCount: 0, remoteCount: 0, mergedTotal: 0, pulledFromCloud: 0, pushedToCloud: 0, updatedFromRemoteTimestamp: 0 },
      measurements: { localCount: 0, remoteCount: 0, mergedTotal: 0, pulledFromCloud: 0, pushedToCloud: 0, updatedFromRemoteTimestamp: 0 },
      profile: { localFound: false, remoteFound: false, status: 'unchanged' },
    },
  };

  if (!isOnline) {
    report.status = 'offline';
    report.summaryMessage = 'Dispositivo offline. Seus dados salvos neste aparelho estão intactos.';
    return report;
  }

  if (isGuest || !currentUid) {
    report.status = 'healthy';
    report.summaryMessage = 'Modo visitante/local ativo. Dados mantidos com segurança no armazenamento local.';
    safeStorage.set(`firebase_last_integrity_check_${userId}`, nowIso);
    safeStorage.set(`firebase_last_integrity_report_${userId}`, report);
    return report;
  }

  // 1. Testa conectividade com o Firestore
  try {
    const isConnected = await testConnection();
    report.firestoreConnected = isConnected;
  } catch {
    report.firestoreConnected = false;
  }

  if (!report.firestoreConnected) {
    report.status = 'offline';
    report.summaryMessage = 'Sincronização na nuvem temporariamente indisponível. Seus dados locais estão intactos.';
    return report;
  }

  lastAutoSyncByUser.set(userId, Date.now());
  reportSyncStarted();

  try {
    // ========================================================
    // A. VERIFICAR SE JÁ EXISTEM DADOS LOCAIS PARA MODO INCREMENTAL
    // ========================================================
    const incrementalCursorKey = `firebase_last_incremental_sync_${userId}`;
    const savedIncrementalCursor = safeStorage.get<string | null>(incrementalCursorKey, null);
    const savedIncrementalCursorMs = parseTimestampValue(savedIncrementalCursor);
    const hasInitializedLocalData =
      safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${userId}_sessions`, []).length > 0 ||
      safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${userId}_routines`, []).length > 0 ||
      safeStorage.get<BodyMeasurement[]>(`alex_u_${userId}_measurements`, []).length > 0 ||
      safeStorage.get<boolean>(`alex_u_${userId}_has_init_routines`, false);
    // Usa modo incremental quando não for sync forçado e já existe cursor + cache local populado
    const canTryIncremental =
      !options?.force && Boolean(savedIncrementalCursor) && savedIncrementalCursorMs > 0 && hasInitializedLocalData;
    // Margem de segurança de 60s para relógios levemente dessincronizados entre dispositivos
    const effectiveSinceIso = canTryIncremental
      ? new Date(Math.max(0, savedIncrementalCursorMs - 60_000)).toISOString()
      : null;

    const remoteSessions: (WorkoutSessionSummary & { deleted?: boolean; deletedAt?: string })[] = [];
    const remoteRoutines: (GeneratedWorkoutRoutine & { deleted?: boolean; deletedAt?: string; order?: number })[] = [];
    const remoteMeasurements: (BodyMeasurement & { deleted?: boolean; deletedAt?: string })[] = [];

    let profileReadFailed = false;
    let sessionsReadFailed = false;
    let routinesReadFailed = false;
    let measurementsReadFailed = false;
    let sessionsIncremental = false;
    let routinesIncremental = false;
    let measurementsIncremental = false;
    let failedCloudReads = 0;

    // Dispara as 4 leituras em paralelo para reduzir drasticamente latência em redes 4G/5G
    const [remoteProfile] = await Promise.all([
      (async (): Promise<UserProfile | null> => {
        try {
          const userDocRef = doc(db, 'users', currentUid);
          const userSnap = await getDoc(userDocRef);
          if (userSnap.exists()) {
            const normalized = normalizeRemoteProfile(userSnap.data());
            report.details.profile.remoteFound = true;
            return normalized;
          }
          return null;
        } catch (err) {
          profileReadFailed = true;
          failedCloudReads++;
          console.warn('Erro ao consultar perfil remoto no Firestore:', err);
          return null;
        }
      })(),
      (async () => {
        try {
          const colRef = collection(db, 'users', currentUid, 'sessions');
          const incDocs = effectiveSinceIso
            ? await fetchIncrementalSubcollectionDocs(colRef, effectiveSinceIso, FIRESTORE_SESSIONS_LIMIT)
            : null;
          if (incDocs !== null) {
            sessionsIncremental = true;
            incDocs.forEach((docSnap) => {
              remoteSessions.push(docSnap.data() as WorkoutSessionSummary & { deleted?: boolean; deletedAt?: string });
            });
          } else {
            const sessionDocs = await fetchAllSubcollectionDocs(colRef, FIRESTORE_SESSIONS_LIMIT);
            sessionDocs.forEach((docSnap) => {
              remoteSessions.push(docSnap.data() as WorkoutSessionSummary & { deleted?: boolean; deletedAt?: string });
            });
          }
          report.details.sessions.remoteCount = remoteSessions.filter((s) => !s.deleted).length;
        } catch (err) {
          sessionsReadFailed = true;
          failedCloudReads++;
          console.warn('Erro ao consultar sessões remotas:', err);
        }
      })(),
      (async () => {
        try {
          const colRef = collection(db, 'users', currentUid, 'routines');
          const incDocs = effectiveSinceIso
            ? await fetchIncrementalSubcollectionDocs(colRef, effectiveSinceIso, FIRESTORE_ROUTINES_LIMIT)
            : null;
          if (incDocs !== null) {
            routinesIncremental = true;
            incDocs.forEach((docSnap) => {
              remoteRoutines.push(docSnap.data() as GeneratedWorkoutRoutine & { deleted?: boolean; deletedAt?: string; order?: number });
            });
          } else {
            const routineDocs = await fetchAllSubcollectionDocs(colRef, FIRESTORE_ROUTINES_LIMIT);
            routineDocs.forEach((docSnap) => {
              remoteRoutines.push(docSnap.data() as GeneratedWorkoutRoutine & { deleted?: boolean; deletedAt?: string; order?: number });
            });
          }
          report.details.routines.remoteCount = remoteRoutines.filter((r) => !r.deleted).length;
        } catch (err) {
          routinesReadFailed = true;
          failedCloudReads++;
          console.warn('Erro ao consultar rotinas remotas:', err);
        }
      })(),
      (async () => {
        try {
          const colRef = collection(db, 'users', currentUid, 'measurements');
          const incDocs = effectiveSinceIso
            ? await fetchIncrementalSubcollectionDocs(colRef, effectiveSinceIso, FIRESTORE_MEASUREMENTS_LIMIT)
            : null;
          if (incDocs !== null) {
            measurementsIncremental = true;
            incDocs.forEach((docSnap) => {
              remoteMeasurements.push(
                normalizeRemoteMeasurement(docSnap.data()) as BodyMeasurement & { deleted?: boolean; deletedAt?: string }
              );
            });
          } else {
            const measurementDocs = await fetchAllSubcollectionDocs(colRef, FIRESTORE_MEASUREMENTS_LIMIT);
            measurementDocs.forEach((docSnap) => {
              remoteMeasurements.push(
                normalizeRemoteMeasurement(docSnap.data()) as BodyMeasurement & { deleted?: boolean; deletedAt?: string }
              );
            });
          }
          report.details.measurements.remoteCount = remoteMeasurements.filter((m) => !m.deleted).length;
        } catch (err) {
          measurementsReadFailed = true;
          failedCloudReads++;
          console.warn('Erro ao consultar medidas remotas:', err);
        }
      })(),
    ]);

    // Recarrega o snapshot local mais recente APÓS as leituras de rede para evitar sobrescrever edições feitas durante a sincronização
    const localSessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${userId}_sessions`, []);
    const localRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${userId}_routines`, []);
    const rawLocalMeasurements = safeStorage.get<BodyMeasurement[]>(`alex_u_${userId}_measurements`, []);
    const localMeasurements = await Promise.all(
      rawLocalMeasurements.map((m) => resolveSingleMeasurementPhotosFromIdb(userId, m))
    );
    const tombstones = readTombstones(userId);
    let tombstonesChanged = false;
    const latestActiveUser = authStorage.getActiveUser();
    const freshLocalUser =
      latestActiveUser && latestActiveUser.id === userId
        ? latestActiveUser
        : authStorage.getUsers().find((u) => u.id === userId);

    report.details.sessions.localCount = localSessions.length;
    report.details.routines.localCount = localRoutines.length;
    report.details.measurements.localCount = localMeasurements.length;
    report.details.profile.localFound = !!freshLocalUser;

    let hasLocalChangesMade = false;
    const dirtyQueue = readDirtySyncQueue(userId);

    // Detecção inteligente de conflito entre dispositivos em sincronizações automáticas:
    // Se há alterações locais pendentes E dados mais novos na nuvem, pausa antes de sobrescrever
    // e exibe aviso discreto para o usuário escolher Mesclar / Manter local / Usar nuvem.
    if (!options?.resolution && !options?.force && failedCloudReads === 0) {
      const conflictReport = detectMultiDeviceConflicts({
        userId,
        localSessions,
        remoteSessions,
        localRoutines,
        remoteRoutines,
        localMeasurements,
        remoteMeasurements,
        localProfile: freshLocalUser,
        remoteProfile,
        dirtyQueue,
        tombstones,
        savedIncrementalCursorMs,
        sessionsIncremental,
        routinesIncremental,
        measurementsIncremental,
        extractTimestamp,
        parseTimestampValue,
      });

      if (conflictReport) {
        report.status = 'conflict_pending';
        report.conflictReport = conflictReport;
        report.summaryMessage = `Existem ${conflictReport.localPendingCount} alteração(ões) local(is) pendente(s) e ${conflictReport.remoteNewerCount} atualização(ões) mais nova(s) na nuvem. Escolha como deseja mesclar.`;
        reportPendingSyncConflict(conflictReport);
        reportSyncFinished({ ok: true });
        return report;
      }
    }

    const resolution: SyncConflictResolution = options?.resolution || 'smart_merge';
    const dirtySessionKeys = new Set(dirtyQueue.sessions);
    const dirtyRoutineKeys = new Set(dirtyQueue.routines);
    const dirtyMeasurementKeys = new Set(dirtyQueue.measurements);
    const pendingBatchOps: BatchWriteOp[] = [];
    const enqueueCloudWrite = (op: BatchWriteOp) => {
      pendingBatchOps.push(op);
    };

    // ========================================================
    // C. MERGE DE SESSÕES COM TOMBSTONES & DATA REAL DO EVENTO
    // ========================================================
    const sessionsMap = new Map<string, WorkoutSessionSummary>();
    let sessionsPushed = 0;
    let sessionsPulled = 0;
    let sessionsUpdatedFromRemote = 0;

    for (const lSession of localSessions) {
      const key = sanitizeFirestoreDocId(lSession.id, 'session', lSession.date);
      sessionsMap.set(key, { ...lSession, id: key });
    }

    for (const rSession of remoteSessions) {
      const key = sanitizeFirestoreDocId(rSession.id, 'session', rSession.date);
      const localItem = sessionsMap.get(key);
      const localDeletedAt = parseTimestampValue(tombstones.sessions[key]);

      if (rSession.deleted) {
        const remoteDeletedAt = parseTimestampValue(rSession.deletedAt) || parseTimestampValue(rSession.updatedAt) || 0;
        const preserveLocalSession =
          localItem &&
          (extractTimestamp(localItem) > remoteDeletedAt ||
            resolution === 'keep_local' ||
            (resolution === 'smart_merge' && dirtySessionKeys.has(key)));
        if (preserveLocalSession && localItem) {
          const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
          sessionsMap.set(key, stampedLocal);
          enqueueCloudWrite(buildSessionCloudOp(currentUid, stampedLocal));
          sessionsPushed++;
          continue;
        }
        if (localItem && extractTimestamp(localItem) <= remoteDeletedAt) {
          sessionsMap.delete(key);
          hasLocalChangesMade = true;
          sessionsUpdatedFromRemote++;
        }
        if (remoteDeletedAt > localDeletedAt) {
          tombstones.sessions[key] = new Date(remoteDeletedAt).toISOString();
          tombstonesChanged = true;
        }
        continue;
      }

      const remoteTs = extractTimestamp(rSession);
      if (localDeletedAt > 0 && localDeletedAt >= remoteTs && resolution !== 'use_cloud') {
        enqueueCloudWrite(buildSessionTombstoneCloudOp(currentUid, key, tombstones.sessions[key]));
        sessionsPushed++;
        continue;
      }

      if (!localItem) {
        sessionsMap.set(key, { ...rSession, id: key });
        sessionsPulled++;
        hasLocalChangesMade = true;
      } else {
        const localTs = extractTimestamp(localItem);
        if (remoteTs > localTs) {
          if (resolution === 'keep_local') {
            const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
            sessionsMap.set(key, stampedLocal);
            enqueueCloudWrite(buildSessionCloudOp(currentUid, stampedLocal));
            sessionsPushed++;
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
            enqueueCloudWrite(buildSessionCloudOp(currentUid, preservedOffline));
            sessionsUpdatedFromRemote++;
            sessionsPushed++;
            hasLocalChangesMade = true;
          } else {
            sessionsMap.set(key, { ...rSession, id: key });
            sessionsUpdatedFromRemote++;
            hasLocalChangesMade = true;
          }
        } else if (localTs > remoteTs) {
          if (resolution === 'use_cloud') {
            sessionsMap.set(key, { ...rSession, id: key });
            sessionsUpdatedFromRemote++;
            hasLocalChangesMade = true;
          } else {
            enqueueCloudWrite(buildSessionCloudOp(currentUid, { ...localItem, id: key }));
            sessionsPushed++;
          }
        } else {
          const localSets = localItem.completedExercises?.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0) || 0;
          const remoteSets = rSession.completedExercises?.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0) || 0;
          if (remoteSets > localSets && resolution !== 'keep_local') {
            sessionsMap.set(key, { ...rSession, id: key });
            sessionsUpdatedFromRemote++;
            hasLocalChangesMade = true;
          } else if (localSets > remoteSets && resolution !== 'use_cloud') {
            enqueueCloudWrite(buildSessionCloudOp(currentUid, { ...localItem, id: key }));
            sessionsPushed++;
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
          // Em modo incremental, envia itens locais modificados após o cursor OU marcados na fila offline (ex.: treino retroativo)
          if (!sessionsIncremental || extractTimestamp(lSession) > savedIncrementalCursorMs || dirtySessionKeys.has(key)) {
            enqueueCloudWrite(buildSessionCloudOp(currentUid, { ...lSession, id: key }));
            sessionsPushed++;
          }
        }
      }
      if (sessionsIncremental) {
        for (const [sId, deletedAt] of Object.entries(tombstones.sessions)) {
          const key = sanitizeFirestoreDocId(sId, 'session');
          if (!remoteSessionKeys.has(key) && !sessionsMap.has(key) && parseTimestampValue(deletedAt) > savedIncrementalCursorMs) {
            enqueueCloudWrite(buildSessionTombstoneCloudOp(currentUid, key, deletedAt));
            sessionsPushed++;
          }
        }
      }
    }

    const mergedSessions = Array.from(sessionsMap.values()).sort(
      (a, b) => extractEventDateTimestamp(b) - extractEventDateTimestamp(a)
    );

    if (sessionsPulled > 0 || sessionsUpdatedFromRemote > 0 || mergedSessions.length !== localSessions.length) {
      safeStorage.set(`alex_u_${userId}_sessions`, mergedSessions);
      const rebuiltHistory = rebuildHistoryLogsFromSessions(mergedSessions, [...localRoutines, ...remoteRoutines.filter((r) => !r.deleted)], userId);
      safeStorage.set(`alex_u_${userId}_history_logs`, rebuiltHistory);

      const newWeeklyVol = recalculateWeeklyVolumeFromSessions(mergedSessions);
      safeStorage.set(`alex_u_${userId}_weekly_volume`, newWeeklyVol);
    }

    report.details.sessions.mergedTotal = mergedSessions.length;
    report.details.sessions.pulledFromCloud = sessionsPulled;
    report.details.sessions.pushedToCloud = sessionsPushed;
    report.details.sessions.updatedFromRemoteTimestamp = sessionsUpdatedFromRemote;

    // ========================================================
    // D. MERGE DE ROTINAS PRESERVANDO ORDEM PERSONALIZADA & TOMBSTONES
    // ========================================================
    const routinesMap = new Map<string, GeneratedWorkoutRoutine & { order?: number }>();
    const localOrderMap = new Map<string, number>();
    let routinesPushed = 0;
    let routinesPulled = 0;
    let routinesUpdatedFromRemote = 0;

    localRoutines.forEach((lRoutine, idx) => {
      const key = sanitizeFirestoreDocId(lRoutine.id, 'routine', String(lRoutine.letter || idx));
      localOrderMap.set(key, typeof lRoutine.order === 'number' ? lRoutine.order : idx);
      routinesMap.set(key, { ...lRoutine, id: key });
    });

    for (const rRoutine of remoteRoutines) {
      const key = sanitizeFirestoreDocId(rRoutine.id, 'routine', String(rRoutine.letter || 'A'));
      const localItem = routinesMap.get(key);
      const localDeletedAt = parseTimestampValue(tombstones.routines[key]);

      if (rRoutine.deleted) {
        const remoteDeletedAt = parseTimestampValue(rRoutine.deletedAt) || parseTimestampValue(rRoutine.updatedAt) || 0;
        const preserveLocalRoutine =
          localItem &&
          (extractTimestamp(localItem) > remoteDeletedAt ||
            resolution === 'keep_local' ||
            (resolution === 'smart_merge' && dirtyRoutineKeys.has(key)));
        if (preserveLocalRoutine && localItem) {
          const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
          routinesMap.set(key, stampedLocal);
          enqueueCloudWrite(
            buildRoutineCloudOp(currentUid, {
              ...stampedLocal,
              order: localOrderMap.get(key),
            } as GeneratedWorkoutRoutine)
          );
          routinesPushed++;
          continue;
        }
        if (localItem && extractTimestamp(localItem) <= remoteDeletedAt) {
          routinesMap.delete(key);
          hasLocalChangesMade = true;
          routinesUpdatedFromRemote++;
        }
        if (remoteDeletedAt > localDeletedAt) {
          tombstones.routines[key] = new Date(remoteDeletedAt).toISOString();
          tombstonesChanged = true;
        }
        continue;
      }

      const remoteTs = extractTimestamp(rRoutine);
      if (localDeletedAt > 0 && localDeletedAt >= remoteTs && resolution !== 'use_cloud') {
        enqueueCloudWrite(buildRoutineTombstoneCloudOp(currentUid, key, tombstones.routines[key]));
        routinesPushed++;
        continue;
      }

      if (!localItem) {
        routinesMap.set(key, { ...rRoutine, id: key });
        routinesPulled++;
        hasLocalChangesMade = true;
      } else {
        const localTs = extractTimestamp(localItem);
        const remoteVer = rRoutine.version || 1;
        const localVer = localItem.version || 1;

        if (remoteTs > localTs || (remoteTs === localTs && remoteVer > localVer)) {
          if (resolution === 'keep_local' || (resolution === 'smart_merge' && dirtyRoutineKeys.has(key))) {
            const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
            routinesMap.set(key, stampedLocal);
            enqueueCloudWrite(
              buildRoutineCloudOp(currentUid, {
                ...stampedLocal,
                order: localOrderMap.get(key),
              } as GeneratedWorkoutRoutine)
            );
            routinesPushed++;
          } else {
            routinesMap.set(key, { ...rRoutine, id: key });
            routinesUpdatedFromRemote++;
            hasLocalChangesMade = true;
          }
        } else if (localTs > remoteTs || (localTs === remoteTs && localVer > remoteVer)) {
          if (resolution === 'use_cloud') {
            routinesMap.set(key, { ...rRoutine, id: key });
            routinesUpdatedFromRemote++;
            hasLocalChangesMade = true;
          } else {
            enqueueCloudWrite(
              buildRoutineCloudOp(currentUid, {
                ...localItem,
                id: key,
                order: localOrderMap.get(key),
              } as GeneratedWorkoutRoutine)
            );
            routinesPushed++;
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
          if (!routinesIncremental || extractTimestamp(lRoutine) > savedIncrementalCursorMs || dirtyRoutineKeys.has(key)) {
            enqueueCloudWrite(
              buildRoutineCloudOp(currentUid, {
                ...lRoutine,
                id: key,
                order: localOrderMap.get(key),
              } as GeneratedWorkoutRoutine)
            );
            routinesPushed++;
          }
        }
      }
      if (routinesIncremental) {
        for (const [rId, deletedAt] of Object.entries(tombstones.routines)) {
          const key = sanitizeFirestoreDocId(rId, 'routine');
          if (!remoteRoutineKeys.has(key) && !routinesMap.has(key) && parseTimestampValue(deletedAt) > savedIncrementalCursorMs) {
            enqueueCloudWrite(buildRoutineTombstoneCloudOp(currentUid, key, deletedAt));
            routinesPushed++;
          }
        }
      }
    }

    const mergedRoutines = Array.from(routinesMap.values()).sort((a, b) => {
      const aOrder = typeof a.order === 'number' ? a.order : localOrderMap.get(a.id);
      const bOrder = typeof b.order === 'number' ? b.order : localOrderMap.get(b.id);
      if (aOrder !== undefined && bOrder !== undefined && aOrder !== bOrder) {
        return aOrder - bOrder;
      }
      if (aOrder !== undefined && bOrder === undefined) return -1;
      if (aOrder === undefined && bOrder !== undefined) return 1;
      return String(a.letter || '').localeCompare(String(b.letter || ''));
    });

    if (routinesPulled > 0 || routinesUpdatedFromRemote > 0 || mergedRoutines.length !== localRoutines.length) {
      safeStorage.set(`alex_u_${userId}_routines`, mergedRoutines);
      if (mergedRoutines.length > 0) {
        safeStorage.set(`alex_u_${userId}_has_init_routines`, true);
      }
    }

    report.details.routines.mergedTotal = mergedRoutines.length;
    report.details.routines.pulledFromCloud = routinesPulled;
    report.details.routines.pushedToCloud = routinesPushed;
    report.details.routines.updatedFromRemoteTimestamp = routinesUpdatedFromRemote;

    // ========================================================
    // E. MERGE DE MEDIDAS CORPORAIS COM TOMBSTONES & DATA REAL
    // ========================================================
    const measurementsMap = new Map<string, BodyMeasurement>();
    let measurementsPushed = 0;
    let measurementsPulled = 0;
    let measurementsUpdatedFromRemote = 0;

    for (const lM of localMeasurements) {
      const key = sanitizeFirestoreDocId(lM.id, 'm', lM.date);
      measurementsMap.set(key, { ...lM, id: key });
    }

    for (const rM of remoteMeasurements) {
      const key = sanitizeFirestoreDocId(rM.id, 'm', rM.date);
      const localItem = measurementsMap.get(key);
      const localDeletedAt = parseTimestampValue(tombstones.measurements[key]);

      if (rM.deleted) {
        const remoteDeletedAt = parseTimestampValue(rM.deletedAt) || parseTimestampValue(rM.updatedAt) || 0;
        const preserveLocalMeasurement =
          localItem &&
          (extractTimestamp(localItem) > remoteDeletedAt ||
            resolution === 'keep_local' ||
            (resolution === 'smart_merge' && dirtyMeasurementKeys.has(key)));
        if (preserveLocalMeasurement && localItem) {
          const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
          measurementsMap.set(key, stampedLocal);
          enqueueCloudWrite(buildMeasurementCloudOp(currentUid, stampedLocal));
          measurementsPushed++;
          continue;
        }
        if (localItem && extractTimestamp(localItem) <= remoteDeletedAt) {
          measurementsMap.delete(key);
          hasLocalChangesMade = true;
          measurementsUpdatedFromRemote++;
        }
        if (remoteDeletedAt > localDeletedAt) {
          tombstones.measurements[key] = new Date(remoteDeletedAt).toISOString();
          tombstonesChanged = true;
        }
        continue;
      }

      const remoteTs = extractTimestamp(rM);
      if (localDeletedAt > 0 && localDeletedAt >= remoteTs && resolution !== 'use_cloud') {
        enqueueCloudWrite(buildMeasurementTombstoneCloudOp(currentUid, key, tombstones.measurements[key]));
        measurementsPushed++;
        continue;
      }

      if (!localItem) {
        measurementsMap.set(key, { ...rM, id: key });
        measurementsPulled++;
        hasLocalChangesMade = true;
      } else {
        const localTs = extractTimestamp(localItem);
        if (remoteTs > localTs) {
          if (resolution === 'keep_local' || (resolution === 'smart_merge' && dirtyMeasurementKeys.has(key))) {
            const stampedLocal = { ...localItem, id: key, updatedAt: nowIso };
            measurementsMap.set(key, stampedLocal);
            enqueueCloudWrite(buildMeasurementCloudOp(currentUid, stampedLocal));
            measurementsPushed++;
          } else {
            const mergedMeasurement = preserveLocalMeasurementPhotos(
              { ...rM, id: key },
              localItem,
              getLocalOnlyPhotosPref(userId)
            );
            measurementsMap.set(key, mergedMeasurement);
            measurementsUpdatedFromRemote++;
            hasLocalChangesMade = true;
          }
        } else if (localTs > remoteTs) {
          if (resolution === 'use_cloud') {
            const mergedMeasurement = preserveLocalMeasurementPhotos(
              { ...rM, id: key },
              localItem,
              getLocalOnlyPhotosPref(userId)
            );
            measurementsMap.set(key, mergedMeasurement);
            measurementsUpdatedFromRemote++;
            hasLocalChangesMade = true;
          } else {
            enqueueCloudWrite(buildMeasurementCloudOp(currentUid, { ...localItem, id: key }));
            measurementsPushed++;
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
          if (!measurementsIncremental || extractTimestamp(lM) > savedIncrementalCursorMs || dirtyMeasurementKeys.has(key)) {
            enqueueCloudWrite(buildMeasurementCloudOp(currentUid, { ...lM, id: key }));
            measurementsPushed++;
          }
        }
      }
      if (measurementsIncremental) {
        for (const [mId, deletedAt] of Object.entries(tombstones.measurements)) {
          const key = sanitizeFirestoreDocId(mId, 'm');
          if (!remoteMeasurementKeys.has(key) && !measurementsMap.has(key) && parseTimestampValue(deletedAt) > savedIncrementalCursorMs) {
            enqueueCloudWrite(buildMeasurementTombstoneCloudOp(currentUid, key, deletedAt));
            measurementsPushed++;
          }
        }
      }
    }

    const mergedMeasurements = Array.from(measurementsMap.values()).sort(
      (a, b) => extractEventDateTimestamp(b) - extractEventDateTimestamp(a)
    );

    if (measurementsPulled > 0 || measurementsUpdatedFromRemote > 0 || mergedMeasurements.length !== localMeasurements.length) {
      const strippedMeasurements = await saveMeasurementsPhotosBatchToIdb(userId, mergedMeasurements);
      safeStorage.set(`alex_u_${userId}_measurements`, strippedMeasurements);
    }

    if (tombstonesChanged) {
      safeStorage.set(getTombstonesKey(userId), tombstones);
    }

    report.details.measurements.mergedTotal = mergedMeasurements.length;
    report.details.measurements.pulledFromCloud = measurementsPulled;
    report.details.measurements.pushedToCloud = measurementsPushed;
    report.details.measurements.updatedFromRemoteTimestamp = measurementsUpdatedFromRemote;

    // ========================================================
    // F. MERGE DO PERFIL DO USUÁRIO
    // ========================================================
    let mergedProfileForEvent: UserProfile | undefined = undefined;
    if (!profileReadFailed && freshLocalUser && remoteProfile) {
      const localTs = extractTimestamp(freshLocalUser);
      const remoteTs = extractTimestamp(remoteProfile);

      if (remoteTs > localTs) {
        if (resolution === 'keep_local') {
          enqueueCloudWrite(buildProfileCloudOp({ ...freshLocalUser, id: currentUid, updatedAt: nowIso }, currentUid));
          report.details.profile.status = 'pushed_to_cloud';
        } else {
          const rawUsers = authStorage._getRawUsers();
          const rawLocal = rawUsers.find((u) => u.id === freshLocalUser.id);
          const mergedCustomExercises =
            resolution === 'use_cloud'
              ? remoteProfile.customExercises
              : mergeCustomExercises(remoteProfile.customExercises, freshLocalUser.customExercises);
          const mergedExerciseGoals =
            resolution === 'use_cloud'
              ? remoteProfile.exerciseGoals
              : mergeExerciseGoals(remoteProfile.exerciseGoals, freshLocalUser.exerciseGoals);
          const mergedAchievedGoals =
            resolution === 'use_cloud'
              ? remoteProfile.achievedGoals
              : mergeAchievedGoals(remoteProfile.achievedGoals, freshLocalUser.achievedGoals);

          const localContributedProfileItems =
            resolution !== 'use_cloud' &&
            (JSON.stringify(mergedCustomExercises || []) !== JSON.stringify(remoteProfile.customExercises || []) ||
              JSON.stringify(mergedExerciseGoals || {}) !== JSON.stringify(remoteProfile.exerciseGoals || {}) ||
              JSON.stringify(mergedAchievedGoals || []) !== JSON.stringify(remoteProfile.achievedGoals || []));

          const mergedUser: UserProfile = {
            ...freshLocalUser,
            ...remoteProfile,
            customExercises: mergedCustomExercises,
            exerciseGoals: mergedExerciseGoals,
            achievedGoals: mergedAchievedGoals,
            password: rawLocal?.password || '',
            id: freshLocalUser.id,
            updatedAt: localContributedProfileItems
              ? nowIso
              : remoteProfile.updatedAt || new Date(remoteTs).toISOString(),
          };
          authStorage.saveUsers(
            rawUsers.map((u) => (u.id === freshLocalUser.id ? mergedUser : u))
          );
          syncCustomExercisesFromProfile(userId, mergedUser.customExercises);
          syncExerciseGoalsFromProfile(userId, mergedUser.exerciseGoals);
          syncAchievedGoalsFromProfile(userId, mergedUser.achievedGoals);
          syncWeightUnitFromProfile(mergedUser.weightUnit);
          if (localContributedProfileItems) {
            enqueueCloudWrite(buildProfileCloudOp({ ...mergedUser, id: currentUid }, currentUid));
          }
          mergedProfileForEvent = mergedUser;
          report.details.profile.status = 'merged_to_local';
          hasLocalChangesMade = true;
        }
      } else if (localTs > remoteTs) {
        if (resolution === 'use_cloud') {
          const rawUsers = authStorage._getRawUsers();
          const rawLocal = rawUsers.find((u) => u.id === freshLocalUser.id);
          const mergedUser: UserProfile = {
            ...freshLocalUser,
            ...remoteProfile,
            password: rawLocal?.password || '',
            id: freshLocalUser.id,
            updatedAt: remoteProfile.updatedAt || new Date(remoteTs).toISOString(),
          };
          authStorage.saveUsers(
            rawUsers.map((u) => (u.id === freshLocalUser.id ? mergedUser : u))
          );
          syncCustomExercisesFromProfile(userId, mergedUser.customExercises);
          syncExerciseGoalsFromProfile(userId, mergedUser.exerciseGoals);
          syncAchievedGoalsFromProfile(userId, mergedUser.achievedGoals);
          syncWeightUnitFromProfile(mergedUser.weightUnit);
          mergedProfileForEvent = mergedUser;
          report.details.profile.status = 'merged_to_local';
          hasLocalChangesMade = true;
        } else {
          enqueueCloudWrite(buildProfileCloudOp({ ...freshLocalUser, id: currentUid }, currentUid));
          report.details.profile.status = 'pushed_to_cloud';
        }
      } else {
        report.details.profile.status = 'in_sync';
      }
    } else if (!profileReadFailed && freshLocalUser && !remoteProfile) {
      enqueueCloudWrite(buildProfileCloudOp({ ...freshLocalUser, id: currentUid }, currentUid));
      report.details.profile.status = 'pushed_to_cloud';
    } else if (!profileReadFailed && !freshLocalUser && remoteProfile) {
      const restoredUser: UserProfile = {
        ...remoteProfile,
        password: '',
        id: currentUid,
      };
      const users = authStorage._getRawUsers();
      users.push(restoredUser);
      authStorage.saveUsers(users);
      if (auth.currentUser?.uid === currentUid) {
        authStorage.setActiveUserId(currentUid);
      }
      syncCustomExercisesFromProfile(userId, restoredUser.customExercises);
      syncExerciseGoalsFromProfile(userId, restoredUser.exerciseGoals);
      syncAchievedGoalsFromProfile(userId, restoredUser.achievedGoals);
      syncWeightUnitFromProfile(restoredUser.weightUnit);
      mergedProfileForEvent = restoredUser;
      report.details.profile.status = 'merged_to_local';
      hasLocalChangesMade = true;
    }

    // Envia todas as alterações pendentes para o Firestore em lotes (writeBatch)
    let failedCloudWrites = 0;
    if (pendingBatchOps.length > 0) {
      const batchResult = await commitBatchWrites(pendingBatchOps);
      failedCloudWrites = batchResult.failed;
    }

    const totalDiscrepancies =
      sessionsPushed + sessionsPulled + sessionsUpdatedFromRemote +
      routinesPushed + routinesPulled + routinesUpdatedFromRemote +
      measurementsPushed + measurementsPulled + measurementsUpdatedFromRemote +
      (report.details.profile.status !== 'in_sync' && report.details.profile.status !== 'unchanged' ? 1 : 0);

    const totalFailures = failedCloudReads + failedCloudWrites;

    report.discrepanciesResolved = totalDiscrepancies;
    report.hasLocalUpdates = hasLocalChangesMade;
    if (totalFailures === 0) {
      // No modo incremental a consulta remota retorna apenas o delta; após commit sem erros a nuvem espelha o total mesclado
      if (sessionsIncremental) {
        report.details.sessions.remoteCount = mergedSessions.length;
      }
      if (routinesIncremental) {
        report.details.routines.remoteCount = mergedRoutines.length;
      }
      if (measurementsIncremental) {
        report.details.measurements.remoteCount = mergedMeasurements.length;
      }
      clearDirtySyncItems(userId, 'sessions', dirtyQueue.sessions);
      clearDirtySyncItems(userId, 'routines', dirtyQueue.routines);
      clearDirtySyncItems(userId, 'measurements', dirtyQueue.measurements);
      safeStorage.set(`firebase_last_sync_${userId}`, nowIso);
      safeStorage.set(incrementalCursorKey, nowIso);
    } else {
      if (sessionsIncremental) {
        report.details.sessions.remoteCount = Math.max(report.details.sessions.remoteCount, mergedSessions.length - sessionsPushed);
      }
      if (routinesIncremental) {
        report.details.routines.remoteCount = Math.max(report.details.routines.remoteCount, mergedRoutines.length - routinesPushed);
      }
      if (measurementsIncremental) {
        report.details.measurements.remoteCount = Math.max(report.details.measurements.remoteCount, mergedMeasurements.length - measurementsPushed);
      }
    }
    safeStorage.set(`firebase_last_integrity_check_${userId}`, nowIso);
    safeStorage.set(`firebase_last_integrity_report_${userId}`, report);

    if (totalFailures > 0) {
      report.status = 'error';
      report.summaryMessage =
        totalDiscrepancies > 0
          ? `Sincronização parcial: ${totalDiscrepancies} item(ns) reconciliados, mas ${totalFailures} operação(ões) na nuvem falharam.`
          : `Falha ao sincronizar com a nuvem (${totalFailures} erro(s) de leitura/envio). Seus dados locais permanecem intactos.`;
    } else if (totalDiscrepancies > 0) {
      report.status = 'merged';
      report.summaryMessage = `Sincronização concluída: ${totalDiscrepancies} item(ns) reconciliados entre seus dispositivos com base nos timestamps mais recentes.`;
    } else {
      report.status = 'healthy';
      report.summaryMessage = 'Tudo verificado: seus dados locais estão 100% alinhados com a nuvem.';
    }

    // ========================================================
    // G. NOTIFICAÇÃO DE EVENTO GLOBAL PARA ATUALIZAR O ESTADO DO PWA
    // ========================================================
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('meutreino:remote-sync-applied', {
          detail: {
            userId,
            report,
            discrepanciesResolved: totalDiscrepancies,
            hasLocalUpdates: hasLocalChangesMade,
            ...(mergedProfileForEvent ? { profile: mergedProfileForEvent } : {}),
            routines: mergedRoutines,
            sessions: mergedSessions,
            measurements: mergedMeasurements,
          },
        })
      );
    }

    const remoteReconciledCount =
      sessionsUpdatedFromRemote +
      routinesUpdatedFromRemote +
      measurementsUpdatedFromRemote +
      (report.details.profile.status === 'merged_to_local' ? 1 : 0);

    reportSyncFinished({
      ok: totalFailures === 0,
      error: totalFailures > 0 ? report.summaryMessage : null,
      conflictCount: remoteReconciledCount,
      conflictSummary:
        remoteReconciledCount > 0
          ? `${remoteReconciledCount} alteração(ões) de outro dispositivo mescladas com segurança.`
          : null,
      clearPendingConflict: totalFailures === 0,
    });

    return report;
  } catch (error) {
    console.error('Falha durante a verificação de integridade e merge:', error);
    report.status = 'error';
    report.summaryMessage = 'Ocorreu um erro ao verificar a integridade da nuvem.';
    reportSyncFinished({
      ok: false,
      error: report.summaryMessage,
    });
    return report;
  }
}

/**
 * Registra listeners de integridade automática no ciclo de vida do PWA:
 * - Executa verificação imediata ao carregar o PWA (100ms) para comparar chaves e timestamps do servidor
 * - Ao reconectar à internet ('online')
 * - Ao retomar a aba ou tela do aplicativo ('visibilitychange')
 * - Throttled a cada 15 segundos para otimizar conexões
 */
export function setupIntegrityAutoSync(
  userId: string,
  onMergeComplete?: (report: IntegrityReport) => void,
  options?: { skipInitial?: boolean }
): () => void {
  if (!userId || userId.startsWith('user_guest_') || userId.startsWith('alex_guest_') || !auth.currentUser || auth.currentUser.uid !== userId) {
    return () => {};
  }

  const MAX_AUTO_RETRIES = 3;
  const BASE_RETRY_DELAY_MS = 2500;
  let retryAttempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const clearPendingRetry = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const triggerAutoSync = async (force = false, isRetry = false) => {
    if (disposed) return;
    if (!auth.currentUser || auth.currentUser.uid !== userId || userId.startsWith('user_guest_') || userId.startsWith('alex_guest_')) {
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      clearPendingRetry();
      return;
    }
    const now = Date.now();
    const lastTs = lastAutoSyncByUser.get(userId) || 0;
    if (!force && !isRetry && now - lastTs < AUTO_SYNC_THROTTLE_MS) {
      return;
    }

    clearPendingRetry();
    if (isRetry) {
      reportSyncStarted(retryAttempt, MAX_AUTO_RETRIES);
    }

    try {
      const report = await verifyAndMergeDatabase(userId, { silent: true });
      if (onMergeComplete) {
        onMergeComplete(report);
      }
      if (report.status === 'healthy' || report.status === 'merged' || report.status === 'conflict_pending') {
        retryAttempt = 0;
      } else if (
        !disposed &&
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        retryAttempt < MAX_AUTO_RETRIES
      ) {
        const delayMs = BASE_RETRY_DELAY_MS * Math.pow(2, retryAttempt);
        retryAttempt += 1;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          triggerAutoSync(true, true);
        }, delayMs);
      }
    } catch (err) {
      console.warn('Auto-sync integrity background check ignored error:', err);
      if (
        !disposed &&
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        retryAttempt < MAX_AUTO_RETRIES
      ) {
        const delayMs = BASE_RETRY_DELAY_MS * Math.pow(2, retryAttempt);
        retryAttempt += 1;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          triggerAutoSync(true, true);
        }, delayMs);
      }
    }
  };

  const handleOnline = () => {
    retryAttempt = 0;
    triggerAutoSync(true);
  };

  const handleOffline = () => {
    clearPendingRetry();
    retryAttempt = 0;
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      triggerAutoSync();
    }
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  const timer = options?.skipInitial
    ? null
    : setTimeout(() => {
        triggerAutoSync();
      }, 100);

  return () => {
    disposed = true;
    clearPendingRetry();
    if (timer) clearTimeout(timer);
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}
