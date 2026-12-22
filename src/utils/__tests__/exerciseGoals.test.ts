// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  normalizeExerciseGoalKey,
  getExerciseGoal,
  saveExerciseGoal,
  deleteExerciseGoal,
  mergeExerciseGoals,
  evaluateSetAgainstGoal,
  formatExerciseGoalLabel,
  EXERCISE_GOALS_UPDATED_EVENT,
} from '../exerciseGoals';
import { safeStorage } from '../storage';
import { ExerciseGoal } from '../../types/workout';

describe('exerciseGoals', () => {
  const uid = 'test_user_goals';

  beforeEach(() => {
    localStorage.clear();
  });

  it('normalizes accented exercise names into consistent goal keys', () => {
    expect(normalizeExerciseGoalKey('Supino Reto (Barra)')).toBe('supino_reto_barra');
    expect(normalizeExerciseGoalKey('Elevação Pélvica - Máquina')).toBe('elevacao_pelvica_maquina');
  });

  it('saves, retrieves, and deletes exercise goals for a user', () => {
    saveExerciseGoal(
      {
        exerciseName: 'Supino Reto (Barra)',
        targetWeightKg: 100,
        targetReps: 8,
      },
      uid
    );

    const saved = getExerciseGoal('Supino Reto (Barra)', uid);
    expect(saved).not.toBeNull();
    expect(saved?.targetWeightKg).toBe(100);
    expect(saved?.targetReps).toBe(8);
    expect(formatExerciseGoalLabel(saved)).toBe('100kg × 8');

    deleteExerciseGoal('Supino Reto (Barra)', uid);
    expect(getExerciseGoal('Supino Reto (Barra)', uid)).toBeNull();
  });

  it('silently migrates legacy meutreino_1rm_goal_* entries', () => {
    safeStorage.set(`meutreino_1rm_goal_${uid}_Agachamento Livre`, '140');
    const migrated = getExerciseGoal('Agachamento Livre', uid);
    expect(migrated).not.toBeNull();
    expect(migrated?.target1RMKg).toBe(140);
    expect(formatExerciseGoalLabel(migrated)).toBe('1RM 140kg');
  });

  it('merges local and remote goals by keeping the most recent updatedAt timestamp', () => {
    const older: Record<string, ExerciseGoal> = {
      supino_reto: {
        exerciseName: 'Supino Reto',
        targetWeightKg: 90,
        targetReps: 8,
        updatedAt: '2026-01-10T10:00:00.000Z',
      },
    };
    const newer: Record<string, ExerciseGoal> = {
      supino_reto: {
        exerciseName: 'Supino Reto',
        targetWeightKg: 105,
        targetReps: 6,
        updatedAt: '2026-02-10T10:00:00.000Z',
      },
      leg_press: {
        exerciseName: 'Leg Press',
        targetWeightKg: 240,
        updatedAt: '2026-02-01T10:00:00.000Z',
      },
    };

    const merged = mergeExerciseGoals(older, newer);
    expect(merged.supino_reto.targetWeightKg).toBe(105);
    expect(merged.leg_press.targetWeightKg).toBe(240);
  });

  it('evaluates sets against weight+reps, weight-only, bodyweight reps, and 1RM goals while ignoring warmups', () => {
    const weightAndReps: ExerciseGoal = {
      exerciseName: 'Supino Reto',
      targetWeightKg: 100,
      targetReps: 8,
      updatedAt: '2026-03-01T12:00:00.000Z',
    };

    expect(evaluateSetAgainstGoal(weightAndReps, 100, 8, { isWarmup: true })).toBeNull();
    expect(evaluateSetAgainstGoal(weightAndReps, 100, 7)).toBeNull();
    expect(evaluateSetAgainstGoal(weightAndReps, 95, 10)).toBeNull();
    expect(evaluateSetAgainstGoal(weightAndReps, 100, 8)).toEqual({
      achieved: true,
      reason: 'weight_and_reps',
      detailLabel: '100kg × 8',
    });

    const weightOnly: ExerciseGoal = {
      exerciseName: 'Remada Curvada',
      targetWeightKg: 80,
      updatedAt: '2026-03-01T12:00:00.000Z',
    };
    expect(evaluateSetAgainstGoal(weightOnly, 82.5, 6)?.reason).toBe('weight');

    const repsOnly: ExerciseGoal = {
      exerciseName: 'Barra Fixa',
      targetReps: 12,
      updatedAt: '2026-03-01T12:00:00.000Z',
    };
    expect(evaluateSetAgainstGoal(repsOnly, 0, 12, { isBodyweight: true })).toEqual({
      achieved: true,
      reason: 'reps',
      detailLabel: '12 reps',
    });

    const oneRmGoal: ExerciseGoal = {
      exerciseName: 'Agachamento Livre',
      target1RMKg: 120,
      updatedAt: '2026-03-01T12:00:00.000Z',
    };
    // 100kg x 10 reps => ~133kg estimated 1RM
    const oneRmRes = evaluateSetAgainstGoal(oneRmGoal, 100, 10);
    expect(oneRmRes?.achieved).toBe(true);
    expect(oneRmRes?.reason).toBe('1rm');
  });

  it('does not dispatch update events during read migration and deletes legacy keys even when not yet migrated', () => {
    const legacyKey = `meutreino_1rm_goal_${uid}_Terra Sumô`;
    safeStorage.set(legacyKey, '180');

    let eventCount = 0;
    const listener = () => {
      eventCount += 1;
    };
    window.addEventListener(EXERCISE_GOALS_UPDATED_EVENT, listener);
    try {
      const migrated = getExerciseGoal('Terra Sumô', uid);
      expect(migrated?.target1RMKg).toBe(180);
      expect(eventCount).toBe(0);
    } finally {
      window.removeEventListener(EXERCISE_GOALS_UPDATED_EVENT, listener);
    }

    const unmigratedLegacyKey = `meutreino_1rm_goal_${uid}_Desenvolvimento`;
    safeStorage.set(unmigratedLegacyKey, '75');
    deleteExerciseGoal('Desenvolvimento', uid);
    expect(safeStorage.get(unmigratedLegacyKey, null)).toBeNull();
    expect(getExerciseGoal('Desenvolvimento', uid)).toBeNull();
  });
});
