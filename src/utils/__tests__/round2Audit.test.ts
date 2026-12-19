import { describe, it, expect } from 'vitest';
import { decryptBackupEnvelope, EncryptedBackupEnvelope } from '../backupCrypto';
import { sanitizeWorkoutLogsMap } from '../backupRestore';
import { verifyPasswordHash } from '../auth';
import { filterExercisesCatalog } from '../exerciseFilters';
import { encodeRoutineShareToken, decodeRoutineShareToken } from '../routineShare';
import { EXERCISE_DATABASE } from '../../data/exerciseDatabase';
import { GeneratedWorkoutRoutine } from '../../types/workout';

describe('Round 2 Audit Regression Tests', () => {
  describe('backupCrypto invalid base64 handling', () => {
    it('throws a clean domain error when envelope base64 fields are corrupted', async () => {
      const malformed: EncryptedBackupEnvelope = {
        app: 'MeuTreinoPro',
        encrypted: true,
        version: '4.4-enc',
        kdf: 'PBKDF2-SHA256',
        iterations: 150000,
        salt: '!!!not-valid-base64!!!',
        iv: '@@@invalid@@@',
        ciphertext: '###corrupted###',
      };
      await expect(decryptBackupEnvelope(malformed, 'MinhaSenhaForte123')).rejects.toThrow(
        'Arquivo de backup criptografado inválido.'
      );
    });
  });

  describe('backupRestore prototype-pollution protection', () => {
    it('strips __proto__, constructor, and prototype keys while keeping valid setType', () => {
      const malicious = JSON.parse(
        '{"__proto__":{"weight":"999","reps":"99","done":true},"constructor":{"weight":"1","reps":"1","done":true},"prototype":{"weight":"1","reps":"1","done":true},"ex1_1":{"weight":"80","reps":"10","done":true,"setType":"warmup"}}'
      );
      const clean = sanitizeWorkoutLogsMap(malicious);
      expect(clean).not.toBeNull();
      expect(Object.keys(clean || {})).toEqual(['ex1_1']);
      expect(clean?.ex1_1?.setType).toBe('warmup');
      expect(({} as Record<string, unknown>).weight).toBeUndefined();
    });
  });

  describe('auth verifyPasswordHash hardening', () => {
    it('rejects malformed stored hashes with missing salt or missing digest', () => {
      expect(verifyPasswordHash('secret123', '$mtp2$$abcdef')).toBe(false);
      expect(verifyPasswordHash('secret123', '$mtp2$salt$')).toBe(false);
      expect(verifyPasswordHash('secret123', '$mtp1$$abcdef')).toBe(false);
      expect(verifyPasswordHash('secret123', '$mtp1$salt$')).toBe(false);
    });
  });

  describe('exerciseFilters diacritic-insensitive search', () => {
    it('matches accented exercise and muscle names without typing accents', () => {
      const tricepsRes = filterExercisesCatalog({
        muscle: 'all',
        equipment: 'all',
        searchQuery: 'triceps',
      });
      expect(tricepsRes.length).toBeGreaterThan(0);

      const elevacaoRes = filterExercisesCatalog({
        muscle: 'all',
        equipment: 'all',
        searchQuery: 'elevacao',
      });
      expect(elevacaoRes.some((e) => e.name.toLowerCase().includes('elevação'))).toBe(true);

      const gluteoRes = filterExercisesCatalog({
        muscle: 'all',
        equipment: 'all',
        searchQuery: 'gluteo',
      });
      expect(gluteoRes.length).toBeGreaterThan(0);
    });
  });

  describe('routineShare supersetGroup round-trip & backward compatibility', () => {
    const chestEx = EXERCISE_DATABASE.chest[0];
    const backEx = EXERCISE_DATABASE.back[0];
    const absEx = EXERCISE_DATABASE.abs[0];

    it('preserves supersetGroup when shared routine has paired exercises', () => {
      const routine: GeneratedWorkoutRoutine = {
        id: 'r_ss_1',
        letter: 'A',
        name: 'Upper Bi-Set',
        subtitle: 'Peito e Costas',
        split: 'upper_lower',
        muscleGroups: ['chest', 'back', 'abs'],
        totalSets: 9,
        estimatedMinutes: 40,
        items: [
          { id: 'i1', muscleKey: 'chest', exercise: chestEx, sets: 3, reps: '8-10', rest: 60, supersetGroup: 'A' },
          { id: 'i2', muscleKey: 'back', exercise: backEx, sets: 3, reps: '8-10', rest: 90, supersetGroup: 'A' },
          { id: 'i3', muscleKey: 'abs', exercise: absEx, sets: 3, reps: '15', rest: 45 },
        ],
      };

      const token = encodeRoutineShareToken(routine);
      const decoded = decodeRoutineShareToken(token);
      expect(decoded).not.toBeNull();
      expect(decoded?.items[0]?.supersetGroup).toBe('A');
      expect(decoded?.items[1]?.supersetGroup).toBe('A');
      expect(decoded?.items[2]?.supersetGroup).toBeUndefined();
    });

    it('drops orphan supersetGroup if only a single exercise carries it', () => {
      const routine: GeneratedWorkoutRoutine = {
        id: 'r_ss_orphan',
        letter: 'B',
        name: 'Single Group',
        subtitle: 'Peito',
        split: 'upper_lower',
        muscleGroups: ['chest'],
        totalSets: 3,
        estimatedMinutes: 20,
        items: [
          { id: 'i1', muscleKey: 'chest', exercise: chestEx, sets: 3, reps: '8-10', rest: 90, supersetGroup: 'A' },
        ],
      };

      const token = encodeRoutineShareToken(routine);
      const decoded = decodeRoutineShareToken(token);
      expect(decoded).not.toBeNull();
      expect(decoded?.items[0]?.supersetGroup).toBeUndefined();
    });

    it('decodes legacy 6-element v1 tokens without supersetGroup cleanly', () => {
      const legacyPayload = {
        v: 1,
        l: 'A',
        n: 'Treino Legado',
        i: [[chestEx.id, '', 'chest', 4, '8-12', 90]],
      };
      const legacyToken = btoa(JSON.stringify(legacyPayload))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');
      const decoded = decodeRoutineShareToken(legacyToken);
      expect(decoded).not.toBeNull();
      expect(decoded?.name).toBe('Treino Legado');
      expect(decoded?.items.length).toBe(1);
      expect(decoded?.items[0]?.exercise.id).toBe(chestEx.id);
      expect(decoded?.items[0]?.supersetGroup).toBeUndefined();
    });
  });
});
