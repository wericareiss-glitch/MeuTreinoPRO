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
  syncUserProfileToCloud,
  syncRoutineToCloud,
  syncSessionToCloud,
  syncMeasurementToCloud,
  deleteRoutineFromCloud,
  deleteSessionFromCloud,
  deleteMeasurementFromCloud,
  normalizeRemoteProfile,
  normalizeRemoteMeasurement,
  fetchAllSubcollectionDocs,
  FIRESTORE_SESSIONS_LIMIT,
  FIRESTORE_ROUTINES_LIMIT,
  FIRESTORE_MEASUREMENTS_LIMIT,
} from './firebase';
import { 
  UserProfile, 
  WorkoutSessionSummary, 
  GeneratedWorkoutRoutine, 
  BodyMeasurement,
  WorkoutLogs,
  MuscleGroup
} from '../types/workout';
import { safeStorage, getStartOfCurrentWeekMs } from '../utils/storage';
import { authStorage } from '../utils/auth';
import { EXERCISE_DATABASE } from '../data/exerciseDatabase';
import { getStoredCustomExercises } from '../utils/exerciseFilters';
import { resolveExerciseMuscleKey } from '../utils/sessionEditor';

type TombstoneBucket = 'routines' | 'sessions' | 'measurements';
type TombstoneStore = Record<TombstoneBucket, Record<string, string>>;

function getTombstonesKey(userId: string): string {
  return `alex_u_${userId}_deleted_tombstones`;
}

function readTombstones(userId: string): TombstoneStore {
  const raw = safeStorage.get<Partial<TombstoneStore>>(getTombstonesKey(userId), {});
  return {
    routines: raw?.routines && typeof raw.routines === 'object' ? { ...raw.routines } : {},
    sessions: raw?.sessions && typeof raw.sessions === 'object' ? { ...raw.sessions } : {},
    measurements: raw?.measurements && typeof raw.measurements === 'object' ? { ...raw.measurements } : {},
  };
}

export function recordDeletedTombstone(userId: string, bucket: TombstoneBucket, id: string): void {
  if (!userId || !id) return;
  const store = readTombstones(userId);
  store[bucket][id] = new Date().toISOString();
  safeStorage.set(getTombstonesKey(userId), store);
}

export function recordDeletedTombstones(userId: string, bucket: TombstoneBucket, ids: string[]): void {
  if (!userId || !ids.length) return;
  const store = readTombstones(userId);
  const nowIso = new Date().toISOString();
  ids.forEach((id) => {
    if (id) store[bucket][id] = nowIso;
  });
  safeStorage.set(getTombstonesKey(userId), store);
}

export interface IntegrityReport {
  timestamp: string;
  isOnline: boolean;
  firestoreConnected: boolean;
  userAuthId: string | null;
  status: 'healthy' | 'merged' | 'offline' | 'error';
  summaryMessage: string;
  discrepanciesResolved: number;
  hasLocalUpdates: boolean;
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
export function extractTimestamp(item: any): number {
  if (!item) return 0;

  const direct = parseTimestampValue(item);
  if (direct > 0) return direct;

  const updated = parseTimestampValue(item.updatedAt);
  if (updated > 0) return updated;

  const eventDate = parseTimestampValue(item.date);
  if (eventDate > 0) return eventDate;

  const created = parseTimestampValue(item.createdAt);
  if (created > 0) return created;

  const ts = parseTimestampValue(item.timestamp);
  if (ts > 0) return ts;

  return 0;
}

/**
 * Extrai a data real do evento (prioriza `date` sobre `updatedAt`), garantindo que editar
 * treinos ou medidas antigas nunca altere a ordem cronológica, o volume semanal atual nem as cargas mais recentes.
 */
export function extractEventDateTimestamp(item: any): number {
  if (!item) return 0;

  const eventDate = parseTimestampValue(item.date);
  if (eventDate > 0) return eventDate;

  const created = parseTimestampValue(item.createdAt);
  if (created > 0) return created;

  const ts = parseTimestampValue(item.timestamp);
  if (ts > 0) return ts;

  return extractTimestamp(item);
}

/**
 * Resolve o ID canônico de um exercício a partir de exerciseId explícito, rotinas do usuário ou base de exercícios
 */
function resolveExerciseIdForHistory(
  ex: { exerciseId?: string; name: string },
  routines: GeneratedWorkoutRoutine[] = [],
  userId?: string | null
): string {
  if (ex.exerciseId) return ex.exerciseId;
  const normalizedName = ex.name.trim().toLowerCase();

  for (const routine of routines) {
    for (const item of routine.items || []) {
      if (item.exercise?.name?.trim().toLowerCase() === normalizedName && item.exercise?.id) {
        return item.exercise.id;
      }
    }
  }

  for (const customEx of getStoredCustomExercises(userId)) {
    if (customEx.name.trim().toLowerCase() === normalizedName && customEx.id) {
      return customEx.id;
    }
  }

  for (const muscleExercises of Object.values(EXERCISE_DATABASE)) {
    const dbMatch = muscleExercises.find(
      (entry) => entry.name.trim().toLowerCase() === normalizedName
    );
    if (dbMatch) return dbMatch.id;
  }

  return ex.name;
}

/**
 * Reconstrói histórico de logs de cargas a partir de uma lista de sessões concluídas,
 * ordenando pela data real da sessão (`date`) para que sessões mais recentes prevaleçam.
 */
export function rebuildHistoryLogsFromSessions(
  sessions: WorkoutSessionSummary[],
  routines: GeneratedWorkoutRoutine[] = [],
  userId?: string | null
): WorkoutLogs {
  const history: WorkoutLogs = {};

  const sorted = [...sessions].sort(
    (a, b) => extractEventDateTimestamp(a) - extractEventDateTimestamp(b)
  );

  for (const session of sorted) {
    if (!session.completedExercises) continue;
    const sessionEventTs = extractEventDateTimestamp(session);
    for (const ex of session.completedExercises) {
      if (!ex.sets || !Array.isArray(ex.sets)) continue;
      const resolvedId = resolveExerciseIdForHistory(ex, routines, userId);
      ex.sets.forEach((set, sIdx) => {
        const key = `${resolvedId}_${sIdx + 1}`;
        history[key] = {
          weight: set.weight?.toString() || '0',
          reps: set.reps?.toString() || '0',
          done: true,
          timestamp: sessionEventTs,
        };
      });
    }
  }

  return history;
}

/**
 * Recalcula o volume semanal realizado com base na semana calendário atual (segunda-feira 00:00),
 * usando a data real da sessão (`date`) em vez de `updatedAt`.
 */
export function recalculateWeeklyVolumeFromSessions(sessions: WorkoutSessionSummary[]): Record<MuscleGroup, number> {
  const weeklyVolume: Record<string, number> = {};
  const startOfWeekMs = getStartOfCurrentWeekMs();

  for (const session of sessions) {
    const sTime = extractEventDateTimestamp(session);
    if (sTime < startOfWeekMs) continue;

    if (session.completedExercises && Array.isArray(session.completedExercises)) {
      for (const ex of session.completedExercises) {
        const muscleKey = resolveExerciseMuscleKey(ex);
        if (muscleKey) {
          const setsCount = ex.sets?.length || 0;
          weeklyVolume[muscleKey] = (weeklyVolume[muscleKey] || 0) + setsCount;
        }
      }
    }
  }

  return weeklyVolume as Record<MuscleGroup, number>;
}

/**
 * Executa a verificação completa de integridade comparando as chaves salvas no safeStorage com o Firestore.
 */
export async function verifyAndMergeDatabase(
  userId: string,
  options?: { force?: boolean; silent?: boolean }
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
  options?: { force?: boolean; silent?: boolean }
): Promise<IntegrityReport> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const localUser = authStorage.getActiveUser() || authStorage.getUsers().find((u) => u.id === userId);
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

  try {
    // ========================================================
    // A. CARREGAR AS CHAVES LOCAIS E TOMBSTONES DO SAFESTORAGE
    // ========================================================
    const localSessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${userId}_sessions`, []);
    const localRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${userId}_routines`, []);
    const localMeasurements = safeStorage.get<BodyMeasurement[]>(`alex_u_${userId}_measurements`, []);
    const tombstones = readTombstones(userId);
    let tombstonesChanged = false;

    report.details.sessions.localCount = localSessions.length;
    report.details.routines.localCount = localRoutines.length;
    report.details.measurements.localCount = localMeasurements.length;
    report.details.profile.localFound = !!localUser;

    // ========================================================
    // B. CONSULTAR DADOS E TIMESTAMPS DO FIRESTORE
    // ========================================================
    let remoteProfile: UserProfile | null = null;
    const remoteSessions: (WorkoutSessionSummary & { deleted?: boolean; deletedAt?: string })[] = [];
    const remoteRoutines: (GeneratedWorkoutRoutine & { deleted?: boolean; deletedAt?: string; order?: number })[] = [];
    const remoteMeasurements: (BodyMeasurement & { deleted?: boolean; deletedAt?: string })[] = [];

    let profileReadFailed = false;
    let sessionsReadFailed = false;
    let routinesReadFailed = false;
    let measurementsReadFailed = false;
    let failedCloudReads = 0;

    try {
      const userDocRef = doc(db, 'users', currentUid);
      const userSnap = await getDoc(userDocRef);
      if (userSnap.exists()) {
        remoteProfile = normalizeRemoteProfile(userSnap.data());
        report.details.profile.remoteFound = true;
      }
    } catch (err) {
      profileReadFailed = true;
      failedCloudReads++;
      console.warn('Erro ao consultar perfil remoto no Firestore:', err);
    }

    try {
      const sessionDocs = await fetchAllSubcollectionDocs(
        collection(db, 'users', currentUid, 'sessions'),
        FIRESTORE_SESSIONS_LIMIT
      );
      sessionDocs.forEach((docSnap) => {
        remoteSessions.push(docSnap.data() as WorkoutSessionSummary & { deleted?: boolean; deletedAt?: string });
      });
      report.details.sessions.remoteCount = remoteSessions.filter((s) => !s.deleted).length;
    } catch (err) {
      sessionsReadFailed = true;
      failedCloudReads++;
      console.warn('Erro ao consultar sessões remotas:', err);
    }

    try {
      const routineDocs = await fetchAllSubcollectionDocs(
        collection(db, 'users', currentUid, 'routines'),
        FIRESTORE_ROUTINES_LIMIT
      );
      routineDocs.forEach((docSnap) => {
        remoteRoutines.push(docSnap.data() as GeneratedWorkoutRoutine & { deleted?: boolean; deletedAt?: string; order?: number });
      });
      report.details.routines.remoteCount = remoteRoutines.filter((r) => !r.deleted).length;
    } catch (err) {
      routinesReadFailed = true;
      failedCloudReads++;
      console.warn('Erro ao consultar rotinas remotas:', err);
    }

    try {
      const measurementDocs = await fetchAllSubcollectionDocs(
        collection(db, 'users', currentUid, 'measurements'),
        FIRESTORE_MEASUREMENTS_LIMIT
      );
      measurementDocs.forEach((docSnap) => {
        remoteMeasurements.push(
          normalizeRemoteMeasurement(docSnap.data()) as BodyMeasurement & { deleted?: boolean; deletedAt?: string }
        );
      });
      report.details.measurements.remoteCount = remoteMeasurements.filter((m) => !m.deleted).length;
    } catch (err) {
      measurementsReadFailed = true;
      failedCloudReads++;
      console.warn('Erro ao consultar medidas remotas:', err);
    }

    let hasLocalChangesMade = false;

    // ========================================================
    // C. MERGE DE SESSÕES COM TOMBSTONES & DATA REAL DO EVENTO
    // ========================================================
    const sessionsMap = new Map<string, WorkoutSessionSummary>();
    let sessionsPushed = 0;
    let sessionsPulled = 0;
    let sessionsUpdatedFromRemote = 0;

    for (const lSession of localSessions) {
      const key = lSession.id || `session_${lSession.date}`;
      sessionsMap.set(key, { ...lSession, id: key });
    }

    let failedCloudWrites = 0;

    const safeCloudWrite = async (fn: () => Promise<boolean>, label: string): Promise<boolean> => {
      try {
        const ok = await fn();
        if (!ok) failedCloudWrites++;
        return ok;
      } catch (err) {
        failedCloudWrites++;
        console.warn(`Falha parcial ao sincronizar ${label}, continuando demais coleções:`, err);
        return false;
      }
    };

    for (const rSession of remoteSessions) {
      const key = rSession.id || `session_${rSession.date}`;
      const localItem = sessionsMap.get(key);
      const localDeletedAt = parseTimestampValue(tombstones.sessions[key]);

      if (rSession.deleted) {
        const remoteDeletedAt = parseTimestampValue(rSession.deletedAt) || parseTimestampValue(rSession.updatedAt) || 0;
        if (localItem && extractTimestamp(localItem) > remoteDeletedAt) {
          // Item local foi restaurado (ex.: importação de backup) com timestamp mais recente que o tombstone remoto
          if (await safeCloudWrite(() => syncSessionToCloud(currentUid, { ...localItem, id: key }), `restauração sessão ${key}`)) {
            sessionsPushed++;
          }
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
      if (localDeletedAt > 0 && localDeletedAt >= remoteTs) {
        if (await safeCloudWrite(() => deleteSessionFromCloud(currentUid, key), `exclusão sessão ${key}`)) {
          sessionsPushed++;
        }
        continue;
      }

      if (!localItem) {
        sessionsMap.set(key, { ...rSession, id: key });
        sessionsPulled++;
        hasLocalChangesMade = true;
      } else {
        const localTs = extractTimestamp(localItem);
        if (remoteTs > localTs) {
          sessionsMap.set(key, { ...rSession, id: key });
          sessionsUpdatedFromRemote++;
          hasLocalChangesMade = true;
        } else if (localTs > remoteTs) {
          if (await safeCloudWrite(() => syncSessionToCloud(currentUid, { ...localItem, id: key }), `sessão ${key}`)) {
            sessionsPushed++;
          }
        } else {
          const localSets = localItem.completedExercises?.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0) || 0;
          const remoteSets = rSession.completedExercises?.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0) || 0;
          if (remoteSets > localSets) {
            sessionsMap.set(key, { ...rSession, id: key });
            sessionsUpdatedFromRemote++;
            hasLocalChangesMade = true;
          } else if (localSets > remoteSets) {
            if (await safeCloudWrite(() => syncSessionToCloud(currentUid, { ...localItem, id: key }), `sessão ${key}`)) {
              sessionsPushed++;
            }
          }
        }
      }
    }

    if (!sessionsReadFailed) {
      const remoteSessionKeys = new Set(remoteSessions.map((s) => s.id || `session_${s.date}`));
      for (const lSession of localSessions) {
        const key = lSession.id || `session_${lSession.date}`;
        if (!remoteSessionKeys.has(key) && sessionsMap.has(key)) {
          if (await safeCloudWrite(() => syncSessionToCloud(currentUid, { ...lSession, id: key }), `sessão ${key}`)) {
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
      const key = lRoutine.id || `routine_${lRoutine.letter || idx}`;
      localOrderMap.set(key, typeof (lRoutine as any).order === 'number' ? (lRoutine as any).order : idx);
      routinesMap.set(key, { ...lRoutine, id: key });
    });

    for (const rRoutine of remoteRoutines) {
      const key = rRoutine.id || `routine_${rRoutine.letter || 'A'}`;
      const localItem = routinesMap.get(key);
      const localDeletedAt = parseTimestampValue(tombstones.routines[key]);

      if (rRoutine.deleted) {
        const remoteDeletedAt = parseTimestampValue(rRoutine.deletedAt) || parseTimestampValue(rRoutine.updatedAt) || 0;
        if (localItem && extractTimestamp(localItem) > remoteDeletedAt) {
          if (
            await safeCloudWrite(
              () =>
                syncRoutineToCloud(currentUid, {
                  ...localItem,
                  id: key,
                  order: localOrderMap.get(key),
                } as GeneratedWorkoutRoutine),
              `restauração rotina ${key}`
            )
          ) {
            routinesPushed++;
          }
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
      if (localDeletedAt > 0 && localDeletedAt >= remoteTs) {
        if (await safeCloudWrite(() => deleteRoutineFromCloud(currentUid, key), `exclusão rotina ${key}`)) {
          routinesPushed++;
        }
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
          routinesMap.set(key, { ...rRoutine, id: key });
          routinesUpdatedFromRemote++;
          hasLocalChangesMade = true;
        } else if (localTs > remoteTs || (localTs === remoteTs && localVer > remoteVer)) {
          if (
            await safeCloudWrite(
              () =>
                syncRoutineToCloud(currentUid, {
                  ...localItem,
                  id: key,
                  order: localOrderMap.get(key),
                } as GeneratedWorkoutRoutine),
              `rotina ${key}`
            )
          ) {
            routinesPushed++;
          }
        }
      }
    }

    if (!routinesReadFailed) {
      const remoteRoutineKeys = new Set(remoteRoutines.map((r) => r.id || `routine_${r.letter || 'A'}`));
      for (const lRoutine of localRoutines) {
        const key = lRoutine.id || `routine_${lRoutine.letter || 'A'}`;
        if (!remoteRoutineKeys.has(key) && routinesMap.has(key)) {
          if (
            await safeCloudWrite(
              () =>
                syncRoutineToCloud(currentUid, {
                  ...lRoutine,
                  id: key,
                  order: localOrderMap.get(key),
                } as GeneratedWorkoutRoutine),
              `rotina ${key}`
            )
          ) {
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
      const key = lM.id || `m_${lM.date}`;
      measurementsMap.set(key, { ...lM, id: key });
    }

    for (const rM of remoteMeasurements) {
      const key = rM.id || `m_${rM.date}`;
      const localItem = measurementsMap.get(key);
      const localDeletedAt = parseTimestampValue(tombstones.measurements[key]);

      if (rM.deleted) {
        const remoteDeletedAt = parseTimestampValue(rM.deletedAt) || parseTimestampValue(rM.updatedAt) || 0;
        if (localItem && extractTimestamp(localItem) > remoteDeletedAt) {
          if (await safeCloudWrite(() => syncMeasurementToCloud(currentUid, { ...localItem, id: key }), `restauração medida ${key}`)) {
            measurementsPushed++;
          }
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
      if (localDeletedAt > 0 && localDeletedAt >= remoteTs) {
        if (await safeCloudWrite(() => deleteMeasurementFromCloud(currentUid, key), `exclusão medida ${key}`)) {
          measurementsPushed++;
        }
        continue;
      }

      if (!localItem) {
        measurementsMap.set(key, { ...rM, id: key });
        measurementsPulled++;
        hasLocalChangesMade = true;
      } else {
        const localTs = extractTimestamp(localItem);
        if (remoteTs > localTs) {
          measurementsMap.set(key, { ...rM, id: key });
          measurementsUpdatedFromRemote++;
          hasLocalChangesMade = true;
        } else if (localTs > remoteTs) {
          if (await safeCloudWrite(() => syncMeasurementToCloud(currentUid, { ...localItem, id: key }), `medida ${key}`)) {
            measurementsPushed++;
          }
        }
      }
    }

    if (!measurementsReadFailed) {
      const remoteMeasurementKeys = new Set(remoteMeasurements.map((m) => m.id || `m_${m.date}`));
      for (const lM of localMeasurements) {
        const key = lM.id || `m_${lM.date}`;
        if (!remoteMeasurementKeys.has(key) && measurementsMap.has(key)) {
          if (await safeCloudWrite(() => syncMeasurementToCloud(currentUid, { ...lM, id: key }), `medida ${key}`)) {
            measurementsPushed++;
          }
        }
      }
    }

    const mergedMeasurements = Array.from(measurementsMap.values()).sort(
      (a, b) => extractEventDateTimestamp(b) - extractEventDateTimestamp(a)
    );

    if (measurementsPulled > 0 || measurementsUpdatedFromRemote > 0 || mergedMeasurements.length !== localMeasurements.length) {
      safeStorage.set(`alex_u_${userId}_measurements`, mergedMeasurements);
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
    if (!profileReadFailed && localUser && remoteProfile) {
      const localTs = extractTimestamp(localUser);
      const remoteTs = extractTimestamp(remoteProfile);

      if (remoteTs > localTs) {
        const rawUsers = authStorage._getRawUsers();
        const rawLocal = rawUsers.find((u) => u.id === localUser.id);
        const mergedUser: UserProfile = {
          ...localUser,
          ...remoteProfile,
          password: rawLocal?.password || '',
          id: localUser.id,
          updatedAt: remoteProfile.updatedAt || new Date(remoteTs).toISOString(),
        };
        authStorage.saveUsers(
          rawUsers.map((u) => (u.id === localUser.id ? mergedUser : u))
        );
        mergedProfileForEvent = mergedUser;
        report.details.profile.status = 'merged_to_local';
        hasLocalChangesMade = true;
      } else if (localTs > remoteTs) {
        if (await safeCloudWrite(() => syncUserProfileToCloud({ ...localUser, id: currentUid }), 'perfil')) {
          report.details.profile.status = 'pushed_to_cloud';
        }
      } else {
        report.details.profile.status = 'in_sync';
      }
    } else if (!profileReadFailed && localUser && !remoteProfile) {
      if (await safeCloudWrite(() => syncUserProfileToCloud({ ...localUser, id: currentUid }), 'perfil')) {
        report.details.profile.status = 'pushed_to_cloud';
      }
    } else if (!profileReadFailed && !localUser && remoteProfile) {
      const restoredUser: UserProfile = {
        ...remoteProfile,
        password: '',
        id: currentUid,
      };
      const users = authStorage._getRawUsers();
      users.push(restoredUser);
      authStorage.saveUsers(users);
      authStorage.setActiveUserId(currentUid);
      mergedProfileForEvent = restoredUser;
      report.details.profile.status = 'merged_to_local';
      hasLocalChangesMade = true;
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
      safeStorage.set(`firebase_last_sync_${userId}`, nowIso);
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

    return report;
  } catch (error) {
    console.error('Falha durante a verificação de integridade e merge:', error);
    report.status = 'error';
    report.summaryMessage = 'Ocorreu um erro ao verificar a integridade da nuvem.';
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
  if (!userId || userId.startsWith('user_guest_') || userId.startsWith('alex_guest_') || !auth.currentUser) {
    return () => {};
  }

  const triggerAutoSync = async (force = false) => {
    if (!auth.currentUser || userId.startsWith('user_guest_') || userId.startsWith('alex_guest_')) {
      return;
    }
    const now = Date.now();
    const lastTs = lastAutoSyncByUser.get(userId) || 0;
    if (!force && now - lastTs < AUTO_SYNC_THROTTLE_MS) {
      return;
    }

    try {
      const report = await verifyAndMergeDatabase(userId, { silent: true });
      if (onMergeComplete) {
        onMergeComplete(report);
      }
    } catch (err) {
      console.warn('Auto-sync integrity background check ignored error:', err);
    }
  };

  const handleOnline = () => {
    triggerAutoSync(true);
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      triggerAutoSync();
    }
  };

  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  const timer = options?.skipInitial
    ? null
    : setTimeout(() => {
        triggerAutoSync();
      }, 100);

  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}
