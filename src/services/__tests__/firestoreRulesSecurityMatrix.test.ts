/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  USER_PROFILE_ALLOWED_KEYS,
  ROUTINE_ALLOWED_KEYS,
  SESSION_ALLOWED_KEYS,
  MEASUREMENT_ALLOWED_KEYS,
  FIRESTORE_LIMITS,
  FIRESTORE_DOC_ID_REGEX,
} from '../firebase/firestoreContract';
import {
  buildAllowedUserProfilePayload,
  buildAllowedRoutinePayload,
  buildAllowedSessionPayload,
  buildAllowedMeasurementPayload,
} from '../firebase/firebaseSanitizers';
import { createDefaultBudgets } from '../../utils/auth';

const rootDir = path.resolve(__dirname, '../../..');
const rulesText = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf8'));

function extractHasOnlyKeys(source: string, fnName: string): string[] {
  const fnIdx = source.indexOf(`function ${fnName}`);
  expect(fnIdx).toBeGreaterThan(-1);
  const slice = source.slice(fnIdx, fnIdx + 1200);
  const match = slice.match(/hasOnly\(\[([\s\S]*?)\]\)/);
  expect(match).not.toBeNull();
  return Array.from(match![1].matchAll(/'([^']+)'/g)).map((m) => m[1]).sort();
}

describe('Firestore security rules & domain contract matrix', () => {
  it('enforces default deny-all, authenticated connection probe, and strict owner isolation', () => {
    expect(rulesText).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
    expect(rulesText).toMatch(/match \/test\/connection\s*\{\s*allow get: if isSignedIn\(\);/);
    expect(rulesText).not.toMatch(/match \/test\/connection\s*\{\s*allow (?:get|read): if true;/);

    // Owner + path validation across all user-scoped collections
    expect(rulesText).toContain('allow get: if isOwner(userId) && isValidId(userId);');
    expect(rulesText).toContain('isValidUserProfile(request.resource.data, userId)');
    expect(rulesText).toContain('isValidRoutine(request.resource.data, userId, routineId)');
    expect(rulesText).toContain('isValidSession(request.resource.data, userId, sessionId)');
    expect(rulesText).toContain('isValidMeasurement(request.resource.data, userId, measurementId)');

    // Path ID regex matches contract
    expect(FIRESTORE_DOC_ID_REGEX.test('routine_A_123')).toBe(true);
    expect(FIRESTORE_DOC_ID_REGEX.test('../escape')).toBe(false);
    expect(FIRESTORE_DOC_ID_REGEX.test('bad id with spaces')).toBe(false);
  });

  it('keeps exact key parity across firestoreContract, firestore.rules, and firebase-blueprint.json', () => {
    const cases: Array<{
      entity: string;
      ruleFn: string;
      contractKeys: readonly string[];
    }> = [
      { entity: 'UserProfile', ruleFn: 'isValidUserProfile', contractKeys: USER_PROFILE_ALLOWED_KEYS },
      { entity: 'WorkoutRoutine', ruleFn: 'isValidRoutine', contractKeys: ROUTINE_ALLOWED_KEYS },
      { entity: 'WorkoutSession', ruleFn: 'isValidSession', contractKeys: SESSION_ALLOWED_KEYS },
      { entity: 'BodyMeasurement', ruleFn: 'isValidMeasurement', contractKeys: MEASUREMENT_ALLOWED_KEYS },
    ];

    for (const c of cases) {
      const sortedContract = [...c.contractKeys].sort();
      const sortedRuleKeys = extractHasOnlyKeys(rulesText, c.ruleFn);
      const sortedBlueprintKeys = Object.keys(blueprint.entities[c.entity].properties).sort();

      expect(sortedRuleKeys).toEqual(sortedContract);
      expect(sortedBlueprintKeys).toEqual(sortedContract);
    }
  });

  it('sanitizers emit strictly allowlisted keys and clamp values within contract bounds', () => {
    const uid = 'uid_matrix_123';

    const profilePayload = buildAllowedUserProfilePayload(
      {
        id: uid,
        username: 'a'.repeat(200),
        name: 'X'.repeat(300),
        email: 'athlete@example.com',
        password: 'never_sync_password',
        weightKg: 9999,
        heightM: 450,
        frequency: 12,
        weeklyBudget: 999,
        muscleBudgets: createDefaultBudgets(80, 'balanced'),
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      uid
    );
    for (const key of Object.keys(profilePayload)) {
      expect(USER_PROFILE_ALLOWED_KEYS).toContain(key);
    }
    expect((profilePayload.name as string).length).toBeLessThanOrEqual(FIRESTORE_LIMITS.profile.nameMax);
    expect(profilePayload.weightKg).toBe(FIRESTORE_LIMITS.profile.weightKg[1]);
    expect(profilePayload.frequency).toBe(FIRESTORE_LIMITS.profile.frequency[1]);
    expect('password' in profilePayload).toBe(false);

    const routinePayload = buildAllowedRoutinePayload(
      {
        id: 'routine_a',
        letter: 'A',
        name: 'T'.repeat(300),
        subtitle: 'S'.repeat(400),
        split: 'upper_lower',
        muscleGroups: ['chest'],
        items: [],
        totalSets: 999,
        estimatedMinutes: 9999,
      },
      uid
    );
    for (const key of Object.keys(routinePayload)) {
      expect(ROUTINE_ALLOWED_KEYS).toContain(key);
    }
    expect((routinePayload.name as string).length).toBeLessThanOrEqual(FIRESTORE_LIMITS.routine.nameMax);
    expect(routinePayload.totalSets).toBe(FIRESTORE_LIMITS.routine.totalSets[1]);

    const sessionPayload = buildAllowedSessionPayload(
      {
        id: 'sess_1',
        date: '2026-12-28T10:00:00.000Z',
        splitName: 'Treino A',
        totalSets: 800,
        totalVolumeLoadKg: 9_000_000,
        durationMinutes: 3000,
        completedExercises: [],
        notes: 'N'.repeat(5000),
      },
      uid
    );
    for (const key of Object.keys(sessionPayload)) {
      expect(SESSION_ALLOWED_KEYS).toContain(key);
    }
    expect((sessionPayload.notes as string).length).toBeLessThanOrEqual(FIRESTORE_LIMITS.session.notesMax);
    expect(sessionPayload.durationMinutes).toBe(FIRESTORE_LIMITS.session.durationMinutes[1]);

    const measurementPayload = buildAllowedMeasurementPayload(
      {
        id: 'm_1',
        date: '2026-12-28',
        weightKg: 75,
        waistCm: 80,
        bodyFatPercent: 150,
        notes: 'M'.repeat(3000),
      },
      uid
    );
    for (const key of Object.keys(measurementPayload)) {
      expect(MEASUREMENT_ALLOWED_KEYS).toContain(key);
    }
    expect(measurementPayload.bodyFatPercent).toBe(FIRESTORE_LIMITS.measurement.bodyFatPercent[1]);
    expect((measurementPayload.notes as string).length).toBeLessThanOrEqual(FIRESTORE_LIMITS.measurement.notesMax);
  });
});
