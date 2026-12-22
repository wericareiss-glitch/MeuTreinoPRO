/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  UserProfile,
  GenderOption,
  LevelOption,
  FocusOption,
  SplitOption,
  EquipmentRequirement,
  PeriodizationStrategy,
  WorkoutSessionSummary,
  GeneratedWorkoutRoutine,
  WorkoutLogs,
  Exercise,
  ExerciseGoal,
  AchievedGoalMilestone,
  WeightUnit,
} from '../../types/workout';
import { safeStorage } from '../storage';
import { isValidWeightUnit, setWeightUnit } from '../weightUnit';
import { mergeExerciseGoals, mergeAchievedGoals } from '../exerciseGoals';
import { clearUserPhotosFromIdb, migrateUserPhotosInIdb } from '../photoVaultIdb';
import {
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
  sanitizeFirestoreDocId,
} from '../sessionRebuilder';
import { readTombstones, recordDirtySyncItems } from '../syncQueue';
import {
  constantTimeEqual,
  hashPassword,
  verifyPasswordHash,
  sanitizeSafeId,
  sanitizeUntrustedObject,
  sanitizeUserProfile,
} from './authCrypto';
import { ALL_MUSCLE_GROUPS, createDefaultBudgets } from './volumePresets';

export interface AuthStorageBridge {
  _getRawUsers: () => UserProfile[];
  saveUsers: (users: UserProfile[]) => void;
  getActiveUserId: () => string | null;
  setActiveUserId: (id: string | null) => void;
}

export function deleteUserStorageData(userId: string): void {
  const userRoutines = safeStorage.get<Array<{ id?: string }>>(`alex_u_${userId}_routines`, []);
  if (Array.isArray(userRoutines)) {
    userRoutines.forEach((r) => {
      if (r && r.id) {
        safeStorage.remove(`meutreino_periodization_${userId}_${r.id}`);
        safeStorage.remove(`meutreino_periodization_${r.id}`);
      }
    });
  }

  const keysToRemove = [
    `alex_u_${userId}_split`,
    `alex_u_${userId}_strategy`,
    `alex_u_${userId}_ex_per_muscle`,
    `alex_u_${userId}_weekly_budget`,
    `alex_u_${userId}_level`,
    `alex_u_${userId}_equip`,
    `alex_u_${userId}_routines`,
    `alex_u_${userId}_active_routine_id`,
    `alex_u_${userId}_active_routine_started_at`,
    `alex_u_${userId}_active_tab`,
    `alex_u_${userId}_workout`,
    `alex_u_${userId}_workout_items`,
    `alex_u_${userId}_current_logs`,
    `alex_u_${userId}_history_logs`,
    `alex_u_${userId}_sessions`,
    `alex_u_${userId}_weekly_volume`,
    `alex_u_${userId}_workout_notes`,
    `alex_u_${userId}_measurements`,
    `alex_u_${userId}_has_init_routines`,
    `alex_u_${userId}_periodization_strategy`,
    `alex_u_${userId}_rest_seconds`,
    `alex_u_${userId}_deleted_tombstones`,
    `alex_u_${userId}_dirty_sync_queue`,
    `alex_u_${userId}_custom_exercises`,
    `alex_u_${userId}_exercise_goals`,
    `alex_u_${userId}_achieved_goals`,
    `meutreino_onboarding_done_${userId}`,
    `alex_reminder_cfg_${userId}`,
    `alex_quick_reminder_${userId}`,
    `mtp_reminder_${userId}`,
    `mtp_feedback_history_${userId}`,
    `mtp_cardio_active_${userId}`,
    `mtp_cardio_logs_${userId}`,
    `mtp_water_tracker_${userId}`,
    `mtp_deload_${userId}`,
    `meutreino_local_only_photos_${userId}`,
    `firebase_last_sync_${userId}`,
    `firebase_last_incremental_sync_${userId}`,
    `firebase_last_integrity_check_${userId}`,
    `firebase_last_integrity_report_${userId}`,
  ];
  keysToRemove.forEach((k) => safeStorage.remove(k));

  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(`alex_u_${userId}_active_tab`);
    }
    safeStorage.removeByPrefix(`meutreino_1rm_goal_${userId}_`);
    safeStorage.removeByPrefix(`meutreino_periodization_${userId}_`);
  } catch {
    // Ignore storage access errors
  }

  const bioCreds = safeStorage.get<Array<{ userId?: string } & Record<string, unknown>>>('mtp_webauthn_credentials_v1', []);
  if (Array.isArray(bioCreds) && bioCreds.length > 0) {
    safeStorage.set(
      'mtp_webauthn_credentials_v1',
      bioCreds.filter((c) => c && c.userId !== userId)
    );
  }
  const bioLockMap = safeStorage.get<Record<string, boolean>>('mtp_webauthn_app_lock_v1', {});
  if (bioLockMap && typeof bioLockMap === 'object' && userId in bioLockMap) {
    delete bioLockMap[userId];
    safeStorage.set('mtp_webauthn_app_lock_v1', bioLockMap);
  }
  const localPinMap = safeStorage.get<Record<string, unknown>>('mtp_local_pin_v1', {});
  if (localPinMap && typeof localPinMap === 'object' && userId in localPinMap) {
    delete localPinMap[userId];
    safeStorage.set('mtp_local_pin_v1', localPinMap);
  }
  const lockTimeoutMap = safeStorage.get<Record<string, number>>('mtp_app_lock_timeout_v1', {});
  if (lockTimeoutMap && typeof lockTimeoutMap === 'object' && userId in lockTimeoutMap) {
    delete lockTimeoutMap[userId];
    safeStorage.set('mtp_app_lock_timeout_v1', lockTimeoutMap);
  }
  const pinAttemptsMap = safeStorage.get<Record<string, unknown>>('mtp_pin_attempts_v1', {});
  if (pinAttemptsMap && typeof pinAttemptsMap === 'object' && userId in pinAttemptsMap) {
    delete pinAttemptsMap[userId];
    safeStorage.set('mtp_pin_attempts_v1', pinAttemptsMap);
  }

  void clearUserPhotosFromIdb(userId).catch(() => {});
}

export function migrateUserDataImpl(
  oldUserId: string,
  newUserId: string,
  preserveExistingTarget = false
): void {
  if (!oldUserId || !newUserId || oldUserId === newUserId) return;
  interface IdentifiableDatedRecord {
    id?: string;
    date?: string;
  }
  const suffixes = [
    '_split',
    '_strategy',
    '_ex_per_muscle',
    '_weekly_budget',
    '_level',
    '_equip',
    '_routines',
    '_active_routine_id',
    '_active_routine_started_at',
    '_active_tab',
    '_workout',
    '_workout_items',
    '_current_logs',
    '_history_logs',
    '_sessions',
    '_weekly_volume',
    '_workout_notes',
    '_measurements',
    '_has_init_routines',
    '_periodization_strategy',
    '_rest_seconds',
    '_deleted_tombstones',
    '_custom_exercises',
  ];
  const mergeByIdSuffixes = new Set(['_routines', '_sessions', '_measurements', '_custom_exercises']);
  let sessionsMergedOnTarget = false;
  suffixes.forEach((suffix) => {
    const oldKey = `alex_u_${oldUserId}${suffix}`;
    const newKey = `alex_u_${newUserId}${suffix}`;
    const oldVal = safeStorage.get<unknown>(oldKey, null);
    if (oldVal !== null) {
      const existingTarget = preserveExistingTarget ? safeStorage.get<unknown>(newKey, null) : null;
      if (
        preserveExistingTarget &&
        mergeByIdSuffixes.has(suffix) &&
        Array.isArray(existingTarget) &&
        Array.isArray(oldVal)
      ) {
        const targetItems = existingTarget as IdentifiableDatedRecord[];
        const sourceItems = oldVal as IdentifiableDatedRecord[];
        const seenIds = new Set(targetItems.map((item) => item?.id).filter((id): id is string => Boolean(id)));
        const merged = [
          ...targetItems,
          ...sourceItems.filter((item) => !item?.id || !seenIds.has(item.id)),
        ];
        if (suffix === '_sessions' || suffix === '_measurements') {
          merged.sort((a, b) => {
            const ta = new Date(a?.date || 0).getTime();
            const tb = new Date(b?.date || 0).getTime();
            return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
          });
        }
        if (suffix === '_sessions' && merged.length > existingTarget.length) {
          sessionsMergedOnTarget = true;
        }
        safeStorage.set(newKey, merged);
      } else if (!preserveExistingTarget || existingTarget === null) {
        safeStorage.set(newKey, oldVal);
      }
      safeStorage.remove(oldKey);
    }
  });

  if (sessionsMergedOnTarget) {
    const mergedSessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${newUserId}_sessions`, []);
    const mergedRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${newUserId}_routines`, []);
    const rebuiltHistory = rebuildHistoryLogsFromSessions(mergedSessions, mergedRoutines, newUserId);
    const existingHistory = safeStorage.get<WorkoutLogs>(`alex_u_${newUserId}_history_logs`, {});
    safeStorage.set(`alex_u_${newUserId}_history_logs`, { ...existingHistory, ...rebuiltHistory });
    safeStorage.set(
      `alex_u_${newUserId}_weekly_volume`,
      recalculateWeeklyVolumeFromSessions(mergedSessions)
    );
  }

  // Migra e mescla metas por exercício e marcos concluídos
  const oldGoalsKey = `alex_u_${oldUserId}_exercise_goals`;
  const newGoalsKey = `alex_u_${newUserId}_exercise_goals`;
  const oldGoals = safeStorage.get<Record<string, ExerciseGoal> | null>(oldGoalsKey, null);
  if (oldGoals && typeof oldGoals === 'object' && !Array.isArray(oldGoals)) {
    const existingTargetGoals = preserveExistingTarget
      ? safeStorage.get<Record<string, ExerciseGoal>>(newGoalsKey, {})
      : {};
    safeStorage.set(newGoalsKey, mergeExerciseGoals(existingTargetGoals, oldGoals));
    safeStorage.remove(oldGoalsKey);
  }

  const oldAchievedKey = `alex_u_${oldUserId}_achieved_goals`;
  const newAchievedKey = `alex_u_${newUserId}_achieved_goals`;
  const oldAchieved = safeStorage.get<AchievedGoalMilestone[] | null>(oldAchievedKey, null);
  if (Array.isArray(oldAchieved)) {
    const existingTargetAchieved = preserveExistingTarget
      ? safeStorage.get<AchievedGoalMilestone[]>(newAchievedKey, [])
      : [];
    safeStorage.set(newAchievedKey, mergeAchievedGoals(existingTargetAchieved, oldAchieved));
    safeStorage.remove(oldAchievedKey);
  }

  const oldDirtyKey = `alex_u_${oldUserId}_dirty_sync_queue`;
  const newDirtyKey = `alex_u_${newUserId}_dirty_sync_queue`;
  const oldDirty = safeStorage.get<Partial<Record<'routines' | 'sessions' | 'measurements', string[]>> | null>(
    oldDirtyKey,
    null
  );
  if (oldDirty && typeof oldDirty === 'object') {
    const existingDirty = preserveExistingTarget
      ? safeStorage.get<Partial<Record<'routines' | 'sessions' | 'measurements', string[]>> | null>(
          newDirtyKey,
          null
        )
      : null;
    const mergeBucket = (bucket: 'routines' | 'sessions' | 'measurements') => {
      const a = Array.isArray(existingDirty?.[bucket]) ? existingDirty[bucket] : [];
      const b = Array.isArray(oldDirty[bucket]) ? oldDirty[bucket] : [];
      return Array.from(new Set([...a, ...b].filter((v): v is string => typeof v === 'string' && v.length > 0)));
    };
    safeStorage.set(newDirtyKey, {
      routines: mergeBucket('routines'),
      sessions: mergeBucket('sessions'),
      measurements: mergeBucket('measurements'),
    });
    safeStorage.remove(oldDirtyKey);
  }

  const singleKeys = [
    'alex_reminder_cfg_',
    'alex_quick_reminder_',
    'mtp_reminder_',
    'mtp_feedback_history_',
    'mtp_cardio_active_',
    'mtp_cardio_logs_',
    'mtp_water_tracker_',
    'mtp_deload_',
    'meutreino_local_only_photos_',
    'meutreino_onboarding_done_',
    'firebase_last_sync_',
    'firebase_last_integrity_check_',
    'firebase_last_integrity_report_',
  ];
  singleKeys.forEach((prefix) => {
    const oldVal = safeStorage.get(`${prefix}${oldUserId}`, null);
    if (oldVal !== null) {
      const existingTarget = preserveExistingTarget ? safeStorage.get(`${prefix}${newUserId}`, null) : null;
      if (!preserveExistingTarget || existingTarget === null) {
        safeStorage.set(`${prefix}${newUserId}`, oldVal);
      }
      safeStorage.remove(`${prefix}${oldUserId}`);
    }
  });

  safeStorage.remove(`firebase_last_incremental_sync_${oldUserId}`);
  safeStorage.remove(`firebase_last_incremental_sync_${newUserId}`);

  try {
    if (typeof sessionStorage !== 'undefined') {
      const oldTab = sessionStorage.getItem(`alex_u_${oldUserId}_active_tab`);
      if (oldTab) {
        if (!preserveExistingTarget || !sessionStorage.getItem(`alex_u_${newUserId}_active_tab`)) {
          sessionStorage.setItem(`alex_u_${newUserId}_active_tab`, oldTab);
        }
        sessionStorage.removeItem(`alex_u_${oldUserId}_active_tab`);
      }
    }
    const prefixPairs: Array<[string, string]> = [
      [`meutreino_1rm_goal_${oldUserId}_`, `meutreino_1rm_goal_${newUserId}_`],
      [`meutreino_periodization_${oldUserId}_`, `meutreino_periodization_${newUserId}_`],
    ];
    for (const [oldPrefix, newPrefix] of prefixPairs) {
      const keysToMigrate = safeStorage.keys(oldPrefix);
      keysToMigrate.forEach((oldKey) => {
        const val = safeStorage.get(oldKey, null);
        const targetKey = newPrefix + oldKey.slice(oldPrefix.length);
        if (val !== null && (!preserveExistingTarget || safeStorage.get(targetKey, null) === null)) {
          safeStorage.set(targetKey, val);
        }
        safeStorage.remove(oldKey);
      });
    }
  } catch {
    // Ignore storage access errors
  }

  const bioCreds = safeStorage.get<Array<{ userId?: string } & Record<string, unknown>>>('mtp_webauthn_credentials_v1', []);
  if (Array.isArray(bioCreds) && bioCreds.some((c) => c && c.userId === oldUserId)) {
    safeStorage.set(
      'mtp_webauthn_credentials_v1',
      bioCreds.map((c) => (c && c.userId === oldUserId ? { ...c, userId: newUserId } : c))
    );
  }
  const bioLockMap = safeStorage.get<Record<string, boolean>>('mtp_webauthn_app_lock_v1', {});
  if (bioLockMap && typeof bioLockMap === 'object' && oldUserId in bioLockMap) {
    if (!preserveExistingTarget || !(newUserId in bioLockMap)) {
      bioLockMap[newUserId] = bioLockMap[oldUserId];
    }
    delete bioLockMap[oldUserId];
    safeStorage.set('mtp_webauthn_app_lock_v1', bioLockMap);
  }
  const localPinMap = safeStorage.get<Record<string, unknown>>('mtp_local_pin_v1', {});
  if (localPinMap && typeof localPinMap === 'object' && oldUserId in localPinMap) {
    if (!preserveExistingTarget || !(newUserId in localPinMap)) {
      localPinMap[newUserId] = localPinMap[oldUserId];
    }
    delete localPinMap[oldUserId];
    safeStorage.set('mtp_local_pin_v1', localPinMap);
  }
  const lockTimeoutMap = safeStorage.get<Record<string, number>>('mtp_app_lock_timeout_v1', {});
  if (lockTimeoutMap && typeof lockTimeoutMap === 'object' && oldUserId in lockTimeoutMap) {
    if (!preserveExistingTarget || !(newUserId in lockTimeoutMap)) {
      lockTimeoutMap[newUserId] = lockTimeoutMap[oldUserId];
    }
    delete lockTimeoutMap[oldUserId];
    safeStorage.set('mtp_app_lock_timeout_v1', lockTimeoutMap);
  }
  const pinAttemptsMap = safeStorage.get<Record<string, unknown>>('mtp_pin_attempts_v1', {});
  if (pinAttemptsMap && typeof pinAttemptsMap === 'object' && oldUserId in pinAttemptsMap) {
    delete pinAttemptsMap[oldUserId];
    safeStorage.set('mtp_pin_attempts_v1', pinAttemptsMap);
  }

  // Migra fotos de progresso armazenadas no cofre IndexedDB para o novo namespace do usuário
  void migrateUserPhotosInIdb(oldUserId, newUserId, preserveExistingTarget).catch(() => {});
}

export function importBackupFileImpl(
  bridge: AuthStorageBridge,
  backupData: unknown
): { user?: UserProfile; error?: string } {
  try {
    const isPlainObj = (v: unknown): v is Record<string, unknown> =>
      Boolean(v && typeof v === 'object' && !Array.isArray(v));

    const sanitizedBackup = sanitizeUntrustedObject(backupData);
    if (
      !isPlainObj(sanitizedBackup) ||
      !isPlainObj(sanitizedBackup.user) ||
      typeof sanitizedBackup.user.username !== 'string' ||
      !sanitizedBackup.user.username.trim()
    ) {
      return { error: 'Arquivo JSON inválido ou não contém um perfil do MeuTreino Pro.' };
    }

    const rawUser = sanitizedBackup.user;
    const cleanUsername = String(rawUser.username).trim().toLowerCase().slice(0, 40);
    const cleanName = String(rawUser.name || cleanUsername).trim().slice(0, 80);
    const safeId = sanitizeSafeId(rawUser.id);
    const nowIso = new Date().toISOString();

    const clampNum = (v: unknown, min: number, max: number, fallback: number): number => {
      if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) {
        return fallback;
      }
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const VALID_GENDERS: GenderOption[] = ['male', 'female'];
    const VALID_LEVELS: LevelOption[] = ['beginner', 'intermediate', 'advanced'];
    const VALID_FOCUSES: FocusOption[] = ['glutes', 'strength', 'v_taper', 'balanced'];
    const VALID_SPLITS = new Set<SplitOption>([
      'fullbody',
      'upper_lower',
      'ppl',
      'abcde',
      'upper',
      'lower',
      'push',
      'pull',
      'legs',
    ]);
    const VALID_EQUIPS = new Set<EquipmentRequirement>(['full_gym', 'cables_free', 'dumbbells_only']);

    const safeGender: GenderOption =
      typeof rawUser.gender === 'string' && VALID_GENDERS.includes(rawUser.gender as GenderOption)
        ? (rawUser.gender as GenderOption)
        : 'male';
    const safeLevel: LevelOption =
      typeof rawUser.level === 'string' && VALID_LEVELS.includes(rawUser.level as LevelOption)
        ? (rawUser.level as LevelOption)
        : 'intermediate';
    const safeFocus: FocusOption =
      typeof rawUser.focus === 'string' && VALID_FOCUSES.includes(rawUser.focus as FocusOption)
        ? (rawUser.focus as FocusOption)
        : 'balanced';
    const safePreferredSplit: SplitOption =
      typeof rawUser.preferredSplit === 'string' && VALID_SPLITS.has(rawUser.preferredSplit as SplitOption)
        ? (rawUser.preferredSplit as SplitOption)
        : 'upper_lower';

    const clampedWeeklyBudget = Math.round(clampNum(rawUser.weeklyBudget, 20, 300, 88));
    const sanitizedMuscleBudgets = (() => {
      const base = createDefaultBudgets(clampedWeeklyBudget, safeFocus);
      if (isPlainObj(rawUser.muscleBudgets)) {
        ALL_MUSCLE_GROUPS.forEach((m) => {
          if (rawUser.muscleBudgets && (rawUser.muscleBudgets as Record<string, unknown>)[m] !== undefined) {
            base[m] = Math.round(clampNum((rawUser.muscleBudgets as Record<string, unknown>)[m], 0, 60, base[m]));
          }
        });
      }
      return base;
    })();

    const rawHeightNum = Number(rawUser.heightM);
    const normalizedHeightInput =
      Number.isFinite(rawHeightNum) && rawHeightNum > 0 && rawHeightNum <= 3
        ? Math.round(rawHeightNum * 100)
        : rawUser.heightM;

    const VALID_PERIODIZATIONS = new Set<PeriodizationStrategy>(['hypertrophy', 'strength', 'metabolic']);
    const backupSettings = isPlainObj(sanitizedBackup.settings) ? sanitizedBackup.settings : null;
    const rawEquip = rawUser.equip ?? backupSettings?.equip;
    const safeEquip: EquipmentRequirement | undefined =
      typeof rawEquip === 'string' && VALID_EQUIPS.has(rawEquip as EquipmentRequirement)
        ? (rawEquip as EquipmentRequirement)
        : undefined;
    const rawRest = rawUser.restSeconds ?? backupSettings?.restSeconds;
    const safeRestSeconds =
      rawRest !== undefined && rawRest !== null && String(rawRest).trim() !== ''
        ? Math.round(clampNum(rawRest, 15, 600, 60))
        : undefined;
    const rawPeriodization = rawUser.periodizationStrategy ?? backupSettings?.periodizationStrategy;
    const safePeriodization: PeriodizationStrategy | undefined =
      typeof rawPeriodization === 'string' && VALID_PERIODIZATIONS.has(rawPeriodization as PeriodizationStrategy)
        ? (rawPeriodization as PeriodizationStrategy)
        : undefined;

    const rawWeightUnit = rawUser.weightUnit ?? backupSettings?.weightUnit;
    const safeWeightUnit: WeightUnit | undefined = isValidWeightUnit(rawWeightUnit)
      ? rawWeightUnit
      : undefined;

    const rawCustomExercises = Array.isArray(sanitizedBackup.customExercises)
      ? sanitizedBackup.customExercises
      : Array.isArray(rawUser.customExercises)
      ? rawUser.customExercises
      : undefined;
    const safeCustomExercises: Exercise[] | undefined = rawCustomExercises
      ? (rawCustomExercises.filter(
          (ex: unknown): ex is Record<string, unknown> =>
            isPlainObj(ex) &&
            typeof ex.id === 'string' &&
            ex.id.trim().length > 0 &&
            typeof ex.name === 'string' &&
            ex.name.trim().length > 0
        ) as unknown as Exercise[])
      : undefined;

    const rawGoalsSource = isPlainObj(sanitizedBackup.exerciseGoals)
      ? sanitizedBackup.exerciseGoals
      : isPlainObj(rawUser.exerciseGoals)
      ? rawUser.exerciseGoals
      : undefined;
    const safeExerciseGoals: Record<string, ExerciseGoal> | undefined = rawGoalsSource
      ? (() => {
          const cleanGoals: Record<string, ExerciseGoal> = {};
          for (const [gk, gv] of Object.entries(rawGoalsSource)) {
            if (!isPlainObj(gv) || typeof gv.exerciseName !== 'string' || !gv.exerciseName.trim()) continue;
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
      : undefined;

    const rawAchievedSource = Array.isArray(sanitizedBackup.achievedGoals)
      ? sanitizedBackup.achievedGoals
      : Array.isArray(rawUser.achievedGoals)
      ? rawUser.achievedGoals
      : undefined;
    const safeAchievedGoals: AchievedGoalMilestone[] | undefined = rawAchievedSource
      ? (rawAchievedSource.filter(
          (m: unknown): m is Record<string, unknown> =>
            isPlainObj(m) &&
            typeof m.id === 'string' &&
            typeof m.exerciseName === 'string' &&
            typeof m.achievedAt === 'string'
        ) as unknown as AchievedGoalMilestone[])
      : undefined;

    const importedUser: UserProfile = {
      id: safeId,
      name: cleanName,
      username: cleanUsername,
      email: typeof rawUser.email === 'string' ? rawUser.email.trim().slice(0, 120) : undefined,
      isVisitor: Boolean(rawUser.isVisitor),
      password: rawUser.password ? hashPassword(String(rawUser.password)) : '',
      weightKg: clampNum(rawUser.weightKg, 20, 300, 75),
      heightM: clampNum(normalizedHeightInput, 100, 250, 175),
      age:
        rawUser.age !== undefined && rawUser.age !== null && String(rawUser.age).trim() !== ''
          ? Math.round(clampNum(rawUser.age, 12, 100, 28))
          : undefined,
      bodyFatPercent:
        rawUser.bodyFatPercent !== undefined &&
        rawUser.bodyFatPercent !== null &&
        String(rawUser.bodyFatPercent).trim() !== ''
          ? clampNum(rawUser.bodyFatPercent, 2, 70, 15)
          : undefined,
      gender: safeGender,
      level: safeLevel,
      focus: safeFocus,
      preferredSplit: safePreferredSplit,
      equip: safeEquip,
      restSeconds: safeRestSeconds,
      periodizationStrategy: safePeriodization,
      weightUnit: safeWeightUnit,
      customExercises: safeCustomExercises,
      exerciseGoals: safeExerciseGoals,
      achievedGoals: safeAchievedGoals,
      nutritionPlan: isPlainObj(rawUser.nutritionPlan)
        ? (rawUser.nutritionPlan as unknown as UserProfile['nutritionPlan'])
        : undefined,
      frequency: Math.round(clampNum(rawUser.frequency, 1, 7, 4)),
      exercisesPerMuscle: (rawUser.exercisesPerMuscle === 2 ? 2 : 1) as 1 | 2,
      weeklyBudget: clampedWeeklyBudget,
      muscleBudgets: sanitizedMuscleBudgets,
      createdAt: typeof rawUser.createdAt === 'string' ? rawUser.createdAt : nowIso,
      updatedAt: nowIso,
    };

    const users = bridge._getRawUsers();
    const activeUserId = bridge.getActiveUserId();
    const existingIdx = users.findIndex(
      (u) => u.id === importedUser.id || u.username.toLowerCase() === cleanUsername
    );

    if (existingIdx >= 0) {
      const existingUser = users[existingIdx];
      const isAlreadyAuthenticatedAsOwner = activeUserId === existingUser.id;
      const hasValidBackupPassword =
        Boolean(rawUser.password) &&
        (verifyPasswordHash(String(rawUser.password), existingUser.password) ||
          constantTimeEqual(String(rawUser.password), existingUser.password));
      const isExistingGoogleAccount =
        !existingUser.isVisitor &&
        !existingUser.id.startsWith('user_') &&
        !existingUser.id.startsWith('alex_') &&
        Boolean(existingUser.email);

      if (
        !isAlreadyAuthenticatedAsOwner &&
        ((existingUser.password && !hasValidBackupPassword) || isExistingGoogleAccount)
      ) {
        return {
          error: isExistingGoogleAccount
            ? 'Já existe uma conta vinculada ao Google com este usuário neste dispositivo. Entre com o Google antes de restaurar o backup.'
            : 'Já existe uma conta protegida por senha com este usuário neste dispositivo. Faça login com sua senha antes de restaurar o backup.',
        };
      }

      const preservedPassword = existingUser.password || importedUser.password;
      users[existingIdx] = {
        ...importedUser,
        id: existingUser.id,
        email: isExistingGoogleAccount ? existingUser.email : importedUser.email || existingUser.email,
        isVisitor: isExistingGoogleAccount ? false : Boolean(importedUser.isVisitor),
        password: preservedPassword,
        updatedAt: nowIso,
      };
      importedUser.id = existingUser.id;
      importedUser.email = users[existingIdx].email;
      importedUser.isVisitor = users[existingIdx].isVisitor;
    } else {
      users.push(importedUser);
    }

    bridge.saveUsers(users);
    const uid = importedUser.id;
    bridge.setActiveUserId(uid);

    const prevRoutineIds = safeStorage
      .get<Array<{ id?: string; letter?: string }>>(`alex_u_${uid}_routines`, [])
      .filter((r) => Boolean(r?.id))
      .map((r) => sanitizeFirestoreDocId(String(r.id), 'routine', r.letter || 'A'));
    const prevSessionIds = safeStorage
      .get<Array<{ id?: string; date?: string }>>(`alex_u_${uid}_sessions`, [])
      .filter((s) => Boolean(s?.id))
      .map((s) => sanitizeFirestoreDocId(String(s.id), 'session', s.date));
    const prevMeasurementIds = safeStorage
      .get<Array<{ id?: string; date?: string }>>(`alex_u_${uid}_measurements`, [])
      .filter((m) => Boolean(m?.id))
      .map((m) => sanitizeFirestoreDocId(String(m.id), 'm', m.date));
    const nextTombstones = readTombstones(uid);

    if (isPlainObj(sanitizedBackup.settings)) {
      const s = sanitizedBackup.settings;
      if (typeof s.split === 'string' && VALID_SPLITS.has(s.split as SplitOption))
        safeStorage.set(`alex_u_${uid}_split`, s.split);
      if (typeof s.strategy === 'string' && s.strategy.trim()) {
        safeStorage.set(`alex_u_${uid}_strategy`, s.strategy);
      }
      if (typeof s.level === 'string' && VALID_LEVELS.includes(s.level as LevelOption))
        safeStorage.set(`alex_u_${uid}_level`, s.level);
      if (typeof s.equip === 'string' && VALID_EQUIPS.has(s.equip as EquipmentRequirement))
        safeStorage.set(`alex_u_${uid}_equip`, s.equip);
      if (typeof s.weeklyBudget === 'number' && s.weeklyBudget > 0) {
        safeStorage.set(`alex_u_${uid}_weekly_budget`, Math.round(clampNum(s.weeklyBudget, 20, 300, 90)));
      }
      if (typeof s.exercisesPerMuscle === 'number' && s.exercisesPerMuscle > 0) {
        safeStorage.set(`alex_u_${uid}_ex_per_muscle`, s.exercisesPerMuscle === 2 ? 2 : 1);
      }
      if (typeof s.restSeconds === 'number' && s.restSeconds > 0) {
        safeStorage.set(`alex_u_${uid}_rest_seconds`, Math.round(clampNum(s.restSeconds, 15, 600, 60)));
      }
      if (typeof s.periodizationStrategy === 'string' && s.periodizationStrategy.trim()) {
        safeStorage.set(`alex_u_${uid}_periodization_strategy`, s.periodizationStrategy);
      }
    }

    if (safeWeightUnit) {
      setWeightUnit(safeWeightUnit);
    }

    if (safeCustomExercises) {
      safeStorage.set(`alex_u_${uid}_custom_exercises`, safeCustomExercises);
    }

    if (safeExerciseGoals) {
      safeStorage.set(`alex_u_${uid}_exercise_goals`, safeExerciseGoals);
    }

    if (safeAchievedGoals) {
      safeStorage.set(`alex_u_${uid}_achieved_goals`, safeAchievedGoals);
    }

    let restoredRoutines: GeneratedWorkoutRoutine[] = [];
    if (Array.isArray(sanitizedBackup.routines)) {
      restoredRoutines = sanitizedBackup.routines
        .filter((r: unknown): r is Record<string, unknown> => isPlainObj(r) && typeof r.id === 'string' && Array.isArray(r.items))
        .map((r) => ({ ...(r as unknown as GeneratedWorkoutRoutine), updatedAt: nowIso }));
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

    if (Array.isArray(sanitizedBackup.measurements)) {
      const stampedMeasurements = sanitizedBackup.measurements
        .filter((m: unknown): m is Record<string, unknown> => isPlainObj(m) && typeof m.id === 'string')
        .map((m): Record<string, unknown> & { id: string; updatedAt: string } => ({
          ...m,
          id: String(m.id),
          updatedAt: nowIso,
        }))
        .sort((a, b) => {
          const ta = new Date(typeof a.date === 'string' ? a.date : 0).getTime();
          const tb = new Date(typeof b.date === 'string' ? b.date : 0).getTime();
          return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
        });
      safeStorage.set(`alex_u_${uid}_measurements`, stampedMeasurements);
      const restoredMeasurementIds = new Set<string>(
        stampedMeasurements.map((m) =>
          sanitizeFirestoreDocId(m.id, 'm', typeof m.date === 'string' ? m.date : undefined)
        )
      );
      restoredMeasurementIds.forEach((id) => {
        delete nextTombstones.measurements[id];
      });
      prevMeasurementIds.forEach((id) => {
        if (!restoredMeasurementIds.has(id)) nextTombstones.measurements[id] = nowIso;
      });
      recordDirtySyncItems(uid, 'measurements', Array.from(restoredMeasurementIds));
    }

    const VALID_SET_TYPES = new Set(['working', 'warmup', 'drop', 'failure']);
    const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
    const sanitizeLogsObj = (
      raw: unknown
    ): Record<
      string,
      { weight: string; reps: string; done: boolean; timestamp?: number; setType?: 'working' | 'warmup' | 'drop' | 'failure' }
    > | null => {
      if (!isPlainObj(raw)) return null;
      const clean: Record<
        string,
        { weight: string; reps: string; done: boolean; timestamp?: number; setType?: 'working' | 'warmup' | 'drop' | 'failure' }
      > = {};
      for (const [k, v] of Object.entries(raw)) {
        if (DANGEROUS_KEYS.has(k) || !isPlainObj(v)) continue;
        const ts = typeof v.timestamp === 'number' && Number.isFinite(v.timestamp) ? v.timestamp : undefined;
        const setType =
          typeof v.setType === 'string' && VALID_SET_TYPES.has(v.setType)
            ? (v.setType as 'working' | 'warmup' | 'drop' | 'failure')
            : undefined;
        clean[k] = {
          weight: v.weight !== undefined && v.weight !== null ? String(v.weight).slice(0, 20) : '',
          reps: v.reps !== undefined && v.reps !== null ? String(v.reps).slice(0, 20) : '',
          done: Boolean(v.done),
          ...(ts !== undefined ? { timestamp: ts } : {}),
          ...(setType ? { setType } : {}),
        };
      }
      return clean;
    };

    const validWorkoutItems = Array.isArray(sanitizedBackup.workoutItems)
      ? sanitizedBackup.workoutItems.filter(
          (it: unknown): it is { exercise: { id?: string } } & Record<string, unknown> =>
            isPlainObj(it) && isPlainObj(it.exercise)
        )
      : null;
    if (validWorkoutItems) safeStorage.set(`alex_u_${uid}_workout`, validWorkoutItems);

    const cleanCurrentLogs = sanitizeLogsObj(sanitizedBackup.currentLogs);
    if (cleanCurrentLogs) {
      safeStorage.set(`alex_u_${uid}_current_logs`, cleanCurrentLogs);
    }

    let stampedSessions: WorkoutSessionSummary[] = [];
    if (Array.isArray(sanitizedBackup.sessions)) {
      stampedSessions = sanitizedBackup.sessions
        .filter((s: unknown): s is Record<string, unknown> => isPlainObj(s) && typeof s.id === 'string')
        .map((s) => ({ ...(s as unknown as WorkoutSessionSummary), updatedAt: nowIso }))
        .sort((a, b) => {
          const ta = new Date(a.date || 0).getTime();
          const tb = new Date(b.date || 0).getTime();
          return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
        });
      safeStorage.set(`alex_u_${uid}_sessions`, stampedSessions);
      const restoredSessionIds = new Set<string>(
        stampedSessions.map((s) => sanitizeFirestoreDocId(String(s.id), 'session', s.date))
      );
      restoredSessionIds.forEach((id) => {
        delete nextTombstones.sessions[id];
      });
      prevSessionIds.forEach((id) => {
        if (!restoredSessionIds.has(id)) nextTombstones.sessions[id] = nowIso;
      });
      recordDirtySyncItems(uid, 'sessions', Array.from(restoredSessionIds));
    }

    const cleanHistoryLogs = sanitizeLogsObj(sanitizedBackup.historyLogs);
    if (cleanHistoryLogs && (Object.keys(cleanHistoryLogs).length > 0 || stampedSessions.length === 0)) {
      safeStorage.set(`alex_u_${uid}_history_logs`, cleanHistoryLogs);
    } else if (stampedSessions.length > 0) {
      const rebuiltHistory = rebuildHistoryLogsFromSessions(
        stampedSessions,
        restoredRoutines as GeneratedWorkoutRoutine[],
        uid
      );
      safeStorage.set(`alex_u_${uid}_history_logs`, rebuiltHistory);
    }

    if (
      isPlainObj(sanitizedBackup.weeklyVolume) &&
      (Object.keys(sanitizedBackup.weeklyVolume).length > 0 || stampedSessions.length === 0)
    ) {
      const validMuscles = new Set<string>(ALL_MUSCLE_GROUPS);
      const cleanWeekly: Record<string, number> = {};
      for (const [k, v] of Object.entries(sanitizedBackup.weeklyVolume)) {
        if (!validMuscles.has(k)) continue;
        const n = Number(v);
        if (Number.isFinite(n) && n >= 0) {
          cleanWeekly[k] = Math.min(200, Math.round(n));
        }
      }
      safeStorage.set(`alex_u_${uid}_weekly_volume`, cleanWeekly);
    } else if (stampedSessions.length > 0) {
      const rebuiltWeekly = recalculateWeeklyVolumeFromSessions(stampedSessions);
      safeStorage.set(`alex_u_${uid}_weekly_volume`, rebuiltWeekly);
    }

    safeStorage.set(`alex_u_${uid}_deleted_tombstones`, nextTombstones);
    safeStorage.remove(`firebase_last_incremental_sync_${uid}`);

    if (typeof sanitizedBackup.workoutNotes === 'string') {
      safeStorage.set(`alex_u_${uid}_workout_notes`, sanitizedBackup.workoutNotes);
    }

    if (typeof sanitizedBackup.activeRoutineId === 'string' && sanitizedBackup.activeRoutineId.trim()) {
      safeStorage.set(`alex_u_${uid}_active_routine_id`, sanitizedBackup.activeRoutineId);
      const startedAt =
        typeof sanitizedBackup.activeRoutineStartedAt === 'number' &&
        Number.isFinite(sanitizedBackup.activeRoutineStartedAt)
          ? sanitizedBackup.activeRoutineStartedAt
          : Date.now();
      safeStorage.set(`alex_u_${uid}_active_routine_started_at`, startedAt);
    } else if (validWorkoutItems && validWorkoutItems.length > 0 && restoredRoutines.length > 0) {
      const itemExIds = new Set(
        validWorkoutItems
          .map((it) => it.exercise?.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      );
      const matchedRoutine =
        restoredRoutines.find(
          (r) =>
            Array.isArray(r.items) && r.items.some((it) => Boolean(it.exercise?.id && itemExIds.has(it.exercise.id)))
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

    return { user: sanitizeUserProfile(importedUser) };
  } catch {
    return { error: 'Falha ao processar o arquivo de backup.' };
  }
}
