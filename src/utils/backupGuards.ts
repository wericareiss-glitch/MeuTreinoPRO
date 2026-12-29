/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AchievedGoalMilestone,
  Exercise,
  GeneratedWorkoutRoutine,
  NutritionPlan,
  WorkoutSessionSummary,
} from '../types/workout';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isValidCustomExercise(value: unknown): value is Exercise {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0
  );
}

export function isValidAchievedGoalMilestone(value: unknown): value is AchievedGoalMilestone {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.exerciseName === 'string' &&
    typeof value.achievedAt === 'string'
  );
}

export function isValidNutritionPlan(value: unknown): value is NutritionPlan {
  if (!isRecord(value)) return false;
  return (
    typeof value.targetCalories === 'number' &&
    Number.isFinite(value.targetCalories) &&
    value.targetCalories > 0 &&
    typeof value.proteinGrams === 'number' &&
    Number.isFinite(value.proteinGrams) &&
    typeof value.carbsGrams === 'number' &&
    Number.isFinite(value.carbsGrams) &&
    typeof value.fatsGrams === 'number' &&
    Number.isFinite(value.fatsGrams)
  );
}

export function isValidWorkoutRoutineRecord(value: unknown): value is GeneratedWorkoutRoutine {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    Array.isArray(value.items)
  );
}

export function isValidWorkoutSessionRecord(value: unknown): value is WorkoutSessionSummary {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.trim().length > 0
  );
}
