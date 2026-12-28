/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Exercise, MuscleGroup } from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { ALL_MUSCLE_GROUPS } from './auth';
import { safeStorage } from './storage';

const LEGACY_CUSTOM_EXERCISES_KEY = 'mtp_custom_exercises';
const ACTIVE_USER_STORAGE_KEY = 'alex_active_user_id';

export function getCustomExercisesStorageKey(userId?: string | null): string {
  const uid = userId || safeStorage.get<string | null>(ACTIVE_USER_STORAGE_KEY, null);
  return uid ? `alex_u_${uid}_custom_exercises` : LEGACY_CUSTOM_EXERCISES_KEY;
}

export const CUSTOM_EXERCISES_UPDATED_EVENT = 'meutreino:custom-exercises-updated';

function emitCustomExercisesUpdated(userId?: string | null, exercises?: Exercise[]) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(CUSTOM_EXERCISES_UPDATED_EVENT, {
        detail: { userId: userId || null, exercises: exercises || [] },
      })
    );
  }
}

export function getStoredCustomExercises(userId?: string | null): Exercise[] {
  const key = getCustomExercisesStorageKey(userId);
  const list = safeStorage.get<Exercise[]>(key, []);
  if (Array.isArray(list) && list.length > 0) {
    return list.map((ex) => ({ ...ex, isCustom: true }));
  }
  if (key !== LEGACY_CUSTOM_EXERCISES_KEY) {
    const legacy = safeStorage.get<Exercise[]>(LEGACY_CUSTOM_EXERCISES_KEY, []);
    if (Array.isArray(legacy) && legacy.length > 0) {
      const normalized = legacy.map((ex) => ({ ...ex, isCustom: true }));
      safeStorage.set(key, normalized);
      safeStorage.remove(LEGACY_CUSTOM_EXERCISES_KEY);
      return normalized;
    }
  }
  return Array.isArray(list) ? list.map((ex) => ({ ...ex, isCustom: true })) : [];
}

export function saveCustomExercise(exercise: Exercise, userId?: string | null): Exercise[] {
  const key = getCustomExercisesStorageKey(userId);
  const existing = getStoredCustomExercises(userId);
  const trimmedName = (exercise?.name || '').trim();
  if (!trimmedName) return existing;
  const normalizedName = trimmedName.toLowerCase();
  const normalizedExercise: Exercise = {
    ...exercise,
    name: trimmedName,
    isCustom: true,
    notes: exercise.notes?.trim() || undefined,
    cue: exercise.cue?.trim() || exercise.notes?.trim() || 'Mantenha controle na fase excêntrica e amplitude completa.',
  };
  const filtered = existing.filter(
    (ex) => ex.id !== normalizedExercise.id && ex.name.trim().toLowerCase() !== normalizedName
  );
  const updated = [normalizedExercise, ...filtered].slice(0, 100);
  safeStorage.set(key, updated);
  emitCustomExercisesUpdated(userId, updated);
  return updated;
}

export function deleteCustomExercise(exerciseId: string, userId?: string | null): Exercise[] {
  const key = getCustomExercisesStorageKey(userId);
  const existing = getStoredCustomExercises(userId);
  const updated = existing.filter((ex) => ex.id !== exerciseId);
  safeStorage.set(key, updated);
  emitCustomExercisesUpdated(userId, updated);
  return updated;
}

export function mergeCustomExercises(primary: Exercise[] = [], secondary: Exercise[] = []): Exercise[] {
  const result: Exercise[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  for (const item of [...primary, ...secondary]) {
    if (!item || !item.id || !item.name?.trim()) continue;
    const normName = item.name.trim().toLowerCase();
    if (seenIds.has(item.id) || seenNames.has(normName)) continue;
    seenIds.add(item.id);
    seenNames.add(normName);
    result.push({ ...item, name: item.name.trim(), isCustom: true });
    if (result.length >= 100) break;
  }
  return result;
}

export function syncCustomExercisesFromProfile(
  userId?: string | null,
  profileExercises?: Exercise[]
): Exercise[] {
  const key = getCustomExercisesStorageKey(userId);
  const local = getStoredCustomExercises(userId);
  const remote = Array.isArray(profileExercises) ? profileExercises : [];
  const merged = remote.length > 0 ? mergeCustomExercises(remote, local) : local;
  if (merged.length > 0 || remote.length > 0) {
    safeStorage.set(key, merged);
    emitCustomExercisesUpdated(userId, merged);
  }
  return merged;
}

export type EquipmentFilterOption =
  | 'all'
  | 'machine'
  | 'dumbbell'
  | 'barbell'
  | 'cable'
  | 'bodyweight';

export interface EquipmentFilterConfig {
  id: EquipmentFilterOption;
  label: string;
}

export const EQUIPMENT_FILTERS: EquipmentFilterConfig[] = [
  { id: 'all', label: 'Todos' },
  { id: 'machine', label: 'Máquinas' },
  { id: 'dumbbell', label: 'Halteres' },
  { id: 'barbell', label: 'Barras' },
  { id: 'cable', label: 'Cabos / Polia' },
  { id: 'bodyweight', label: 'Peso do Corpo' },
];

const EQUIPMENT_FILTER_LABELS: Record<
  EquipmentFilterOption,
  { pt: string; en: string; es: string }
> = {
  all: { pt: 'Todos', en: 'All', es: 'Todos' },
  machine: { pt: 'Máquinas', en: 'Machines', es: 'Máquinas' },
  dumbbell: { pt: 'Halteres', en: 'Dumbbells', es: 'Mancuernas' },
  barbell: { pt: 'Barras', en: 'Barbells', es: 'Barras' },
  cable: { pt: 'Cabos / Polia', en: 'Cables / Pulley', es: 'Cables / Polea' },
  bodyweight: { pt: 'Peso do Corpo', en: 'Bodyweight', es: 'Peso Corporal' },
};

export function getEquipmentFilterLabel(
  id: EquipmentFilterOption,
  lang: 'pt' | 'en' | 'es' = 'pt'
): string {
  return EQUIPMENT_FILTER_LABELS[id]?.[lang] || EQUIPMENT_FILTER_LABELS[id]?.pt || id;
}

export function matchesEquipmentFilter(
  exercise: Exercise,
  filter: EquipmentFilterOption
): boolean {
  if (filter === 'all') return true;

  const cat = (exercise.category || '').toLowerCase();
  const name = (exercise.name || '').toLowerCase();

  switch (filter) {
    case 'machine':
      return (
        cat.includes('máquina') ||
        cat.includes('maquina') ||
        cat.includes('machine') ||
        cat.includes('smith')
      );
    case 'dumbbell':
      return cat.includes('halter') || cat.includes('dumbbell') || cat.includes('mancuerna');
    case 'barbell':
      return cat.includes('barra') || cat.includes('barbell');
    case 'cable':
      return cat.includes('cabo') || cat.includes('polia') || cat.includes('cable') || cat.includes('polea');
    case 'bodyweight':
      return (
        cat.includes('livre') ||
        cat.includes('corporal') ||
        cat.includes('bodyweight') ||
        name.includes('barra fixa') ||
        name.includes('chin-up') ||
        name.includes('pull-up') ||
        name.includes('paralelas') ||
        name.includes('flexão') ||
        name.includes('push-up') ||
        name.includes('prancha') ||
        name.includes('plank') ||
        name.includes('roda abdominal')
      );
    default:
      return true;
  }
}

export function normalizeSearchText(str?: string | null): string {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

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
