/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Exercise, MuscleGroup } from '../types/workout';

const nameToIdMap = new Map<string, string>();
const nameToIdsMap = new Map<string, string[]>();

/**
 * Registers the exercise catalog for optional name -> ID lookups without forcing
 * consumers like sessionRebuilder or prEngine to statically import the full 75 KB database.
 */
export function registerExerciseCatalog(
  catalog: Record<MuscleGroup, Exercise[]>
): void {
  if (nameToIdMap.size > 0) return;
  for (const muscleExercises of Object.values(catalog)) {
    for (const entry of muscleExercises) {
      if (entry?.name && entry?.id) {
        const key = entry.name.trim().toLowerCase();
        if (!nameToIdMap.has(key)) {
          nameToIdMap.set(key, entry.id);
        }
        const list = nameToIdsMap.get(key);
        if (list) {
          if (!list.includes(entry.id)) list.push(entry.id);
        } else {
          nameToIdsMap.set(key, [entry.id]);
        }
      }
    }
  }
}

export function lookupCatalogExerciseIdByName(normalizedName: string): string | undefined {
  return nameToIdMap.get(normalizedName);
}

export function lookupCatalogExerciseIdsByName(normalizedName: string): string[] {
  return nameToIdsMap.get(normalizedName) || [];
}
