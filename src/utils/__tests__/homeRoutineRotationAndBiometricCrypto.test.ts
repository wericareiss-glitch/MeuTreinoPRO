/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import { suggestNextRoutine } from '../homeRoutineRotation';
import {
  bufferToBase64Url,
  base64UrlToUint8Array,
  constantTimeEquals,
  derSignatureToRawEcdsa,
} from '../biometric/biometricCrypto';
import { GeneratedWorkoutRoutine, WorkoutSessionSummary } from '../../types/workout';

const makeRoutine = (id: string, letter: string, name: string): GeneratedWorkoutRoutine => ({
  id,
  letter,
  name,
  subtitle: name,
  split: 'upper_lower',
  muscleGroups: ['chest'],
  items: [],
  totalSets: 10,
  estimatedMinutes: 40,
});

const makeSession = (overrides: Partial<WorkoutSessionSummary>): WorkoutSessionSummary => ({
  id: 's_1',
  date: '2026-12-28T10:00:00.000Z',
  splitName: 'Treino A',
  totalSets: 10,
  totalVolumeLoadKg: 5000,
  completedExercises: [
    {
      name: 'Supino Reto',
      muscleKey: 'chest',
      muscleGroup: 'Peito',
      sets: [{ weight: 80, reps: 10 }],
    },
  ],
  ...overrides,
});

describe('suggestNextRoutine rotation logic', () => {
  const routines = [
    makeRoutine('r_a', 'A', 'Peito e Tríceps'),
    makeRoutine('r_b', 'B', 'Costas e Bíceps'),
    makeRoutine('r_ab', 'AB', 'Full Upper'),
  ];

  it('returns null for empty routines and first routine when no strength sessions exist', () => {
    expect(suggestNextRoutine([], [])).toBeNull();
    expect(suggestNextRoutine(routines, [])?.id).toBe('r_a');
  });

  it('rotates by exact routineId with wrap-around', () => {
    expect(suggestNextRoutine(routines, [makeSession({ routineId: 'r_a' })])?.id).toBe('r_b');
    expect(suggestNextRoutine(routines, [makeSession({ routineId: 'r_ab' })])?.id).toBe('r_a');
  });

  it('ignores conditioning-only sessions and disambiguates letter prefixes (A vs AB)', () => {
    const cardioSession = makeSession({
      id: 's_cardio',
      splitName: 'Corrida HIIT',
      completedExercises: [
        { name: 'Esteira HIIT', muscleGroup: 'Cardio', sets: [{ weight: 0, reps: 1 }] },
      ],
    });
    const sessionAB = makeSession({ id: 's_ab', splitName: 'Treino AB — Full Upper' });

    // Should skip cardioSession, match AB (index 2), and wrap to A (index 0)
    expect(suggestNextRoutine(routines, [cardioSession, sessionAB])?.id).toBe('r_a');
  });
});

describe('biometricCrypto primitives', () => {
  it('round-trips Base64URL encoding and decoding without padding', () => {
    const bytes = new Uint8Array([0, 1, 254, 255, 42, 128, 63]);
    const encoded = bufferToBase64Url(bytes);
    expect(encoded).not.toContain('=');
    expect(encoded).not.toContain('+');
    expect(encoded).not.toContain('/');
    expect(Array.from(base64UrlToUint8Array(encoded))).toEqual(Array.from(bytes));
  });

  it('compares byte arrays in constant time', () => {
    expect(constantTimeEquals(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(true);
    expect(constantTimeEquals(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]))).toBe(false);
    expect(constantTimeEquals(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3]))).toBe(false);
  });

  it('converts valid ASN.1 DER ECDSA signatures to 64-byte IEEE P1363 and rejects malformed input', () => {
    // Valid minimal DER: SEQUENCE { INTEGER(0x00, 32 bytes r), INTEGER(32 bytes s) }
    const r = new Uint8Array(32).fill(0xaa);
    const s = new Uint8Array(32).fill(0x55);
    const der = new Uint8Array(2 + 2 + 33 + 2 + 32);
    der[0] = 0x30;
    der[1] = 2 + 33 + 2 + 32;
    der[2] = 0x02;
    der[3] = 33;
    der[4] = 0x00;
    der.set(r, 5);
    der[37] = 0x02;
    der[38] = 32;
    der.set(s, 39);

    const raw = derSignatureToRawEcdsa(der, 32);
    expect(raw).not.toBeNull();
    expect(raw?.length).toBe(64);
    expect(Array.from(raw!.slice(0, 32))).toEqual(Array.from(r));
    expect(Array.from(raw!.slice(32, 64))).toEqual(Array.from(s));

    // Malformed / truncated DER must return null
    expect(derSignatureToRawEcdsa(new Uint8Array([0x30, 0x02, 0x02]))).toBeNull();
    expect(derSignatureToRawEcdsa(new Uint8Array([0x31, 0x06, 0x02, 0x01, 0x01, 0x02, 0x01, 0x01]))).toBeNull();
  });
});
