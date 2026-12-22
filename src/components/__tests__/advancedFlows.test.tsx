// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { QuickOnboardingModal } from '../QuickOnboardingModal';
import { RecentSessionsList } from '../home/RecentSessionsList';
import { WorkoutSummaryModal } from '../WorkoutSummaryModal';
import { OfflineIndicator } from '../OfflineIndicator';
import { I18nProvider, LANGUAGE_PREF_STORAGE_KEY } from '../../utils/i18n';
import { safeStorage } from '../../utils/storage';
import {
  getExperienceMode,
  setExperienceMode,
  EXPERIENCE_MODE_STORAGE_KEY,
} from '../../utils/experienceMode';
import {
  recordDirtySyncItems,
  clearAllDirtySyncQueue,
} from '../../utils/syncQueue';
import {
  reportPendingSyncConflict,
  reportSyncFinished,
  resetSyncStatus,
  runWithExponentialBackoff,
} from '../../utils/syncStatus';
import { WorkoutSessionSummary } from '../../types/workout';

const TestWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <I18nProvider>{children}</I18nProvider>
);

function buildMockSessions(count: number): WorkoutSessionSummary[] {
  return Array.from({ length: count }).map((_, idx) => ({
    id: `sess_${idx + 1}`,
    date: new Date(Date.now() - idx * 86_400_000).toISOString(),
    splitName: `Treino #${idx + 1}`,
    totalSets: 6,
    totalVolumeLoadKg: 2400 + idx * 10,
    durationMinutes: 45,
    completedExercises: [
      {
        exerciseId: 'supino_reto',
        name: 'Supino Reto',
        muscleKey: 'chest',
        muscleGroup: 'Peito',
        sets: [
          { weight: 80, reps: 10 },
          { weight: 80, reps: 10 },
        ],
      },
    ],
  }));
}

describe('Fluxos avançados de UI, paginação e sincronização resiliente', () => {
  beforeEach(() => {
    window.localStorage.clear();
    safeStorage.set(LANGUAGE_PREF_STORAGE_KEY, 'pt');
    safeStorage.set(EXPERIENCE_MODE_STORAGE_KEY, 'advanced');
    setExperienceMode('advanced');
    resetSyncStatus();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('QuickOnboardingModal completa fluxo de 2 passos (Essencial -> Iniciante -> Começar treino)', () => {
    const onComplete = vi.fn();
    const onDismiss = vi.fn();

    render(
      <TestWrapper>
        <QuickOnboardingModal
          isOpen={true}
          athleteName="Lucas"
          onComplete={onComplete}
          onDismiss={onDismiss}
        />
      </TestWrapper>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();

    // Passo 1: seleciona Essencial e avança
    fireEvent.click(screen.getByRole('button', { name: /Essencial/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/i }));

    // Passo 2: seleciona Iniciante e inicia primeiro treino
    fireEvent.click(screen.getByRole('button', { name: /Iniciante/i }));
    fireEvent.click(screen.getByRole('button', { name: /Começar treino agora/i }));

    expect(getExperienceMode()).toBe('essential');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith({
      mode: 'essential',
      level: 'beginner',
      weeklyBudget: 60,
      startFirstWorkout: true,
    });
  });

  it('RecentSessionsList exibe EmptyState com CTA quando não há sessões e pagina lotes de +15 com 35 sessões', () => {
    const onGoToWorkout = vi.fn();
    const onViewSummary = vi.fn();

    const { rerender } = render(
      <TestWrapper>
        <RecentSessionsList
          sessions={[]}
          onGoToWorkout={onGoToWorkout}
          onViewSummary={onViewSummary}
        />
      </TestWrapper>
    );

    const emptyCta = screen.getByRole('button', { name: /Começar|Iniciar|Primeiro/i });
    fireEvent.click(emptyCta);
    expect(onGoToWorkout).toHaveBeenCalledTimes(1);

    // Agora renderiza 35 sessões e valida paginação progressiva: 5 -> 20 -> 35 -> recolher p/ 5
    const manySessions = buildMockSessions(35);
    rerender(
      <TestWrapper>
        <RecentSessionsList
          sessions={manySessions}
          onGoToWorkout={onGoToWorkout}
          onViewSummary={onViewSummary}
        />
      </TestWrapper>
    );

    expect(screen.getByText('Treino #1')).toBeTruthy();
    expect(screen.getByText('Treino #5')).toBeTruthy();
    expect(screen.queryByText('Treino #6')).toBeNull();

    // Carrega +15 (5 -> 20)
    fireEvent.click(screen.getByRole('button', { name: /Carregar mais 15 \(5\/35\)/i }));
    expect(screen.getByText('Treino #20')).toBeTruthy();
    expect(screen.queryByText('Treino #21')).toBeNull();

    // Carrega +15 restantes (20 -> 35)
    fireEvent.click(screen.getByRole('button', { name: /Carregar mais 15 \(20\/35\)/i }));
    expect(screen.getByText('Treino #35')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Carregar mais/i })).toBeNull();

    // Recolhe de volta para 5
    fireEvent.click(screen.getByRole('button', { name: /Mostrar apenas/i }));
    expect(screen.queryByText('Treino #6')).toBeNull();
  });

  it('WorkoutSummaryModal permite editar cargas e reps pós-treino e recalcula a tonelagem total', () => {
    const onClose = vi.fn();
    const onUpdateSession = vi.fn();
    const baseSession: WorkoutSessionSummary = {
      id: 'sess_edit_1',
      date: new Date().toISOString(),
      splitName: 'Treino A — Peito',
      totalSets: 1,
      totalVolumeLoadKg: 800,
      durationMinutes: 40,
      completedExercises: [
        {
          exerciseId: 'supino_reto',
          name: 'Supino Reto',
          muscleKey: 'chest',
          muscleGroup: 'Peito',
          sets: [{ weight: 80, reps: 10 }],
        },
      ],
    };

    render(
      <TestWrapper>
        <WorkoutSummaryModal
          isOpen={true}
          onClose={onClose}
          session={baseSession}
          athleteName="Lucas"
          onUpdateSession={onUpdateSession}
          initialEditMode={true}
        />
      </TestWrapper>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();

    const weightInput = screen.getByLabelText(/Carga da série 1 de Supino Reto/i);
    const repsInput = screen.getByLabelText(/Repetições da série 1 de Supino Reto/i);

    fireEvent.change(weightInput, { target: { value: '90' } });
    fireEvent.change(repsInput, { target: { value: '12' } });

    fireEvent.click(screen.getByRole('button', { name: /Salvar Alterações/i }));

    expect(onUpdateSession).toHaveBeenCalledTimes(1);
    const updated = onUpdateSession.mock.calls[0][0] as WorkoutSessionSummary;
    expect(updated.totalVolumeLoadKg).toBe(1080);
    expect(updated.completedExercises[0].sets[0]).toEqual({ weight: 90, reps: 12 });
  });

  it('OfflineIndicator mostra pendências offline reais e aviso dispensável de merge multi-dispositivo', () => {
    const userId = 'uid_sync_test';
    clearAllDirtySyncQueue(userId);
    recordDirtySyncItems(userId, 'sessions', ['sess_a', 'sess_b']);

    // Simula navegador offline
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
    });

    render(
      <TestWrapper>
        <OfflineIndicator userId={userId} />
      </TestWrapper>
    );

    expect(screen.getByRole('status').textContent).toContain('2 alterações pendentes');

    // Simula reconexão online + merge multi-dispositivo concluído
    act(() => {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        value: true,
      });
      clearAllDirtySyncQueue(userId);
      window.dispatchEvent(new Event('online'));
    });

    // Após fechar o toast de reconexão ou em modo online puro, simula aviso de merge
    cleanup();
    resetSyncStatus();

    render(
      <TestWrapper>
        <OfflineIndicator userId={userId} />
      </TestWrapper>
    );

    act(() => {
      reportSyncFinished({
        ok: true,
        conflictCount: 2,
        conflictSummary: '2 alteração(ões) de outro dispositivo mescladas com segurança.',
      });
    });

    expect(screen.getByRole('status').textContent).toContain('outro dispositivo mescladas');

    // Dispensa o aviso clicando no botão fechar
    fireEvent.click(screen.getByRole('button', { name: /Fechar/i }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('runWithExponentialBackoff retenta falhas transitórias com backoff exponencial limitado', async () => {
    const delays: number[] = [];
    let attempts = 0;

    const result = await runWithExponentialBackoff(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          return { status: 'error' as const };
        }
        return { status: 'healthy' as const };
      },
      {
        maxRetries: 3,
        baseDelayMs: 100,
        shouldRetry: (r) => r.status === 'error',
        onRetryScheduled: (_nextAttempt, delayMs) => {
          delays.push(delayMs);
        },
        sleep: async () => {},
      }
    );

    expect(result.status).toBe('healthy');
    expect(attempts).toBe(3);
    expect(delays).toEqual([100, 200]);
  });

  it('OfflineIndicator exibe aviso discreto de conflito inteligente quando há treino local pendente e novidades na nuvem', () => {
    const userId = 'uid_conflict_ui';
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    });

    render(
      <TestWrapper>
        <OfflineIndicator userId={userId} />
      </TestWrapper>
    );

    act(() => {
      reportPendingSyncConflict({
        userId,
        detectedAt: new Date().toISOString(),
        localPendingCount: 1,
        remoteNewerCount: 2,
        directConflictCount: 0,
        hasLocalPendingSessions: true,
        items: [],
      });
    });

    const region = screen.getByRole('region', { name: /Sincronização entre dispositivos/i });
    expect(region.textContent).toContain('Dados locais e nuvem divergiram');
    expect(region.textContent).toContain('1 pendente aqui · 2 mais novos na nuvem');
    expect(screen.getByRole('button', { name: /^Mesclar$/i })).toBeTruthy();

    // Expande opções secundárias (Manter local / Usar nuvem)
    fireEvent.click(screen.getByRole('button', { name: /Mais opções de sincronização/i }));
    expect(screen.getByRole('button', { name: /Manter local/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Usar nuvem/i })).toBeTruthy();
    expect(region.textContent).toContain('treino feito offline intacto');

    // Fecha aviso discreto
    fireEvent.click(screen.getByRole('button', { name: /Fechar/i }));
    expect(screen.queryByRole('region', { name: /Sincronização entre dispositivos/i })).toBeNull();
  });
});
