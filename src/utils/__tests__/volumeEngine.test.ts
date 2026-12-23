import { describe, it, expect } from 'vitest';
import {
  getVolumeLandmarks,
  evaluateVolumeZone,
  MUSCLE_VOLUME_LANDMARKS,
  computeWeeklyFractionalVolume,
  getSynergistMusclesForExercise,
  formatFractionalSets,
} from '../volumeEngine';
import { GeneratedWorkoutRoutine, WorkoutItem, WorkoutSessionSummary } from '../../types/workout';

describe('volumeEngine', () => {
  describe('getVolumeLandmarks', () => {
    it('returns correct landmarks for beginner chest', () => {
      const landmarks = getVolumeLandmarks('chest', 'beginner');
      expect(landmarks).toEqual({ mv: 6, mev: 8, mavMin: 10, mavMax: 14, mrv: 18 });
    });

    it('returns correct landmarks for advanced quadriceps', () => {
      const landmarks = getVolumeLandmarks('quadriceps', 'advanced');
      expect(landmarks).toEqual({ mv: 10, mev: 12, mavMin: 16, mavMax: 22, mrv: 26 });
    });

    it('falls back to intermediate when level is not specified', () => {
      const landmarks = getVolumeLandmarks('back');
      expect(landmarks).toEqual(MUSCLE_VOLUME_LANDMARKS.back.intermediate);
    });

    it('handles all muscle groups defined in the system', () => {
      const muscles = Object.keys(MUSCLE_VOLUME_LANDMARKS) as (keyof typeof MUSCLE_VOLUME_LANDMARKS)[];
      muscles.forEach((muscle) => {
        const intermediate = getVolumeLandmarks(muscle, 'intermediate');
        expect(intermediate.mev).toBeGreaterThanOrEqual(intermediate.mv);
        expect(intermediate.mavMin).toBeGreaterThanOrEqual(intermediate.mev);
        expect(intermediate.mavMax).toBeGreaterThanOrEqual(intermediate.mavMin);
        expect(intermediate.mrv).toBeGreaterThan(intermediate.mavMax);
      });
    });
  });

  describe('evaluateVolumeZone', () => {
    const landmarks = { mv: 6, mev: 8, mavMin: 10, mavMax: 16, mrv: 20 };

    it('categorizes sets below MEV as sub_mev', () => {
      const resultPt = evaluateVolumeZone(5, landmarks, 'pt');
      expect(resultPt.zone).toBe('sub_mev');
      expect(resultPt.color).toContain('sky');
      expect(resultPt.percentOfMrv).toBe(25);
      expect(resultPt.recommendation).toContain('Faltam 3 séries');

      const resultEn = evaluateVolumeZone(5, landmarks, 'en');
      expect(resultEn.zone).toBe('sub_mev');
      expect(resultEn.recommendation).toContain('3');

      const resultEs = evaluateVolumeZone(5, landmarks, 'es');
      expect(resultEs.zone).toBe('sub_mev');
      expect(resultEs.recommendation).toContain('3');
    });

    it('categorizes sets between MEV and mavMax as mev_mav (optimal)', () => {
      const resultAtMev = evaluateVolumeZone(8, landmarks, 'pt');
      expect(resultAtMev.zone).toBe('mev_mav');

      const resultAtMid = evaluateVolumeZone(12, landmarks, 'pt');
      expect(resultAtMid.zone).toBe('mev_mav');
      expect(resultAtMid.color).toContain('emerald');

      const resultAtMax = evaluateVolumeZone(16, landmarks, 'pt');
      expect(resultAtMax.zone).toBe('mev_mav');
    });

    it('categorizes sets between mavMax and MRV as mav_mrv (near limit)', () => {
      const result = evaluateVolumeZone(18, landmarks, 'pt');
      expect(result.zone).toBe('mav_mrv');
      expect(result.color).toContain('amber');
      expect(result.percentOfMrv).toBe(90);
    });

    it('categorizes sets above MRV as over_mrv (overtraining)', () => {
      const resultPt = evaluateVolumeZone(22, landmarks, 'pt');
      expect(resultPt.zone).toBe('over_mrv');
      expect(resultPt.color).toContain('rose');
      expect(resultPt.percentOfMrv).toBe(110);
      expect(resultPt.recommendation).toContain('Excedeu o MRV em 2 séries');

      const resultEn = evaluateVolumeZone(22, landmarks, 'en');
      expect(resultEn.zone).toBe('over_mrv');
      expect(resultEn.recommendation).toContain('2');
    });
  });

  describe('fractional synergist volume (+0.5x)', () => {
    it('identifies synergist muscles from curated catalog IDs and heuristics', () => {
      const benchSynergists = getSynergistMusclesForExercise({
        id: 'chest_flat_barbell',
        name: 'Supino Reto com Barra',
        muscleKey: 'chest',
      });
      expect(benchSynergists).toContain('triceps');
      expect(benchSynergists).toContain('shoulders');
      expect(benchSynergists).not.toContain('chest');

      const curlSynergists = getSynergistMusclesForExercise({
        id: 'bi_ez_bar_standing_curl',
        name: 'Rosca Direta Barra W',
        muscleKey: 'biceps',
      });
      expect(curlSynergists).toEqual([]);
    });

    it('computes planned and realized direct + 0.5x synergist sets while ignoring warmups and older weeks', () => {
      const startOfWeekMs = new Date('2026-03-16T00:00:00Z').getTime();

      const routines: GeneratedWorkoutRoutine[] = [
        {
          id: 'r-a',
          letter: 'A',
          name: 'Treino A - Push',
          subtitle: 'Peito e Tríceps',
          split: 'ppl',
          muscleGroups: ['chest', 'triceps'],
          totalSets: 7,
          estimatedMinutes: 45,
          items: [
            {
              id: 'item-bench',
              muscleKey: 'chest',
              sets: 4,
              reps: '8-10',
              rest: 120,
              exercise: {
                id: 'chest_flat_barbell',
                name: 'Supino Reto com Barra',
                category: 'compound',
                muscleKey: 'chest',
                equip: ['full_gym'],
                profile: 'médio',
                stability: 'Alta',
                target: 'Peitoral',
                bio: '',
                cue: '',
              },
            },
            {
              id: 'item-tri',
              muscleKey: 'triceps',
              sets: 3,
              reps: '10-12',
              rest: 60,
              exercise: {
                id: 'tri_pushdown_rope',
                name: 'Tríceps Corda',
                category: 'isolation',
                muscleKey: 'triceps',
                equip: ['cables_free'],
                profile: 'curto',
                stability: 'Alta',
                target: 'Tríceps',
                bio: '',
                cue: '',
              },
            },
          ],
        },
      ];

      const sessions: WorkoutSessionSummary[] = [
        {
          id: 'sess-this-week',
          date: '2026-03-17T10:00:00Z',
          splitName: 'Treino A - Push',
          totalSets: 4,
          totalVolumeLoadKg: 2400,
          completedExercises: [
            {
              exerciseId: 'chest_flat_barbell',
              name: 'Supino Reto com Barra',
              muscleKey: 'chest',
              muscleGroup: 'Peito',
              sets: [
                { weight: 40, reps: 5, setType: 'warmup' }, // ignored!
                { weight: 80, reps: 10 },
                { weight: 80, reps: 10 },
                { weight: 80, reps: 9 },
              ],
            },
          ],
        },
        {
          id: 'sess-last-week',
          date: '2026-03-10T10:00:00Z', // before week start -> ignored!
          splitName: 'Treino A - Push',
          totalSets: 3,
          totalVolumeLoadKg: 2000,
          completedExercises: [
            {
              exerciseId: 'chest_flat_barbell',
              name: 'Supino Reto com Barra',
              muscleKey: 'chest',
              muscleGroup: 'Peito',
              sets: [{ weight: 80, reps: 10 }],
            },
          ],
        },
      ];

      const vol = computeWeeklyFractionalVolume(routines, sessions, { startOfWeekMs });

      // Planned: chest = 4 direct; triceps = 3 direct + (4 * 0.5 = 2) indirect = 5 effective
      expect(vol.chest.plannedDirect).toBe(4);
      expect(vol.triceps.plannedDirect).toBe(3);
      expect(vol.triceps.plannedIndirect).toBe(2);
      expect(vol.triceps.plannedEffective).toBe(5);
      expect(vol.triceps.contributors).toHaveLength(2);
      expect(vol.triceps.contributors[0].role).toBe('primary');
      expect(vol.triceps.contributors[1].role).toBe('synergist');

      // Realized: 3 working sets of bench (warmup ignored, old week ignored) -> chest 3 direct, triceps 1.5 indirect
      expect(vol.chest.realizedDirect).toBe(3);
      expect(vol.triceps.realizedDirect).toBe(0);
      expect(vol.triceps.realizedIndirect).toBe(1.5);
      expect(vol.triceps.realizedEffective).toBe(1.5);
      expect(formatFractionalSets(1.5)).toBe('1.5');
      expect(formatFractionalSets(5)).toBe('5');
    });

    it('includes completed live activeLogs while excluding warmup and unchecked sets', () => {
      const benchItem: WorkoutItem = {
        id: 'item-bench',
        muscleKey: 'chest',
        sets: 3,
        reps: '8-10',
        rest: 120,
        exercise: {
          id: 'chest_flat_barbell',
          name: 'Supino Reto com Barra',
          category: 'compound',
          muscleKey: 'chest',
          equip: ['full_gym'],
          profile: 'médio',
          stability: 'Alta',
          target: 'Peitoral',
          bio: '',
          cue: '',
        },
      };

      const vol = computeWeeklyFractionalVolume([], [], {
        activeItems: [benchItem],
        activeLogs: {
          'item-bench__1': { weight: '40', reps: '5', done: true, setType: 'warmup' },
          'item-bench__2': { weight: '80', reps: '10', done: true, setType: 'working' },
          'item-bench__3': { weight: '80', reps: '10', done: false, setType: 'working' },
        },
      });

      expect(vol.chest.realizedDirect).toBe(1);
      expect(vol.triceps.realizedIndirect).toBe(0.5);
      expect(vol.shoulders.realizedIndirect).toBe(0.5);
    });
  });
});

