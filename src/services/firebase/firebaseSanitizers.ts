/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { serverTimestamp } from 'firebase/firestore';
import {
  UserProfile,
  GeneratedWorkoutRoutine,
  WorkoutSessionSummary,
  BodyMeasurement,
  Exercise,
  ExerciseGoal,
  AchievedGoalMilestone,
} from '../../types/workout';
import { sanitizeFirestoreDocId } from '../../utils/sessionRebuilder';
import { getLocalOnlyPhotosPref } from '../../utils/measurementPhotos';
import { FIRESTORE_LIMITS } from './firestoreContract';

function isFirestoreSpecialObject(val: object): boolean {
  if (val instanceof Date) return true;
  const candidate = val as { _methodName?: unknown; constructor?: { name?: string } };
  return Boolean(candidate._methodName) || candidate.constructor?.name === 'FieldValue';
}

/**
 * Remove recursivamente todas as chaves com valor `undefined` de um objeto ou array
 * para prevenir o erro fatal do Firestore SDK:
 * "FirebaseError: Function setDoc() called with invalid data. Unsupported field value: undefined"
 */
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
  if (!trimmed || trimmed.startsWith('idb-photo:') || trimmed.length > maxLen) return null;
  return trimmed;
}

export function normalizeRemoteProfile(raw: Record<string, unknown>): UserProfile {
  const cleaned: Record<string, unknown> = { ...raw };
  delete cleaned.serverTimestamp;
  if (cleaned.bodyFatPercent === null) cleaned.bodyFatPercent = undefined;
  if (cleaned.nutritionPlan === null) cleaned.nutritionPlan = undefined;
  if (cleaned.age === null) cleaned.age = undefined;
  if (cleaned.email === null) cleaned.email = undefined;
  if (cleaned.equip === null) cleaned.equip = undefined;
  if (cleaned.customExercises === null) cleaned.customExercises = undefined;
  if (cleaned.exerciseGoals === null) cleaned.exerciseGoals = undefined;
  if (cleaned.achievedGoals === null) cleaned.achievedGoals = undefined;
  if (cleaned.weightUnit === null) cleaned.weightUnit = undefined;
  return cleaned as unknown as UserProfile;
}

function sanitizeCustomExercisesList(raw: unknown): Exercise[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: Exercise[] = [];
  const validStabilities = new Set(['Máxima', 'Alta', 'Média', 'Livre']);
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const ex = item as Partial<Exercise>;
    const id = trimStringOpt(ex.id, 64)?.trim();
    const name = trimStringOpt(ex.name, 120)?.trim();
    const muscleKey = trimStringOpt(ex.muscleKey, 32)?.trim() as Exercise['muscleKey'] | undefined;
    if (!id || !name || !muscleKey) continue;
    const equip = Array.isArray(ex.equip)
      ? (ex.equip.filter((e) => typeof e === 'string').slice(0, 3) as Exercise['equip'])
      : (['full_gym'] as Exercise['equip']);
    const stability =
      typeof ex.stability === 'string' && validStabilities.has(ex.stability)
        ? (ex.stability as Exercise['stability'])
        : 'Média';
    cleaned.push({
      id,
      name,
      category: trimStringOpt(ex.category, 60)?.trim() || 'Máquina',
      muscleKey,
      equip: equip.length > 0 ? equip : ['full_gym'],
      profile: trimStringOpt(ex.profile, 80)?.trim() || 'Personalizado',
      stability,
      target: trimStringOpt(ex.target, 120)?.trim() || 'Hipertrofia',
      bio: trimStringOpt(ex.bio, 300)?.trim() || 'Exercício customizado pelo atleta.',
      cue: trimStringOpt(ex.cue, 300)?.trim() || 'Controle na excêntrica e amplitude completa.',
      ...(trimStringOpt(ex.notes, 300)?.trim() ? { notes: trimStringOpt(ex.notes, 300)!.trim() } : {}),
      isCustom: true,
    });
  }
  return cleaned;
}

function sanitizeExerciseGoalsMap(raw: unknown): Record<string, ExerciseGoal> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 150);
  const cleaned: Record<string, ExerciseGoal> = {};
  for (const [key, val] of entries) {
    const safeKey = key.trim().slice(0, 120);
    if (!safeKey || !val || typeof val !== 'object') continue;
    const g = val as Partial<ExerciseGoal>;
    const exerciseName = trimStringOpt(g.exerciseName, 120)?.trim();
    if (!exerciseName) continue;
    const targetWeightKg = clampNumberOpt(g.targetWeightKg, 0, 2000);
    const targetReps = clampNumberOpt(g.targetReps, 1, 500);
    const target1RMKg = clampNumberOpt(g.target1RMKg, 0, 3000);
    if (!targetWeightKg && !targetReps && !target1RMKg) continue;
    cleaned[safeKey] = {
      exerciseName,
      ...(targetWeightKg !== undefined ? { targetWeightKg } : {}),
      ...(targetReps !== undefined ? { targetReps } : {}),
      ...(target1RMKg !== undefined ? { target1RMKg } : {}),
      ...(trimStringOpt(g.achievedAt, 64) ? { achievedAt: trimStringOpt(g.achievedAt, 64) } : {}),
      updatedAt: trimStringOpt(g.updatedAt, 64) || new Date().toISOString(),
    };
  }
  return cleaned;
}

function sanitizeAchievedGoalsList(raw: unknown): AchievedGoalMilestone[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: AchievedGoalMilestone[] = [];
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Partial<AchievedGoalMilestone>;
    const id = trimStringOpt(m.id, 64)?.trim();
    const exerciseName = trimStringOpt(m.exerciseName, 120)?.trim();
    const goalLabel = trimStringOpt(m.goalLabel, 120)?.trim();
    const achievedAt = trimStringOpt(m.achievedAt, 64)?.trim();
    if (!id || !exerciseName || !goalLabel || !achievedAt) continue;
    const targetWeightKg = clampNumberOpt(m.targetWeightKg, 0, 2000);
    const targetReps = clampNumberOpt(m.targetReps, 1, 500);
    const target1RMKg = clampNumberOpt(m.target1RMKg, 0, 3000);
    const achievedWeightKg = clampNumberOpt(m.achievedWeightKg, 0, 2000);
    const achievedReps = clampNumberOpt(m.achievedReps, 0, 500);
    cleaned.push({
      id,
      exerciseName,
      goalLabel,
      ...(targetWeightKg !== undefined ? { targetWeightKg } : {}),
      ...(targetReps !== undefined ? { targetReps } : {}),
      ...(target1RMKg !== undefined ? { target1RMKg } : {}),
      ...(achievedWeightKg !== undefined ? { achievedWeightKg } : {}),
      ...(achievedReps !== undefined ? { achievedReps } : {}),
      achievedAt,
    });
  }
  return cleaned;
}

export function normalizeRemoteMeasurement(raw: Record<string, unknown>): BodyMeasurement {
  const cleaned: Record<string, unknown> = { ...raw };
  const optionalFields = [
    'waistCm',
    'chestCm',
    'armsCm',
    'thighsCm',
    'calvesCm',
    'hipsCm',
    'bodyFatPercent',
    'photoFront',
    'photoBack',
    'photoSide',
    'notes',
  ];
  for (const field of optionalFields) {
    if (cleaned[field] === null) cleaned[field] = undefined;
  }
  return cleaned as unknown as BodyMeasurement;
}

export function buildAllowedUserProfilePayload(profile: UserProfile, currentUid: string): Record<string, unknown> {
  const L = FIRESTORE_LIMITS.profile;
  const safeName = (
    typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : 'Atleta'
  ).slice(0, L.nameMax);
  const rawRest = (profile as UserProfile & { restSeconds?: number }).restSeconds;
  const payload: Record<string, unknown> = {
    id: currentUid,
    userId: currentUid,
    name: safeName,
    username: trimStringOpt(profile.username, L.usernameMax),
    email: trimStringOpt(profile.email, L.emailMax),
    weightKg: clampNumberOpt(profile.weightKg, L.weightKg[0], L.weightKg[1]),
    heightM: clampNumberOpt(profile.heightM, L.heightM[0], L.heightM[1]),
    age: clampNumberOpt(profile.age, L.age[0], L.age[1]) ?? null,
    bodyFatPercent: clampNumberOpt(profile.bodyFatPercent, L.bodyFatPercent[0], L.bodyFatPercent[1]) ?? null,
    gender: trimStringOpt(profile.gender, L.genderMax),
    level: trimStringOpt(profile.level, L.levelMax),
    focus: trimStringOpt(profile.focus, L.focusMax),
    frequency: clampNumberOpt(profile.frequency, L.frequency[0], L.frequency[1]),
    preferredSplit: trimStringOpt(profile.preferredSplit, L.preferredSplitMax),
    equip: trimStringOpt(profile.equip, L.equipMax),
    exercisesPerMuscle: clampNumberOpt(profile.exercisesPerMuscle, L.exercisesPerMuscle[0], L.exercisesPerMuscle[1]),
    weeklyBudget: clampNumberOpt(profile.weeklyBudget, L.weeklyBudget[0], L.weeklyBudget[1]),
    restSeconds: clampNumberOpt(rawRest, L.restSeconds[0], L.restSeconds[1]),
    muscleBudgets:
      profile.muscleBudgets && typeof profile.muscleBudgets === 'object'
        ? Object.fromEntries(Object.entries(profile.muscleBudgets).slice(0, L.muscleBudgetsMaxEntries))
        : undefined,
    periodizationStrategy: trimStringOpt(profile.periodizationStrategy, L.periodizationStrategyMax),
    nutritionPlan:
      profile.nutritionPlan && typeof profile.nutritionPlan === 'object' ? profile.nutritionPlan : null,
    customExercises: sanitizeCustomExercisesList(profile.customExercises),
    exerciseGoals: sanitizeExerciseGoalsMap(profile.exerciseGoals),
    achievedGoals: sanitizeAchievedGoalsList(profile.achievedGoals),
    weightUnit: profile.weightUnit === 'lb' ? 'lb' : profile.weightUnit === 'kg' ? 'kg' : undefined,
    isVisitor: Boolean(profile.isVisitor),
    createdAt: trimStringOpt(profile.createdAt, L.timestampMax),
    updatedAt: trimStringOpt(profile.updatedAt, L.timestampMax) || new Date().toISOString(),
    serverTimestamp: serverTimestamp(),
  };
  return deepCleanForFirestore(payload);
}

export function buildAllowedRoutinePayload(
  routine: GeneratedWorkoutRoutine,
  currentUid: string
): Record<string, unknown> {
  const L = FIRESTORE_LIMITS.routine;
  const r = routine as GeneratedWorkoutRoutine & {
    order?: number;
    splitFocus?: string;
    strategy?: string;
    volumeDistribution?: string;
    isQuickWorkout?: boolean;
  };
  const safeId = sanitizeFirestoreDocId(r.id, 'routine', r.letter || 'A');
  const safeName = (typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Treino').slice(0, L.nameMax);
  const payload: Record<string, unknown> = {
    id: safeId,
    userId: currentUid,
    letter: trimStringOpt(r.letter, L.letterMax),
    name: safeName,
    subtitle: trimStringOpt(r.subtitle, L.subtitleMax),
    split: trimStringOpt(r.split, L.shortTagMax),
    strategy: trimStringOpt(r.strategy, L.shortTagMax),
    periodizationStrategy: trimStringOpt(r.periodizationStrategy, L.shortTagMax),
    volumeDistribution: trimStringOpt(r.volumeDistribution, L.shortTagMax),
    splitFocus: trimStringOpt(r.splitFocus, L.shortTagMax),
    muscleGroups: Array.isArray(r.muscleGroups) ? r.muscleGroups.slice(0, L.muscleGroupsMaxItems) : undefined,
    items: Array.isArray(r.items) ? r.items.slice(0, L.itemsMaxCount) : undefined,
    totalSets: clampNumberOpt(r.totalSets, L.totalSets[0], L.totalSets[1]),
    estimatedMinutes: clampNumberOpt(r.estimatedMinutes, L.estimatedMinutes[0], L.estimatedMinutes[1]),
    isCustom: typeof r.isCustom === 'boolean' ? r.isCustom : undefined,
    isQuickWorkout: typeof r.isQuickWorkout === 'boolean' ? r.isQuickWorkout : undefined,
    version: clampNumberOpt(r.version, L.version[0], L.version[1]),
    order: clampNumberOpt(r.order, L.order[0], L.order[1]),
    createdAt: trimStringOpt(r.createdAt, L.timestampMax),
    updatedAt: trimStringOpt(r.updatedAt, L.timestampMax) || new Date().toISOString(),
    deleted: false,
    deletedAt: null,
  };
  return deepCleanForFirestore(payload);
}

export function buildAllowedSessionPayload(
  session: WorkoutSessionSummary,
  currentUid: string
): Record<string, unknown> {
  const L = FIRESTORE_LIMITS.session;
  const s = session as WorkoutSessionSummary & {
    routineId?: string;
    createdAt?: string;
    durationMinutes?: number;
  };
  const safeId = sanitizeFirestoreDocId(s.id, 'session', s.date);
  const payload: Record<string, unknown> = {
    id: safeId,
    userId: currentUid,
    date: trimStringOpt(s.date, L.timestampMax) || new Date().toISOString(),
    splitName: trimStringOpt(s.splitName, L.splitNameMax),
    totalSets: clampNumberOpt(s.totalSets, L.totalSets[0], L.totalSets[1]),
    totalVolumeLoadKg: clampNumberOpt(s.totalVolumeLoadKg, L.totalVolumeLoadKg[0], L.totalVolumeLoadKg[1]),
    completedExercises: Array.isArray(s.completedExercises)
      ? s.completedExercises.slice(0, L.completedExercisesMaxCount)
      : undefined,
    notes: trimStringOpt(s.notes ?? '', L.notesMax),
    durationMinutes: clampNumberOpt(s.durationMinutes, L.durationMinutes[0], L.durationMinutes[1]),
    routineId: trimStringOpt(s.routineId, L.routineIdMax),
    createdAt: trimStringOpt(s.createdAt, L.timestampMax),
    updatedAt: trimStringOpt(s.updatedAt, L.timestampMax) || new Date().toISOString(),
    deleted: false,
    deletedAt: null,
  };
  return deepCleanForFirestore(payload);
}

export function buildAllowedMeasurementPayload(
  measurement: BodyMeasurement,
  currentUid: string
): Record<string, unknown> {
  const L = FIRESTORE_LIMITS.measurement;
  const m = measurement as BodyMeasurement & { createdAt?: string };
  const safeId = sanitizeFirestoreDocId(m.id, 'm', m.date);
  const localOnlyPhotos = getLocalOnlyPhotosPref(currentUid);
  const payload: Record<string, unknown> = {
    id: safeId,
    userId: currentUid,
    date: trimStringOpt(m.date, L.timestampMax) || new Date().toISOString(),
    weightKg: clampNumberOpt(m.weightKg, L.weightKg[0], L.weightKg[1]),
    waistCm: clampNumberOpt(m.waistCm, L.waistCm[0], L.waistCm[1]) ?? null,
    chestCm: clampNumberOpt(m.chestCm, L.chestCm[0], L.chestCm[1]) ?? null,
    armsCm: clampNumberOpt(m.armsCm, L.armsCm[0], L.armsCm[1]) ?? null,
    thighsCm: clampNumberOpt(m.thighsCm, L.thighsCm[0], L.thighsCm[1]) ?? null,
    calvesCm: clampNumberOpt(m.calvesCm, L.calvesCm[0], L.calvesCm[1]) ?? null,
    hipsCm: clampNumberOpt(m.hipsCm, L.hipsCm[0], L.hipsCm[1]) ?? null,
    bodyFatPercent: clampNumberOpt(m.bodyFatPercent, L.bodyFatPercent[0], L.bodyFatPercent[1]) ?? null,
    photoFront: localOnlyPhotos ? null : safeBase64PhotoOpt(m.photoFront, L.photoBase64Max),
    photoBack: localOnlyPhotos ? null : safeBase64PhotoOpt(m.photoBack, L.photoBase64Max),
    photoSide: localOnlyPhotos ? null : safeBase64PhotoOpt(m.photoSide, L.photoBase64Max),
    notes: trimStringOpt(m.notes, L.notesMax) ?? null,
    createdAt: trimStringOpt(m.createdAt, L.timestampMax),
    updatedAt: trimStringOpt(m.updatedAt, L.timestampMax) || new Date().toISOString(),
    deleted: false,
    deletedAt: null,
  };
  return deepCleanForFirestore(payload);
}
