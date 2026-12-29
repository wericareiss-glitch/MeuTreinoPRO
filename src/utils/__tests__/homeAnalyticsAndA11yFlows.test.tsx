/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  extractLoggedExercises,
  sortValidSessionsChronologically,
  buildDemoProgressionData,
  buildDemoMonthlyData,
  buildExerciseProgressionSeries,
  buildMonthlyExerciseVolume,
  computeOverloadDiagnosis,
  ProgressionPoint,
} from '../homeAnalyticsEngine';
import { reconcileProfileSync } from '../../services/sync/syncProfileMerge';
import { NativeLineChart } from '../../components/common/charts/NativeLineChart';
import { AddExerciseModal } from '../../components/AddExerciseModal';
import { authStorage } from '../auth';
import { MuscleGroup, UserProfile, WorkoutSessionSummary } from '../../types/workout';

const mockSaveUserCustomExercise = vi.fn();

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: {
      id: 'user_a11y_test',
      name: 'Teste A11y',
      customExercises: [],
    },
    saveUserCustomExercise: mockSaveUserCustomExercise,
  }),
}));

vi.mock('../../services/firebase', () => ({
  auth: { currentUser: { uid: 'uid_sync_test' } },
  buildProfileCloudOp: vi.fn((profile: UserProfile, uid: string) => ({
    type: 'set',
    ref: { path: `users/${uid}` },
    data: profile,
  })),
}));

const trPt = (pt: string) => pt;

const EMPTY_BUDGETS: Record<MuscleGroup, number> = {
  quadriceps: 12,
  hamstrings: 10,
  glutes: 10,
  calves: 8,
  chest: 12,
  back: 14,
  shoulders: 10,
  rear_delts: 6,
  triceps: 8,
  biceps: 8,
  abs: 8,
};

function makeSession(
  id: string,
  date: string,
  exercises: WorkoutSessionSummary['completedExercises']
): WorkoutSessionSummary {
  return {
    id,
    date,
    routineId: 'r1',
    splitName: 'Treino A',
    durationMinutes: 60,
    totalSets: exercises.reduce((acc, ex) => acc + ex.sets.length, 0),
    totalVolumeLoadKg: 0,
    completedExercises: exercises,
  };
}

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'uid_sync_test',
    username: 'atleta',
    name: 'Atleta',
    email: 'atleta@example.com',
    password: 'hash',
    weightKg: 80,
    heightM: 1.78,
    age: 29,
    gender: 'male',
    level: 'intermediate',
    focus: 'balanced',
    frequency: 4,
    weeklyBudget: 106,
    muscleBudgets: EMPTY_BUDGETS,
    createdAt: '2026-07-01T10:00:00.000Z',
    updatedAt: '2026-08-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('homeAnalyticsEngine', () => {
  it('extracts unique logged resistance exercises while excluding conditioning and warmup-only entries', () => {
    const sessions = [
      makeSession('s1', '2026-08-01T10:00:00.000Z', [
        {
          name: 'Supino Reto',
          muscleKey: 'chest',
          muscleGroup: 'Peito',
          sets: [
            { weight: 40, reps: 10, setType: 'warmup' },
            { weight: 80, reps: 8 },
          ],
        },
        {
          name: 'Esteira HIIT',
          muscleGroup: 'Cardio',
          sets: [{ weight: 0, reps: 20 }],
        },
      ]),
      makeSession('s2', '2026-08-05T10:00:00.000Z', [
        {
          name: 'supino reto',
          muscleKey: 'chest',
          muscleGroup: 'Peito',
          sets: [{ weight: 82.5, reps: 8 }],
        },
        {
          name: 'Agachamento Livre',
          muscleKey: 'quadriceps',
          muscleGroup: 'Quadríceps',
          sets: [{ weight: 100, reps: 6 }],
        },
        {
          name: 'Aquecimento Ombro',
          muscleKey: 'shoulders',
          muscleGroup: 'Ombros',
          sets: [{ weight: 5, reps: 15, setType: 'warmup' }],
        },
      ]),
    ];

    const names = extractLoggedExercises(sessions);
    expect(names).toEqual(['Supino Reto', 'Agachamento Livre']);
  });

  it('builds chronological progression series and monthly volume aggregates skipping warmups', () => {
    const sessions = sortValidSessionsChronologically([
      makeSession('s2', '2026-09-04T10:00:00.000Z', [
        {
          name: 'Supino Reto',
          muscleKey: 'chest',
          muscleGroup: 'Peito',
          sets: [
            { weight: 40, reps: 12, setType: 'warmup' },
            { weight: 85, reps: 8 },
            { weight: 85, reps: 7 },
          ],
        },
      ]),
      makeSession('s1', '2026-08-10T10:00:00.000Z', [
        {
          name: 'Supino Reto',
          muscleKey: 'chest',
          muscleGroup: 'Peito',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
      ]),
      makeSession('s_bad', 'not-a-date', []),
    ]);

    expect(sessions).toHaveLength(2);
    const series = buildExerciseProgressionSeries(sessions, 'Supino Reto', 'pt-BR');
    expect(series).toHaveLength(2);
    expect(series[0].maxWeight).toBe(80);
    expect(series[0].volume).toBe(1280);
    expect(series[1].maxWeight).toBe(85);
    expect(series[1].reps).toBe(8);
    expect(series[1].totalReps).toBe(15);

    const monthly = buildMonthlyExerciseVolume(sessions, 'Supino Reto', 'pt-BR');
    expect(monthly).toHaveLength(2);
    expect(monthly[0].sets).toBe(2);
    expect(monthly[1].volume).toBe(85 * 15);
  });

  it('generates demo progression and monthly datasets with non-empty localized labels', () => {
    const demoProg = buildDemoProgressionData('pt-BR');
    const demoMonthly = buildDemoMonthlyData('pt-BR');
    expect(demoProg.length).toBeGreaterThanOrEqual(5);
    expect(demoMonthly.length).toBeGreaterThanOrEqual(4);
    expect(demoProg[0].date).toBeTruthy();
    expect(demoMonthly[0].month).toBeTruthy();
  });

  it('diagnoses empty, baseline, progressing, consolidating, and plateau states for loaded and bodyweight exercises', () => {
    expect(computeOverloadDiagnosis([], 'kg', trPt).status).toBe('baseline');

    const onePoint: ProgressionPoint[] = [
      { date: '01/08', fullDate: '01 ago', maxWeight: 80, max1RM: 101, volume: 1920, reps: 8, totalReps: 24 },
    ];
    expect(computeOverloadDiagnosis(onePoint, 'kg', trPt).status).toBe('baseline');

    const progressingLoaded: ProgressionPoint[] = [
      { date: '01/08', fullDate: '01 ago', maxWeight: 80, max1RM: 101, volume: 1920, reps: 8, totalReps: 24 },
      { date: '08/08', fullDate: '08 ago', maxWeight: 85, max1RM: 108, volume: 2040, reps: 8, totalReps: 24 },
    ];
    const progRes = computeOverloadDiagnosis(progressingLoaded, 'kg', trPt);
    expect(progRes.status).toBe('progressing');
    expect(progRes.growthPercent).toBe(6);

    const consolidatingLoaded: ProgressionPoint[] = [
      { date: '01/08', fullDate: '01 ago', maxWeight: 80, max1RM: 101, volume: 1920, reps: 8, totalReps: 24 },
      { date: '08/08', fullDate: '08 ago', maxWeight: 80, max1RM: 104, volume: 2080, reps: 9, totalReps: 26 },
    ];
    expect(computeOverloadDiagnosis(consolidatingLoaded, 'kg', trPt).status).toBe('consolidating');

    const plateauLoaded: ProgressionPoint[] = [
      { date: '01/08', fullDate: '01 ago', maxWeight: 80, max1RM: 101, volume: 1920, reps: 8, totalReps: 24 },
      { date: '08/08', fullDate: '08 ago', maxWeight: 80, max1RM: 101, volume: 1920, reps: 8, totalReps: 24 },
      { date: '15/08', fullDate: '15 ago', maxWeight: 80, max1RM: 101, volume: 1920, reps: 8, totalReps: 24 },
    ];
    const platRes = computeOverloadDiagnosis(plateauLoaded, 'kg', trPt);
    expect(platRes.status).toBe('plateau');
    expect(platRes.isPlateau).toBe(true);

    const progressingBw: ProgressionPoint[] = [
      { date: '01/08', fullDate: '01 ago', maxWeight: 0, max1RM: 0, volume: 0, reps: 10, totalReps: 30 },
      { date: '08/08', fullDate: '08 ago', maxWeight: 0, max1RM: 0, volume: 0, reps: 14, totalReps: 40 },
    ];
    const bwProg = computeOverloadDiagnosis(progressingBw, 'kg', trPt);
    expect(bwProg.isBodyweightOnly).toBe(true);
    expect(bwProg.status).toBe('progressing');

    const plateauBw: ProgressionPoint[] = [
      { date: '01/08', fullDate: '01 ago', maxWeight: 0, max1RM: 0, volume: 0, reps: 12, totalReps: 36 },
      { date: '08/08', fullDate: '08 ago', maxWeight: 0, max1RM: 0, volume: 0, reps: 12, totalReps: 36 },
      { date: '15/08', fullDate: '15 ago', maxWeight: 0, max1RM: 0, volume: 0, reps: 12, totalReps: 36 },
    ];
    expect(computeOverloadDiagnosis(plateauBw, 'kg', trPt).status).toBe('plateau');

    const consolidatingBw: ProgressionPoint[] = [
      { date: '01/08', fullDate: '01 ago', maxWeight: 0, max1RM: 0, volume: 0, reps: 12, totalReps: 36 },
      { date: '08/08', fullDate: '08 ago', maxWeight: 0, max1RM: 0, volume: 0, reps: 12, totalReps: 38 },
    ];
    expect(computeOverloadDiagnosis(consolidatingBw, 'kg', trPt).status).toBe('consolidating');
  });
});

describe('reconcileProfileSync', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns unchanged when profileReadFailed is true', () => {
    const enqueueCloudWrite = vi.fn();
    const res = reconcileProfileSync({
      userId: 'uid_sync_test',
      currentUid: 'uid_sync_test',
      nowIso: '2026-08-10T12:00:00.000Z',
      profileReadFailed: true,
      freshLocalUser: makeProfile(),
      remoteProfile: makeProfile({ updatedAt: '2026-08-10T11:00:00.000Z' }),
      resolution: 'smart_merge',
      enqueueCloudWrite,
    });
    expect(res.status).toBe('unchanged');
    expect(enqueueCloudWrite).not.toHaveBeenCalled();
  });

  it('merges newer remote profile while preserving local custom exercises and pushes back when local contributed', () => {
    const localProfile = makeProfile({
      name: 'Local Name',
      updatedAt: '2026-08-01T10:00:00.000Z',
      customExercises: [
        {
          id: 'custom_local_1',
          name: 'Remada Baixa Unilateral',
          muscleKey: 'back',
          category: 'Polia',
          equip: ['cables_free'],
          profile: 'Encurtado',
          stability: 'Alta',
          target: 'Dorsal',
          bio: 'Tração horizontal',
          cue: 'Puxe o cotovelo rente ao quadril',
          notes: '',
        },
      ],
    });
    const remoteProfile = makeProfile({
      name: 'Cloud Name',
      updatedAt: '2026-08-05T10:00:00.000Z',
      customExercises: [],
    });
    authStorage.saveUsers([localProfile]);
    const enqueueCloudWrite = vi.fn();

    const res = reconcileProfileSync({
      userId: 'uid_sync_test',
      currentUid: 'uid_sync_test',
      nowIso: '2026-08-10T12:00:00.000Z',
      profileReadFailed: false,
      freshLocalUser: localProfile,
      remoteProfile,
      resolution: 'smart_merge',
      enqueueCloudWrite,
    });

    expect(res.status).toBe('merged_to_local');
    expect(res.hasLocalChanges).toBe(true);
    expect(res.mergedProfileForEvent?.name).toBe('Cloud Name');
    expect(res.mergedProfileForEvent?.customExercises).toHaveLength(1);
    expect(enqueueCloudWrite).toHaveBeenCalledTimes(1);
  });

  it('respects keep_local when remote is newer, and use_cloud when local is newer', () => {
    const olderLocal = makeProfile({ updatedAt: '2026-08-01T10:00:00.000Z' });
    const newerRemote = makeProfile({ name: 'Remote', updatedAt: '2026-08-05T10:00:00.000Z' });
    authStorage.saveUsers([olderLocal]);

    const keepLocalWrite = vi.fn();
    const keepRes = reconcileProfileSync({
      userId: 'uid_sync_test',
      currentUid: 'uid_sync_test',
      nowIso: '2026-08-10T12:00:00.000Z',
      profileReadFailed: false,
      freshLocalUser: olderLocal,
      remoteProfile: newerRemote,
      resolution: 'keep_local',
      enqueueCloudWrite: keepLocalWrite,
    });
    expect(keepRes.status).toBe('pushed_to_cloud');
    expect(keepLocalWrite).toHaveBeenCalledTimes(1);

    const newerLocal = makeProfile({ name: 'Newer Local', updatedAt: '2026-08-09T10:00:00.000Z' });
    const olderRemote = makeProfile({ name: 'Older Remote', updatedAt: '2026-08-02T10:00:00.000Z' });
    authStorage.saveUsers([newerLocal]);

    const useCloudWrite = vi.fn();
    const useCloudRes = reconcileProfileSync({
      userId: 'uid_sync_test',
      currentUid: 'uid_sync_test',
      nowIso: '2026-08-10T12:00:00.000Z',
      profileReadFailed: false,
      freshLocalUser: newerLocal,
      remoteProfile: olderRemote,
      resolution: 'use_cloud',
      enqueueCloudWrite: useCloudWrite,
    });
    expect(useCloudRes.status).toBe('merged_to_local');
    expect(useCloudRes.mergedProfileForEvent?.name).toBe('Older Remote');
    expect(useCloudWrite).not.toHaveBeenCalled();
  });

  it('restores remote profile when local user is missing and pushes local when remote is missing', () => {
    const remoteOnly = makeProfile({ name: 'Restored From Cloud' });
    const enqueueWrite1 = vi.fn();
    const restoredRes = reconcileProfileSync({
      userId: 'uid_sync_test',
      currentUid: 'uid_sync_test',
      nowIso: '2026-08-10T12:00:00.000Z',
      profileReadFailed: false,
      freshLocalUser: undefined,
      remoteProfile: remoteOnly,
      resolution: 'smart_merge',
      enqueueCloudWrite: enqueueWrite1,
    });
    expect(restoredRes.status).toBe('merged_to_local');
    expect(restoredRes.mergedProfileForEvent?.name).toBe('Restored From Cloud');

    const enqueueWrite2 = vi.fn();
    const localOnlyRes = reconcileProfileSync({
      userId: 'uid_sync_test',
      currentUid: 'uid_sync_test',
      nowIso: '2026-08-10T12:00:00.000Z',
      profileReadFailed: false,
      freshLocalUser: makeProfile(),
      remoteProfile: null,
      resolution: 'smart_merge',
      enqueueCloudWrite: enqueueWrite2,
    });
    expect(localOnlyRes.status).toBe('pushed_to_cloud');
    expect(enqueueWrite2).toHaveBeenCalledTimes(1);
  });
});

describe('Keyboard Accessibility Flows', () => {
  afterEach(() => {
    cleanup();
  });

  it('NativeLineChart exposes slider semantics and scrubs points via ArrowLeft, ArrowRight, Home, End, and Escape', () => {
    const points = [
      { label: '01/08', value: 70 },
      { label: '08/08', value: 75 },
      { label: '15/08', value: 80 },
    ];

    render(
      <div style={{ width: 400, height: 240 }}>
        <NativeLineChart
          data={points}
          getXLabel={(d) => d.label}
          series={[{ key: 'load', label: 'Carga', color: '#10b981', getValue: (d) => d.value }]}
          ariaLabel="Gráfico de progressão de carga"
          renderTooltip={(d) => <div data-testid="chart-tooltip">{`${d.label}: ${d.value} kg`}</div>}
        />
      </div>
    );

    const slider = screen.getByRole('slider', { name: 'Gráfico de progressão de carga' });
    expect(slider.getAttribute('tabindex')).toBe('0');
    expect(slider.getAttribute('aria-valuemin')).toBe('0');
    expect(slider.getAttribute('aria-valuemax')).toBe('2');

    fireEvent.keyDown(slider, { key: 'Home' });
    expect(slider.getAttribute('aria-valuenow')).toBe('0');
    expect(slider.getAttribute('aria-valuetext')).toBe('01/08');
    expect(screen.getByTestId('chart-tooltip').textContent).toBe('01/08: 70 kg');

    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(slider.getAttribute('aria-valuenow')).toBe('1');
    expect(slider.getAttribute('aria-valuetext')).toBe('08/08');
    expect(screen.getByTestId('chart-tooltip').textContent).toBe('08/08: 75 kg');

    fireEvent.keyDown(slider, { key: 'End' });
    expect(slider.getAttribute('aria-valuenow')).toBe('2');
    expect(slider.getAttribute('aria-valuetext')).toBe('15/08');
    expect(screen.getByTestId('chart-tooltip').textContent).toBe('15/08: 80 kg');

    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(slider.getAttribute('aria-valuenow')).toBe('1');

    fireEvent.keyDown(slider, { key: 'Escape' });
    expect(screen.queryByTestId('chart-tooltip')).toBeNull();
  });

  it('AddExerciseModal renders semantic exercise selection buttons without autoFocus traps', () => {
    const onAddExercise = vi.fn();
    const onClose = vi.fn();

    render(
      <AddExerciseModal
        isOpen={true}
        onClose={onClose}
        onAddExercise={onAddExercise}
      />
    );

    const searchInput = screen.getByRole('searchbox');
    expect(searchInput.hasAttribute('autofocus')).toBe(false);

    fireEvent.change(searchInput, { target: { value: 'Supino Reto' } });
    const exerciseButton = screen
      .getAllByRole('button')
      .find((btn) => btn.textContent?.includes('Supino Reto'));

    expect(exerciseButton).toBeDefined();
    fireEvent.click(exerciseButton!);

    expect(onAddExercise).toHaveBeenCalledTimes(1);
    expect(onAddExercise.mock.calls[0][0].exercise.name).toContain('Supino Reto');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
