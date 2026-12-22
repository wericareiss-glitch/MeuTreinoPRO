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
  const safeName = (
    typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : 'Atleta'
  ).slice(0, 120);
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
    customExercises: sanitizeCustomExercisesList(profile.customExercises),
    exerciseGoals: sanitizeExerciseGoalsMap(profile.exerciseGoals),
    achievedGoals: sanitizeAchievedGoalsList(profile.achievedGoals),
    weightUnit: profile.weightUnit === 'lb' ? 'lb' : profile.weightUnit === 'kg' ? 'kg' : undefined,
    isVisitor: Boolean(profile.isVisitor),
    createdAt: trimStringOpt(profile.createdAt, 64),
    updatedAt: trimStringOpt(profile.updatedAt, 64) || new Date().toISOString(),
    serverTimestamp: serverTimestamp(),
  };
  return deepCleanForFirestore(payload);
}

export function buildAllowedRoutinePayload(
  routine: GeneratedWorkoutRoutine,
  currentUid: string
): Record<string, unknown> {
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

export function buildAllowedSessionPayload(
  session: WorkoutSessionSummary,
  currentUid: string
): Record<string, unknown> {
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

export function buildAllowedMeasurementPayload(
  measurement: BodyMeasurement,
  currentUid: string
): Record<string, unknown> {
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
    photoFront: localOnlyPhotos ? null : safeBase64PhotoOpt(m.photoFront, 250000),
    photoBack: localOnlyPhotos ? null : safeBase64PhotoOpt(m.photoBack, 250000),
    photoSide: localOnlyPhotos ? null : safeBase64PhotoOpt(m.photoSide, 250000),
    notes: trimStringOpt(m.notes, 2000) ?? null,
    createdAt: trimStringOpt(m.createdAt, 64),
    updatedAt: trimStringOpt(m.updatedAt, 64) || new Date().toISOString(),
    deleted: false,
    deletedAt: null,
  };
  return deepCleanForFirestore(payload);
}
