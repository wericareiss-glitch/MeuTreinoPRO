// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { I18nProvider } from '../../utils/i18n';
import { GeneratedWorkoutRoutine, WorkoutSessionSummary } from '../../types/workout';
import { createDefaultBudgets } from '../../utils/auth';
import { SetRow } from '../exerciseCard/SetRow';
import { RestTimerDock } from '../RestTimerDock';
import { suggestNextRoutine } from '../../utils/homeRoutineRotation';
import { getWorkoutSetLogKey } from '../../utils/workoutLogKeys';

const addCompletedSessionSpy = vi.fn();
const openSessionSummarySpy = vi.fn();

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: {
      id: 'user_e2e_journey',
      name: 'Atleta E2E',
      username: 'e2e',
      password: '',
      weightKg: 82,
      heightM: 180,
      gender: 'male',
      level: 'intermediate',
      focus: 'balanced',
      frequency: 4,
      preferredSplit: 'upper_lower',
      exercisesPerMuscle: 1,
      weeklyBudget: 60,
      muscleBudgets: createDefaultBudgets(60, 'balanced'),
      isVisitor: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    updateUser: vi.fn(),
  }),
}));

vi.mock('../../contexts/HistoryContext', () => ({
  useHistoryData: () => ({
    sessions: [],
    history: {},
    weeklyCompletedSets: {},
    measurements: [],
  }),
  useHistoryActions: () => ({
    addCompletedSession: addCompletedSessionSpy,
    openSessionSummary: openSessionSummarySpy,
  }),
}));

import {
  WorkoutProvider,
  useWorkoutState,
  useWorkoutLive,
  useWorkoutActions,
} from '../../contexts/WorkoutContext';

const routineA: GeneratedWorkoutRoutine = {
  id: 'routine_e2e_a',
  letter: 'A',
  name: 'Upper A',
  subtitle: 'Peito e Costas',
  split: 'upper',
  muscleGroups: ['chest'],
  totalSets: 2,
  estimatedMinutes: 25,
  isCustom: true,
  items: [
    {
      id: 'item_bench_e2e',
      muscleKey: 'chest',
      exercise: {
        id: 'bench_press',
        name: 'Supino Reto',
        muscleKey: 'chest',
        target: 'Peitoral',
        bio: 'Empurrar horizontal',
        cue: 'Escápulas firmes',
        profile: 'Alongamento',
        stability: 'Alta',
        equip: ['full_gym'],
        category: 'Composto',
      },
      sets: 2,
      reps: '8-12',
      rest: 60,
    },
  ],
};

const routineB: GeneratedWorkoutRoutine = {
  ...routineA,
  id: 'routine_e2e_b',
  letter: 'B',
  name: 'Lower B',
  subtitle: 'Pernas',
  split: 'lower',
  muscleGroups: ['quadriceps'],
};

const WorkoutJourneyApp: React.FC = () => {
  const { activeRoutineId } = useWorkoutState();
  const { workoutItems, logs, timerTriggerKey, timerResetKey } = useWorkoutLive();
  const {
    handleStartWorkout,
    handleUpdateLog,
    handleToggleSet,
    finishAndSaveSession,
  } = useWorkoutActions();
  const [isMuted, setIsMuted] = useState(true);

  const firstItem = workoutItems[0];

  return (
    <div>
      <span data-testid="active-routine">{activeRoutineId || 'idle'}</span>
      <button type="button" onClick={() => handleStartWorkout(routineA, vi.fn())}>
        Iniciar Treino A
      </button>

      {firstItem && (
        <div>
          {[1, 2].map((setNum) => {
            const logKey = getWorkoutSetLogKey(firstItem, setNum);
            const setLog = logs[logKey] || { weight: '', reps: '', done: false };
            return (
              <SetRow
                key={logKey}
                setNum={setNum}
                sIdx={setNum - 1}
                exerciseId={firstItem.exercise.id}
                exerciseName={firstItem.exercise.name}
                logKey={logKey}
                setLog={setLog}
                localLog={{ weight: setLog.weight, reps: setLog.reps }}
                isExpanded={false}
                onToggleExpand={vi.fn()}
                prevSetRecord={null}
                setAutoProgression={null}
                historicalPR={{ maxWeight: 0, maxWeightReps: 0, best1RM: 0 }}
                targetMaxReps={10}
                prevSessionSet={null}
                onInputChange={handleUpdateLog}
                onCompleteSet={(key) => handleToggleSet(key, firstItem.rest)}
              />
            );
          })}
          <button type="button" onClick={() => finishAndSaveSession(vi.fn())}>
            Finalizar Treino
          </button>
        </div>
      )}

      <RestTimerDock
        initialSeconds={60}
        triggerKey={timerTriggerKey}
        resetKey={timerResetKey}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted((m) => !m)}
        activeExerciseName={firstItem?.exercise.name}
      />
    </div>
  );
};

describe('End-to-end active workout journey (start -> log sets -> rest timer -> finish -> rotation)', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    addCompletedSessionSpy.mockReset();
    openSessionSummarySpy.mockReset();
  });

  it('completes a full workout cycle, operates the rest timer PiP & capsule, records tonnage, and rotates to Routine B', () => {
    const onShowToast = vi.fn();

    render(
      <I18nProvider>
        <WorkoutProvider onShowToast={onShowToast}>
          <WorkoutJourneyApp />
        </WorkoutProvider>
      </I18nProvider>
    );

    expect(screen.getByTestId('active-routine').textContent).toBe('idle');

    // 1. Start Routine A
    fireEvent.click(screen.getByText('Iniciar Treino A'));
    expect(screen.getByTestId('active-routine').textContent).toBe('routine_e2e_a');

    // 2. Log Set 1: 80kg x 10 reps = 800kg volume
    const weight1 = screen.getByLabelText(/Carga em kg da série 1|Weight in kg for set 1/i);
    const reps1 = screen.getByLabelText(/Repetições da série 1|Reps for set 1/i);
    fireEvent.change(weight1, { target: { value: '80' } });
    fireEvent.change(reps1, { target: { value: '10' } });

    const completeButtons = screen.getAllByRole('button', { name: /Concluir série|Complete set/i });
    fireEvent.click(completeButtons[0]);

    // 3. RestTimerDock appears in PiP mode, expands to capsule, adjusts time, and pauses
    const expandPipBtn = screen.getByRole('button', {
      name: /Expandir barra de descanso|Expand rest timer bar/i,
    });
    expect(expandPipBtn.textContent).toContain('01:00');
    fireEvent.click(expandPipBtn);

    const moreOptionsBtn = screen.getByRole('button', {
      name: /Mais opções e presets|More options and presets/i,
    });
    fireEvent.click(moreOptionsBtn);
    expect(screen.getByRole('button', { name: '90s' })).toBeTruthy();

    // 4. Log Set 2: 85kg x 8 reps = 680kg volume
    const weight2 = screen.getByLabelText(/Carga em kg da série 2|Weight in kg for set 2/i);
    const reps2 = screen.getByLabelText(/Repetições da série 2|Reps for set 2/i);
    fireEvent.change(weight2, { target: { value: '85' } });
    fireEvent.change(reps2, { target: { value: '8' } });

    const remainingComplete = screen.getAllByRole('button', { name: /Concluir série|Complete set/i });
    fireEvent.click(remainingComplete[remainingComplete.length - 1]);

    // 5. Finish workout and verify session summary payload
    fireEvent.click(screen.getByText('Finalizar Treino'));

    expect(addCompletedSessionSpy).toHaveBeenCalledTimes(1);
    const savedSession = addCompletedSessionSpy.mock.calls[0][0] as WorkoutSessionSummary;
    expect(savedSession.routineId).toBe('routine_e2e_a');
    expect(savedSession.totalSets).toBe(2);
    expect(savedSession.totalVolumeLoadKg).toBe(1480); // 80*10 + 85*8

    // Active workout resets to idle
    expect(screen.getByTestId('active-routine').textContent).toBe('idle');

    // 6. Home rotation suggests Routine B after completing Routine A
    const nextSuggested = suggestNextRoutine([routineA, routineB], [savedSession]);
    expect(nextSuggested?.id).toBe('routine_e2e_b');
  });
});
