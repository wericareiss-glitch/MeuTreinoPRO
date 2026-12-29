// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { I18nProvider } from '../../utils/i18n';
import { GeneratedWorkoutRoutine } from '../../types/workout';

vi.mock('../AuthContext', () => ({
  useAuth: () => ({
    currentUser: {
      id: 'user_workout_lifecycle_test',
      name: 'Atleta Ciclo',
      username: 'ciclo',
      password: '',
      weightKg: 80,
      heightM: 178,
      gender: 'male',
      level: 'intermediate',
      focus: 'balanced',
      frequency: 4,
      preferredSplit: 'upper_lower',
      exercisesPerMuscle: 1,
      weeklyBudget: 60,
      muscleBudgets: {
        quadriceps: 10,
        hamstrings: 8,
        glutes: 6,
        calves: 6,
        chest: 12,
        back: 12,
        shoulders: 8,
        rear_delts: 4,
        triceps: 6,
        biceps: 6,
        abs: 6,
      },
      isVisitor: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    updateUser: vi.fn(),
  }),
}));

vi.mock('../HistoryContext', () => ({
  useHistoryData: () => ({
    sessions: [],
    history: {},
    weeklyCompletedSets: {},
    measurements: [],
  }),
  useHistoryActions: () => ({
    addCompletedSession: vi.fn(),
    openSessionSummary: vi.fn(),
  }),
}));

import {
  WorkoutProvider,
  useWorkoutState,
  useWorkoutLive,
  useWorkoutActions,
} from '../WorkoutContext';

const sampleRoutine: GeneratedWorkoutRoutine = {
  id: 'routine_integration_a',
  letter: 'A',
  name: 'Treino A — Peito e Costas',
  subtitle: 'Teste de ciclo ativo',
  split: 'upper_lower',
  periodizationStrategy: 'hypertrophy',
  muscleGroups: ['chest'],
  totalSets: 2,
  estimatedMinutes: 30,
  isCustom: true,
  items: [
    {
      id: 'item_bench_press_1',
      muscleKey: 'chest',
      exercise: {
        id: 'bench_press',
        name: 'Supino Reto',
        muscleKey: 'chest',
        target: 'Peitoral',
        bio: 'Empurrar horizontal',
        cue: 'Escápulas retraídas',
        profile: 'Alongamento',
        stability: 'Alta',
        equip: ['full_gym'],
        category: 'compound',
      },
      sets: 2,
      reps: '8-12',
      rest: 90,
    },
  ],
};

describe('WorkoutContext active workout lifecycle integration', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('starts a routine, injects warmup sets, updates active state, and discards cleanly', () => {
    const onShowToast = vi.fn();
    const onNavigate = vi.fn();

    const Harness: React.FC = () => {
      const { activeRoutineId, routines } = useWorkoutState();
      const { workoutItems } = useWorkoutLive();
      const {
        handleSaveManualRoutine,
        handleStartWorkout,
        handleInjectWarmupSets,
        handleDiscardActiveWorkout,
      } = useWorkoutActions();

      return (
        <div>
          <span data-testid="routine-count">{routines.length}</span>
          <span data-testid="active-id">{activeRoutineId || 'none'}</span>
          <span data-testid="first-sets">{workoutItems[0]?.sets ?? 0}</span>

          <button type="button" onClick={() => handleSaveManualRoutine(sampleRoutine)}>
            Save Routine
          </button>
          <button type="button" onClick={() => handleStartWorkout(sampleRoutine, onNavigate)}>
            Start Workout
          </button>
          <button
            type="button"
            onClick={() =>
              handleInjectWarmupSets(0, [
                { weightKg: 40, reps: 10 },
                { weightKg: 60, reps: 5 },
              ])
            }
          >
            Inject Warmup
          </button>
          <button type="button" onClick={() => handleDiscardActiveWorkout()}>
            Discard Workout
          </button>
        </div>
      );
    };

    render(
      <I18nProvider>
        <WorkoutProvider onShowToast={onShowToast}>
          <Harness />
        </WorkoutProvider>
      </I18nProvider>
    );

    expect(screen.getByTestId('active-id').textContent).toBe('none');

    fireEvent.click(screen.getByText('Save Routine'));
    expect(Number(screen.getByTestId('routine-count').textContent)).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByText('Start Workout'));
    expect(screen.getByTestId('active-id').textContent).toBe('routine_integration_a');
    expect(screen.getByTestId('first-sets').textContent).toBe('2');
    expect(onNavigate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Inject Warmup'));
    expect(screen.getByTestId('first-sets').textContent).toBe('4');

    fireEvent.click(screen.getByText('Discard Workout'));
    expect(screen.getByTestId('active-id').textContent).toBe('none');
  });
});
