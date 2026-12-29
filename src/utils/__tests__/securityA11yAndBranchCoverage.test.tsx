// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import type { Firestore } from 'firebase/firestore';

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  serverTimestamp: vi.fn(() => ({ _methodName: 'serverTimestamp' })),
}));

import {
  isValidCustomExercise,
  isValidAchievedGoalMilestone,
  isValidNutritionPlan,
  isValidWorkoutRoutineRecord,
  isValidWorkoutSessionRecord,
} from '../backupGuards';
import {
  safeJsonParse,
  decodeLegacyIfEncrypted,
  isLegacyEncrypted,
  LEGACY_SALT_KEY,
} from '../storage/legacyDecode';
import {
  parseDecimalNumber,
  calculateVolumeLoad,
  calculate1RM,
  calculate6RM,
  estimateNextSetWeight,
  getStartOfCurrentWeekMs,
} from '../storage/workoutMath';
import { createCloudOpBuilders } from '../../services/firebase/cloudOpBuilders';
import { NativeBarChart } from '../../components/common/charts/NativeBarChart';
import { SmartTermTooltip } from '../../components/SmartTermTooltip';
import type {
  BodyMeasurement,
  GeneratedWorkoutRoutine,
  UserProfile,
  WorkoutSessionSummary,
} from '../../types/workout';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('backupGuards runtime validation', () => {
  it('validates custom exercises and rejects malformed inputs', () => {
    expect(isValidCustomExercise({ id: 'ex_1', name: 'Supino Reto' })).toBe(true);
    expect(isValidCustomExercise({ id: '  ', name: 'Supino' })).toBe(false);
    expect(isValidCustomExercise({ id: 'ex_1', name: '' })).toBe(false);
    expect(isValidCustomExercise(null)).toBe(false);
    expect(isValidCustomExercise(['ex_1'])).toBe(false);
  });

  it('validates achieved goal milestones', () => {
    expect(
      isValidAchievedGoalMilestone({
        id: 'goal_1',
        exerciseName: 'Agachamento',
        achievedAt: '2026-05-01T10:00:00Z',
      })
    ).toBe(true);
    expect(isValidAchievedGoalMilestone({ id: 'goal_1', exerciseName: 'Agachamento' })).toBe(false);
    expect(isValidAchievedGoalMilestone('invalid')).toBe(false);
  });

  it('validates nutrition plans with finite positive calories and macros', () => {
    expect(
      isValidNutritionPlan({
        targetCalories: 2400,
        proteinGrams: 180,
        carbsGrams: 260,
        fatsGrams: 70,
      })
    ).toBe(true);
    expect(
      isValidNutritionPlan({
        targetCalories: 0,
        proteinGrams: 180,
        carbsGrams: 260,
        fatsGrams: 70,
      })
    ).toBe(false);
    expect(
      isValidNutritionPlan({
        targetCalories: Number.POSITIVE_INFINITY,
        proteinGrams: 180,
        carbsGrams: 260,
        fatsGrams: 70,
      })
    ).toBe(false);
    expect(isValidNutritionPlan(undefined)).toBe(false);
  });

  it('validates workout routine and session records', () => {
    expect(isValidWorkoutRoutineRecord({ id: 'r_1', items: [] })).toBe(true);
    expect(isValidWorkoutRoutineRecord({ id: 'r_1', items: 'not-an-array' })).toBe(false);
    expect(isValidWorkoutRoutineRecord({ id: '   ', items: [] })).toBe(false);

    expect(isValidWorkoutSessionRecord({ id: 's_1' })).toBe(true);
    expect(isValidWorkoutSessionRecord({ id: '' })).toBe(false);
    expect(isValidWorkoutSessionRecord(null)).toBe(false);
  });
});

describe('storage/legacyDecode security & compatibility', () => {
  it('strips prototype pollution keys via safeJsonParse', () => {
    const raw =
      '{"name":"Atleta","__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"x":2}}';
    const parsed = safeJsonParse<Record<string, unknown>>(raw);
    expect(parsed.name).toBe('Atleta');
    expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parsed, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parsed, 'prototype')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('detects legacy prefixed payloads and passes plain JSON untouched', () => {
    expect(isLegacyEncrypted('{"ok":true}')).toBe(false);
    expect(isLegacyEncrypted('__mtp_sec_v1__:abc')).toBe(true);
    expect(isLegacyEncrypted('__mtp_sec_v2__:0123456789abcdef:abc')).toBe(true);
    expect(decodeLegacyIfEncrypted('{"plain":1}')).toBe('{"plain":1}');
  });

  it('decodes legacy V1 and V2 payloads and safely falls back on corruption', () => {
    const encoder = new TextEncoder();
    const keyBytes = encoder.encode('MTP_PRO_2026_PRIVATE_VAULT_KEY_#9812');
    const plain = '{"v":1}';
    const plainBytes = encoder.encode(plain);

    // Encode V1
    let v1Binary = '';
    for (let i = 0; i < plainBytes.length; i++) {
      v1Binary += String.fromCharCode(plainBytes[i] ^ keyBytes[i % keyBytes.length] ^ ((i * 31) & 0xff));
    }
    const v1Stored = `__mtp_sec_v1__:${btoa(v1Binary)}`;
    expect(decodeLegacyIfEncrypted(v1Stored)).toBe(plain);

    // Encode V2 with custom device salt
    const salt = 'a'.repeat(32);
    localStorage.setItem(LEGACY_SALT_KEY, salt);
    const v2Key = encoder.encode(`MTP_PRO_2026_PRIVATE_VAULT_KEY_#9812::${salt}`);
    const nonceHex = '0102030405060708';
    const nonceBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    let v2Binary = '';
    for (let i = 0; i < plainBytes.length; i++) {
      const nonceByte = nonceBytes[i & 7] ^ ((i * 53) & 0xff);
      v2Binary += String.fromCharCode(plainBytes[i] ^ v2Key[i % v2Key.length] ^ nonceByte);
    }
    const v2Stored = `__mtp_sec_v2__:${nonceHex}:${btoa(v2Binary)}`;
    expect(decodeLegacyIfEncrypted(v2Stored)).toBe(plain);

    // Malformed payloads safely return original string
    expect(decodeLegacyIfEncrypted('__mtp_sec_v2__:short:abc')).toBe('__mtp_sec_v2__:short:abc');
    expect(decodeLegacyIfEncrypted('__mtp_sec_v2__:0123456789abcdef:%%%invalid%%%')).toBe(
      '__mtp_sec_v2__:0123456789abcdef:%%%invalid%%%'
    );
    expect(decodeLegacyIfEncrypted('__mtp_sec_v1__:%%%invalid%%%')).toBe(
      '__mtp_sec_v1__:%%%invalid%%%'
    );
  });
});

describe('storage/workoutMath edge cases', () => {
  it('parses decimal numbers with comma, dot, numeric and invalid inputs', () => {
    expect(parseDecimalNumber('22,5')).toBe(22.5);
    expect(parseDecimalNumber(' 45.25 ')).toBe(45.25);
    expect(parseDecimalNumber(80)).toBe(80);
    expect(Number.isNaN(parseDecimalNumber(Number.POSITIVE_INFINITY))).toBe(true);
    expect(Number.isNaN(parseDecimalNumber(''))).toBe(true);
    expect(Number.isNaN(parseDecimalNumber(null))).toBe(true);
  });

  it('calculates volume load excluding warmup and incomplete sets', () => {
    const vol = calculateVolumeLoad({
      ex_1: { weight: '100', reps: '10', done: true, setType: 'working' },
      ex_2: { weight: '50', reps: '15', done: true, setType: 'warmup' },
      ex_3: { weight: '80', reps: '8', done: false, setType: 'working' },
      ex_4: { weight: '22,5', reps: '10', done: true, setType: 'drop' },
    });
    expect(vol).toBe(1225);
  });

  it('computes 1RM, 6RM and next set weight with caps and guards', () => {
    expect(calculate1RM('100', '1')).toBe(100);
    expect(calculate1RM(100, 10)).toBe(133.3);
    expect(calculate1RM(100, 50)).toBe(200); // capped at 30 reps
    expect(calculate1RM(0, 10)).toBeNull();
    expect(calculate1RM('abc', 10)).toBeNull();

    expect(calculate6RM(100, 10)).toBe(111);
    expect(calculate6RM(-5, 10)).toBeNull();

    expect(estimateNextSetWeight(100, 10, 8)).toBe(105);
    expect(estimateNextSetWeight(100, 10, Number.NaN)).toBe(100);
    expect(estimateNextSetWeight(0, 10)).toBeNull();
  });

  it('aligns start of current week to Monday 00:00:00 for both Sunday and mid-week dates', () => {
    // 2026-05-10 is Sunday -> Monday is 2026-05-04
    const sunday = new Date(2026, 4, 10, 18, 30, 0);
    const mondayFromSun = new Date(getStartOfCurrentWeekMs(sunday));
    expect(mondayFromSun.getDay()).toBe(1);
    expect(mondayFromSun.getDate()).toBe(4);
    expect(mondayFromSun.getHours()).toBe(0);

    // 2026-05-06 is Wednesday -> Monday is 2026-05-04
    const wednesday = new Date(2026, 4, 6, 12, 0, 0);
    const mondayFromWed = new Date(getStartOfCurrentWeekMs(wednesday));
    expect(mondayFromWed.getTime()).toBe(mondayFromSun.getTime());
  });
});

describe('firebase/cloudOpBuilders', () => {
  it('builds sanitized profile, routine, session, measurement and tombstone cloud operations', () => {
    const builders = createCloudOpBuilders({} as Firestore);
    const uid = 'uid_123';

    const profile: UserProfile = {
      id: uid,
      username: 'atleta_teste',
      name: 'Atleta Teste',
      email: 'atleta@test.com',
      password: '',
      gender: 'male',
      age: 30,
      weightKg: 80,
      heightM: 1.8,
      level: 'intermediate',
      focus: 'balanced',
      frequency: 4,
      exercisesPerMuscle: 2,
      weeklyBudget: 80,
      muscleBudgets: {
        chest: 12,
        back: 12,
        quadriceps: 12,
        hamstrings: 10,
        glutes: 10,
        shoulders: 10,
        rear_delts: 6,
        biceps: 8,
        triceps: 8,
        calves: 6,
        abs: 6,
      },
      createdAt: '2026-01-01T00:00:00Z',
    };

    const profileOp = builders.buildProfileCloudOp(profile, uid);
    expect(profileOp.type).toBe('set');
    if (profileOp.type === 'set') {
      expect(profileOp.merge).toBe(true);
    }
    expect((profileOp.ref as unknown as { path: string }).path).toBe('users/uid_123');

    const routine: GeneratedWorkoutRoutine = {
      id: 'routine/unsafe id',
      letter: 'A',
      name: 'Treino A',
      subtitle: 'Peito',
      split: 'upper',
      muscleGroups: ['chest'],
      items: [],
      totalSets: 8,
      estimatedMinutes: 40,
    };
    const routineOp = builders.buildRoutineCloudOp(uid, routine);
    expect((routineOp.ref as unknown as { path: string }).path).toMatch(/^users\/uid_123\/routines\/[a-zA-Z0-9_.\-:]+$/);

    const routineTombstone = builders.buildRoutineTombstoneCloudOp(uid, 'routine/unsafe', '2026-05-01T00:00:00Z');
    expect(routineTombstone.type).toBe('set');
    if (routineTombstone.type === 'set') {
      expect((routineTombstone.data as Record<string, unknown>).deleted).toBe(true);
    }

    const session: WorkoutSessionSummary = {
      id: 'sess/1',
      date: '2026-05-01T10:00:00Z',
      splitName: 'Treino A',
      totalVolumeLoadKg: 5000,
      totalSets: 12,
      completedExercises: [],
    };
    const sessionOp = builders.buildSessionCloudOp(uid, session);
    expect((sessionOp.ref as unknown as { path: string }).path).toMatch(/^users\/uid_123\/sessions\//);

    const sessionTombstone = builders.buildSessionTombstoneCloudOp(uid, 'sess/1');
    expect(sessionTombstone.type).toBe('set');
    if (sessionTombstone.type === 'set') {
      expect((sessionTombstone.data as Record<string, unknown>).deleted).toBe(true);
    }

    const measurement: BodyMeasurement = {
      id: 'meas/1',
      date: '2026-05-01',
      weightKg: 79.5,
    };
    const measOp = builders.buildMeasurementCloudOp(uid, measurement);
    expect((measOp.ref as unknown as { path: string }).path).toMatch(/^users\/uid_123\/measurements\//);

    const measTombstone = builders.buildMeasurementTombstoneCloudOp(uid, 'meas/1', '2026-05-02T00:00:00Z');
    expect(measTombstone.type).toBe('set');
    if (measTombstone.type === 'set') {
      expect((measTombstone.data as Record<string, unknown>).deleted).toBe(true);
    }
  });
});

describe('Accessibility: NativeBarChart keyboard scrubbing & focus rings', () => {
  const sampleData = [
    { label: 'Sem 1', volume: 4200 },
    { label: 'Sem 2', volume: 5100 },
    { label: 'Sem 3', volume: 6300 },
  ];

  it('supports keyboard slider navigation (Home, ArrowRight, End, ArrowLeft, Escape) with live ARIA values', () => {
    const { getByRole, queryByText } = render(
      <NativeBarChart
        data={sampleData}
        getXLabel={(d) => d.label}
        getValue={(d) => d.volume}
        seriesLabel="Volume semanal"
        barColor="#10b981"
        barHoverColor="#34d399"
        yUnit="kg"
        isLight
        ariaLabel="Gráfico de volume"
        renderTooltip={(d) => <div>{`Tooltip: ${d.label} - ${d.volume}`}</div>}
      />
    );

    const slider = getByRole('slider', { name: 'Gráfico de volume' });
    expect(slider.getAttribute('tabindex')).toBe('0');
    expect(slider.getAttribute('aria-valuemin')).toBe('0');
    expect(slider.getAttribute('aria-valuemax')).toBe('2');
    expect(slider.getAttribute('class')).toContain('focus-visible:ring-2');

    // Home selects index 0
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(slider.getAttribute('aria-valuenow')).toBe('0');
    expect(slider.getAttribute('aria-valuetext')).toBe('Sem 1');
    expect(queryByText('Tooltip: Sem 1 - 4200')).toBeTruthy();

    // ArrowRight moves to index 1
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(slider.getAttribute('aria-valuenow')).toBe('1');
    expect(slider.getAttribute('aria-valuetext')).toBe('Sem 2');
    expect(queryByText('Tooltip: Sem 2 - 5100')).toBeTruthy();

    // End jumps to last index
    fireEvent.keyDown(slider, { key: 'End' });
    expect(slider.getAttribute('aria-valuenow')).toBe('2');
    expect(slider.getAttribute('aria-valuetext')).toBe('Sem 3');

    // ArrowLeft steps back to index 1
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(slider.getAttribute('aria-valuenow')).toBe('1');

    // Escape clears tooltip selection
    fireEvent.keyDown(slider, { key: 'Escape' });
    expect(queryByText('Tooltip: Sem 2 - 5100')).toBeNull();
  });

  it('keeps visible focus ring on SmartTermTooltip trigger button', () => {
    const { getByRole } = render(
      <SmartTermTooltip term="1RM">
        <span>1RM</span>
      </SmartTermTooltip>
    );
    const btn = getByRole('button');
    expect(btn.className).toContain('focus-visible:ring-2');
  });
});
