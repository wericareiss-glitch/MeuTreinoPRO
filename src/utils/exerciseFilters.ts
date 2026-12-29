/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Exercise, MuscleGroup } from '../types/workout';
import { EXERCISE_DATABASE } from '../data/exerciseDatabase';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { ALL_MUSCLE_GROUPS } from './auth';
import {
  EquipmentFilterOption,
  getStoredCustomExercises,
  matchesEquipmentFilter,
  normalizeSearchText,
} from './customExercisesStorage';

export {
  getCustomExercisesStorageKey,
  CUSTOM_EXERCISES_UPDATED_EVENT,
  getStoredCustomExercises,
  saveCustomExercise,
  deleteCustomExercise,
  mergeCustomExercises,
  syncCustomExercisesFromProfile,
  EQUIPMENT_FILTERS,
  getEquipmentFilterLabel,
  matchesEquipmentFilter,
  normalizeSearchText,
} from './customExercisesStorage';
export type { EquipmentFilterOption, EquipmentFilterConfig } from './customExercisesStorage';

export function filterExercisesCatalog(params: {
  muscle: MuscleGroup | 'all';
  equipment: EquipmentFilterOption;
  searchQuery: string;
  userId?: string | null;
}): Exercise[] {
  const { muscle, equipment, searchQuery, userId } = params;
  const query = normalizeSearchText(searchQuery.trim());

  const customExercises = getStoredCustomExercises(userId).filter(
    (ex) => muscle === 'all' || ex.muscleKey === muscle
  );

  const builtInPool: Exercise[] =
    muscle === 'all'
      ? ALL_MUSCLE_GROUPS.flatMap((m) => EXERCISE_DATABASE[m] || [])
      : EXERCISE_DATABASE[muscle] || [];

  const seenIds = new Set<string>();
  const pool: Exercise[] = [];
  for (const ex of [...customExercises, ...builtInPool]) {
    if (!ex?.id || seenIds.has(ex.id)) continue;
    seenIds.add(ex.id);
    pool.push(ex);
  }

  return pool.filter((ex) => {
    if (!matchesEquipmentFilter(ex, equipment)) return false;

    if (!query) return true;

    const muscleLabel = normalizeSearchText(MUSCLE_NAMES[ex.muscleKey] || '');
    return (
      normalizeSearchText(ex.name).includes(query) ||
      normalizeSearchText(ex.category).includes(query) ||
      normalizeSearchText(ex.target).includes(query) ||
      normalizeSearchText(ex.profile).includes(query) ||
      normalizeSearchText(ex.notes).includes(query) ||
      muscleLabel.includes(query)
    );
  });
}
