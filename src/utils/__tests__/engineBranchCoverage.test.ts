/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  serverTimestamp: vi.fn(() => ({ _methodName: 'serverTimestamp' })),
}));

import {
  buildConflictPreservedSessionId,
  detectMultiDeviceConflicts,
} from '../syncConflict';
import {
  getIntraZoneMuscleOrder,
  getMuscleFocusOrderRank,
  getSplitDisplayName,
  buildSplitDayPlans,
} from '../routineGenerator/focusZones';
import {
  deepCleanForFirestore,
  normalizeRemoteProfile,
  normalizeRemoteMeasurement,
  buildAllowedUserProfilePayload,
  buildAllowedRoutinePayload,
  buildAllowedSessionPayload,
  buildAllowedMeasurementPayload,
} from '../../services/firebase/firebaseSanitizers';
import type {
  BodyMeasurement,
  GeneratedWorkoutRoutine,
  UserProfile,
  WorkoutSessionSummary,
} from '../../types/workout';

const parseTs = (val: unknown): number => {
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
};

const extractTs = (item: unknown): number => {
  if (!item || typeof item !== 'object') return 0;
  const rec = item as { updatedAt?: unknown; date?: unknown };
  return parseTs(rec.updatedAt) || parseTs(rec.date) || 0;
};

describe('syncConflict full multi-device matrix', () => {
  it('generates distinct Firestore-safe conflict preserved IDs', () => {
    const id1 = buildConflictPreservedSessionId('sess/with spaces');
    const id2 = buildConflictPreservedSessionId('sess/with spaces');
    expect(id1).not.toBe(id2);
    expect(id1).toMatch(/^[a-zA-Z0-9_.\-:]+$/);
    expect(id1).toContain('_offline_');
  });

  it('detects conflicts across sessions, routines, measurements, tombstones and profile', () => {
    const t1 = '2026-05-01T10:00:00.000Z';
    const t2 = '2026-05-02T10:00:00.000Z';
    const t3 = '2026-05-03T10:00:00.000Z';

    const localSessions: WorkoutSessionSummary[] = [
      { id: 's_dirty_conflict', date: t1, updatedAt: t1, splitName: 'Push', totalSets: 10, totalVolumeLoadKg: 5000, completedExercises: [] },
      { id: 's_local_newer', date: t2, updatedAt: t3, splitName: 'Pull', totalSets: 10, totalVolumeLoadKg: 5000, completedExercises: [] },
      { id: 's_rem_del_local_newer', date: t2, updatedAt: t3, splitName: 'Legs', totalSets: 8, totalVolumeLoadKg: 4000, completedExercises: [] },
      { id: 's_rem_del_dirty', date: t1, updatedAt: t1, splitName: 'Upper', totalSets: 8, totalVolumeLoadKg: 4000, completedExercises: [] },
      { id: 's_rem_del_clean', date: t1, updatedAt: t1, splitName: 'Lower', totalSets: 8, totalVolumeLoadKg: 4000, completedExercises: [] },
      { id: 's_local_only', date: t3, updatedAt: t3, splitName: 'Full', totalSets: 9, totalVolumeLoadKg: 3500, completedExercises: [] },
    ];

    const remoteSessions: Array<WorkoutSessionSummary & { deleted?: boolean; deletedAt?: string }> = [
      { id: 's_dirty_conflict', date: t1, updatedAt: t2, splitName: 'Push', totalSets: 12, totalVolumeLoadKg: 6000, completedExercises: [] },
      { id: 's_local_newer', date: t2, updatedAt: t2, splitName: 'Pull', totalSets: 10, totalVolumeLoadKg: 5000, completedExercises: [] },
      { id: 's_rem_del_local_newer', date: t2, updatedAt: t2, deleted: true, deletedAt: t2, splitName: 'Legs', totalSets: 8, totalVolumeLoadKg: 4000, completedExercises: [] },
      { id: 's_rem_del_dirty', date: t1, updatedAt: t2, deleted: true, deletedAt: t2, splitName: 'Upper', totalSets: 8, totalVolumeLoadKg: 4000, completedExercises: [] },
      { id: 's_rem_del_clean', date: t1, updatedAt: t2, deleted: true, deletedAt: t2, splitName: 'Lower', totalSets: 8, totalVolumeLoadKg: 4000, completedExercises: [] },
      { id: 's_local_tomb', date: t1, updatedAt: t1, splitName: 'Old', totalSets: 6, totalVolumeLoadKg: 2000, completedExercises: [] },
      { id: 's_remote_only', date: t2, updatedAt: t2, splitName: 'Remote', totalSets: 6, totalVolumeLoadKg: 2000, completedExercises: [] },
    ];

    const localRoutines: GeneratedWorkoutRoutine[] = [
      { id: 'r_ver_conflict', letter: 'A', name: 'A', subtitle: '', split: 'upper', muscleGroups: ['chest'], items: [], totalSets: 8, estimatedMinutes: 40, version: 1, updatedAt: t2 },
      { id: 'r_local_ver', letter: 'B', name: 'B', subtitle: '', split: 'lower', muscleGroups: ['quadriceps'], items: [], totalSets: 8, estimatedMinutes: 40, version: 3, updatedAt: t2 },
      { id: 'r_rem_del_newer', letter: 'C', name: 'C', subtitle: '', split: 'push', muscleGroups: ['chest'], items: [], totalSets: 8, estimatedMinutes: 40, updatedAt: t3 },
      { id: 'r_rem_del_dirty', letter: 'D', name: 'D', subtitle: '', split: 'pull', muscleGroups: ['back'], items: [], totalSets: 8, estimatedMinutes: 40, updatedAt: t1 },
      { id: 'r_rem_del_clean', letter: 'E', name: 'E', subtitle: '', split: 'legs', muscleGroups: ['glutes'], items: [], totalSets: 8, estimatedMinutes: 40, updatedAt: t1 },
      { id: 'r_local_only', letter: 'F', name: 'F', subtitle: '', split: 'fullbody', muscleGroups: ['abs'], items: [], totalSets: 6, estimatedMinutes: 30, updatedAt: t3 },
    ];

    const remoteRoutines: Array<GeneratedWorkoutRoutine & { deleted?: boolean; deletedAt?: string }> = [
      { id: 'r_ver_conflict', letter: 'A', name: 'A', subtitle: '', split: 'upper', muscleGroups: ['chest'], items: [], totalSets: 8, estimatedMinutes: 40, version: 2, updatedAt: t2 },
      { id: 'r_local_ver', letter: 'B', name: 'B', subtitle: '', split: 'lower', muscleGroups: ['quadriceps'], items: [], totalSets: 8, estimatedMinutes: 40, version: 1, updatedAt: t2 },
      { id: 'r_rem_del_newer', letter: 'C', name: 'C', subtitle: '', split: 'push', muscleGroups: ['chest'], items: [], totalSets: 8, estimatedMinutes: 40, deleted: true, deletedAt: t2, updatedAt: t2 },
      { id: 'r_rem_del_dirty', letter: 'D', name: 'D', subtitle: '', split: 'pull', muscleGroups: ['back'], items: [], totalSets: 8, estimatedMinutes: 40, deleted: true, deletedAt: t2, updatedAt: t2 },
      { id: 'r_rem_del_clean', letter: 'E', name: 'E', subtitle: '', split: 'legs', muscleGroups: ['glutes'], items: [], totalSets: 8, estimatedMinutes: 40, deleted: true, deletedAt: t2, updatedAt: t2 },
      { id: 'r_local_tomb', letter: 'A', name: 'Old', subtitle: '', split: 'upper', muscleGroups: ['chest'], items: [], totalSets: 8, estimatedMinutes: 40, updatedAt: t1 },
      { id: 'r_remote_only', letter: 'B', name: 'New', subtitle: '', split: 'lower', muscleGroups: ['glutes'], items: [], totalSets: 8, estimatedMinutes: 40, updatedAt: t2 },
    ];

    const localMeasurements: BodyMeasurement[] = [
      { id: 'm_dirty', date: t1, weightKg: 80, updatedAt: t1 },
      { id: 'm_local_newer', date: t2, weightKg: 79, updatedAt: t3 },
      { id: 'm_rem_del_newer', date: t2, weightKg: 78, updatedAt: t3 },
      { id: 'm_rem_del_dirty', date: t1, weightKg: 78, updatedAt: t1 },
      { id: 'm_local_only', date: t3, weightKg: 77, updatedAt: t3 },
    ];

    const remoteMeasurements: Array<BodyMeasurement & { deleted?: boolean; deletedAt?: string }> = [
      { id: 'm_dirty', date: t1, weightKg: 81, updatedAt: t2 },
      { id: 'm_local_newer', date: t2, weightKg: 79, updatedAt: t2 },
      { id: 'm_rem_del_newer', date: t2, weightKg: 78, deleted: true, deletedAt: t2, updatedAt: t2 },
      { id: 'm_rem_del_dirty', date: t1, weightKg: 78, deleted: true, deletedAt: t2, updatedAt: t2 },
      { id: 'm_local_tomb', date: t1, weightKg: 82, updatedAt: t1 },
      { id: 'm_remote_only', date: t2, weightKg: 76, updatedAt: t2 },
    ];

    const baseProfile = {
      id: 'u1',
      name: 'Atleta',
      password: '',
      gender: 'male',
      weightKg: 80,
      heightM: 1.8,
      level: 'intermediate',
      focus: 'balanced',
      frequency: 4,
      exercisesPerMuscle: 2,
      muscleBudgets: {},
      createdAt: t1,
    } as UserProfile;

    const report = detectMultiDeviceConflicts({
      userId: 'u1',
      localSessions,
      remoteSessions,
      localRoutines,
      remoteRoutines,
      localMeasurements,
      remoteMeasurements,
      localProfile: { ...baseProfile, updatedAt: t1 },
      remoteProfile: { ...baseProfile, updatedAt: t2 },
      dirtyQueue: {
        sessions: ['s_dirty_conflict', 's_rem_del_dirty'],
        routines: ['r_ver_conflict', 'r_rem_del_dirty'],
        measurements: ['m_dirty', 'm_rem_del_dirty'],
      },
      tombstones: {
        sessions: { s_local_tomb: t2 },
        routines: { r_local_tomb: t2 },
        measurements: { m_local_tomb: t2 },
      },
      savedIncrementalCursorMs: parseTs(t1),
      sessionsIncremental: true,
      routinesIncremental: true,
      measurementsIncremental: true,
      extractTimestamp: extractTs,
      parseTimestampValue: parseTs,
    });

    expect(report).not.toBeNull();
    expect(report!.directConflictCount).toBeGreaterThanOrEqual(6);
    expect(report!.hasLocalPendingSessions).toBe(true);
    expect(report!.items.length).toBeLessThanOrEqual(12);

    // Profile local newer only -> no conflict when remote has nothing newer
    const noConflict = detectMultiDeviceConflicts({
      userId: 'u1',
      localSessions: [],
      remoteSessions: [],
      localRoutines: [],
      remoteRoutines: [],
      localMeasurements: [],
      remoteMeasurements: [],
      localProfile: { ...baseProfile, updatedAt: t3 },
      remoteProfile: { ...baseProfile, updatedAt: t1 },
      dirtyQueue: { sessions: [], routines: [], measurements: [] },
      tombstones: { sessions: {}, routines: {}, measurements: {} },
      savedIncrementalCursorMs: 0,
      sessionsIncremental: false,
      routinesIncremental: false,
      measurementsIncremental: false,
      extractTimestamp: extractTs,
      parseTimestampValue: parseTs,
    });
    expect(noConflict).toBeNull();
  });
});

describe('routineGenerator/focusZones comprehensive coverage', () => {
  it('orders muscles inside every gym zone and computes focus ranks', () => {
    expect(getIntraZoneMuscleOrder('legs', 'glutes')[0]).toBe('glutes');
    expect(getIntraZoneMuscleOrder('legs', 'balanced')[0]).toBe('quadriceps');
    expect(getIntraZoneMuscleOrder('back')).toEqual(['back', 'rear_delts']);
    expect(getIntraZoneMuscleOrder('chest')).toEqual(['chest']);
    expect(getIntraZoneMuscleOrder('shoulders')).toEqual(['shoulders']);
    expect(getIntraZoneMuscleOrder('arms', 'v_taper')).toEqual(['biceps', 'triceps']);
    expect(getIntraZoneMuscleOrder('arms', 'balanced')).toEqual(['triceps', 'biceps']);
    expect(getIntraZoneMuscleOrder('core')).toEqual(['abs']);

    expect(getMuscleFocusOrderRank('glutes', 'glutes')).toBeLessThan(
      getMuscleFocusOrderRank('chest', 'glutes')
    );
    expect(getMuscleFocusOrderRank('back', 'v_taper')).toBeLessThan(
      getMuscleFocusOrderRank('quadriceps', 'v_taper')
    );
  });

  it('returns display names for all split options and fallback', () => {
    expect(getSplitDisplayName('fullbody')).toBe('Fullbody');
    expect(getSplitDisplayName('abcde')).toBe('ABCDE');
    expect(getSplitDisplayName('upper_lower')).toBe('Upper/Lower');
    expect(getSplitDisplayName('upper')).toBe('Upper');
    expect(getSplitDisplayName('lower')).toBe('Lower');
    expect(getSplitDisplayName('ppl')).toBe('PPL');
    expect(getSplitDisplayName('push')).toBe('Push');
    expect(getSplitDisplayName('pull')).toBe('Pull');
    expect(getSplitDisplayName('legs')).toBe('Legs');
    expect(getSplitDisplayName('unknown')).toBe('Fullbody');
  });

  it('builds valid day plans across every split and frequency branch', () => {
    expect(buildSplitDayPlans('fullbody', 3, 'glutes')).toHaveLength(3);
    expect(buildSplitDayPlans('abcde', 4, 'balanced')).toHaveLength(4);
    expect(buildSplitDayPlans('abcde', 5, 'balanced')).toHaveLength(5);
    expect(buildSplitDayPlans('lower', 2, 'glutes')).toHaveLength(2);
    expect(buildSplitDayPlans('upper', 3, 'v_taper')).toHaveLength(3);
    expect(buildSplitDayPlans('push', 2, 'balanced')).toHaveLength(2);
    expect(buildSplitDayPlans('pull', 2, 'balanced')).toHaveLength(2);
    expect(buildSplitDayPlans('legs', 3, 'glutes')).toHaveLength(3);

    expect(buildSplitDayPlans('ppl', 1, 'balanced')).toHaveLength(1);
    expect(buildSplitDayPlans('ppl', 2, 'balanced')).toHaveLength(2);
    expect(buildSplitDayPlans('ppl', 3, 'balanced')).toHaveLength(3);
    expect(buildSplitDayPlans('ppl', 4, 'balanced')).toHaveLength(4);
    expect(buildSplitDayPlans('ppl', 6, 'balanced')).toHaveLength(6);

    expect(buildSplitDayPlans('upper_lower', 1, 'balanced')).toHaveLength(1);
    expect(buildSplitDayPlans('upper_lower', 2, 'balanced')).toHaveLength(2);
    expect(buildSplitDayPlans('upper_lower', 3, 'balanced')).toHaveLength(3);
    expect(buildSplitDayPlans('upper_lower', 6, 'balanced')).toHaveLength(6);
  });
});

describe('firebaseSanitizers payload & normalization branches', () => {
  it('cleans undefined deeply while preserving Date and Firestore FieldValue', () => {
    const now = new Date();
    const cleaned = deepCleanForFirestore({
      a: undefined,
      b: null,
      c: [1, undefined, { nested: undefined, ok: true }],
      d: now,
    });
    expect(cleaned).toEqual({ b: null, c: [1, { ok: true }], d: now });
  });

  it('normalizes remote profiles and measurements converting null fields to undefined', () => {
    const prof = normalizeRemoteProfile({
      id: 'u1',
      name: 'Test',
      serverTimestamp: { seconds: 1 },
      bodyFatPercent: null,
      nutritionPlan: null,
      age: null,
      email: null,
      equip: null,
      customExercises: null,
      exerciseGoals: null,
      achievedGoals: null,
      weightUnit: null,
    });
    expect((prof as unknown as Record<string, unknown>).serverTimestamp).toBeUndefined();
    expect(prof.bodyFatPercent).toBeUndefined();
    expect(prof.weightUnit).toBeUndefined();

    const meas = normalizeRemoteMeasurement({
      id: 'm1',
      date: '2026-05-01',
      weightKg: 80,
      waistCm: null,
      chestCm: null,
      armsCm: null,
      thighsCm: null,
      calvesCm: null,
      hipsCm: null,
      bodyFatPercent: null,
      photoFront: null,
      photoBack: null,
      photoSide: null,
      notes: null,
    });
    expect(meas.waistCm).toBeUndefined();
    expect(meas.photoFront).toBeUndefined();
  });

  it('sanitizes full profile, routine, session, and measurement payloads safely', () => {
    const profilePayload = buildAllowedUserProfilePayload(
      {
        id: 'u1',
        username: 'atleta_pro',
        name: '   ',
        password: 'secret',
        gender: 'female',
        weightKg: 62,
        heightM: 1.65,
        level: 'advanced',
        focus: 'glutes',
        frequency: 5,
        exercisesPerMuscle: 3,
        weeklyBudget: 80,
        muscleBudgets: { glutes: 18 },
        weightUnit: 'lb',
        customExercises: [
          {
            id: 'cex_1',
            name: 'Elevação Pélvica Smith',
            muscleKey: 'glutes',
            category: 'Máquina',
            equip: ['full_gym'],
            profile: 'Pico',
            stability: 'Máxima',
            target: 'Glúteo Máximo',
            bio: 'Estabilidade guiada',
            cue: 'Pausa no topo',
            notes: 'Banco 35cm',
          },
          { id: '', name: 'Invalid', muscleKey: 'glutes' } as never,
        ],
        exerciseGoals: {
          ex_1: {
            exerciseName: 'Agachamento',
            targetWeightKg: 120,
            targetReps: 8,
            target1RMKg: 150,
            achievedAt: '2026-05-01T00:00:00Z',
            updatedAt: '2026-05-01T00:00:00Z',
          },
          empty_goal: { exerciseName: 'Vazio', updatedAt: '2026-05-01' },
        },
        achievedGoals: [
          {
            id: 'ag_1',
            exerciseName: 'Agachamento',
            goalLabel: '120kg x 8',
            targetWeightKg: 120,
            targetReps: 8,
            target1RMKg: 150,
            achievedWeightKg: 120,
            achievedReps: 8,
            achievedAt: '2026-05-01T00:00:00Z',
          },
          { id: '', exerciseName: '', goalLabel: '', achievedAt: '' },
        ],
        createdAt: '2026-01-01T00:00:00Z',
      } as unknown as UserProfile,
      'uid_99'
    );

    expect(profilePayload.name).toBe('Atleta');
    expect(profilePayload.weightUnit).toBe('lb');
    expect(profilePayload.password).toBeUndefined();
    expect((profilePayload.customExercises as unknown[]).length).toBe(1);
    expect(Object.keys(profilePayload.exerciseGoals as Record<string, unknown>)).toEqual(['ex_1']);
    expect((profilePayload.achievedGoals as unknown[]).length).toBe(1);

    const routinePayload = buildAllowedRoutinePayload(
      {
        id: 'r/1',
        letter: 'A',
        name: '  ',
        subtitle: 'Upper',
        split: 'upper',
        muscleGroups: ['chest'],
        items: [],
        totalSets: 12,
        estimatedMinutes: 50,
        isCustom: true,
        version: 2,
      },
      'uid_99'
    );
    expect(routinePayload.name).toBe('Treino');
    expect(routinePayload.isCustom).toBe(true);

    const sessionPayload = buildAllowedSessionPayload(
      {
        id: 's/1',
        date: '2026-05-01T10:00:00Z',
        splitName: 'Treino A',
        totalSets: 14,
        totalVolumeLoadKg: 8200,
        completedExercises: [],
        notes: 'Ótimo treino',
      },
      'uid_99'
    );
    expect(sessionPayload.totalVolumeLoadKg).toBe(8200);

    const measPayload = buildAllowedMeasurementPayload(
      {
        id: 'm/1',
        date: '2026-05-01',
        weightKg: 62.4,
        photoFront: 'data:image/jpeg;base64,abc123',
        photoBack: 'idb-photo:123',
        photoSide: 'x'.repeat(300_000),
      },
      'uid_99'
    );
    expect(measPayload.photoFront).toBe('data:image/jpeg;base64,abc123');
    expect(measPayload.photoBack).toBeNull();
    expect(measPayload.photoSide).toBeNull();
  });
});
