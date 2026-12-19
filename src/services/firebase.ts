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
  deleteDoc,
  getDoc, 
  getDocs, 
  collection, 
  query, 
  where,
  limit,
  orderBy,
  startAfter,
  documentId,
  writeBatch,
  getDocFromServer,
  serverTimestamp,
  CollectionReference,
  DocumentReference,
  Query,
  QuerySnapshot,
  QueryDocumentSnapshot,
  DocumentData
} from 'firebase/firestore';
import { app, auth, resolvedDatabaseId, loginWithGoogle, logoutFirebase } from './firebaseAuth';
import { UserProfile, GeneratedWorkoutRoutine, WorkoutSessionSummary, BodyMeasurement } from '../types/workout';
import { safeStorage } from '../utils/storage';
import { sanitizeFirestoreDocId } from '../utils/sessionRebuilder';
import { getLocalOnlyPhotosPref } from '../utils/measurementPhotos';

export { app, auth, loginWithGoogle, logoutFirebase };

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

// Helper para identificar erros transitórios de rede / modo offline
export function isOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string } | null)?.code || '';
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('the client is offline') ||
    msg.includes('Failed to get document because the client is offline')
  );
}

// Teste de conexão mandatório com Firestore (deduplicado com TTL de 2min para economizar leituras em trocas de aba)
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
        console.warn('Firebase Firestore: cliente offline ou aguardando conexão.');
        return false;
      }
      const code = (error as { code?: string } | null)?.code || '';
      // permission-denied ou not-found confirma resposta ativa do servidor Firestore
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

// Tipos de Operação e Error Handler conforme Skill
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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Autenticação (loginWithGoogle, logoutFirebase, auth) re-exportada de ./firebaseAuth acima.

// ==========================================
// SINCRONIZAÇÃO EM NUVEM (FIRESTORE)
// ==========================================

/**
 * Remove recursivamente todas as chaves com valor `undefined` de um objeto ou array
 * para prevenir o erro fatal do Firestore SDK:
 * "FirebaseError: Function setDoc() called with invalid data. Unsupported field value: undefined"
 */
function isFirestoreSpecialObject(val: object): boolean {
  if (val instanceof Date) return true;
  const candidate = val as { _methodName?: unknown; constructor?: { name?: string } };
  return Boolean(candidate._methodName) || candidate.constructor?.name === 'FieldValue';
}

export function deepCleanForFirestore<T>(val: T): T {
  if (val === null || val === undefined) {
    return null as unknown as T;
  }
  if (Array.isArray(val)) {
    return val
      .filter((item) => item !== undefined)
      .map((item) => deepCleanForFirestore(item)) as unknown as T;
  }
  if (typeof val === 'object') {
    // Preserva instâncias especiais como Date ou FieldValue (serverTimestamp)
    if (isFirestoreSpecialObject(val)) {
      return val;
    }
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(val as Record<string, unknown>)) {
      if (value !== undefined) {
        cleaned[key] = deepCleanForFirestore(value);
      }
    }
    return cleaned as T;
  }
  return val;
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

function clampNumberOpt(val: unknown, min: number, max: number): number | undefined {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'string' && val.trim() === '') return undefined;
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return undefined;
  return Math.min(max, Math.max(min, num));
}

function trimStringOpt(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  return val.slice(0, maxLen);
}

/**
 * Valida fotos em base64 antes do envio ao Firestore sem truncar no meio (o que corromperia a imagem).
 * Fotos válidas dentro do teto de 250 KB são preservadas integralmente; acima do limite são omitidas com segurança.
 */
function safeBase64PhotoOpt(val: unknown, maxLen: number): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  return trimmed;
}

export const FIRESTORE_SESSIONS_LIMIT = 500;
export const FIRESTORE_ROUTINES_LIMIT = 200;
export const FIRESTORE_MEASUREMENTS_LIMIT = 300;
const FIRESTORE_MAX_PAGINATION_PAGES = 25;

/**
 * Lê todos os documentos de uma subcoleção usando paginação determinística por documentId() + startAfter,
 * evitando truncamento silencioso quando tombstones antigos acumulam além de um único limit().
 */
export async function fetchAllSubcollectionDocs(
  colRef: CollectionReference<DocumentData>,
  pageSize: number = 250
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const allDocs: QueryDocumentSnapshot<DocumentData>[] = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;

  for (let page = 0; page < FIRESTORE_MAX_PAGINATION_PAGES; page++) {
    const q: Query<DocumentData> = lastDoc
      ? query(colRef, orderBy(documentId()), startAfter(lastDoc), limit(pageSize))
      : query(colRef, orderBy(documentId()), limit(pageSize));
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.empty) break;
    allDocs.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  return allDocs;
}

/**
 * Consulta incremental por `updatedAt > sinceIso` para economizar leituras e banda no mobile.
 * Retorna `null` se não houver cursor válido, se o delta atingir o limite (exigindo paginação completa)
 * ou se a consulta falhar — permitindo fallback transparente para `fetchAllSubcollectionDocs`.
 */
export async function fetchIncrementalSubcollectionDocs(
  colRef: CollectionReference<DocumentData>,
  sinceIso: string | null | undefined,
  maxLimit: number = 250
): Promise<QueryDocumentSnapshot<DocumentData>[] | null> {
  if (!sinceIso || typeof sinceIso !== 'string' || !sinceIso.trim()) {
    return null;
  }
  try {
    const q: Query<DocumentData> = query(
      colRef,
      where('updatedAt', '>', sinceIso),
      orderBy('updatedAt', 'desc'),
      limit(maxLimit)
    );
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.docs.length >= maxLimit) {
      return null;
    }
    return snap.docs;
  } catch (err) {
    if (isOfflineError(err)) {
      throw err;
    }
    console.warn('Consulta incremental por updatedAt indisponível; usando sincronização completa:', err);
    return null;
  }
}

export type BatchWriteOp =
  | {
      type: 'set';
      ref: DocumentReference<DocumentData>;
      data: Record<string, unknown>;
      merge?: boolean;
      label?: string;
    }
  | {
      type: 'delete';
      ref: DocumentReference<DocumentData>;
      label?: string;
    };

export interface BatchCommitResult {
  succeeded: number;
  failed: number;
  offline: boolean;
}

const FIRESTORE_BATCH_CHUNK_SIZE = 400;

/**
 * Executa múltiplas operações de escrita/exclusão no Firestore usando `writeBatch` em lotes de até 400 ops,
 * reduzindo drasticamente round-trips em conexões móveis e caindo para escrita individual se algum lote falhar.
 */
export async function commitBatchWrites(ops: BatchWriteOp[]): Promise<BatchCommitResult> {
  if (!ops.length) {
    return { succeeded: 0, failed: 0, offline: false };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { succeeded: 0, failed: ops.length, offline: true };
  }

  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < ops.length; i += FIRESTORE_BATCH_CHUNK_SIZE) {
    const chunk = ops.slice(i, i + FIRESTORE_BATCH_CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.type === 'set') {
          if (op.merge) {
            batch.set(op.ref, op.data, { merge: true });
          } else {
            batch.set(op.ref, op.data);
          }
        } else {
          batch.delete(op.ref);
        }
      }
      await batch.commit();
      succeeded += chunk.length;
    } catch (err) {
      if (isOfflineError(err)) {
        return { succeeded, failed: ops.length - succeeded, offline: true };
      }
      console.warn('Lote writeBatch falhou; executando fallback individual para preservar demais itens:', err);
      for (const op of chunk) {
        try {
          if (op.type === 'set') {
            if (op.merge) {
              await setDoc(op.ref, op.data, { merge: true });
            } else {
              await setDoc(op.ref, op.data);
            }
          } else {
            await deleteDoc(op.ref);
          }
          succeeded++;
        } catch (itemErr) {
          if (isOfflineError(itemErr)) {
            return { succeeded, failed: ops.length - succeeded, offline: true };
          }
          failed++;
          console.warn(`Falha individual ao sincronizar ${op.label || op.ref.path}:`, itemErr);
        }
      }
    }
  }

  return { succeeded, failed, offline: false };
}

export function normalizeRemoteProfile(raw: Record<string, unknown>): UserProfile {
  const cleaned: Record<string, unknown> = { ...raw };
  delete cleaned.serverTimestamp;
  if (cleaned.bodyFatPercent === null) cleaned.bodyFatPercent = undefined;
  if (cleaned.nutritionPlan === null) cleaned.nutritionPlan = undefined;
  if (cleaned.age === null) cleaned.age = undefined;
  if (cleaned.email === null) cleaned.email = undefined;
  if (cleaned.equip === null) cleaned.equip = undefined;
  return cleaned as unknown as UserProfile;
}

export function normalizeRemoteMeasurement(raw: Record<string, unknown>): BodyMeasurement {
  const cleaned: Record<string, unknown> = { ...raw };
  const optionalFields = [
    'waistCm', 'chestCm', 'armsCm', 'thighsCm', 'calvesCm', 'hipsCm',
    'bodyFatPercent', 'photoFront', 'photoBack', 'photoSide', 'notes',
  ];
  for (const field of optionalFields) {
    if (cleaned[field] === null) cleaned[field] = undefined;
  }
  return cleaned as unknown as BodyMeasurement;
}

function buildAllowedUserProfilePayload(profile: UserProfile, currentUid: string): Record<string, unknown> {
  const safeName = (typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : 'Atleta').slice(0, 120);
  const rawRest = (profile as UserProfile & { restSeconds?: number }).restSeconds;
  const payload: Record<string, unknown> = {
    id: currentUid,
    userId: currentUid,
    name: safeName,
    username: trimStringOpt(profile.username, 64),
    email: trimStringOpt(profile.email, 160),
    weightKg: clampNumberOpt(profile.weightKg, 0, 500),
    heightM: clampNumberOpt(profile.heightM, 0, 300),
    age: clampNumberOpt(profile.age, 0, 150) ?? null,
    bodyFatPercent: clampNumberOpt(profile.bodyFatPercent, 0, 100) ?? null,
    gender: trimStringOpt(profile.gender, 16),
    level: trimStringOpt(profile.level, 32),
    focus: trimStringOpt(profile.focus, 32),
    frequency: clampNumberOpt(profile.frequency, 1, 7),
    preferredSplit: trimStringOpt(profile.preferredSplit, 40),
    equip: trimStringOpt(profile.equip, 32),
    exercisesPerMuscle: clampNumberOpt(profile.exercisesPerMuscle, 1, 10),
    weeklyBudget: clampNumberOpt(profile.weeklyBudget, 0, 500),
    restSeconds: clampNumberOpt(rawRest, 10, 600),
    muscleBudgets:
      profile.muscleBudgets && typeof profile.muscleBudgets === 'object'
        ? Object.fromEntries(Object.entries(profile.muscleBudgets).slice(0, 20))
        : undefined,
    periodizationStrategy: trimStringOpt(profile.periodizationStrategy, 32),
    nutritionPlan:
      profile.nutritionPlan && typeof profile.nutritionPlan === 'object' ? profile.nutritionPlan : null,
    isVisitor: Boolean(profile.isVisitor),
    createdAt: trimStringOpt(profile.createdAt, 64),
    updatedAt: trimStringOpt(profile.updatedAt, 64) || new Date().toISOString(),
    serverTimestamp: serverTimestamp(),
  };
  return deepCleanForFirestore(payload);
}

function buildAllowedRoutinePayload(routine: GeneratedWorkoutRoutine, currentUid: string): Record<string, unknown> {
  const r = routine as GeneratedWorkoutRoutine & {
    order?: number;
    splitFocus?: string;
    strategy?: string;
    volumeDistribution?: string;
    isQuickWorkout?: boolean;
  };
  const safeId = sanitizeFirestoreDocId(r.id, 'routine', r.letter || 'A');
  const safeName = (typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Treino').slice(0, 160);
  const payload: Record<string, unknown> = {
    id: safeId,
    userId: currentUid,
    letter: trimStringOpt(r.letter, 12),
    name: safeName,
    subtitle: trimStringOpt(r.subtitle, 240),
    split: trimStringOpt(r.split, 40),
    strategy: trimStringOpt(r.strategy, 40),
    periodizationStrategy: trimStringOpt(r.periodizationStrategy, 40),
    volumeDistribution: trimStringOpt(r.volumeDistribution, 40),
    splitFocus: trimStringOpt(r.splitFocus, 40),
    muscleGroups: Array.isArray(r.muscleGroups) ? r.muscleGroups.slice(0, 20) : undefined,
    items: Array.isArray(r.items) ? r.items.slice(0, 60) : undefined,
    totalSets: clampNumberOpt(r.totalSets, 0, 300),
    estimatedMinutes: clampNumberOpt(r.estimatedMinutes, 0, 600),
    isCustom: typeof r.isCustom === 'boolean' ? r.isCustom : undefined,
    isQuickWorkout: typeof r.isQuickWorkout === 'boolean' ? r.isQuickWorkout : undefined,
    version: clampNumberOpt(r.version, 0, 1000000),
    order: clampNumberOpt(r.order, 0, 10000),
    createdAt: trimStringOpt(r.createdAt, 64),
    updatedAt: trimStringOpt(r.updatedAt, 64) || new Date().toISOString(),
    deleted: false,
    deletedAt: null,
  };
  return deepCleanForFirestore(payload);
}

function buildAllowedSessionPayload(session: WorkoutSessionSummary, currentUid: string): Record<string, unknown> {
  const s = session as WorkoutSessionSummary & {
    routineId?: string;
    createdAt?: string;
    durationMinutes?: number;
  };
  const safeId = sanitizeFirestoreDocId(s.id, 'session', s.date);
  const payload: Record<string, unknown> = {
    id: safeId,
    userId: currentUid,
    date: trimStringOpt(s.date, 64) || new Date().toISOString(),
    splitName: trimStringOpt(s.splitName, 160),
    totalSets: clampNumberOpt(s.totalSets, 0, 500),
    totalVolumeLoadKg: clampNumberOpt(s.totalVolumeLoadKg, 0, 5000000),
    completedExercises: Array.isArray(s.completedExercises) ? s.completedExercises.slice(0, 60) : undefined,
    notes: trimStringOpt(s.notes ?? '', 4000),
    durationMinutes: clampNumberOpt(s.durationMinutes, 0, 1440),
    routineId: trimStringOpt(s.routineId, 128),
    createdAt: trimStringOpt(s.createdAt, 64),
    updatedAt: trimStringOpt(s.updatedAt, 64) || new Date().toISOString(),
    deleted: false,
    deletedAt: null,
  };
  return deepCleanForFirestore(payload);
}

function buildAllowedMeasurementPayload(measurement: BodyMeasurement, currentUid: string): Record<string, unknown> {
  const m = measurement as BodyMeasurement & { createdAt?: string };
  const safeId = sanitizeFirestoreDocId(m.id, 'm', m.date);
  const localOnlyPhotos = getLocalOnlyPhotosPref(currentUid);
  const payload: Record<string, unknown> = {
    id: safeId,
    userId: currentUid,
    date: trimStringOpt(m.date, 64) || new Date().toISOString(),
    weightKg: clampNumberOpt(m.weightKg, 0, 500),
    waistCm: clampNumberOpt(m.waistCm, 0, 300) ?? null,
    chestCm: clampNumberOpt(m.chestCm, 0, 300) ?? null,
    armsCm: clampNumberOpt(m.armsCm, 0, 150) ?? null,
    thighsCm: clampNumberOpt(m.thighsCm, 0, 200) ?? null,
    calvesCm: clampNumberOpt(m.calvesCm, 0, 150) ?? null,
    hipsCm: clampNumberOpt(m.hipsCm, 0, 300) ?? null,
    bodyFatPercent: clampNumberOpt(m.bodyFatPercent, 0, 100) ?? null,
    photoFront: localOnlyPhotos ? undefined : safeBase64PhotoOpt(m.photoFront, 250000),
    photoBack: localOnlyPhotos ? undefined : safeBase64PhotoOpt(m.photoBack, 250000),
    photoSide: localOnlyPhotos ? undefined : safeBase64PhotoOpt(m.photoSide, 250000),
    notes: trimStringOpt(m.notes, 2000) ?? null,
    createdAt: trimStringOpt(m.createdAt, 64),
    updatedAt: trimStringOpt(m.updatedAt, 64) || new Date().toISOString(),
    deleted: false,
    deletedAt: null,
  };
  return deepCleanForFirestore(payload);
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

export function buildRoutineCloudOp(
  currentUid: string,
  routine: GeneratedWorkoutRoutine
): BatchWriteOp {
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

export function buildSessionCloudOp(
  currentUid: string,
  session: WorkoutSessionSummary
): BatchWriteOp {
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

export function buildMeasurementCloudOp(
  currentUid: string,
  measurement: BodyMeasurement
): BatchWriteOp {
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
  if (auth.currentUser.uid !== profile.id) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
  const path = `users/${currentUid}`;
  try {
    const sanitized = buildAllowedUserProfilePayload(profile, currentUid);
    await setDoc(doc(db, 'users', currentUid), sanitized, { merge: true });
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      console.warn('Firebase Firestore offline: perfil salvo apenas localmente.');
      return false;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function syncRoutineToCloud(userId: string, routine: GeneratedWorkoutRoutine): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
  const safeDocId = sanitizeFirestoreDocId(routine.id, 'routine', routine.letter || 'A');
  const path = `users/${currentUid}/routines/${safeDocId}`;
  try {
    const sanitized = buildAllowedRoutinePayload({ ...routine, id: safeDocId }, currentUid);
    await setDoc(doc(db, 'users', currentUid, 'routines', safeDocId), sanitized, { merge: true });
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      console.warn('Firebase Firestore offline: rotina salva apenas localmente.');
      return false;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function syncRoutinesToCloud(userId: string, routines: GeneratedWorkoutRoutine[]): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  if (routines.length === 0) return true;
  const currentUid = auth.currentUser.uid;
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
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
  const safeDocId = sanitizeFirestoreDocId(routineId, 'routine');
  const path = `users/${currentUid}/routines/${safeDocId}`;
  const nowIso = new Date().toISOString();
  try {
    // Grava tombstone de exclusão para evitar que outro dispositivo ressuscite a rotina removida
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
      console.warn('Firebase Firestore offline: exclusão da rotina será sincronizada mais tarde.');
      return false;
    }
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

export async function syncSessionToCloud(userId: string, session: WorkoutSessionSummary): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
  const safeDocId = sanitizeFirestoreDocId(session.id, 'session', session.date);
  const path = `users/${currentUid}/sessions/${safeDocId}`;
  try {
    const sanitized = buildAllowedSessionPayload({ ...session, id: safeDocId }, currentUid);
    await setDoc(doc(db, 'users', currentUid, 'sessions', safeDocId), sanitized, { merge: true });
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      console.warn('Firebase Firestore offline: sessão salva apenas localmente.');
      return false;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function deleteSessionFromCloud(userId: string, sessionId: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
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
      console.warn('Firebase Firestore offline: exclusão da sessão será sincronizada mais tarde.');
      return false;
    }
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

export async function clearAllSessionsFromCloud(userId: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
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
      console.warn('Firebase Firestore offline: limpeza de sessões será sincronizada mais tarde.');
      return false;
    }
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

/**
 * Exclui definitivamente perfil e subcoleções do usuário no Firestore quando o usuário apaga sua conta.
 */
export async function deleteAllUserDataFromCloud(userId: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
  try {
    const subcollections: Array<{ name: 'routines' | 'sessions' | 'measurements'; max: number }> = [
      { name: 'routines', max: FIRESTORE_ROUTINES_LIMIT },
      { name: 'sessions', max: FIRESTORE_SESSIONS_LIMIT },
      { name: 'measurements', max: FIRESTORE_MEASUREMENTS_LIMIT },
    ];
    const deleteOps: BatchWriteOp[] = [];
    for (const sub of subcollections) {
      const subDocs = await fetchAllSubcollectionDocs(
        collection(db, 'users', currentUid, sub.name),
        sub.max
      );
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
      console.warn('Firebase Firestore offline: exclusão em nuvem não pôde ser concluída agora.');
      return false;
    }
    console.warn('Erro ao excluir dados do usuário no Firestore:', err);
    return false;
  }
}

export async function syncMeasurementToCloud(userId: string, measurement: BodyMeasurement): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
  const safeDocId = sanitizeFirestoreDocId(measurement.id, 'm', measurement.date);
  const path = `users/${currentUid}/measurements/${safeDocId}`;
  try {
    const sanitized = buildAllowedMeasurementPayload({ ...measurement, id: safeDocId }, currentUid);
    await setDoc(doc(db, 'users', currentUid, 'measurements', safeDocId), sanitized, { merge: true });
    return true;
  } catch (err) {
    if (isOfflineError(err)) {
      console.warn('Firebase Firestore offline: medida salva apenas localmente.');
      return false;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function deleteMeasurementFromCloud(userId: string, measurementId: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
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
      console.warn('Firebase Firestore offline: exclusão da medida será sincronizada mais tarde.');
      return false;
    }
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

/**
 * Envia todos os dados locais do atleta para o Firestore usando writeBatch (com fallback por item)
 */
export async function syncAllToFirebase(userId: string, userProfile: UserProfile): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userProfile.isVisitor || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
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
  sessions.forEach((session) => {
    ops.push(buildSessionCloudOp(currentUid, session));
  });

  const measurements = safeStorage.get<BodyMeasurement[]>(`alex_u_${userId}_measurements`, []);
  const measurementIds = new Set(measurements.map((m) => sanitizeFirestoreDocId(m.id, 'm', m.date)));
  measurements.forEach((m) => {
    ops.push(buildMeasurementCloudOp(currentUid, m));
  });

  // Propaga exclusões feitas offline (tombstones locais) para a nuvem
  const tombstones = safeStorage.get<{
    routines?: Record<string, string>;
    sessions?: Record<string, string>;
    measurements?: Record<string, string>;
  }>(`alex_u_${userId}_deleted_tombstones`, {});

  for (const [rId, deletedAt] of Object.entries(tombstones?.routines || {})) {
    const safeId = sanitizeFirestoreDocId(rId, 'routine');
    if (routineIds.has(safeId)) continue;
    ops.push(buildRoutineTombstoneCloudOp(currentUid, safeId, deletedAt));
  }
  for (const [sId, deletedAt] of Object.entries(tombstones?.sessions || {})) {
    const safeId = sanitizeFirestoreDocId(sId, 'session');
    if (sessionIds.has(safeId)) continue;
    ops.push(buildSessionTombstoneCloudOp(currentUid, safeId, deletedAt));
  }
  for (const [mId, deletedAt] of Object.entries(tombstones?.measurements || {})) {
    const safeId = sanitizeFirestoreDocId(mId, 'm');
    if (measurementIds.has(safeId)) continue;
    ops.push(buildMeasurementTombstoneCloudOp(currentUid, safeId, deletedAt));
  }

  const res = await commitBatchWrites(ops);
  const ok = !res.offline && res.failed === 0;
  if (ok) {
    const nowIso = new Date().toISOString();
    safeStorage.set(`firebase_last_sync_${currentUid}`, nowIso);
    safeStorage.set(`firebase_last_incremental_sync_${currentUid}`, nowIso);
  }
  return ok;
}

/**
 * Baixa os dados remotos do usuário do Firestore para sincronizar novos dispositivos
 */
export async function fetchUserDataFromFirebase(userId: string): Promise<{
  profile?: UserProfile;
  routines?: GeneratedWorkoutRoutine[];
  sessions?: WorkoutSessionSummary[];
  measurements?: BodyMeasurement[];
} | null> {
  if (!auth.currentUser || userId.startsWith('user_guest_') || userId.startsWith('alex_guest_') || auth.currentUser.uid !== userId) {
    return null;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }
  const currentUid = auth.currentUser.uid;
  try {
    // 1. Perfil
    const userDocRef = doc(db, 'users', currentUid);
    const userDocSnap = await getDoc(userDocRef);
    let profile: UserProfile | undefined = undefined;
    if (userDocSnap.exists()) {
      profile = normalizeRemoteProfile(userDocSnap.data());
    }

    // 2. Rotinas (paginado, filtra tombstones excluídos e respeita ordem personalizada)
    const routinesDocs = await fetchAllSubcollectionDocs(
      collection(db, 'users', currentUid, 'routines'),
      FIRESTORE_ROUTINES_LIMIT
    );
    const routines: GeneratedWorkoutRoutine[] = [];
    routinesDocs.forEach((docItem) => {
      const data = docItem.data() as GeneratedWorkoutRoutine & { deleted?: boolean };
      if (!data.deleted) {
        routines.push(data);
      }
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

    // 3. Sessões (paginado, filtra tombstones excluídos e ordena por data da sessão)
    const sessionsDocs = await fetchAllSubcollectionDocs(
      collection(db, 'users', currentUid, 'sessions'),
      FIRESTORE_SESSIONS_LIMIT
    );
    const sessions: WorkoutSessionSummary[] = [];
    sessionsDocs.forEach((docItem) => {
      const data = docItem.data() as WorkoutSessionSummary & { deleted?: boolean };
      if (!data.deleted) {
        sessions.push(data);
      }
    });
    sessions.sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));

    // 4. Medidas (paginado, filtra tombstones excluídos e ordena por data da medição)
    const measurementsDocs = await fetchAllSubcollectionDocs(
      collection(db, 'users', currentUid, 'measurements'),
      FIRESTORE_MEASUREMENTS_LIMIT
    );
    const measurements: BodyMeasurement[] = [];
    measurementsDocs.forEach((docItem) => {
      const data = normalizeRemoteMeasurement(docItem.data()) as BodyMeasurement & { deleted?: boolean };
      if (!data.deleted) {
        measurements.push(data);
      }
    });
    measurements.sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));

    return { profile, routines, sessions, measurements };
  } catch (err) {
    if (isOfflineError(err)) {
      console.warn('Firebase Firestore offline ou sem conexão: mantendo dados locais do dispositivo.');
      return null;
    }
    console.error('Erro ao baixar dados do Firestore:', err);
    return null;
  }
}
