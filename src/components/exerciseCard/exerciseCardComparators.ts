/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { WorkoutLogs } from '../../types/workout';
import type { ExerciseCardProps } from './types';

export function areExerciseLogsEqualForCard(
  exerciseId: string,
  setsCount: number,
  prevLogs: WorkoutLogs,
  nextLogs: WorkoutLogs,
  itemId?: string
): boolean {
  if (prevLogs === nextLogs) return true;
  const maxSets = Math.max(setsCount, 10);
  for (let s = 1; s <= maxSets; s++) {
    const keysToCheck = itemId ? [`${itemId}__${s}`, `${exerciseId}_${s}`] : [`${exerciseId}_${s}`];
    for (const key of keysToCheck) {
      const a = prevLogs[key];
      const b = nextLogs[key];
      if (a === b) continue;
      if (!a || !b) return false;
      if (
        a.weight !== b.weight ||
        a.reps !== b.reps ||
        a.done !== b.done ||
        a.setType !== b.setType
      ) {
        return false;
      }
    }
  }
  return true;
}

export function areExerciseCardPropsEqual(
  prev: ExerciseCardProps,
  next: ExerciseCardProps
): boolean {
  if (
    prev.index !== next.index ||
    prev.canMoveUp !== next.canMoveUp ||
    prev.canMoveDown !== next.canMoveDown ||
    prev.isDragging !== next.isDragging ||
    prev.dragOffsetY !== next.dragOffsetY ||
    prev.isHoldingDrag !== next.isHoldingDrag ||
    prev.isDropTarget !== next.isDropTarget ||
    prev.hideDragHandle !== next.hideDragHandle ||
    prev.disableCardSwipeDelete !== next.disableCardSwipeDelete ||
    prev.sessions !== next.sessions
  ) {
    return false;
  }

  const prevDup = Boolean(
    prev.allWorkoutItems &&
      prev.allWorkoutItems.filter((it) => it.exercise.id === prev.item.exercise.id).length > 1
  );
  const nextDup = Boolean(
    next.allWorkoutItems &&
      next.allWorkoutItems.filter((it) => it.exercise.id === next.item.exercise.id).length > 1
  );
  if (prevDup !== nextDup) {
    return false;
  }

  if (prev.item !== next.item) {
    if (
      prev.item.id !== next.item.id ||
      prev.item.sets !== next.item.sets ||
      prev.item.reps !== next.item.reps ||
      prev.item.rest !== next.item.rest ||
      prev.item.muscleKey !== next.item.muscleKey ||
      prev.item.supersetGroup !== next.item.supersetGroup ||
      prev.item.exercise.id !== next.item.exercise.id ||
      prev.item.exercise.name !== next.item.exercise.name
    ) {
      return false;
    }
  }

  const exId = next.item.exercise.id;
  if (!areExerciseLogsEqualForCard(exId, next.item.sets, prev.logs, next.logs, next.item.id)) {
    return false;
  }
  if (!areExerciseLogsEqualForCard(exId, next.item.sets, prev.history, next.history)) {
    return false;
  }

  return true;
}
