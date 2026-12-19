import { describe, it, expect } from 'vitest';
import { EXERCISE_DATABASE } from '../../data/exerciseDatabase';
import { Exercise, MuscleGroup } from '../../types/workout';
import {
  getExerciseAnatomy,
  getRecommendedTempo,
  parseExecutionSteps,
} from '../exerciseAnatomy';

const ALL_MUSCLE_KEYS: MuscleGroup[] = [
  'quadriceps',
  'hamstrings',
  'glutes',
  'calves',
  'chest',
  'back',
  'shoulders',
  'rear_delts',
  'triceps',
  'biceps',
  'abs',
];

describe('exerciseAnatomy engine', () => {
  it('resolves valid anatomy profiles for every exercise in the 130-exercise catalog', () => {
    const allExercises = Object.values(EXERCISE_DATABASE).flat();
    expect(allExercises.length).toBeGreaterThanOrEqual(120);

    for (const exercise of allExercises) {
      const profile = getExerciseAnatomy(exercise);

      expect(ALL_MUSCLE_KEYS).toContain(profile.primary);
      expect(profile.primary).toBe(exercise.muscleKey);
      expect(profile.secondary).not.toContain(profile.primary);
      expect(new Set(profile.secondary).size).toBe(profile.secondary.length);
      for (const sec of profile.secondary) {
        expect(ALL_MUSCLE_KEYS).toContain(sec);
      }

      expect(['front', 'back']).toContain(profile.defaultView);
      expect(profile.visibleSides.length).toBeGreaterThanOrEqual(1);
      expect(profile.executionSteps.length).toBeGreaterThanOrEqual(1);
      expect(profile.tempo.code).toMatch(/^\d-\d-\d-\d$/);
      expect(profile.breathingPt.length).toBeGreaterThan(10);
      expect(profile.breathingEn.length).toBeGreaterThan(10);
      expect(profile.breathingEs.length).toBeGreaterThan(10);
    }
  });

  it('maps primary and synergist muscles accurately for benchmark compound and isolation movements', () => {
    const findEx = (id: string): Exercise => {
      const found = Object.values(EXERCISE_DATABASE)
        .flat()
        .find((ex) => ex.id === id);
      if (!found) throw new Error(`Exercise ${id} not found`);
      return found;
    };

    const bench = getExerciseAnatomy(findEx('chest_flat_barbell'));
    expect(bench.primary).toBe('chest');
    expect(bench.secondary).toEqual(['triceps', 'shoulders']);
    expect(bench.defaultView).toBe('front');
    expect(bench.isCompound).toBe(true);

    const legExt = getExerciseAnatomy(findEx('quad_extensora'));
    expect(legExt.primary).toBe('quadriceps');
    expect(legExt.secondary).toEqual([]);
    expect(legExt.isCompound).toBe(false);

    const rdl = getExerciseAnatomy(findEx('ham_rdl_barbell'));
    expect(rdl.primary).toBe('hamstrings');
    expect(rdl.secondary).toContain('glutes');
    expect(rdl.secondary).toContain('back');
    expect(rdl.defaultView).toBe('back');

    const row = getExerciseAnatomy(findEx('back_seated_cable_row'));
    expect(row.primary).toBe('back');
    expect(row.secondary).toContain('biceps');
    expect(row.secondary).toContain('rear_delts');
    expect(row.defaultView).toBe('back');

    const lateralRaise = getExerciseAnatomy(findEx('sh_db_lateral'));
    expect(lateralRaise.primary).toBe('shoulders');
    expect(lateralRaise.secondary).toEqual([]);
  });

  it('infers synergists gracefully for user-created custom exercises in PT, EN, and ES', () => {
    const customInclinePress: Exercise = {
      id: 'custom_123',
      name: 'Incline Dumbbell Press',
      category: 'compound',
      muscleKey: 'chest',
      equip: ['dumbbells_only'],
      profile: 'Alongamento',
      stability: 'Média',
      target: 'Peitoral Superior',
      bio: 'Custom exercise.',
      cue: 'Set bench to 30 degrees. Lower with control. Press smoothly to the top.',
    };

    const profile = getExerciseAnatomy(customInclinePress);
    expect(profile.primary).toBe('chest');
    expect(profile.secondary).toEqual(['triceps', 'shoulders']);
    expect(profile.executionSteps).toHaveLength(3);
    expect(profile.tempo.code).toBe('3-1-1-0');
  });

  it('parses execution cues and maps resistance profiles to tempo codes cleanly', () => {
    expect(parseExecutionSteps('')).toEqual([]);
    expect(parseExecutionSteps('Passo 1 completo. Passo 2 com calma.')).toEqual([
      'Passo 1 completo.',
      'Passo 2 com calma.',
    ]);

    expect(getRecommendedTempo('Alongamento Máximo').code).toBe('3-1-1-0');
    expect(getRecommendedTempo('Encurtamento Total').code).toBe('2-0-1-1');
    expect(getRecommendedTempo('Tensão Contínua').code).toBe('2-0-2-0');
    expect(getRecommendedTempo('Isometria Anti-Extensão').code).toBe('2-2-2-0');
  });
});
