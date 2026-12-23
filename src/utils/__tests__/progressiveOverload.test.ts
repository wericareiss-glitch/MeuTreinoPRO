import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  getSmartExerciseRest,
  getOptimalProgressionSuggestion,
} from '../progressiveOverload';
import { Exercise, WorkoutSessionSummary } from '../../types/workout';
import { LANGUAGE_PREF_STORAGE_KEY } from '../i18n';
import { safeStorage } from '../storage';
import { setWeightUnit } from '../weightUnit';

describe('progressiveOverload', () => {
  beforeEach(() => {
    safeStorage.set(LANGUAGE_PREF_STORAGE_KEY, 'pt');
    setWeightUnit('kg');
  });

  afterEach(() => {
    setWeightUnit('kg');
  });

  describe('getSmartExerciseRest', () => {
    it('allocates 150 seconds for heavy lower body compounds', () => {
      const hackSquat: Exercise = {
        id: 'hack_squat_machine',
        name: 'Agachamento Hack',
        category: 'Quadríceps',
        muscleKey: 'quadriceps',
        equip: ['full_gym'],
        profile: 'curto',
        stability: 'Máxima',
        target: 'Quadríceps',
        bio: '',
        cue: '',
      };
      const rest = getSmartExerciseRest(hackSquat);
      expect(rest.restSeconds).toBe(150);
      expect(rest.isCompound).toBe(true);
    });

    it('allocates 120 seconds for upper body compounds', () => {
      const benchPress: Exercise = {
        id: 'smith_bench_press',
        name: 'Supino no Smith',
        category: 'Peito',
        muscleKey: 'chest',
        equip: ['full_gym'],
        profile: 'médio',
        stability: 'Alta',
        target: 'Peitoral Maior',
        bio: '',
        cue: '',
      };
      const rest = getSmartExerciseRest(benchPress);
      expect(rest.restSeconds).toBe(120);
      expect(rest.isCompound).toBe(true);
    });

    it('allocates 90 seconds for cables and supported machines', () => {
      const cableFly: Exercise = {
        id: 'cable_crossover',
        name: 'Crucifixo na Polia',
        category: 'Peito',
        muscleKey: 'chest',
        equip: ['cables_free'],
        profile: 'longo',
        stability: 'Média',
        target: 'Peitoral',
        bio: '',
        cue: '',
      };
      const rest = getSmartExerciseRest(cableFly);
      expect(rest.restSeconds).toBe(90);
      expect(rest.isCompound).toBe(false);
    });

    it('allocates 60 seconds for isolated smaller muscles', () => {
      const bicepCurl: Exercise = {
        id: 'biceps_curl_dumbbell',
        name: 'Rosca Direta com Halteres',
        category: 'Bíceps',
        muscleKey: 'biceps',
        equip: ['dumbbells_only'],
        profile: 'curto',
        stability: 'Livre',
        target: 'Bíceps Braquial',
        bio: '',
        cue: '',
      };
      const rest = getSmartExerciseRest(bicepCurl);
      expect(rest.restSeconds).toBe(60);
      expect(rest.isCompound).toBe(false);
    });
  });

  describe('getOptimalProgressionSuggestion', () => {
    const exercise: Exercise = {
      id: 'smith_bench_press',
      name: 'Supino no Smith',
      category: 'Peito',
      muscleKey: 'chest',
      equip: ['full_gym'],
      profile: 'médio',
      stability: 'Alta',
      target: 'Peitoral Maior',
      bio: '',
      cue: '',
    };

    it('recommends baseline calibration when no previous logs exist', () => {
      const suggestion = getOptimalProgressionSuggestion(
        exercise,
        '8 a 10',
        {},
        {},
        []
      );
      expect(suggestion.status).toBe('baseline');
      expect(suggestion.currentWeight).toBe(0);
    });

    it('suggests load increase (+2.5kg for upper compound) when reps hit ceiling', () => {
      const previousSession: WorkoutSessionSummary = {
        id: 's-1',
        splitName: 'Treino A',
        date: '2026-03-01T10:00:00Z',
        totalVolumeLoadKg: 3000,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Supino no Smith',
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 80, reps: 10 },
              { weight: 80, reps: 10 },
            ],
          },
        ],
      };

      const suggestion = getOptimalProgressionSuggestion(
        exercise,
        '8 a 10',
        {},
        {},
        [previousSession]
      );

      expect(suggestion.status).toBe('progress');
      expect(suggestion.currentWeight).toBe(80);
      expect(suggestion.suggestedWeight).toBe(82.5); // +2.5kg
      expect(suggestion.reason).toContain('Meta batida com folga');
    });

    it('suggests maintaining weight to consolidate reps when below ceiling', () => {
      const previousSession: WorkoutSessionSummary = {
        id: 's-1',
        splitName: 'Treino A',
        date: '2026-03-01T10:00:00Z',
        totalVolumeLoadKg: 3000,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Supino no Smith',
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 80, reps: 8 },
              { weight: 80, reps: 9 },
            ],
          },
        ],
      };

      const suggestion = getOptimalProgressionSuggestion(
        exercise,
        '8 a 10',
        {},
        {},
        [previousSession]
      );

      expect(suggestion.status).toBe('maintain');
      expect(suggestion.suggestedWeight).toBe(80);
      expect(suggestion.reason).toContain('mesma carga antes de subir');
    });

    it('parses hyphenated rep ranges (e.g. "8-10") accurately without treating floor as ceiling', () => {
      const previousSession: WorkoutSessionSummary = {
        id: 's-2',
        splitName: 'Treino A',
        date: '2026-03-01T10:00:00Z',
        totalVolumeLoadKg: 3000,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Supino no Smith',
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 80, reps: 8 },
              { weight: 80, reps: 9 },
            ],
          },
        ],
      };

      const suggestion = getOptimalProgressionSuggestion(
        exercise,
        '8-10',
        {},
        {},
        [previousSession]
      );

      expect(suggestion.status).toBe('maintain');
      expect(suggestion.suggestedWeight).toBe(80);
    });

    it('formats progression actionText and reason in lb when lb unit is active while keeping canonical kg weights', () => {
      setWeightUnit('lb');
      const previousSession: WorkoutSessionSummary = {
        id: 's-lb',
        splitName: 'Treino A',
        date: '2026-03-01T10:00:00Z',
        totalVolumeLoadKg: 3000,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Supino no Smith',
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 80, reps: 10 },
              { weight: 80, reps: 10 },
            ],
          },
        ],
      };

      const suggestion = getOptimalProgressionSuggestion(
        exercise,
        '8 a 10',
        {},
        {},
        [previousSession]
      );

      expect(suggestion.status).toBe('progress');
      expect(suggestion.currentWeight).toBe(80);
      expect(suggestion.suggestedWeight).toBe(82.5);
      expect(suggestion.actionText).toContain('lb');
      expect(suggestion.actionText).not.toContain('kg');
      expect(suggestion.reason).toContain('lb');
    });

    it('triggers a -10% micro-deload after 2 consecutive 1RM drops across 3 sessions', () => {
      const makeSess = (id: string, date: string, weight: number, reps: number): WorkoutSessionSummary => ({
        id,
        splitName: 'Treino A',
        date,
        totalVolumeLoadKg: weight * reps * 2,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Supino no Smith',
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight, reps },
              { weight, reps },
            ],
          },
        ],
      });

      const sessions = [
        makeSess('s-3', '2026-03-15T10:00:00Z', 75, 8),  // most recent (lowest 1RM)
        makeSess('s-2', '2026-03-08T10:00:00Z', 80, 8),  // middle
        makeSess('s-1', '2026-03-01T10:00:00Z', 82.5, 10), // oldest (highest 1RM)
      ];

      const suggestion = getOptimalProgressionSuggestion(exercise, '8-10', {}, {}, sessions);
      expect(suggestion.status).toBe('deload');
      expect(suggestion.suggestedWeight).toBe(67.5);
      expect(suggestion.sessionsAnalyzed).toBe(3);
      expect(suggestion.trendDelta1RMKg).toBeLessThan(0);
      expect(suggestion.reason).toContain('micro-deload');
    });

    it('detects a 3-session plateau when max weight and 1RM stagnate below rep ceiling', () => {
      const makeSess = (id: string, date: string, reps: number): WorkoutSessionSummary => ({
        id,
        splitName: 'Treino A',
        date,
        totalVolumeLoadKg: 80 * reps * 2,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Supino no Smith',
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 80, reps },
              { weight: 80, reps },
            ],
          },
        ],
      });

      const sessions = [
        makeSess('s-3', '2026-03-15T10:00:00Z', 8),
        makeSess('s-2', '2026-03-08T10:00:00Z', 8),
        makeSess('s-1', '2026-03-01T10:00:00Z', 8),
      ];

      const suggestion = getOptimalProgressionSuggestion(exercise, '8-12', {}, {}, sessions);
      expect(suggestion.status).toBe('plateau');
      expect(suggestion.suggestedWeight).toBe(80);
      expect(suggestion.sessionsAnalyzed).toBe(3);
    });

    it('holds weight for clean consolidation when rep ceiling was only hit with all sets to failure', () => {
      const allFailureSession: WorkoutSessionSummary = {
        id: 's-fail',
        splitName: 'Treino A',
        date: '2026-03-15T10:00:00Z',
        totalVolumeLoadKg: 1600,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Supino no Smith',
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 80, reps: 10, setType: 'failure' },
              { weight: 80, reps: 10, setType: 'failure' },
            ],
          },
        ],
      };

      const suggestion = getOptimalProgressionSuggestion(exercise, '8-10', {}, {}, [allFailureSession]);
      expect(suggestion.status).toBe('maintain');
      expect(suggestion.suggestedWeight).toBe(80);
      expect(suggestion.lastSessionAllFailure).toBe(true);
    });

    it('skips warmup-only sessions so they do not falsely trigger micro-deload or plateau', () => {
      const warmupOnlySession: WorkoutSessionSummary = {
        id: 's-warmup',
        splitName: 'Treino A',
        date: '2026-03-20T10:00:00Z',
        totalVolumeLoadKg: 200,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Supino no Smith',
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 40, reps: 5, setType: 'warmup' },
              { weight: 60, reps: 3, setType: 'warmup' },
            ],
          },
        ],
      };
      const workingSession: WorkoutSessionSummary = {
        id: 's-work',
        splitName: 'Treino A',
        date: '2026-03-15T10:00:00Z',
        totalVolumeLoadKg: 1600,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Supino no Smith',
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 80, reps: 10 },
              { weight: 80, reps: 10 },
            ],
          },
        ],
      };

      const suggestion = getOptimalProgressionSuggestion(
        exercise,
        '8-10',
        {},
        {},
        [warmupOnlySession, workingSession]
      );
      expect(suggestion.status).toBe('progress');
      expect(suggestion.currentWeight).toBe(80);
      expect(suggestion.suggestedWeight).toBe(82.5);
      expect(suggestion.sessionsAnalyzed).toBe(1);
    });

    it('guarantees micro-deload strictly reduces light isolation weights (e.g. 2kg steps down to 1kg)', () => {
      const lightIso: Exercise = {
        id: 'lateral_raise_dumbbell',
        name: 'Elevação Lateral',
        category: 'Ombros',
        muscleKey: 'shoulders',
        equip: ['dumbbells_only'],
        profile: 'curto',
        stability: 'Livre',
        target: 'Deltóide Lateral',
        bio: '',
        cue: '',
      };
      const makeLight = (id: string, date: string, weight: number, reps: number): WorkoutSessionSummary => ({
        id,
        splitName: 'Treino B',
        date,
        totalVolumeLoadKg: weight * reps * 2,
        totalSets: 2,
        completedExercises: [
          {
            name: 'Elevação Lateral',
            muscleGroup: 'Ombros',
            muscleKey: 'shoulders',
            sets: [
              { weight, reps },
              { weight, reps },
            ],
          },
        ],
      });

      const sessions = [
        makeLight('l-3', '2026-03-15T10:00:00Z', 2, 10),
        makeLight('l-2', '2026-03-08T10:00:00Z', 3, 12),
        makeLight('l-1', '2026-03-01T10:00:00Z', 4, 15),
      ];

      const suggestion = getOptimalProgressionSuggestion(lightIso, '12-15', {}, {}, sessions);
      expect(suggestion.status).toBe('deload');
      expect(suggestion.suggestedWeight).toBeLessThan(2);
      expect(suggestion.suggestedWeight).toBe(1);
    });
  });
});


