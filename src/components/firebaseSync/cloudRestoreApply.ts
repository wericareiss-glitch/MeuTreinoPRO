/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  BodyMeasurement,
  GeneratedWorkoutRoutine,
  UserProfile,
  WorkoutSessionSummary,
} from '../../types/workout';
import { safeStorage } from '../../utils/storage';
import { authStorage } from '../../utils/auth';
import {
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
} from '../../utils/sessionRebuilder';
import { CUSTOM_EXERCISES_UPDATED_EVENT } from '../../utils/customExercisesStorage';
import {
  ACHIEVED_GOALS_UPDATED_EVENT,
  EXERCISE_GOALS_UPDATED_EVENT,
} from '../../utils/exerciseGoals';
import { syncWeightUnitFromProfile } from '../../utils/weightUnit';

export interface CloudRestoreSnapshot {
  profile?: UserProfile | null;
  routines: GeneratedWorkoutRoutine[];
  sessions: WorkoutSessionSummary[];
  measurements: BodyMeasurement[];
}

export async function applyRestoredCloudSnapshot(
  targetUserId: string,
  targetUser: UserProfile,
  snapshot: CloudRestoreSnapshot
): Promise<{ nowIso: string; restoredProfile?: UserProfile }> {
  const hasProfile = Boolean(snapshot.profile);
  const restoredRoutines = snapshot.routines;
  const restoredSessions = snapshot.sessions;
  const restoredMeasurements = snapshot.measurements;

  // Limpa tombstones locais, fila offline e qualquer treino em andamento órfão para alinhar com a nuvem
  safeStorage.remove(`alex_u_${targetUserId}_deleted_tombstones`);
  safeStorage.remove(`alex_u_${targetUserId}_dirty_sync_queue`);
  safeStorage.remove(`alex_u_${targetUserId}_active_routine_id`);
  safeStorage.remove(`alex_u_${targetUserId}_active_routine_started_at`);
  safeStorage.remove(`alex_u_${targetUserId}_workout`);
  safeStorage.remove(`alex_u_${targetUserId}_current_logs`);
  safeStorage.remove(`alex_u_${targetUserId}_workout_notes`);

  let restoredProfile: UserProfile | undefined = undefined;
  if (snapshot.profile) {
    restoredProfile = {
      ...targetUser,
      ...snapshot.profile,
      id: targetUserId,
      password: '',
    };
    restoredProfile = authStorage.updateUserPreservingPassword(restoredProfile, {
      preserveUpdatedAt: true,
    });
    const restoredCustomEx = Array.isArray(restoredProfile.customExercises)
      ? restoredProfile.customExercises
      : [];
    const restoredGoals =
      restoredProfile.exerciseGoals && typeof restoredProfile.exerciseGoals === 'object'
        ? restoredProfile.exerciseGoals
        : {};
    const restoredAchieved = Array.isArray(restoredProfile.achievedGoals)
      ? restoredProfile.achievedGoals
      : [];

    safeStorage.set(`alex_u_${targetUserId}_custom_exercises`, restoredCustomEx);
    safeStorage.set(`alex_u_${targetUserId}_exercise_goals`, restoredGoals);
    safeStorage.set(`alex_u_${targetUserId}_achieved_goals`, restoredAchieved);
    syncWeightUnitFromProfile(restoredProfile.weightUnit);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(CUSTOM_EXERCISES_UPDATED_EVENT, {
          detail: { userId: targetUserId, exercises: restoredCustomEx },
        })
      );
      window.dispatchEvent(
        new CustomEvent(EXERCISE_GOALS_UPDATED_EVENT, {
          detail: { userId: targetUserId, goals: restoredGoals },
        })
      );
      window.dispatchEvent(
        new CustomEvent(ACHIEVED_GOALS_UPDATED_EVENT, {
          detail: { userId: targetUserId, milestones: restoredAchieved },
        })
      );
    }
  }

  safeStorage.set(`alex_u_${targetUserId}_routines`, restoredRoutines);
  safeStorage.set(`alex_u_${targetUserId}_has_init_routines`, true);
  safeStorage.set(`alex_u_${targetUserId}_sessions`, restoredSessions);
  safeStorage.set(
    `alex_u_${targetUserId}_history_logs`,
    rebuildHistoryLogsFromSessions(restoredSessions, restoredRoutines, targetUserId)
  );
  safeStorage.set(
    `alex_u_${targetUserId}_weekly_volume`,
    recalculateWeeklyVolumeFromSessions(restoredSessions)
  );

  const { saveMeasurementsPhotosBatchToIdb } = await import('../../utils/photoVaultIdb');
  const strippedMeasurements = await saveMeasurementsPhotosBatchToIdb(
    targetUserId,
    restoredMeasurements
  );
  safeStorage.set(`alex_u_${targetUserId}_measurements`, strippedMeasurements);

  const nowIso = new Date().toISOString();
  safeStorage.set(`firebase_last_sync_${targetUserId}`, nowIso);
  safeStorage.set(`firebase_last_incremental_sync_${targetUserId}`, nowIso);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('meutreino:remote-sync-applied', {
        detail: {
          userId: targetUserId,
          hasLocalUpdates: true,
          clearActiveWorkout: true,
          profileUpdated: hasProfile,
          ...(restoredProfile ? { profile: restoredProfile } : {}),
          routines: restoredRoutines,
          sessions: restoredSessions,
          measurements: restoredMeasurements,
        },
      })
    );
  }

  return { nowIso, restoredProfile };
}
