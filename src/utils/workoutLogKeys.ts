/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutItem, WorkoutLogs } from '../types/workout';

/**
 * Generates a collision-free active-session log key scoped to the specific WorkoutItem instance.
 * Prevents collisions when the same exercise appears more than once in the same workout.
 */
export function getWorkoutSetLogKey(item: Pick<WorkoutItem, 'id' | 'exercise'>, setNum: number): string {
  return item.id ? `${item.id}__${setNum}` : `${item.exercise.id}_${setNum}`;
}

/**
 * Legacy / cross-session history key scoped by exerciseId.
 */
export function getLegacySetLogKey(exerciseId: string, setNum: number): string {
  return `${exerciseId}_${setNum}`;
}

/**
 * Resolves a set log entry for a WorkoutItem, preferring the item-scoped key and
 * falling back to legacy `${exerciseId}_${setNum}` keys for backwards compatibility.
 */
export function getWorkoutSetLog(
  logs: WorkoutLogs,
  item: Pick<WorkoutItem, 'id' | 'exercise'>,
  setNum: number
): WorkoutLogs[string] | undefined {
  const itemKey = getWorkoutSetLogKey(item, setNum);
  if (logs[itemKey] !== undefined) {
    return logs[itemKey];
  }
  const legacyKey = getLegacySetLogKey(item.exercise.id, setNum);
  return logs[legacyKey];
}

/**
 * Resolves which WorkoutItem index owns a given logKey (supports both `${item.id}__${setNum}` and legacy `${exercise.id}_${setNum}`).
 */
export function findWorkoutItemIndexByLogKey(items: WorkoutItem[], logKey: string): number {
  const itemSepIdx = logKey.lastIndexOf('__');
  if (itemSepIdx > 0) {
    const itemId = logKey.slice(0, itemSepIdx);
    const byIdIdx = items.findIndex((it) => it.id === itemId);
    if (byIdIdx >= 0) return byIdIdx;
  }
  const legacySepIdx = logKey.lastIndexOf('_');
  if (legacySepIdx > 0) {
    const exId = logKey.slice(0, legacySepIdx);
    return items.findIndex((it) => it.exercise.id === exId);
  }
  return -1;
}
