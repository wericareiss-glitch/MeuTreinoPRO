/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  deleteDoc,
  getDoc, 
  getDocs, 
  collection, 
  query, 
  limit,
  orderBy,
  startAfter,
  documentId,
  getDocFromServer,
  serverTimestamp,
  CollectionReference,
  Query,
  QuerySnapshot,
  QueryDocumentSnapshot,
  DocumentData
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { UserProfile, GeneratedWorkoutRoutine, WorkoutSessionSummary, BodyMeasurement } from '../types/workout';
import { safeStorage } from '../utils/storage';

// Inicialização do Firebase App usando firebase-applet-config.json com override opcional por env vars
const resolvedFirebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || (firebaseConfig as any).measurementId || '',
};

const resolvedDatabaseId =
  import.meta.env.VITE_FIREBASE_DATABASE_ID ||
  firebaseConfig.firestoreDatabaseId;

const app = getApps().length > 0 ? getApp() : initializeApp(resolvedFirebaseConfig);

// CRITICAL: Firestore com databaseId explícito conforme provisionado
export const db = getFirestore(app, resolvedDatabaseId);
export const auth = getAuth(app);

// Provider Google
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Helper para identificar erros transitórios de rede / modo offline
export function isOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as any)?.code || '';
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('the client is offline') ||
    msg.includes('Failed to get document because the client is offline')
  );
}

// Teste de conexão mandatório com Firestore
export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firebase Firestore: cliente offline ou aguardando conexão.');
    }
    return false;
  }
}
if (typeof window !== 'undefined') {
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

// ==========================================
// AUTENTICAÇÃO COM FIREBASE
// ==========================================

export async function loginWithGoogle(): Promise<{ 
  user?: FirebaseUser; 
  error?: string; 
  code?: string; 
  unauthorizedDomain?: string;
  rawMessage?: string;
}> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return { user: cred.user };
  } catch (err: any) {
    console.error('Erro no login com Google:', err);
    const code = err?.code || '';
    const rawMessage = err?.message || String(err);
    const isIframe = typeof window !== 'undefined' && window.self !== window.top;
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

    if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
      return { 
        error: 'Login com Google temporariamente indisponível neste endereço. Você pode entrar como visitante ou com usuário e senha.',
        code: 'auth/unauthorized-domain',
        unauthorizedDomain: currentHost,
        rawMessage
      };
    }
    if (code === 'auth/operation-not-allowed' || rawMessage.includes('operation-not-allowed')) {
      return {
        error: 'Login com Google não está disponível no momento. Entre com usuário e senha ou como visitante.',
        code: 'auth/operation-not-allowed',
        rawMessage
      };
    }
    if (code === 'auth/popup-closed-by-user') {
      return { 
        error: isIframe
          ? 'A janela do Google foi fechada ou bloqueada. Abra o aplicativo em uma nova aba para conectar sua conta Google.'
          : 'O login foi cancelado antes da conclusão. Tente novamente.',
        code,
        unauthorizedDomain: currentHost,
        rawMessage
      };
    }
    if (code === 'auth/cancelled-popup-request') {
      return { 
        error: 'A solicitação de login com Google foi cancelada porque outra tentativa foi iniciada.', 
        code,
        rawMessage 
      };
    }
    if (code === 'auth/popup-blocked') {
      return { 
        error: isIframe
          ? 'A janela de login foi bloqueada. Clique em "Abrir em Nova Aba" para conectar sua conta Google.'
          : 'O navegador bloqueou a janela de login. Permita pop-ups para este site e tente novamente.',
        code,
        rawMessage 
      };
    }
    if (code === 'auth/network-request-failed') {
      return {
        error: 'Sem conexão com a internet. Verifique sua rede e tente novamente.',
        code,
        rawMessage
      };
    }
    return { 
      error: 'Não foi possível entrar com o Google no momento. Tente novamente ou continue como visitante.', 
      code,
      rawMessage 
    };
  }
}

export async function logoutFirebase(): Promise<void> {
  try {
    await signOut(auth);
  } catch (err) {
    console.error('Erro ao sair do Firebase:', err);
  }
}

// ==========================================
// SINCRONIZAÇÃO EM NUVEM (FIRESTORE)
// ==========================================

/**
 * Remove recursivamente todas as chaves com valor `undefined` de um objeto ou array
 * para prevenir o erro fatal do Firestore SDK:
 * "FirebaseError: Function setDoc() called with invalid data. Unsupported field value: undefined"
 */
export function deepCleanForFirestore<T>(val: T): T {
  if (val === null || val === undefined) {
    return null as any;
  }
  if (Array.isArray(val)) {
    return val
      .filter((item) => item !== undefined)
      .map((item) => deepCleanForFirestore(item)) as any;
  }
  if (typeof val === 'object') {
    // Preserva instâncias especiais como Date ou FieldValue (serverTimestamp)
    if (
      val instanceof Date ||
      (val as any)?._methodName ||
      (val as any)?.constructor?.name === 'FieldValue'
    ) {
      return val;
    }
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(val as Record<string, any>)) {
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

export function normalizeRemoteProfile(raw: any): UserProfile {
  const cleaned: Record<string, any> = { ...raw };
  if (cleaned.bodyFatPercent === null) cleaned.bodyFatPercent = undefined;
  if (cleaned.nutritionPlan === null) cleaned.nutritionPlan = undefined;
  if (cleaned.age === null) cleaned.age = undefined;
  if (cleaned.email === null) cleaned.email = undefined;
  if (cleaned.equip === null) cleaned.equip = undefined;
  return cleaned as UserProfile;
}

export function normalizeRemoteMeasurement(raw: any): BodyMeasurement {
  const cleaned: Record<string, any> = { ...raw };
  const optionalFields = [
    'waistCm', 'chestCm', 'armsCm', 'thighsCm', 'calvesCm', 'hipsCm',
    'bodyFatPercent', 'photoFront', 'photoBack', 'photoSide', 'notes',
  ];
  for (const field of optionalFields) {
    if (cleaned[field] === null) cleaned[field] = undefined;
  }
  return cleaned as BodyMeasurement;
}

function buildAllowedUserProfilePayload(profile: UserProfile, currentUid: string): Record<string, any> {
  const safeName = (typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : 'Atleta').slice(0, 120);
  const rawRest = (profile as any).restSeconds;
  const payload: Record<string, any> = {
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

function buildAllowedRoutinePayload(routine: GeneratedWorkoutRoutine, currentUid: string): Record<string, any> {
  const r = routine as GeneratedWorkoutRoutine & {
    order?: number;
    splitFocus?: string;
    strategy?: string;
    volumeDistribution?: string;
    isQuickWorkout?: boolean;
  };
  const safeName = (typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Treino').slice(0, 160);
  const payload: Record<string, any> = {
    id: r.id,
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

function buildAllowedSessionPayload(session: WorkoutSessionSummary, currentUid: string): Record<string, any> {
  const s = session as WorkoutSessionSummary & {
    routineId?: string;
    createdAt?: string;
    durationMinutes?: number;
  };
  const payload: Record<string, any> = {
    id: s.id,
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

function buildAllowedMeasurementPayload(measurement: BodyMeasurement, currentUid: string): Record<string, any> {
  const m = measurement as BodyMeasurement & { createdAt?: string };
  const payload: Record<string, any> = {
    id: m.id,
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
    photoFront: trimStringOpt(m.photoFront, 250000) ?? null,
    photoBack: trimStringOpt(m.photoBack, 250000) ?? null,
    photoSide: trimStringOpt(m.photoSide, 250000) ?? null,
    notes: trimStringOpt(m.notes, 2000) ?? null,
    createdAt: trimStringOpt(m.createdAt, 64),
    updatedAt: trimStringOpt(m.updatedAt, 64) || new Date().toISOString(),
    deleted: false,
    deletedAt: null,
  };
  return deepCleanForFirestore(payload);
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
  const path = `users/${currentUid}/routines/${routine.id}`;
  try {
    const sanitized = buildAllowedRoutinePayload(routine, currentUid);
    await setDoc(doc(db, 'users', currentUid, 'routines', routine.id), sanitized, { merge: true });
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
  const currentUid = auth.currentUser.uid;
  let allSucceeded = true;
  for (let i = 0; i < routines.length; i++) {
    const routine = routines[i];
    try {
      const ok = await syncRoutineToCloud(currentUid, {
        ...routine,
        order: typeof (routine as any).order === 'number' ? (routine as any).order : i,
      } as GeneratedWorkoutRoutine);
      if (!ok) allSucceeded = false;
    } catch (err) {
      allSucceeded = false;
      if (isOfflineError(err)) {
        console.warn('Firebase Firestore offline: sincronização de rotinas adiada.');
        return false;
      }
      console.warn(`Falha ao sincronizar rotina ${routine.id}, continuando com as demais:`, err);
    }
  }
  return allSucceeded;
}

export async function deleteRoutineFromCloud(userId: string, routineId: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
  const path = `users/${currentUid}/routines/${routineId}`;
  const nowIso = new Date().toISOString();
  try {
    // Grava tombstone de exclusão para evitar que outro dispositivo ressuscite a rotina removida
    await setDoc(
      doc(db, 'users', currentUid, 'routines', routineId),
      deepCleanForFirestore({
        id: routineId,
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
  const path = `users/${currentUid}/sessions/${session.id}`;
  try {
    const sanitized = buildAllowedSessionPayload(session, currentUid);
    await setDoc(doc(db, 'users', currentUid, 'sessions', session.id), sanitized, { merge: true });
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
  const path = `users/${currentUid}/sessions/${sessionId}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'users', currentUid, 'sessions', sessionId),
      deepCleanForFirestore({
        id: sessionId,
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
    await Promise.all(
      sessionDocs.map((docItem) =>
        setDoc(
          doc(db, 'users', currentUid, 'sessions', docItem.id),
          deepCleanForFirestore({
            id: docItem.id,
            userId: currentUid,
            date: (docItem.data() as any)?.date || nowIso,
            deleted: true,
            deletedAt: nowIso,
            updatedAt: nowIso,
          })
        )
      )
    );
    return true;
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
    for (const sub of subcollections) {
      const subDocs = await fetchAllSubcollectionDocs(
        collection(db, 'users', currentUid, sub.name),
        sub.max
      );
      await Promise.all(
        subDocs.map((docItem) => deleteDoc(doc(db, 'users', currentUid, sub.name, docItem.id)))
      );
    }
    await deleteDoc(doc(db, 'users', currentUid));
    return true;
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
  const path = `users/${currentUid}/measurements/${measurement.id}`;
  try {
    const sanitized = buildAllowedMeasurementPayload(measurement, currentUid);
    await setDoc(doc(db, 'users', currentUid, 'measurements', measurement.id), sanitized, { merge: true });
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
  const path = `users/${currentUid}/measurements/${measurementId}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'users', currentUid, 'measurements', measurementId),
      deepCleanForFirestore({
        id: measurementId,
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
 * Envia todos os dados locais do atleta para o Firestore de forma tolerante a falhas individuais
 */
export async function syncAllToFirebase(userId: string, userProfile: UserProfile): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!auth.currentUser || userProfile.isVisitor || userId.startsWith('user_guest_') || auth.currentUser.uid !== userId) {
    return false;
  }
  const currentUid = auth.currentUser.uid;
  let hadFailure = false;

  try {
    const okProfile = await syncUserProfileToCloud({ ...userProfile, id: currentUid });
    if (!okProfile) hadFailure = true;
  } catch (err) {
    if (isOfflineError(err)) return false;
    hadFailure = true;
    console.warn('Falha ao enviar perfil, continuando sincronização dos demais itens:', err);
  }

  const routines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${userId}_routines`, []);
  const routineIds = new Set(routines.map((r) => r.id));
  if (routines.length > 0) {
    const okRoutines = await syncRoutinesToCloud(currentUid, routines);
    if (!okRoutines) hadFailure = true;
  }

  const sessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${userId}_sessions`, []);
  const sessionIds = new Set(sessions.map((s) => s.id));
  for (const session of sessions) {
    try {
      const ok = await syncSessionToCloud(currentUid, session);
      if (!ok) hadFailure = true;
    } catch (err) {
      if (isOfflineError(err)) return false;
      hadFailure = true;
      console.warn(`Falha ao enviar sessão ${session.id}, continuando:`, err);
    }
  }

  const measurements = safeStorage.get<BodyMeasurement[]>(`alex_u_${userId}_measurements`, []);
  const measurementIds = new Set(measurements.map((m) => m.id));
  for (const m of measurements) {
    try {
      const ok = await syncMeasurementToCloud(currentUid, m);
      if (!ok) hadFailure = true;
    } catch (err) {
      if (isOfflineError(err)) return false;
      hadFailure = true;
      console.warn(`Falha ao enviar medida ${m.id}, continuando:`, err);
    }
  }

  // Propaga exclusões feitas offline (tombstones locais) para a nuvem
  const tombstones = safeStorage.get<{
    routines?: Record<string, string>;
    sessions?: Record<string, string>;
    measurements?: Record<string, string>;
  }>(`alex_u_${userId}_deleted_tombstones`, {});

  for (const rId of Object.keys(tombstones?.routines || {})) {
    if (routineIds.has(rId)) continue;
    try {
      const ok = await deleteRoutineFromCloud(currentUid, rId);
      if (!ok) hadFailure = true;
    } catch (err) {
      if (isOfflineError(err)) return false;
      hadFailure = true;
    }
  }
  for (const sId of Object.keys(tombstones?.sessions || {})) {
    if (sessionIds.has(sId)) continue;
    try {
      const ok = await deleteSessionFromCloud(currentUid, sId);
      if (!ok) hadFailure = true;
    } catch (err) {
      if (isOfflineError(err)) return false;
      hadFailure = true;
    }
  }
  for (const mId of Object.keys(tombstones?.measurements || {})) {
    if (measurementIds.has(mId)) continue;
    try {
      const ok = await deleteMeasurementFromCloud(currentUid, mId);
      if (!ok) hadFailure = true;
    } catch (err) {
      if (isOfflineError(err)) return false;
      hadFailure = true;
    }
  }

  if (!hadFailure) {
    safeStorage.set(`firebase_last_sync_${currentUid}`, new Date().toISOString());
  }
  return !hadFailure;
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
    routines.sort((a: any, b: any) => {
      const aHasOrder = typeof a.order === 'number';
      const bHasOrder = typeof b.order === 'number';
      if (aHasOrder && bHasOrder) return a.order - b.order;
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
