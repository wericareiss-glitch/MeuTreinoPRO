// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ExerciseCard } from '../ExerciseCard';
import { ActionSheet } from '../common/ActionSheet';
import { RestTimerDock } from '../RestTimerDock';
import { ProfileView } from '../ProfileView';
import { I18nProvider, LANGUAGE_PREF_STORAGE_KEY } from '../../utils/i18n';
import { safeStorage } from '../../utils/storage';
import {
  getExperienceMode,
  setExperienceMode,
  EXPERIENCE_MODE_STORAGE_KEY,
} from '../../utils/experienceMode';
import {
  MuscleGroup,
  UserProfile,
  WorkoutItem,
  WorkoutLogs,
  WorkoutSessionSummary,
} from '../../types/workout';

// Mock firebaseAuth so ProfileView renders cleanly in isolated DOM tests without network/SDK calls
vi.mock('../../services/firebaseAuth', () => ({
  auth: { currentUser: null },
  loginWithGoogle: vi.fn(),
}));

const TestWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <I18nProvider>{children}</I18nProvider>
);

const sampleMuscleBudgets: Record<MuscleGroup, number> = {
  quadriceps: 12,
  hamstrings: 10,
  glutes: 10,
  calves: 8,
  chest: 12,
  back: 12,
  shoulders: 10,
  rear_delts: 6,
  triceps: 8,
  biceps: 8,
  abs: 6,
};

const sampleWorkoutItem: WorkoutItem = {
  id: 'item_bench_1',
  muscleKey: 'chest',
  sets: 2,
  reps: '8-12',
  rest: 90,
  exercise: {
    id: 'supino_reto',
    name: 'Supino Reto',
    category: 'Composto',
    muscleKey: 'chest',
    equip: ['full_gym'],
    profile: 'Médio',
    stability: 'Alta',
    target: 'Peitoral Maior',
    bio: 'Pressão horizontal',
    cue: 'Escápulas retraídas',
  },
};

const samplePreviousSessions: WorkoutSessionSummary[] = [
  {
    id: 'sess_prev_1',
    date: '2026-12-10T10:00:00.000Z',
    splitName: 'Treino A',
    durationMinutes: 55,
    totalVolumeLoadKg: 2400,
    totalSets: 2,
    completedExercises: [
      {
        exerciseId: 'supino_reto',
        name: 'Supino Reto',
        muscleKey: 'chest',
        muscleGroup: 'Peito',
        sets: [
          { weight: 80, reps: 10 },
          { weight: 80, reps: 9 },
        ],
      },
    ],
  },
];

const sampleUser: UserProfile = {
  id: 'user_guest_test',
  username: 'rafael_teste',
  password: '',
  name: 'Rafael Teste',
  weightKg: 78,
  heightM: 1.78,
  age: 29,
  gender: 'male',
  level: 'intermediate',
  frequency: 4,
  weeklyBudget: 90,
  muscleBudgets: sampleMuscleBudgets,
  createdAt: '2026-01-01T00:00:00.000Z',
  isVisitor: true,
};

describe('UI Integration Flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    safeStorage.set(LANGUAGE_PREF_STORAGE_KEY, 'pt');
    setExperienceMode('advanced');
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('fills pending sets from last session and supports one-tap Repeat & Complete in ExerciseCard', () => {
    const onUpdateLog = vi.fn();
    const onToggleSet = vi.fn();

    // 1. Preenchimento em 1 toque a partir do último treino
    const { rerender } = render(
      <TestWrapper>
        <ExerciseCard
          item={sampleWorkoutItem}
          allWorkoutItems={[sampleWorkoutItem]}
          index={0}
          logs={{}}
          history={{}}
          sessions={samplePreviousSessions}
          onUpdateLog={onUpdateLog}
          onToggleSet={onToggleSet}
          onOpenWarmup={vi.fn()}
          onOpenSwap={vi.fn()}
          onAddSet={vi.fn()}
          onRemoveSet={vi.fn()}
        />
      </TestWrapper>
    );

    const fillLastBtn = screen.getByRole('button', { name: /Usar último treino/i });
    fireEvent.click(fillLastBtn);

    expect(onUpdateLog).toHaveBeenCalledWith('item_bench_1__1', 'weight', '80');
    expect(onUpdateLog).toHaveBeenCalledWith('item_bench_1__1', 'reps', '10');
    expect(onUpdateLog).toHaveBeenCalledWith('item_bench_1__2', 'weight', '80');
    expect(onUpdateLog).toHaveBeenCalledWith('item_bench_1__2', 'reps', '9');

    // 2. Ajuste rápido com stepper +2.5kg na série 1
    onUpdateLog.mockClear();
    const incButtons = screen.getAllByRole('button', { name: /Aumentar carga em 2\.5 kg/i });
    fireEvent.click(incButtons[0]);
    expect(onUpdateLog).toHaveBeenCalledWith('item_bench_1__1', 'weight', '82.5');

    // 3. Re-renderiza com Série #1 concluída e Série #2 vazia -> testa "Repetir e concluir" em 1 toque
    onUpdateLog.mockClear();
    onToggleSet.mockClear();
    const logsWithSet1Done: WorkoutLogs = {
      item_bench_1__1: { weight: '82.5', reps: '10', done: true },
      item_bench_1__2: { weight: '', reps: '', done: false },
    };

    rerender(
      <TestWrapper>
        <ExerciseCard
          item={sampleWorkoutItem}
          allWorkoutItems={[sampleWorkoutItem]}
          index={0}
          logs={logsWithSet1Done}
          history={{}}
          sessions={samplePreviousSessions}
          onUpdateLog={onUpdateLog}
          onToggleSet={onToggleSet}
          onOpenWarmup={vi.fn()}
          onOpenSwap={vi.fn()}
          onAddSet={vi.fn()}
          onRemoveSet={vi.fn()}
        />
      </TestWrapper>
    );

    const repeatAndCompleteBtn = screen.getByRole('button', { name: /Repetir e concluir/i });
    fireEvent.click(repeatAndCompleteBtn);

    expect(onUpdateLog).toHaveBeenCalledWith('item_bench_1__2', 'weight', '82.5');
    expect(onUpdateLog).toHaveBeenCalledWith('item_bench_1__2', 'reps', '10');
    expect(onToggleSet).toHaveBeenCalledWith('item_bench_1__2', 90);
  });

  it('traps Tab/Shift+Tab inside ActionSheet and restores focus to trigger button on Escape', () => {
    const Harness: React.FC = () => {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Abrir opções
          </button>
          <ActionSheet
            isOpen={open}
            onClose={() => setOpen(false)}
            title="Opções do exercício"
            closeLabel="Fechar"
          >
            <button type="button">Primeira ação</button>
            <button type="button">Última ação</button>
          </ActionSheet>
        </div>
      );
    };

    render(<Harness />);

    const trigger = screen.getByRole('button', { name: 'Abrir opções' });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();

    const closeBtn = screen.getByRole('button', { name: 'Fechar' });
    const lastActionBtn = screen.getByRole('button', { name: 'Última ação' });

    // Ao abrir, o foco move automaticamente para o primeiro elemento focável do diálogo
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab no primeiro elemento envolve para o último elemento focável
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(lastActionBtn);

    // Tab no último elemento envolve de volta para o primeiro elemento focável
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: false });
    expect(document.activeElement).toBe(closeBtn);

    // Escape fecha o modal e devolve o foco ao botão acionador original
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('announces rest timer start, pause, and +15s adjustments via polite aria-live status region', () => {
    const { rerender } = render(
      <TestWrapper>
        <RestTimerDock
          triggerKey={0}
          initialSeconds={60}
          activeExerciseName="Supino Reto"
          isMuted={true}
          onToggleMute={vi.fn()}
        />
      </TestWrapper>
    );

    // Dispara início do descanso
    rerender(
      <TestWrapper>
        <RestTimerDock
          triggerKey={1}
          initialSeconds={60}
          activeExerciseName="Supino Reto"
          isMuted={true}
          onToggleMute={vi.fn()}
        />
      </TestWrapper>
    );

    const statusRegion = screen.getByRole('status');
    expect(statusRegion.getAttribute('aria-live')).toBe('polite');
    expect(statusRegion.textContent).toContain('60 segundos');

    // Pausa o descanso
    const pauseBtn = screen.getByRole('button', { name: /Pausar descanso/i });
    fireEvent.click(pauseBtn);
    expect(statusRegion.textContent).toMatch(/pausado/i);

    // Ajusta +15s
    const plus15Btn = screen.getByRole('button', { name: /Adicionar 15 segundos/i });
    fireEvent.click(plus15Btn);
    expect(statusRegion.textContent).toContain('75 segundos');
  });

  it('switches between Advanced and Essential mode in ProfileView and hides advanced sections', () => {
    render(
      <TestWrapper>
        <ProfileView
          user={sampleUser}
          sessions={samplePreviousSessions}
          onUpdateUser={vi.fn()}
          onLogout={vi.fn()}
          onOpenVolumeBudget={vi.fn()}
          onExportBackup={vi.fn()}
        />
      </TestWrapper>
    );

    // Em modo Avançado (padrão), Biometria fica visível
    expect(getExperienceMode()).toBe('advanced');
    expect(screen.getByRole('button', { name: /Desbloqueio Biométrico/i })).toBeTruthy();

    // Alterna para Modo Essencial
    const essentialBtn = screen.getByRole('button', { name: /^Essencial$/i });
    fireEvent.click(essentialBtn);

    expect(getExperienceMode()).toBe('essential');
    expect(safeStorage.get(EXPERIENCE_MODE_STORAGE_KEY, 'advanced')).toBe('essential');
    expect(essentialBtn.getAttribute('aria-pressed')).toBe('true');

    // Seções avançadas ficam ocultas e o atalho discreto "Ver tudo" aparece
    expect(screen.queryByRole('button', { name: /Desbloqueio Biométrico/i })).toBeNull();
    const showAllBtn = screen.getByRole('button', { name: /Ver tudo/i });
    expect(showAllBtn).toBeTruthy();

    // Clicar em "Ver tudo" restaura o Modo Avançado
    fireEvent.click(showAllBtn);
    expect(getExperienceMode()).toBe('advanced');
    expect(screen.getByRole('button', { name: /^Avançado$/i }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Desbloqueio Biométrico/i })).toBeTruthy();
  });
});
