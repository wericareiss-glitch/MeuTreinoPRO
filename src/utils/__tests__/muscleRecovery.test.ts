import { describe, it, expect } from 'vitest';
import {
  ALL_MUSCLE_GROUPS,
  calculateMuscleRecovery,
  rankRoutinesByRecovery,
} from '../muscleRecovery';
import { GeneratedWorkoutRoutine, WorkoutSessionSummary } from '../../types/workout';

const HOUR_MS = 3600 * 1000;

function makeSessionAt(
  hoursAgo: number,
  nowMs: number,
  completedExercises: WorkoutSessionSummary['completedExercises']
): WorkoutSessionSummary {
  return {
    id: `sess_${hoursAgo}`,
    date: new Date(nowMs - hoursAgo * HOUR_MS).toISOString(),
    splitName: 'Treino Teste',
    totalSets: completedExercises.reduce((sum, ex) => sum + ex.sets.length, 0),
    totalVolumeLoadKg: 3000,
    completedExercises,
  };
}

describe('muscleRecovery', () => {
  const nowMs = new Date('2026-06-15T12:00:00Z').getTime();

  it('marks all 11 muscle groups as 100% ready when there are no recent sessions', () => {
    const snapshot = calculateMuscleRecovery([], nowMs);

    expect(snapshot.hasRecentTraining).toBe(false);
    expect(snapshot.orderedMuscles).toHaveLength(ALL_MUSCLE_GROUPS.length);
    expect(snapshot.readyCount).toBe(ALL_MUSCLE_GROUPS.length);
    expect(snapshot.recoveringCount).toBe(0);
    expect(snapshot.fatiguedCount).toBe(0);
    expect(snapshot.byMuscle.quadriceps.recoveryPercent).toBe(100);
    expect(snapshot.byMuscle.quadriceps.estimatedReadyInHours).toBe(0);
  });

  it('tracks fatigue decay across 12h (fatigued), 48h (recovering), and 72h (ready) for quadriceps', () => {
    const heavyQuadExercises: WorkoutSessionSummary['completedExercises'] = [
      {
        exerciseId: 'hack_squat',
        name: 'Agachamento Hack',
        muscleKey: 'quadriceps',
        muscleGroup: 'Quadríceps',
        sets: [
          { weight: 100, reps: 10 },
          { weight: 100, reps: 10 },
          { weight: 100, reps: 10 },
          { weight: 100, reps: 10 },
          { weight: 100, reps: 10 },
          { weight: 100, reps: 10 },
          { weight: 100, reps: 10 },
          { weight: 100, reps: 10 },
        ],
      },
    ];

    const at12h = calculateMuscleRecovery([makeSessionAt(12, nowMs, heavyQuadExercises)], nowMs);
    expect(at12h.hasRecentTraining).toBe(true);
    expect(at12h.byMuscle.quadriceps.status).toBe('fatigued');
    expect(at12h.byMuscle.quadriceps.recoveryPercent).toBeLessThan(50);
    expect(at12h.byMuscle.quadriceps.estimatedReadyInHours).toBeGreaterThan(24);
    expect(at12h.byMuscle.chest.status).toBe('ready');

    const at48h = calculateMuscleRecovery([makeSessionAt(48, nowMs, heavyQuadExercises)], nowMs);
    expect(at48h.byMuscle.quadriceps.status).toBe('recovering');
    expect(at48h.byMuscle.quadriceps.recoveryPercent).toBeGreaterThanOrEqual(50);
    expect(at48h.byMuscle.quadriceps.recoveryPercent).toBeLessThan(85);

    const at72h = calculateMuscleRecovery([makeSessionAt(72, nowMs, heavyQuadExercises)], nowMs);
    expect(at72h.byMuscle.quadriceps.status).toBe('ready');
    expect(at72h.byMuscle.quadriceps.recoveryPercent).toBe(100);
    expect(at72h.byMuscle.quadriceps.estimatedReadyInHours).toBe(0);
  });

  it('applies greater fatigue when working sets are taken to failure (RIR 0) vs easy reserve (RIR 3)', () => {
    const rir0Session = makeSessionAt(12, nowMs, [
      {
        name: 'Supino Reto',
        muscleKey: 'chest',
        muscleGroup: 'Peito',
        sets: [
          { weight: 80, reps: 10, rir: 0 },
          { weight: 80, reps: 10, rir: 0 },
          { weight: 80, reps: 10, rir: 0 },
          { weight: 80, reps: 10, rir: 0 },
        ],
      },
    ]);

    const rir3Session = makeSessionAt(12, nowMs, [
      {
        name: 'Supino Reto',
        muscleKey: 'chest',
        muscleGroup: 'Peito',
        sets: [
          { weight: 80, reps: 10, rir: 3 },
          { weight: 80, reps: 10, rir: 3 },
          { weight: 80, reps: 10, rir: 3 },
          { weight: 80, reps: 10, rir: 3 },
        ],
      },
    ]);

    const snap0 = calculateMuscleRecovery([rir0Session], nowMs);
    const snap3 = calculateMuscleRecovery([rir3Session], nowMs);

    expect(snap0.byMuscle.chest.recoveryPercent).toBeLessThan(snap3.byMuscle.chest.recoveryPercent);
  });

  it('ignores warmup sets and conditioning sessions', () => {
    const sess = makeSessionAt(6, nowMs, [
      {
        name: 'Supino Reto',
        muscleKey: 'chest',
        muscleGroup: 'Peito',
        sets: [
          { weight: 40, reps: 12, setType: 'warmup' },
          { weight: 50, reps: 8, setType: 'warmup' },
        ],
      },
      {
        exerciseId: 'conditioning_tabata',
        name: 'Tabata',
        muscleGroup: 'Cardio & HIIT',
        sets: [{ weight: 0, reps: 20 }],
      },
    ]);

    const snap = calculateMuscleRecovery([sess], nowMs);
    expect(snap.hasRecentTraining).toBe(false);
    expect(snap.readyCount).toBe(ALL_MUSCLE_GROUPS.length);
  });

  it('ranks rested routines ahead of routines targeting fatigued muscles', () => {
    const legSession = makeSessionAt(10, nowMs, [
      {
        name: 'Agachamento Livre',
        muscleKey: 'quadriceps',
        muscleGroup: 'Quadríceps',
        sets: Array.from({ length: 6 }, () => ({ weight: 100, reps: 8 })),
      },
      {
        name: 'Stiff',
        muscleKey: 'hamstrings',
        muscleGroup: 'Posterior',
        sets: Array.from({ length: 5 }, () => ({ weight: 80, reps: 10 })),
      },
    ]);

    const snapshot = calculateMuscleRecovery([legSession], nowMs);

    const routines: GeneratedWorkoutRoutine[] = [
      {
        id: 'r-legs',
        letter: 'A',
        name: 'Inferiores',
        subtitle: 'Quadríceps e Posterior',
        split: 'upper_lower',
        muscleGroups: ['quadriceps', 'hamstrings', 'glutes'],
        items: [],
        totalSets: 16,
        estimatedMinutes: 55,
      },
      {
        id: 'r-upper',
        letter: 'B',
        name: 'Superiores',
        subtitle: 'Peito, Costas e Ombros',
        split: 'upper_lower',
        muscleGroups: ['chest', 'back', 'shoulders'],
        items: [],
        totalSets: 16,
        estimatedMinutes: 55,
      },
    ];

    const ranked = rankRoutinesByRecovery(routines, snapshot);
    expect(ranked[0].routine.id).toBe('r-upper');
    expect(ranked[0].avgRecoveryPercent).toBe(100);
    expect(ranked[0].status).toBe('optimal');
    expect(ranked[1].routine.id).toBe('r-legs');
    expect(ranked[1].status).toBe('fatigued');
    expect(ranked[1].fatiguedMuscles).toContain('quadriceps');
  });
});
