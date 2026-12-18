import { describe, it, expect } from 'vitest';
import {
  computeWeeklyConditioningStats,
  isConditioningExercise,
  isConditioningSession,
} from '../conditioningFilter';
import { WorkoutSessionSummary } from '../../types/workout';

describe('conditioningFilter', () => {
  it('detects Cardio & HIIT exercises while preserving bodyweight strength exercises', () => {
    expect(
      isConditioningExercise({
        exerciseId: 'conditioning_tabata',
        name: 'HIIT Tabata · 8 rounds',
        muscleGroup: 'Cardio & Condicionamento',
        sets: [{ weight: 0, reps: 20 }],
      })
    ).toBe(true);

    expect(
      isConditioningExercise({
        exerciseId: 'back_pullup',
        name: 'Barra Fixa',
        muscleKey: 'back',
        muscleGroup: 'Costas',
        sets: [{ weight: 0, reps: 10 }],
      })
    ).toBe(false);
  });

  it('summarizes weekly conditioning sessions and minutes accurately', () => {
    const ref = new Date('2026-04-09T12:00:00.000Z'); // Thursday
    const sessions: WorkoutSessionSummary[] = [
      {
        id: 'hiit_1',
        date: '2026-04-07T10:00:00.000Z', // Tuesday (this week)
        splitName: 'HIIT Tabata · 8 rounds',
        durationMinutes: 12,
        totalSets: 8,
        totalVolumeLoadKg: 0,
        completedExercises: [
          {
            exerciseId: 'conditioning_tabata',
            name: 'HIIT Tabata · 8 rounds',
            muscleGroup: 'Cardio & Condicionamento',
            sets: [{ weight: 0, reps: 20 }],
          },
        ],
      },
      {
        id: 'hiit_2',
        date: '2026-04-08T18:00:00.000Z', // Wednesday (this week)
        splitName: 'Cardio Bike · 25 min',
        durationMinutes: 25,
        totalSets: 1,
        totalVolumeLoadKg: 0,
        completedExercises: [
          {
            exerciseId: 'conditioning_cardio',
            name: 'Cardio Bike · 25 min',
            muscleGroup: 'Cardio & Condicionamento',
            sets: [{ weight: 0, reps: 25 }],
          },
        ],
      },
      {
        id: 'hiit_old',
        date: '2026-03-20T10:00:00.000Z', // Previous month
        splitName: 'EMOM · 10×60s',
        durationMinutes: 10,
        totalSets: 10,
        totalVolumeLoadKg: 0,
        completedExercises: [
          {
            exerciseId: 'conditioning_emom',
            name: 'EMOM · 10×60s',
            muscleGroup: 'Cardio & Condicionamento',
            sets: [{ weight: 0, reps: 60 }],
          },
        ],
      },
      {
        id: 'strength_1',
        date: '2026-04-08T08:00:00.000Z',
        splitName: 'A — Peito',
        durationMinutes: 50,
        totalSets: 12,
        totalVolumeLoadKg: 6000,
        completedExercises: [
          {
            exerciseId: 'chest_bench',
            name: 'Supino Reto',
            muscleKey: 'chest',
            muscleGroup: 'Peito',
            sets: [{ weight: 80, reps: 10 }],
          },
        ],
      },
    ];

    expect(isConditioningSession(sessions[0])).toBe(true);
    expect(isConditioningSession(sessions[3])).toBe(false);
    expect(computeWeeklyConditioningStats(sessions, ref)).toEqual({
      sessionsCount: 2,
      totalMinutes: 37,
    });
  });

  it('excludes conditioning sessions when rebuilding strength load history logs', async () => {
    const { rebuildHistoryLogsFromSessions } = await import('../sessionRebuilder');
    const sessions: WorkoutSessionSummary[] = [
      {
        id: 'hiit_1',
        date: '2026-04-07T10:00:00.000Z',
        splitName: 'HIIT Tabata',
        durationMinutes: 12,
        totalSets: 1,
        totalVolumeLoadKg: 0,
        completedExercises: [
          {
            exerciseId: 'conditioning_tabata',
            name: 'HIIT Tabata',
            muscleGroup: 'Cardio & Condicionamento',
            sets: [{ weight: 0, reps: 8 }],
          },
        ],
      },
      {
        id: 'str_1',
        date: '2026-04-08T10:00:00.000Z',
        splitName: 'Upper A',
        durationMinutes: 45,
        totalSets: 2,
        totalVolumeLoadKg: 800,
        completedExercises: [
          {
            exerciseId: 'chest_bench',
            name: 'Supino Reto',
            muscleKey: 'chest',
            muscleGroup: 'Peito',
            sets: [{ weight: 80, reps: 10 }],
          },
        ],
      },
    ];

    const rebuilt = rebuildHistoryLogsFromSessions(sessions);
    expect(rebuilt['conditioning_tabata_1']).toBeUndefined();
    expect(rebuilt['chest_bench_1']?.weight).toBe('80');
    expect(rebuilt['chest_bench_1']?.reps).toBe('10');
  });
});
