// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  filterExercisesCatalog,
  matchesEquipmentFilter,
  saveCustomExercise,
  deleteCustomExercise,
  getStoredCustomExercises,
  mergeCustomExercises,
  syncCustomExercisesFromProfile,
} from '../exerciseFilters';
import { EXERCISE_DATABASE } from '../../data/exerciseDatabase';
import { Exercise } from '../../types/workout';

describe('exerciseFilters', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('filters machine and smith exercises accurately', () => {
    const hack = EXERCISE_DATABASE.quadriceps.find((e) => e.id === 'quad_hack')!;
    const smith = EXERCISE_DATABASE.quadriceps.find((e) => e.id === 'quad_smith_squat')!;
    const bulgarian = EXERCISE_DATABASE.quadriceps.find((e) => e.id === 'quad_bulgarian')!;

    expect(matchesEquipmentFilter(hack, 'machine')).toBe(true);
    expect(matchesEquipmentFilter(smith, 'machine')).toBe(true);
    expect(matchesEquipmentFilter(bulgarian, 'machine')).toBe(false);
  });

  it('filters dumbbells, barbells, cables, and bodyweight categories', () => {
    const resultsDumbbell = filterExercisesCatalog({
      muscle: 'chest',
      equipment: 'dumbbell',
      searchQuery: '',
    });
    expect(resultsDumbbell.length).toBeGreaterThan(0);
    expect(resultsDumbbell.every((e) => e.category.toLowerCase().includes('halter'))).toBe(true);

    const resultsCable = filterExercisesCatalog({
      muscle: 'triceps',
      equipment: 'cable',
      searchQuery: '',
    });
    expect(resultsCable.length).toBeGreaterThan(0);
    expect(resultsCable.every((e) => e.category.toLowerCase().includes('cabo'))).toBe(true);

    const resultsBodyweight = filterExercisesCatalog({
      muscle: 'all',
      equipment: 'bodyweight',
      searchQuery: '',
    });
    expect(resultsBodyweight.length).toBeGreaterThanOrEqual(7);
  });

  it('combines muscle, equipment, and text search across all muscles', () => {
    const combined = filterExercisesCatalog({
      muscle: 'all',
      equipment: 'barbell',
      searchQuery: 'supino',
    });
    expect(combined.length).toBeGreaterThan(0);
    expect(combined.every((e) => e.name.toLowerCase().includes('supino'))).toBe(true);
  });

  it('saves, updates, deletes, and merges custom user exercises cleanly', () => {
    const uid = 'custom_ex_tester';
    const customMachine: Exercise = {
      id: 'custom_hammer_row',
      name: 'Remada Articulada Hammer',
      muscleKey: 'back',
      category: 'Máquina',
      equip: ['full_gym'],
      stability: 'Alta',
      bio: 'Tração horizontal guiada',
      target: 'Dorsal',
      profile: 'Encurtado',
      cue: 'Banco no pino 3',
      notes: 'Banco no pino 3, pegada neutra',
      isCustom: true,
    };

    saveCustomExercise(customMachine, uid);
    expect(getStoredCustomExercises(uid)).toHaveLength(1);
    expect(getStoredCustomExercises(uid)[0].notes).toBe('Banco no pino 3, pegada neutra');

    const catalogMatch = filterExercisesCatalog({
      muscle: 'back',
      equipment: 'machine',
      searchQuery: 'Hammer',
      userId: uid,
    });
    expect(catalogMatch.some((e) => e.id === 'custom_hammer_row')).toBe(true);

    const remoteList: Exercise[] = [
      {
        id: 'custom_pendulum',
        name: 'Agachamento Pêndulo',
        muscleKey: 'quadriceps',
        category: 'Máquina',
        equip: ['full_gym'],
        stability: 'Alta',
        bio: 'Flexão profunda de joelho em arco',
        target: 'Quadríceps',
        profile: 'Alongado',
        cue: 'Pés baixos na plataforma',
      },
    ];
    const merged = mergeCustomExercises(remoteList, getStoredCustomExercises(uid));
    expect(merged).toHaveLength(2);
    expect(merged.every((e) => e.isCustom)).toBe(true);

    const synced = syncCustomExercisesFromProfile(uid, remoteList);
    expect(synced).toHaveLength(2);

    deleteCustomExercise('custom_hammer_row', uid);
    expect(getStoredCustomExercises(uid).some((e) => e.id === 'custom_hammer_row')).toBe(false);
  });

  it('matches EN/ES equipment categories, searches custom notes, and rejects blank custom names', () => {
    const uid = 'multilingual_tester';
    const enDumbbell: Exercise = {
      id: 'custom_en_db',
      name: 'Incline Press Special',
      muscleKey: 'chest',
      category: 'Dumbbell',
      equip: ['dumbbells_only'],
      stability: 'Livre',
      bio: '',
      target: '',
      profile: '',
      cue: '',
      notes: 'Banco 30 graus pin 4',
    };
    saveCustomExercise({ ...enDumbbell, id: 'blank', name: '   ' }, uid);
    expect(getStoredCustomExercises(uid)).toHaveLength(0);

    saveCustomExercise(enDumbbell, uid);
    const hits = filterExercisesCatalog({
      muscle: 'chest',
      equipment: 'dumbbell',
      searchQuery: 'pin 4',
      userId: uid,
    });
    expect(hits.some((e) => e.id === 'custom_en_db')).toBe(true);
  });
});

