/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  WorkoutSessionSummary,
  GeneratedWorkoutRoutine,
  WorkoutLogs,
  ExerciseGoal,
  AchievedGoalMilestone,
} from '../../types/workout';
import { safeStorage } from '../storage';
import { mergeExerciseGoals, mergeAchievedGoals } from '../exerciseGoals';
import {
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
} from '../sessionRebuilder';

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

  const bioCreds = safeStorage.get<Array<{ userId?: string } & Record<string, unknown>>>(
    'mtp_webauthn_credentials_v1',
    []
  );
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

  void import('../photoVaultIdb')
    .then(({ clearUserPhotosFromIdb }) => clearUserPhotosFromIdb(userId))
    .catch(() => {});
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
        const seenIds = new Set(
          targetItems.map((item) => item?.id).filter((id): id is string => Boolean(id))
        );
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
  const oldDirty = safeStorage.get<
    Partial<Record<'routines' | 'sessions' | 'measurements', string[]>> | null
  >(oldDirtyKey, null);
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
      return Array.from(
        new Set([...a, ...b].filter((v): v is string => typeof v === 'string' && v.length > 0))
      );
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
      const existingTarget = preserveExistingTarget
        ? safeStorage.get(`${prefix}${newUserId}`, null)
        : null;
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

  const bioCreds = safeStorage.get<Array<{ userId?: string } & Record<string, unknown>>>(
    'mtp_webauthn_credentials_v1',
    []
  );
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
  void import('../photoVaultIdb')
    .then(({ migrateUserPhotosInIdb }) =>
      migrateUserPhotosInIdb(oldUserId, newUserId, preserveExistingTarget)
    )
    .catch(() => {});
}
