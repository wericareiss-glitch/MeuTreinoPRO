import { describe, it, expect } from 'vitest';
import {
  buildShareRoutineUrl,
  decodeRoutineShareToken,
  encodeRoutineShareToken,
  extractSharedRoutineToken,
} from '../routineShare';
import { EXERCISE_DATABASE } from '../../data/exerciseDatabase';
import { GeneratedWorkoutRoutine } from '../../types/workout';

describe('routineShare', () => {
  const catalogEx = EXERCISE_DATABASE.chest[0];
  const sampleRoutine: GeneratedWorkoutRoutine = {
    id: 'routine_share_1',
    letter: 'A',
    name: 'Peito e Tríceps Hipertrofia',
    subtitle: 'Peito · Tríceps',
    split: 'ppl',
    muscleGroups: ['chest', 'triceps'],
    items: [
      {
        id: 'item_1',
        muscleKey: 'chest',
        exercise: catalogEx,
        sets: 4,
        reps: '8-10',
        rest: 90,
      },
      {
        id: 'item_2',
        muscleKey: 'triceps',
        exercise: {
          id: 'custom_triceps_rope',
          name: 'Tríceps Corda Unilateral',
          category: 'Tríceps',
          muscleKey: 'triceps',
          equip: ['cables_free'],
          profile: 'Encurtado',
          stability: 'Alta',
          target: 'Cabeça Lateral',
          bio: 'Personalizado',
          cue: 'Cotovelo fixo',
        },
        sets: 3,
        reps: '12-15',
        rest: 60,
      },
    ],
    totalSets: 7,
    estimatedMinutes: 35,
    isCustom: true,
    periodizationStrategy: 'hypertrophy',
  };

  it('round-trips catalog and custom exercises through compact URL tokens', () => {
    const { url, token } = buildShareRoutineUrl(sampleRoutine, 'https://meutreino.pro/');
    expect(token.length).toBeGreaterThan(20);
    expect(extractSharedRoutineToken(url)).toBe(token);

    const decoded = decodeRoutineShareToken(url);
    expect(decoded).not.toBeNull();
    expect(decoded?.letter).toBe('A');
    expect(decoded?.name).toBe('Peito e Tríceps Hipertrofia');
    expect(decoded?.split).toBe('ppl');
    expect(decoded?.periodizationStrategy).toBe('hypertrophy');
    expect(decoded?.items).toHaveLength(2);
    // Catalog exercise retains full biomechanics metadata
    expect(decoded?.items[0].exercise.id).toBe(catalogEx.id);
    expect(decoded?.items[0].exercise.name).toBe(catalogEx.name);
    expect(decoded?.items[0].sets).toBe(4);
    expect(decoded?.items[0].reps).toBe('8-10');
    // Custom exercise retains name and muscleKey
    expect(decoded?.items[1].exercise.name).toBe('Tríceps Corda Unilateral');
    expect(decoded?.items[1].muscleKey).toBe('triceps');
    expect(decoded?.totalSets).toBe(7);
  });

  it('rejects invalid, empty, or corrupted tokens cleanly', () => {
    expect(decodeRoutineShareToken('')).toBeNull();
    expect(decodeRoutineShareToken('not-valid-base64!!!')).toBeNull();
    expect(decodeRoutineShareToken(btoa(JSON.stringify({ v: 99, i: [] })))).toBeNull();
    expect(decodeRoutineShareToken(btoa(JSON.stringify({ v: 1, i: [] })))).toBeNull();
  });

  it('supports direct token encoding without wrapper URL', () => {
    const token = encodeRoutineShareToken(sampleRoutine);
    const decoded = decodeRoutineShareToken(token);
    expect(decoded?.items).toHaveLength(2);
    expect(decoded?.isCustom).toBe(true);
  });
});
