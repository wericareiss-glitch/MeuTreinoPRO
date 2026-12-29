/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { auth, buildProfileCloudOp, BatchWriteOp } from '../firebase';
import { UserProfile } from '../../types/workout';
import { authStorage } from '../../utils/auth';
import { SyncConflictResolution } from '../../utils/syncConflict';
import {
  mergeCustomExercises,
  syncCustomExercisesFromProfile,
} from '../../utils/customExercisesStorage';
import {
  mergeExerciseGoals,
  syncExerciseGoalsFromProfile,
  mergeAchievedGoals,
  syncAchievedGoalsFromProfile,
} from '../../utils/exerciseGoals';
import { syncWeightUnitFromProfile } from '../../utils/weightUnit';
import { extractTimestamp } from './syncMergeUtils';

export interface ProfileReconciliationInput {
  userId: string;
  currentUid: string;
  nowIso: string;
  profileReadFailed: boolean;
  freshLocalUser: UserProfile | undefined;
  remoteProfile: UserProfile | null;
  resolution: SyncConflictResolution;
  enqueueCloudWrite: (op: BatchWriteOp) => void;
}

export interface ProfileReconciliationResult {
  status: 'in_sync' | 'merged_to_local' | 'pushed_to_cloud' | 'unchanged';
  mergedProfileForEvent?: UserProfile;
  hasLocalChanges: boolean;
}

export function reconcileProfileSync({
  userId,
  currentUid,
  nowIso,
  profileReadFailed,
  freshLocalUser,
  remoteProfile,
  resolution,
  enqueueCloudWrite,
}: ProfileReconciliationInput): ProfileReconciliationResult {
  if (profileReadFailed) {
    return { status: 'unchanged', hasLocalChanges: false };
  }

  if (freshLocalUser && remoteProfile) {
    const localTs = extractTimestamp(freshLocalUser);
    const remoteTs = extractTimestamp(remoteProfile);

    if (remoteTs > localTs) {
      if (resolution === 'keep_local') {
        enqueueCloudWrite(buildProfileCloudOp({ ...freshLocalUser, id: currentUid, updatedAt: nowIso }, currentUid));
        return { status: 'pushed_to_cloud', hasLocalChanges: false };
      }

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
      authStorage.saveUsers(rawUsers.map((u) => (u.id === freshLocalUser.id ? mergedUser : u)));
      syncCustomExercisesFromProfile(userId, mergedUser.customExercises);
      syncExerciseGoalsFromProfile(userId, mergedUser.exerciseGoals);
      syncAchievedGoalsFromProfile(userId, mergedUser.achievedGoals);
      syncWeightUnitFromProfile(mergedUser.weightUnit);
      if (localContributedProfileItems) {
        enqueueCloudWrite(buildProfileCloudOp({ ...mergedUser, id: currentUid }, currentUid));
      }
      return {
        status: 'merged_to_local',
        mergedProfileForEvent: mergedUser,
        hasLocalChanges: true,
      };
    }

    if (localTs > remoteTs) {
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
        authStorage.saveUsers(rawUsers.map((u) => (u.id === freshLocalUser.id ? mergedUser : u)));
        syncCustomExercisesFromProfile(userId, mergedUser.customExercises);
        syncExerciseGoalsFromProfile(userId, mergedUser.exerciseGoals);
        syncAchievedGoalsFromProfile(userId, mergedUser.achievedGoals);
        syncWeightUnitFromProfile(mergedUser.weightUnit);
        return {
          status: 'merged_to_local',
          mergedProfileForEvent: mergedUser,
          hasLocalChanges: true,
        };
      }
      enqueueCloudWrite(buildProfileCloudOp({ ...freshLocalUser, id: currentUid }, currentUid));
      return { status: 'pushed_to_cloud', hasLocalChanges: false };
    }

    return { status: 'in_sync', hasLocalChanges: false };
  }

  if (freshLocalUser && !remoteProfile) {
    enqueueCloudWrite(buildProfileCloudOp({ ...freshLocalUser, id: currentUid }, currentUid));
    return { status: 'pushed_to_cloud', hasLocalChanges: false };
  }

  if (!freshLocalUser && remoteProfile) {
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
    return {
      status: 'merged_to_local',
      mergedProfileForEvent: restoredUser,
      hasLocalChanges: true,
    };
  }

  return { status: 'unchanged', hasLocalChanges: false };
}
