/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import {
  getAvailableRecapMonths,
  getDefaultRecapMonth,
  getTonnageComparison,
  computeMonthlyRecap,
} from '../monthlyRecap';
import { WorkoutSessionSummary } from '../../types/workout';

const makeSession = (
  id: string,
  date: string,
  totalSets: number,
  totalVolumeLoadKg: number,
  completedExercises: WorkoutSessionSummary['completedExercises'],
  durationMinutes = 55
): WorkoutSessionSummary => ({
  id,
  date,
  splitName: 'Treino A',
  totalSets,
  totalVolumeLoadKg,
  durationMinutes,
  completedExercises,
});

describe('monthlyRecap', () => {
  const sessions: WorkoutSessionSummary[] = [
    makeSession('s_prev', '2026-02-20T18:00:00.000Z', 12, 10000, [
      {
        name: 'Supino Reto',
        muscleGroup: 'Peito',
        muscleKey: 'chest',
        sets: [
          { weight: 80, reps: 8, setType: 'working' },
          { weight: 80, reps: 8, setType: 'working' },
        ],
      },
    ]),
    makeSession('s_mar_1', '2026-03-05T18:00:00.000Z', 16, 12000, [
      {
        name: 'Supino Reto',
        muscleGroup: 'Peito',
        muscleKey: 'chest',
        sets: [
          { weight: 85, reps: 8, setType: 'working' },
          { weight: 85, reps: 8, setType: 'working' },
        ],
      },
      {
        name: 'Puxada Frontal',
        muscleGroup: 'Costas',
        muscleKey: 'back',
        sets: [
          { weight: 70, reps: 10, setType: 'working' },
          { weight: 70, reps: 10, setType: 'working' },
          { weight: 70, reps: 10, setType: 'working' },
        ],
      },
    ]),
    makeSession('s_mar_2', '2026-03-19T18:00:00.000Z', 14, 13000, [
      {
        name: 'Supino Reto',
        muscleGroup: 'Peito',
        muscleKey: 'chest',
        sets: [
          { weight: 92, reps: 6, setType: 'working' },
          { weight: 92, reps: 6, setType: 'working' },
        ],
      },
    ]),
  ];

  it('lists available recap months and selects previous month on days 1-5 when it has workouts', () => {
    const months = getAvailableRecapMonths(sessions, new Date(2026, 3, 2)); // Apr 2, 2026
    expect(months.map((m) => m.key)).toEqual(['2026-04', '2026-03', '2026-02']);

    // Day 2 of April -> defaults to March (just closed month with workouts)
    const defaultEarlyApril = getDefaultRecapMonth(sessions, new Date(2026, 3, 2));
    expect(defaultEarlyApril.key).toBe('2026-03');

    // Day 20 of March -> defaults to March (current month has workouts)
    const defaultMidMarch = getDefaultRecapMonth(sessions, new Date(2026, 2, 20));
    expect(defaultMidMarch.key).toBe('2026-03');
  });

  it('generates localized real-world tonnage comparisons', () => {
    expect(getTonnageComparison(0, 'pt').countText).toBe('0');
    expect(getTonnageComparison(25000, 'pt').headline).toContain('elefantes africanos');
    expect(getTonnageComparison(25000, 'en').headline).toContain('African elephants');
    expect(getTonnageComparison(4800, 'pt').headline).toContain('carros populares');
    expect(getTonnageComparison(180, 'pt').headline).toContain('moto esportiva');
  });

  it('computes tonnage, month-over-month delta, PRs, top evolving exercise, and top muscle', () => {
    const recap = computeMonthlyRecap(sessions, 2026, 2, 'pt', 4); // March 2026 (month=2)
    expect(recap.workoutsCount).toBe(2);
    expect(recap.totalSets).toBe(30);
    expect(recap.totalTonnageKg).toBe(25000);
    expect(recap.previousMonthTonnageKg).toBe(10000);
    expect(recap.tonnageDeltaPct).toBe(150);

    // Supino Reto went from prior best 80kg -> 85kg (PR 1) -> 92kg (PR 2)
    expect(recap.prsCount).toBe(2);
    expect(recap.prHighlights).toHaveLength(1);
    expect(recap.prHighlights[0].exerciseName).toBe('Supino Reto');
    expect(recap.prHighlights[0].weightKg).toBe(92);

    // Top evolving exercise: Supino Reto 80 -> 92 (+12kg, +15%)
    expect(recap.topEvolvingExercise).toEqual({
      name: 'Supino Reto',
      startKg: 80,
      endKg: 92,
      deltaKg: 12,
      deltaPct: 15,
    });

    // Chest had 4 working sets vs Back 3 working sets
    expect(recap.topMuscle).toEqual({ muscleKey: 'chest', sets: 4 });
    expect(recap.consistencyPct).toBeGreaterThan(0);
  });

  it('resolves topMuscle for legacy sessions whose exercises omit muscleKey', () => {
    const legacySessions: WorkoutSessionSummary[] = [
      makeSession('legacy_1', '2026-04-12T18:00:00.000Z', 6, 4800, [
        {
          name: 'Remada Curvada',
          muscleGroup: 'Costas',
          sets: [
            { weight: 80, reps: 10, setType: 'working' },
            { weight: 80, reps: 10, setType: 'working' },
            { weight: 80, reps: 10, setType: 'working' },
          ],
        },
        {
          name: 'Supino Reto',
          muscleGroup: 'Peito',
          sets: [
            { weight: 60, reps: 10, setType: 'working' },
            { weight: 60, reps: 10, setType: 'working' },
          ],
        },
      ]),
    ];

    const recap = computeMonthlyRecap(legacySessions, 2026, 3, 'pt', 3); // April 2026
    expect(recap.topMuscle).toEqual({ muscleKey: 'back', sets: 3 });
  });
});
