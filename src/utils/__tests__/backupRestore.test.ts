import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyRestoredBackup,
  sanitizeWeeklyVolumeMap,
  sanitizeWorkoutLogsMap,
} from '../backupRestore';
import { safeStorage } from '../storage';
import { getWeightUnit, setWeightUnit } from '../weightUnit';
import { UserProfile } from '../../types/workout';

const mockUser: UserProfile = {
  id: 'u_test_backup',
  username: 'atleta',
  name: 'Atleta Original',
  password: '',
  weightKg: 75,
  heightM: 175,
  gender: 'male',
  level: 'intermediate',
  focus: 'balanced',
  frequency: 4,
  preferredSplit: 'upper_lower',
  weeklyBudget: 88,
  muscleBudgets: {
    quadriceps: 10,
    hamstrings: 8,
    glutes: 8,
    calves: 6,
    chest: 10,
    back: 12,
    shoulders: 8,
    rear_delts: 6,
    triceps: 8,
    biceps: 8,
    abs: 4,
  },
  exercisesPerMuscle: 1,
  createdAt: '2025-01-01T00:00:00.000Z',
};

describe('backupRestore', () => {
  beforeEach(() => {
    const uid = mockUser.id;
    [
      `alex_u_${uid}_routines`,
      `alex_u_${uid}_sessions`,
      `alex_u_${uid}_measurements`,
      `alex_u_${uid}_deleted_tombstones`,
      `alex_u_${uid}_workout_items`,
      `alex_u_${uid}_custom_exercises`,
      `alex_u_${uid}_exercise_goals`,
      `alex_u_${uid}_achieved_goals`,
      `alex_u_${uid}_logs`,
      `alex_u_${uid}_weekly_vol`,
    ].forEach((k) => safeStorage.remove(k));
    setWeightUnit('kg');
  });

  afterEach(() => {
    setWeightUnit('kg');
  });

  it('rejects empty or unrecognized backup payloads', async () => {
    await expect(applyRestoredBackup({}, mockUser)).rejects.toThrow();
    await expect(applyRestoredBackup({ app: 'MeuTreinoPro' }, mockUser)).rejects.toThrow();
    await expect(applyRestoredBackup(null, mockUser)).rejects.toThrow();
    await expect(applyRestoredBackup([], mockUser)).rejects.toThrow();
  });

  it('sanitizes workout logs and weekly volume safely', () => {
    const logs = sanitizeWorkoutLogsMap({
      'ex1_1': { weight: 80, reps: 10, done: 1, timestamp: 1700000000000 },
      'bad': 'not-an-object',
    });
    expect(logs).toEqual({
      'ex1_1': { weight: '80', reps: '10', done: true, timestamp: 1700000000000 },
    });

    const vol = sanitizeWeeklyVolumeMap({
      chest: 12.4,
      back: 999,
      invalid_muscle: 10,
      quadriceps: -5,
    });
    expect(vol).toEqual({ chest: 12, back: 200 });
  });

  it('restores valid routines and sessions while filtering corrupt entries and reconciling tombstones', async () => {
    safeStorage.set(`alex_u_${mockUser.id}_routines`, [
      { id: 'old_r1', letter: 'A', name: 'Old', items: [] },
    ]);

    await applyRestoredBackup(
      {
        app: 'MeuTreinoPro',
        routines: [
          { id: 'new_r1', letter: 'A', name: 'Upper A', items: [] },
          { id: '', items: [] },
          'corrupt',
        ],
        sessions: [
          { id: 's_1', date: '2026-01-01T10:00:00.000Z', splitName: 'Upper A', totalSets: 4, totalVolumeLoadKg: 1000, completedExercises: [] },
          { id: 's_2', date: '2026-02-01T10:00:00.000Z', splitName: 'Lower B', totalSets: 6, totalVolumeLoadKg: 1500, completedExercises: [] },
          { missingId: true },
        ],
      },
      mockUser
    );

    const routines = safeStorage.get<Array<{ id: string }>>(`alex_u_${mockUser.id}_routines`, []);
    expect(routines.map((r) => r.id)).toEqual(['new_r1']);

    const sessions = safeStorage.get<Array<{ id: string }>>(`alex_u_${mockUser.id}_sessions`, []);
    expect(sessions.map((s) => s.id)).toEqual(['s_2', 's_1']);

    const tombstones = safeStorage.get<{ routines: Record<string, string> }>(
      `alex_u_${mockUser.id}_deleted_tombstones`,
      { routines: {} }
    );
    expect(tombstones.routines['old_r1']).toBeDefined();
    expect(tombstones.routines['new_r1']).toBeUndefined();
  });

  it('restores exerciseGoals, achievedGoals, and weightUnit from backup payload', async () => {
    await applyRestoredBackup(
      {
        app: 'MeuTreinoPro',
        weightUnit: 'lb',
        exerciseGoals: {
          supino_reto: {
            exerciseName: 'Supino Reto',
            targetWeightKg: 100,
            targetReps: 8,
            updatedAt: '2026-04-01T10:00:00.000Z',
          },
        },
        achievedGoals: [
          {
            id: 'goal_1',
            exerciseName: 'Supino Reto',
            detailLabel: '100kg × 8',
            achievedAt: '2026-04-02T10:00:00.000Z',
          },
        ],
      },
      mockUser
    );

    expect(getWeightUnit()).toBe('lb');
    const restoredGoals = safeStorage.get<Record<string, { targetWeightKg?: number }>>(
      `alex_u_${mockUser.id}_exercise_goals`,
      {}
    );
    const restoredAchieved = safeStorage.get<Array<{ id: string; exerciseName: string }>>(
      `alex_u_${mockUser.id}_achieved_goals`,
      []
    );
    expect(restoredGoals.supino_reto?.targetWeightKg).toBe(100);
    expect(restoredAchieved).toHaveLength(1);
    expect(restoredAchieved[0].exerciseName).toBe('Supino Reto');
  });

  it('restores customExercises from user.customExercises fallback and filters target-less corrupt goals', async () => {
    await applyRestoredBackup(
      {
        app: 'MeuTreinoPro',
        user: {
          name: 'Atleta',
          customExercises: [
            {
              id: 'custom_belt_squat',
              name: 'Belt Squat',
              muscleKey: 'quadriceps',
              category: 'Máquina',
              equip: ['full_gym'],
            },
          ],
          exerciseGoals: {
            corrupt_empty: { exerciseName: 'Sem Meta', updatedAt: '2026-04-01T10:00:00.000Z' },
            valid_goal: { exerciseName: 'Agachamento', targetWeightKg: 140, updatedAt: '2026-04-01T10:00:00.000Z' },
          },
        },
      },
      mockUser
    );

    const storedCustom = safeStorage.get<Array<{ id: string }>>(
      `alex_u_${mockUser.id}_custom_exercises`,
      []
    );
    expect(storedCustom.map((e) => e.id)).toEqual(['custom_belt_squat']);

    const storedGoals = safeStorage.get<Record<string, unknown>>(
      `alex_u_${mockUser.id}_exercise_goals`,
      {}
    );
    expect(storedGoals.corrupt_empty).toBeUndefined();
    expect(storedGoals.valid_goal).toBeDefined();
  });
});
