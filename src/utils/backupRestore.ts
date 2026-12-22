/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AchievedGoalMilestone,
  BodyMeasurement,
  EquipmentRequirement,
  Exercise,
  ExerciseGoal,
  FocusOption,
  GenderOption,
  GeneratedWorkoutRoutine,
  LevelOption,
  MuscleGroup,
  PeriodizationStrategy,
  SplitOption,
  UserProfile,
  WeightUnit,
  WorkoutItem,
  WorkoutLogs,
  WorkoutSessionSummary,
} from '../types/workout';
import { ALL_MUSCLE_GROUPS, authStorage, createDefaultBudgets } from './auth';
import { safeStorage } from './storage';
import { isValidWeightUnit, setWeightUnit } from './weightUnit';
import {
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
  sanitizeFirestoreDocId,
} from './sessionRebuilder';
import { readTombstones, recordDirtySyncItems } from './syncQueue';
import { saveMeasurementsPhotosBatchToIdb } from './photoVaultIdb';

type UnknownRecord = Record<string, unknown>;

const VALID_GENDERS: readonly GenderOption[] = ['male', 'female'];
const VALID_LEVELS: readonly LevelOption[] = ['beginner', 'intermediate', 'advanced'];
const VALID_FOCUSES: readonly FocusOption[] = ['glutes', 'strength', 'v_taper', 'balanced'];
const VALID_SPLITS: readonly SplitOption[] = [
  'fullbody',
  'upper_lower',
  'ppl',
  'abcde',
  'upper',
  'lower',
  'push',
  'pull',
  'legs',
];
const VALID_EQUIPS: readonly EquipmentRequirement[] = [
  'full_gym',
  'cables_free',
  'dumbbells_only',
];
const VALID_PERIODIZATIONS: readonly PeriodizationStrategy[] = [
  'hypertrophy',
  'strength',
  'metabolic',
];

function isPlainObject(v: unknown): v is UnknownRecord {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function isOneOf<T extends string>(val: unknown, list: readonly T[]): val is T {
  return typeof val === 'string' && (list as readonly string[]).includes(val);
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function isValidRoutineRecord(r: unknown): r is GeneratedWorkoutRoutine {
  return (
    isPlainObject(r) &&
    typeof r.id === 'string' &&
    r.id.trim().length > 0 &&
    Array.isArray(r.items)
  );
}

function isValidSessionRecord(s: unknown): s is WorkoutSessionSummary {
  return isPlainObject(s) && typeof s.id === 'string' && s.id.trim().length > 0;
}

function isValidMeasurementRecord(m: unknown): m is BodyMeasurement {
  return isPlainObject(m) && typeof m.id === 'string' && m.id.trim().length > 0;
}

function isValidWorkoutItemRecord(it: unknown): it is WorkoutItem {
  return isPlainObject(it) && isPlainObject(it.exercise);
}

function isValidCustomExerciseRecord(ex: unknown): ex is Exercise {
  return (
    isPlainObject(ex) &&
    typeof ex.id === 'string' &&
    ex.id.trim().length > 0 &&
    typeof ex.name === 'string' &&
    ex.name.trim().length > 0
  );
}

function parseDateMs(raw: unknown): number {
  if (typeof raw !== 'string' && typeof raw !== 'number') return 0;
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

export function sanitizeWorkoutLogsMap(raw: unknown): WorkoutLogs | null {
  if (!isPlainObject(raw)) return null;
  const clean: WorkoutLogs = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (!isPlainObject(v)) continue;
    const w = v.weight !== undefined && v.weight !== null ? String(v.weight).slice(0, 20) : '';
    const r = v.reps !== undefined && v.reps !== null ? String(v.reps).slice(0, 20) : '';
    const ts = typeof v.timestamp === 'number' && Number.isFinite(v.timestamp) ? v.timestamp : undefined;
    const rawSetType = v.setType;
    const validSetType =
      rawSetType === 'working' ||
      rawSetType === 'warmup' ||
      rawSetType === 'drop' ||
      rawSetType === 'failure'
        ? rawSetType
        : undefined;
    clean[k] = {
      weight: w,
      reps: r,
      done: Boolean(v.done),
      ...(validSetType ? { setType: validSetType } : {}),
      ...(ts !== undefined ? { timestamp: ts } : {}),
    };
  }
  return clean;
}

export function sanitizeWeeklyVolumeMap(raw: unknown): Record<MuscleGroup, number> | null {
  if (!isPlainObject(raw)) return null;
  const validSet = new Set<string>(ALL_MUSCLE_GROUPS);
  const clean: Record<string, number> = {};
  let hasAnyValid = false;
  for (const [k, v] of Object.entries(raw)) {
    if (!validSet.has(k)) continue;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) {
      clean[k] = Math.min(200, Math.round(n));
      hasAnyValid = true;
    }
  }
  return hasAnyValid || Object.keys(raw).length === 0 ? (clean as Record<MuscleGroup, number>) : null;
}

function extractStoredIds(key: string): string[] {
  const list = safeStorage.get<unknown[]>(key, []);
  if (!Array.isArray(list)) return [];
  const ids: string[] = [];
  for (const item of list) {
    if (isPlainObject(item) && typeof item.id === 'string' && item.id) {
      ids.push(item.id);
    }
  }
  return ids;
}

/**
 * Valida, sanitiza e aplica um objeto de backup JSON no perfil ativo,
 * reconciliando tombstones, histórico e volume semanal com segurança.
 */
export async function applyRestoredBackup(
  parsed: unknown,
  currentUser: UserProfile
): Promise<void> {
  if (!isPlainObject(parsed)) {
    throw new Error('Invalid backup structure');
  }

  const uid = currentUser.id;
  const hasValidAppTag = parsed.app === 'MeuTreinoPro';
  const hasRecognizedPayload =
    isPlainObject(parsed.user) ||
    isPlainObject(parsed.settings) ||
    Array.isArray(parsed.routines) ||
    Array.isArray(parsed.sessions) ||
    Array.isArray(parsed.measurements) ||
    Array.isArray(parsed.workoutItems) ||
    Array.isArray(parsed.customExercises) ||
    isPlainObject(parsed.exerciseGoals) ||
    Array.isArray(parsed.achievedGoals) ||
    isValidWeightUnit(parsed.weightUnit);

  if (!hasValidAppTag && !hasRecognizedPayload) {
    throw new Error('Unrecognized backup format');
  }
  if (hasValidAppTag && !hasRecognizedPayload) {
    throw new Error('Empty backup payload');
  }

  const nowIso = new Date().toISOString();

  // Captura IDs locais anteriores para reconciliar tombstones corretamente (evita ressurreição na nuvem)
  const prevRoutineIds = extractStoredIds(`alex_u_${uid}_routines`).map((id) =>
    sanitizeFirestoreDocId(id, 'routine')
  );
  const prevSessionIds = extractStoredIds(`alex_u_${uid}_sessions`).map((id) =>
    sanitizeFirestoreDocId(id, 'session')
  );
  const prevMeasurementIds = extractStoredIds(`alex_u_${uid}_measurements`).map((id) =>
    sanitizeFirestoreDocId(id, 'm')
  );
  const nextTombstones = readTombstones(uid);

  const settingsObj = isPlainObject(parsed.settings) ? parsed.settings : null;

  if (isPlainObject(parsed.user)) {
    const rawHeight = Number(parsed.user.heightM);
    const normalizedHeightInput =
      Number.isFinite(rawHeight) && rawHeight > 0 && rawHeight <= 3
        ? Math.round(rawHeight * 100)
        : parsed.user.heightM;

    const safeGender: GenderOption = isOneOf(parsed.user.gender, VALID_GENDERS)
      ? parsed.user.gender
      : (currentUser.gender ?? 'male');
    const safeLevel: LevelOption = isOneOf(parsed.user.level, VALID_LEVELS)
      ? parsed.user.level
      : (currentUser.level ?? 'intermediate');
    const safeFocus: FocusOption = isOneOf(parsed.user.focus, VALID_FOCUSES)
      ? parsed.user.focus
      : (currentUser.focus ?? 'balanced');
    const safeSplit: SplitOption = isOneOf(parsed.user.preferredSplit, VALID_SPLITS)
      ? parsed.user.preferredSplit
      : (currentUser.preferredSplit ?? 'upper_lower');

    const safeWeeklyBudget = Math.round(
      clampNum(parsed.user.weeklyBudget, 20, 300, currentUser.weeklyBudget || 90)
    );
    const safeMuscleBudgets = (() => {
      const base = createDefaultBudgets(safeWeeklyBudget, safeFocus);
      if (isPlainObject(parsed.user.muscleBudgets)) {
        ALL_MUSCLE_GROUPS.forEach((m) => {
          const val = (parsed.user as UnknownRecord).muscleBudgets as UnknownRecord;
          if (val[m] !== undefined) {
            base[m] = Math.round(clampNum(val[m], 0, 60, base[m]));
          }
        });
      }
      return base;
    })();

    const rawEquip = parsed.user.equip ?? settingsObj?.equip;
    const safeEquip = isOneOf(rawEquip, VALID_EQUIPS) ? rawEquip : currentUser.equip;

    const rawRest = parsed.user.restSeconds ?? settingsObj?.restSeconds;
    const safeRestSeconds =
      rawRest !== undefined && rawRest !== null && String(rawRest).trim() !== ''
        ? Math.round(clampNum(rawRest, 15, 600, currentUser.restSeconds || 60))
        : currentUser.restSeconds;

    const rawPeriodization = parsed.user.periodizationStrategy ?? settingsObj?.periodizationStrategy;
    const safePeriodization = isOneOf(rawPeriodization, VALID_PERIODIZATIONS)
      ? rawPeriodization
      : currentUser.periodizationStrategy;

    const rawWeightUnit = parsed.weightUnit ?? parsed.user.weightUnit ?? settingsObj?.weightUnit;
    const safeWeightUnit: WeightUnit | undefined = isValidWeightUnit(rawWeightUnit)
      ? rawWeightUnit
      : currentUser.weightUnit;

    const rawCustomSource = Array.isArray(parsed.customExercises)
      ? parsed.customExercises
      : Array.isArray(parsed.user.customExercises)
      ? parsed.user.customExercises
      : null;
    const safeCustomExercises = rawCustomSource
      ? rawCustomSource.filter(isValidCustomExerciseRecord)
      : currentUser.customExercises;

    const rawGoalsSource = isPlainObject(parsed.exerciseGoals)
      ? parsed.exerciseGoals
      : isPlainObject(parsed.user.exerciseGoals)
      ? parsed.user.exerciseGoals
      : null;
    const safeExerciseGoals: Record<string, ExerciseGoal> | undefined = rawGoalsSource
      ? (() => {
          const cleanGoals: Record<string, ExerciseGoal> = {};
          for (const [gk, gv] of Object.entries(rawGoalsSource)) {
            if (gk === '__proto__' || gk === 'constructor' || gk === 'prototype') continue;
            if (!isPlainObject(gv) || typeof gv.exerciseName !== 'string' || !gv.exerciseName.trim()) continue;
            cleanGoals[gk] = {
              exerciseName: gv.exerciseName.trim().slice(0, 120),
              ...(typeof gv.targetWeightKg === 'number' && Number.isFinite(gv.targetWeightKg) && gv.targetWeightKg > 0
                ? { targetWeightKg: Math.round(Math.min(2000, gv.targetWeightKg) * 10) / 10 }
                : {}),
              ...(typeof gv.targetReps === 'number' && Number.isFinite(gv.targetReps) && gv.targetReps > 0
                ? { targetReps: Math.round(Math.min(500, gv.targetReps)) }
                : {}),
              ...(typeof gv.target1RMKg === 'number' && Number.isFinite(gv.target1RMKg) && gv.target1RMKg > 0
                ? { target1RMKg: Math.round(Math.min(3000, gv.target1RMKg) * 10) / 10 }
                : {}),
              ...(typeof gv.achievedAt === 'string' && gv.achievedAt ? { achievedAt: gv.achievedAt } : {}),
              updatedAt: typeof gv.updatedAt === 'string' && gv.updatedAt ? gv.updatedAt : nowIso,
            };
          }
          return cleanGoals;
        })()
      : currentUser.exerciseGoals;

    const rawAchievedSource = Array.isArray(parsed.achievedGoals)
      ? parsed.achievedGoals
      : Array.isArray(parsed.user.achievedGoals)
      ? parsed.user.achievedGoals
      : null;
    const safeAchievedGoals: AchievedGoalMilestone[] | undefined = rawAchievedSource
      ? (rawAchievedSource.filter(
          (m): m is AchievedGoalMilestone =>
            isPlainObject(m) &&
            typeof m.id === 'string' &&
            typeof m.exerciseName === 'string' &&
            typeof m.achievedAt === 'string'
        ) as AchievedGoalMilestone[])
      : currentUser.achievedGoals;

    const restoredUser: UserProfile = {
      ...currentUser,
      name:
        typeof parsed.user.name === 'string' && parsed.user.name.trim()
          ? parsed.user.name.trim().slice(0, 80)
          : currentUser.name,
      weightKg: clampNum(parsed.user.weightKg, 20, 300, currentUser.weightKg || 75),
      heightM: clampNum(normalizedHeightInput, 100, 250, currentUser.heightM || 175),
      age:
        parsed.user.age !== undefined && parsed.user.age !== null && String(parsed.user.age).trim() !== ''
          ? Math.round(clampNum(parsed.user.age, 12, 100, currentUser.age || 28))
          : currentUser.age,
      bodyFatPercent:
        parsed.user.bodyFatPercent !== undefined &&
        parsed.user.bodyFatPercent !== null &&
        String(parsed.user.bodyFatPercent).trim() !== ''
          ? clampNum(parsed.user.bodyFatPercent, 2, 70, 15)
          : currentUser.bodyFatPercent,
      gender: safeGender,
      level: safeLevel,
      focus: safeFocus,
      preferredSplit: safeSplit,
      equip: safeEquip,
      restSeconds: safeRestSeconds,
      periodizationStrategy: safePeriodization,
      weightUnit: safeWeightUnit,
      customExercises: safeCustomExercises,
      exerciseGoals: safeExerciseGoals,
      achievedGoals: safeAchievedGoals,
      nutritionPlan: isPlainObject(parsed.user.nutritionPlan)
        ? (parsed.user.nutritionPlan as unknown as UserProfile['nutritionPlan'])
        : currentUser.nutritionPlan,
      frequency: Math.round(clampNum(parsed.user.frequency, 1, 7, currentUser.frequency || 4)),
      weeklyBudget: safeWeeklyBudget,
      muscleBudgets: safeMuscleBudgets,
      exercisesPerMuscle: (parsed.user.exercisesPerMuscle === 2 ? 2 : 1) as 1 | 2,
      // Preserva identidade e estado de autenticação da conta ativa
      id: uid,
      username: currentUser.username,
      email: currentUser.email,
      isVisitor: currentUser.isVisitor,
      password: '',
      updatedAt: nowIso,
    };
    authStorage.updateUserPreservingPassword(restoredUser);
    if (safeWeightUnit) {
      setWeightUnit(safeWeightUnit);
    }
    if (rawGoalsSource && safeExerciseGoals) {
      safeStorage.set(`alex_u_${uid}_exercise_goals`, safeExerciseGoals);
    }
    if (rawAchievedSource && safeAchievedGoals) {
      safeStorage.set(`alex_u_${uid}_achieved_goals`, safeAchievedGoals);
    }
  } else {
    const fallbackWeightUnit = parsed.weightUnit ?? settingsObj?.weightUnit;
    if (isValidWeightUnit(fallbackWeightUnit)) {
      setWeightUnit(fallbackWeightUnit);
    }
    if (isPlainObject(parsed.exerciseGoals)) {
      const cleanGoals: Record<string, ExerciseGoal> = {};
      for (const [gk, gv] of Object.entries(parsed.exerciseGoals)) {
        if (gk === '__proto__' || gk === 'constructor' || gk === 'prototype') continue;
        if (!isPlainObject(gv) || typeof gv.exerciseName !== 'string' || !gv.exerciseName.trim()) continue;
        cleanGoals[gk] = {
          exerciseName: gv.exerciseName.trim().slice(0, 120),
          ...(typeof gv.targetWeightKg === 'number' && Number.isFinite(gv.targetWeightKg) && gv.targetWeightKg > 0
            ? { targetWeightKg: Math.round(Math.min(2000, gv.targetWeightKg) * 10) / 10 }
            : {}),
          ...(typeof gv.targetReps === 'number' && Number.isFinite(gv.targetReps) && gv.targetReps > 0
            ? { targetReps: Math.round(Math.min(500, gv.targetReps)) }
            : {}),
          ...(typeof gv.target1RMKg === 'number' && Number.isFinite(gv.target1RMKg) && gv.target1RMKg > 0
            ? { target1RMKg: Math.round(Math.min(3000, gv.target1RMKg) * 10) / 10 }
            : {}),
          ...(typeof gv.achievedAt === 'string' && gv.achievedAt ? { achievedAt: gv.achievedAt } : {}),
          updatedAt: typeof gv.updatedAt === 'string' && gv.updatedAt ? gv.updatedAt : nowIso,
        };
      }
      safeStorage.set(`alex_u_${uid}_exercise_goals`, cleanGoals);
    }
    if (Array.isArray(parsed.achievedGoals)) {
      const cleanAchieved = parsed.achievedGoals.filter(
        (m): m is AchievedGoalMilestone =>
          isPlainObject(m) &&
          typeof m.id === 'string' &&
          typeof m.exerciseName === 'string' &&
          typeof m.achievedAt === 'string'
      );
      safeStorage.set(`alex_u_${uid}_achieved_goals`, cleanAchieved);
    }
  }

  if (settingsObj) {
    if (isOneOf(settingsObj.split, VALID_SPLITS)) {
      safeStorage.set(`alex_u_${uid}_split`, settingsObj.split);
    }
    if (typeof settingsObj.strategy === 'string' && settingsObj.strategy.trim()) {
      safeStorage.set(`alex_u_${uid}_strategy`, settingsObj.strategy);
    }
    if (isOneOf(settingsObj.level, VALID_LEVELS)) {
      safeStorage.set(`alex_u_${uid}_level`, settingsObj.level);
    }
    if (isOneOf(settingsObj.equip, VALID_EQUIPS)) {
      safeStorage.set(`alex_u_${uid}_equip`, settingsObj.equip);
    }
    if (typeof settingsObj.restSeconds === 'number' && settingsObj.restSeconds > 0) {
      safeStorage.set(`alex_u_${uid}_rest_seconds`, Math.round(clampNum(settingsObj.restSeconds, 15, 600, 60)));
    }
    if (typeof settingsObj.weeklyBudget === 'number' && settingsObj.weeklyBudget > 0) {
      safeStorage.set(`alex_u_${uid}_weekly_budget`, Math.round(clampNum(settingsObj.weeklyBudget, 20, 300, 90)));
    }
    if (typeof settingsObj.exercisesPerMuscle === 'number' && settingsObj.exercisesPerMuscle > 0) {
      safeStorage.set(`alex_u_${uid}_ex_per_muscle`, settingsObj.exercisesPerMuscle === 2 ? 2 : 1);
    }
    if (typeof settingsObj.periodizationStrategy === 'string' && settingsObj.periodizationStrategy.trim()) {
      safeStorage.set(`alex_u_${uid}_periodization_strategy`, settingsObj.periodizationStrategy);
    }
  }

  if (Array.isArray(parsed.customExercises)) {
    const validCustom = parsed.customExercises.filter(isValidCustomExerciseRecord);
    safeStorage.set(`alex_u_${uid}_custom_exercises`, validCustom);
  }

  const cleanCurrentLogs = sanitizeWorkoutLogsMap(parsed.currentLogs);
  if (cleanCurrentLogs) {
    safeStorage.set(`alex_u_${uid}_current_logs`, cleanCurrentLogs);
  }

  let restoredRoutines: GeneratedWorkoutRoutine[] = [];
  if (Array.isArray(parsed.routines)) {
    restoredRoutines = parsed.routines
      .filter(isValidRoutineRecord)
      .map((r) => ({ ...r, updatedAt: nowIso }));
    safeStorage.set(`alex_u_${uid}_routines`, restoredRoutines);
    if (restoredRoutines.length > 0) {
      safeStorage.set(`alex_u_${uid}_has_init_routines`, true);
    }
    const restoredRoutineIds = new Set(
      restoredRoutines.map((r) => sanitizeFirestoreDocId(r.id, 'routine', r.letter || 'A'))
    );
    restoredRoutineIds.forEach((id) => {
      delete nextTombstones.routines[id];
    });
    prevRoutineIds.forEach((id) => {
      if (!restoredRoutineIds.has(id)) nextTombstones.routines[id] = nowIso;
    });
    recordDirtySyncItems(uid, 'routines', Array.from(restoredRoutineIds));
  }

  let stampedSessions: WorkoutSessionSummary[] = [];
  if (Array.isArray(parsed.sessions)) {
    stampedSessions = parsed.sessions
      .filter(isValidSessionRecord)
      .map((s) => ({ ...s, updatedAt: nowIso }))
      .sort((a, b) => parseDateMs(b.date) - parseDateMs(a.date));
    safeStorage.set(`alex_u_${uid}_sessions`, stampedSessions);
    const restoredSessionIds = new Set(
      stampedSessions.map((s) => sanitizeFirestoreDocId(s.id, 'session', s.date))
    );
    restoredSessionIds.forEach((id) => {
      delete nextTombstones.sessions[id];
    });
    prevSessionIds.forEach((id) => {
      if (!restoredSessionIds.has(id)) nextTombstones.sessions[id] = nowIso;
    });
    recordDirtySyncItems(uid, 'sessions', Array.from(restoredSessionIds));
  }

  const cleanHistoryLogs = sanitizeWorkoutLogsMap(parsed.historyLogs);
  if (cleanHistoryLogs && (Object.keys(cleanHistoryLogs).length > 0 || stampedSessions.length === 0)) {
    safeStorage.set(`alex_u_${uid}_history_logs`, cleanHistoryLogs);
  } else if (stampedSessions.length > 0) {
    const rebuiltHistory = rebuildHistoryLogsFromSessions(stampedSessions, restoredRoutines, uid);
    safeStorage.set(`alex_u_${uid}_history_logs`, rebuiltHistory);
  }

  const cleanWeeklyVolume = sanitizeWeeklyVolumeMap(parsed.weeklyVolume);
  if (cleanWeeklyVolume && (Object.keys(cleanWeeklyVolume).length > 0 || stampedSessions.length === 0)) {
    safeStorage.set(`alex_u_${uid}_weekly_volume`, cleanWeeklyVolume);
  } else if (stampedSessions.length > 0) {
    const rebuiltWeekly = recalculateWeeklyVolumeFromSessions(stampedSessions);
    safeStorage.set(`alex_u_${uid}_weekly_volume`, rebuiltWeekly);
  }

  if (Array.isArray(parsed.measurements)) {
    const stampedMeasurements: BodyMeasurement[] = parsed.measurements
      .filter(isValidMeasurementRecord)
      .map((m) => ({ ...m, updatedAt: nowIso }))
      .sort((a, b) => parseDateMs(b.date) - parseDateMs(a.date));
    const strippedMeasurements = await saveMeasurementsPhotosBatchToIdb(uid, stampedMeasurements);
    safeStorage.set(`alex_u_${uid}_measurements`, strippedMeasurements);
    const restoredMeasurementIds = new Set(
      stampedMeasurements.map((m) => sanitizeFirestoreDocId(m.id, 'm', m.date))
    );
    restoredMeasurementIds.forEach((id) => {
      delete nextTombstones.measurements[id];
    });
    prevMeasurementIds.forEach((id) => {
      if (!restoredMeasurementIds.has(id)) nextTombstones.measurements[id] = nowIso;
    });
    recordDirtySyncItems(uid, 'measurements', Array.from(restoredMeasurementIds));
  }

  safeStorage.set(`alex_u_${uid}_deleted_tombstones`, nextTombstones);
  safeStorage.remove(`firebase_last_incremental_sync_${uid}`);

  const validWorkoutItems: WorkoutItem[] | null = Array.isArray(parsed.workoutItems)
    ? parsed.workoutItems.filter(isValidWorkoutItemRecord)
    : null;
  if (validWorkoutItems) {
    safeStorage.set(`alex_u_${uid}_workout`, validWorkoutItems);
  }
  if (typeof parsed.workoutNotes === 'string') {
    safeStorage.set(`alex_u_${uid}_workout_notes`, parsed.workoutNotes);
  }

  const importedActiveId =
    typeof parsed.activeRoutineId === 'string' && parsed.activeRoutineId.trim()
      ? parsed.activeRoutineId
      : null;
  if (importedActiveId) {
    safeStorage.set(`alex_u_${uid}_active_routine_id`, importedActiveId);
    const startedAt =
      typeof parsed.activeRoutineStartedAt === 'number' && Number.isFinite(parsed.activeRoutineStartedAt)
        ? parsed.activeRoutineStartedAt
        : Date.now();
    safeStorage.set(`alex_u_${uid}_active_routine_started_at`, startedAt);
  } else if (validWorkoutItems && validWorkoutItems.length > 0 && restoredRoutines.length > 0) {
    const itemExIds = new Set(validWorkoutItems.map((it) => it.exercise?.id).filter(Boolean));
    const matchedRoutine =
      restoredRoutines.find(
        (r) => Array.isArray(r.items) && r.items.some((it) => itemExIds.has(it.exercise?.id))
      ) || restoredRoutines[0];
    if (matchedRoutine?.id) {
      safeStorage.set(`alex_u_${uid}_active_routine_id`, matchedRoutine.id);
      safeStorage.set(`alex_u_${uid}_active_routine_started_at`, Date.now());
    }
  } else {
    safeStorage.remove(`alex_u_${uid}_active_routine_id`);
    safeStorage.remove(`alex_u_${uid}_active_routine_started_at`);
    if (!validWorkoutItems || validWorkoutItems.length === 0) {
      safeStorage.set(`alex_u_${uid}_workout`, []);
      if (!cleanCurrentLogs) safeStorage.set(`alex_u_${uid}_current_logs`, {});
    }
  }

  await safeStorage.flush();
}
