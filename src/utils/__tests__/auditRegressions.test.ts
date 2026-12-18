/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi } from 'vitest';
import {
  sanitizeFirestoreDocId,
  resolveCompletedSetForSave,
  isBodyweightExercise,
} from '../sessionRebuilder';
import { getOptimalProgressionSuggestion } from '../progressiveOverload';
import { derSignatureToRawEcdsa } from '../biometricAuth';
import {
  recordDirtySyncItem,
  readDirtySyncQueue,
  clearDirtySyncItem,
  clearDirtySyncItems,
  recordDeletedTombstone,
  clearDeletedTombstone,
  readTombstones,
  clearAllDirtySyncQueue,
} from '../syncQueue';
import { ensureLanguageLoaded, getTranslations } from '../i18n';
import { authStorage } from '../auth';
import { safeStorage } from '../storage';
import { soundManager } from '../audio';
import { Exercise, WorkoutSessionSummary } from '../../types/workout';

const sampleExercise: Exercise = {
  id: 'chest_bench',
  name: 'Supino Reto com Barra Olímpica',
  category: 'Composto',
  muscleKey: 'chest',
  equip: ['full_gym'],
  profile: 'Médio',
  stability: 'Alta',
  target: 'Peitoral Médio',
  bio: '',
  cue: '',
};

describe('Audit Regression Suite', () => {
  describe('sanitizeFirestoreDocId (Bug #3)', () => {
    it('preserves valid Firestore document IDs', () => {
      expect(sanitizeFirestoreDocId('session_1710000000', 'session')).toBe('session_1710000000');
      expect(sanitizeFirestoreDocId('routine_A-1.2:3', 'routine')).toBe('routine_A-1.2:3');
    });

    it('replaces spaces, slashes, and plus timezone offsets to match firestore.rules regex', () => {
      const sanitized = sanitizeFirestoreDocId('2026-03-01T12:00:00+03:00 / foo bar', 'session');
      expect(sanitized).toMatch(/^[a-zA-Z0-9_\-.:]+$/);
      expect(sanitized.length).toBeLessThanOrEqual(128);
    });

    it('handles empty or whitespace-only IDs with a valid fallback', () => {
      const sanitized = sanitizeFirestoreDocId('   ', 'm', '2026-03-01T10:00:00Z');
      expect(sanitized).toMatch(/^m_[a-zA-Z0-9_\-.:]+$/);
    });

    it('truncates overly long IDs to <= 128 characters', () => {
      const longId = 'a'.repeat(200);
      const sanitized = sanitizeFirestoreDocId(longId, 'session');
      expect(sanitized.length).toBeLessThanOrEqual(128);
      expect(sanitized).toMatch(/^[a-zA-Z0-9_\-.:]+$/);
    });
  });

  describe('resolveCompletedSetForSave (Bug #5)', () => {
    it('drops accidentally checked empty sets (0 kg x 0 reps)', () => {
      const result = resolveCompletedSetForSave({ weight: '', reps: '', done: true }, '10');
      expect(result).toBeNull();
    });

    it('preserves checked bodyweight sets (0 kg x 15 reps)', () => {
      const result = resolveCompletedSetForSave({ weight: '0', reps: '15', done: true }, '12');
      expect(result).toEqual({ weight: '0', reps: '15', done: true });
    });

    it('auto-completes unchecked bodyweight sets when reps > 0', () => {
      const result = resolveCompletedSetForSave({ weight: '', reps: '14', done: false }, '12');
      expect(result).toEqual({ weight: '0', reps: '14', done: true });
    });

    it('parses comma-decimal loads correctly', () => {
      const result = resolveCompletedSetForSave({ weight: '82,5', reps: '8', done: false }, '10');
      expect(result).toEqual({ weight: '82.5', reps: '8', done: true });
    });
  });

  describe('getOptimalProgressionSuggestion (Bug #14)', () => {
    it('picks the chronologically newest session even when sessions array is unsorted', () => {
      const olderSession: WorkoutSessionSummary = {
        id: 'sess_old',
        date: '2026-01-01T10:00:00.000Z',
        splitName: 'Treino A',
        totalSets: 3,
        totalVolumeLoadKg: 1800,
        completedExercises: [
          {
            exerciseId: sampleExercise.id,
            name: sampleExercise.name,
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 60, reps: 10 },
              { weight: 60, reps: 10 },
            ],
          },
        ],
      };

      const newerSession: WorkoutSessionSummary = {
        id: 'sess_new',
        date: '2026-03-15T10:00:00.000Z',
        splitName: 'Treino A',
        totalSets: 3,
        totalVolumeLoadKg: 3000,
        completedExercises: [
          {
            exerciseId: sampleExercise.id,
            name: sampleExercise.name,
            muscleGroup: 'Peito',
            muscleKey: 'chest',
            sets: [
              { weight: 100, reps: 12 },
              { weight: 100, reps: 12 },
            ],
          },
        ],
      };

      // Deliberately pass older session first (unsorted)
      const suggestion = getOptimalProgressionSuggestion(
        sampleExercise,
        '8-12',
        {},
        {},
        [olderSession, newerSession]
      );

      expect(suggestion).not.toBeNull();
      expect(suggestion.currentWeight).toBe(100);
      expect(suggestion.status).toBe('progress');
      expect(suggestion.suggestedWeight).toBeGreaterThan(100);
    });

    it('parses comma-decimal weights from legacy history logs', () => {
      const suggestion = getOptimalProgressionSuggestion(
        sampleExercise,
        '8-10',
        {
          [`${sampleExercise.id}_1`]: { weight: '82,5', reps: '10', done: true },
        },
        {},
        []
      );

      expect(suggestion).not.toBeNull();
      expect(suggestion.currentWeight).toBe(82.5);
    });
  });

  describe('derSignatureToRawEcdsa (Bug #21)', () => {
    it('converts a valid P-256 DER signature to 64-byte raw r||s format', () => {
      const r = new Uint8Array(32).fill(0x11);
      const s = new Uint8Array(32).fill(0x22);
      // 0x30 <len=68> 0x02 0x20 <32 bytes r> 0x02 0x20 <32 bytes s>
      const der = new Uint8Array(70);
      der[0] = 0x30;
      der[1] = 68;
      der[2] = 0x02;
      der[3] = 32;
      der.set(r, 4);
      der[36] = 0x02;
      der[37] = 32;
      der.set(s, 38);

      const raw = derSignatureToRawEcdsa(der);
      expect(raw).not.toBeNull();
      expect(raw!.length).toBe(64);
      expect(raw![0]).toBe(0x11);
      expect(raw![31]).toBe(0x11);
      expect(raw![32]).toBe(0x22);
      expect(raw![63]).toBe(0x22);
    });

    it('rejects truncated or malformed DER buffers safely', () => {
      expect(derSignatureToRawEcdsa(new Uint8Array([]))).toBeNull();
      expect(derSignatureToRawEcdsa(new Uint8Array([0x30, 0x05, 0x02, 0x20]))).toBeNull();
      expect(derSignatureToRawEcdsa(new Uint8Array([0x31, 0x04, 0x02, 0x01, 0x01, 0x02]))).toBeNull();
    });
  });

  describe('isBodyweightExercise (Phase 3 UX)', () => {
    it('detects bodyweight exercises accurately', () => {
      expect(isBodyweightExercise({ id: 'back_pullup', name: 'Barra Fixa Pronada / Graviton' })).toBe(true);
      expect(isBodyweightExercise({ id: 'chest_dips', name: 'Paralelas com Tronco Inclinado (Dips)' })).toBe(true);
      expect(isBodyweightExercise({ id: 'abs_plank', name: 'Prancha Abdominal no Solo' })).toBe(true);
      expect(isBodyweightExercise({ id: 'bw_pushup', name: 'Flexão de Braço' })).toBe(true);
    });

    it('does not misclassify weighted machine/barbell/dumbbell exercises', () => {
      expect(isBodyweightExercise({ id: 'chest_bench', name: 'Supino Reto com Barra Olímpica' })).toBe(false);
      expect(isBodyweightExercise({ id: 'triceps_dip_machine', name: 'Tríceps Mergulho na Máquina Sentado' })).toBe(false);
      expect(isBodyweightExercise({ id: 'abs_cable', name: 'Crunch Abdominal Ajoelhado na Polia Alta' })).toBe(false);
      expect(isBodyweightExercise({ id: 'abs_machine', name: 'Abdominal na Máquina Articulada com Carga' })).toBe(false);
    });
  });

  describe('Offline Dirty Sync Queue (Phase 1.1)', () => {
    it('tracks, deduplicates, and clears dirty IDs across mutations and tombstones', () => {
      const uid = 'test_dirty_queue_user';
      clearAllDirtySyncQueue(uid);

      recordDirtySyncItem(uid, 'sessions', 'sess_backdated_1');
      recordDirtySyncItem(uid, 'sessions', 'sess_backdated_1');
      recordDirtySyncItem(uid, 'routines', 'routine_A');
      recordDirtySyncItem(uid, 'measurements', 'm_2026_01_01');

      const q1 = readDirtySyncQueue(uid);
      expect(q1.sessions).toEqual(['sess_backdated_1']);
      expect(q1.routines).toEqual(['routine_A']);
      expect(q1.measurements).toEqual(['m_2026_01_01']);

      // Deleting an item via tombstone automatically removes it from dirty queue
      recordDeletedTombstone(uid, 'routines', 'routine_A');
      expect(readDirtySyncQueue(uid).routines).toEqual([]);
      expect(readTombstones(uid).routines['routine_A']).toBeTruthy();

      // Undoing a deletion clears the tombstone cleanly so the restored item can sync
      clearDeletedTombstone(uid, 'routines', 'routine_A');
      expect(readTombstones(uid).routines['routine_A']).toBeUndefined();

      // Clearing individual synced item
      clearDirtySyncItem(uid, 'sessions', 'sess_backdated_1');
      expect(readDirtySyncQueue(uid).sessions).toEqual([]);

      clearAllDirtySyncQueue(uid);
      expect(readDirtySyncQueue(uid).measurements).toEqual([]);
    });
  });

  describe('Lazy Locale Loader (Phase 2)', () => {
    it('loads EN and ES dictionaries dynamically and caches them for getTranslations', async () => {
      const en = await ensureLanguageLoaded('en');
      expect(en.nav.goHomeTitle).toBeTruthy();
      expect(getTranslations('en')).toBe(en);

      const es = await ensureLanguageLoaded('es');
      expect(es.nav.goHomeTitle).toBeTruthy();
      expect(getTranslations('es')).toBe(es);
    });
  });

  describe('Pass 2 Sync, Storage & Audio Regressions', () => {
    it('clearDirtySyncItems only clears snapshotted IDs and preserves items queued mid-sync', () => {
      const uid = 'test_mid_sync_dirty_user';
      clearAllDirtySyncQueue(uid);

      recordDirtySyncItem(uid, 'sessions', 'sess_before_sync');
      const snapshot = readDirtySyncQueue(uid);

      // Simulate a workout saved while commitBatchWrites is in flight
      recordDirtySyncItem(uid, 'sessions', 'sess_during_sync');

      // Clearing only the snapshotted items must preserve sess_during_sync
      clearDirtySyncItems(uid, 'sessions', snapshot.sessions);
      expect(readDirtySyncQueue(uid).sessions).toEqual(['sess_during_sync']);

      clearAllDirtySyncQueue(uid);
    });

    it('authStorage.deleteUser removes dirty queue, local-only photo pref, and incremental sync cursor', () => {
      const uid = 'test_delete_cleanup_user';
      authStorage.saveUsers([
        {
          id: uid,
          name: 'Temp User',
          username: 'tempuser',
          email: 'temp@example.com',
          password: '',
          weightKg: 75,
          heightM: 1.75,
          weeklyBudget: 80,
          muscleBudgets: {} as Parameters<typeof authStorage.saveUsers>[0][number]['muscleBudgets'],
          createdAt: new Date().toISOString(),
        },
      ]);
      recordDirtySyncItem(uid, 'sessions', 'sess_1');
      safeStorage.set(`meutreino_local_only_photos_${uid}`, true);
      safeStorage.set(`firebase_last_incremental_sync_${uid}`, '2026-04-01T10:00:00.000Z');

      authStorage.deleteUser(uid);

      expect(safeStorage.get(`alex_u_${uid}_dirty_sync_queue`, null)).toBeNull();
      expect(safeStorage.get(`meutreino_local_only_photos_${uid}`, null)).toBeNull();
      expect(safeStorage.get(`firebase_last_incremental_sync_${uid}`, null)).toBeNull();
    });

    it('authStorage.migrateUserData merges dirty queues, moves photo pref, and resets incremental sync cursors', () => {
      const oldUid = 'user_guest_old_migrate';
      const newUid = 'uid_cloud_target_migrate';
      clearAllDirtySyncQueue(oldUid);
      clearAllDirtySyncQueue(newUid);

      recordDirtySyncItem(oldUid, 'sessions', 'sess_guest_1');
      recordDirtySyncItem(newUid, 'sessions', 'sess_cloud_1');
      safeStorage.set(`meutreino_local_only_photos_${oldUid}`, true);
      safeStorage.set(`firebase_last_incremental_sync_${oldUid}`, '2026-04-01T10:00:00.000Z');
      safeStorage.set(`firebase_last_incremental_sync_${newUid}`, '2026-04-02T10:00:00.000Z');

      authStorage.migrateUserData(oldUid, newUid, true);

      const mergedDirty = readDirtySyncQueue(newUid);
      expect(mergedDirty.sessions).toContain('sess_cloud_1');
      expect(mergedDirty.sessions).toContain('sess_guest_1');
      expect(safeStorage.get(`alex_u_${oldUid}_dirty_sync_queue`, null)).toBeNull();
      expect(safeStorage.get(`meutreino_local_only_photos_${newUid}`, false)).toBe(true);
      expect(safeStorage.get(`meutreino_local_only_photos_${oldUid}`, null)).toBeNull();
      expect(safeStorage.get(`firebase_last_incremental_sync_${oldUid}`, null)).toBeNull();
      expect(safeStorage.get(`firebase_last_incremental_sync_${newUid}`, null)).toBeNull();

      clearAllDirtySyncQueue(newUid);
      safeStorage.remove(`meutreino_local_only_photos_${newUid}`);
    });

    it('soundManager pauses keep-alive audio if stopBackgroundKeepAlive is called before play() resolves', async () => {
      let resolvePlay!: () => void;
      const playMock = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolvePlay = resolve;
          })
      );
      const pauseMock = vi.fn();

      class MockAudio {
        loop = false;
        volume = 1;
        currentTime = 0;
        play = playMock;
        pause = pauseMock;
      }

      const hadWindow = 'window' in globalThis;
      const originalWindow = (globalThis as { window?: unknown }).window;
      const originalAudio = globalThis.Audio;
      const originalCreateObjectURL = URL.createObjectURL;

      if (!hadWindow || typeof window === 'undefined') {
        (globalThis as { window?: unknown }).window = globalThis;
      }
      URL.createObjectURL = vi.fn(() => 'blob:mock-silent-wav');
      globalThis.Audio = MockAudio as unknown as typeof Audio;

      try {
        soundManager.stopBackgroundKeepAlive();
        soundManager.startBackgroundKeepAlive();
        expect(playMock).toHaveBeenCalledTimes(1);

        // Stop before the pending play() promise resolves
        soundManager.stopBackgroundKeepAlive();
        const pausesBeforeResolve = pauseMock.mock.calls.length;

        resolvePlay();
        await Promise.resolve();
        await Promise.resolve();

        expect(pauseMock.mock.calls.length).toBeGreaterThan(pausesBeforeResolve);
      } finally {
        soundManager.stopBackgroundKeepAlive();
        globalThis.Audio = originalAudio;
        URL.createObjectURL = originalCreateObjectURL;
        if (!hadWindow) {
          delete (globalThis as { window?: unknown }).window;
        } else {
          (globalThis as { window?: unknown }).window = originalWindow;
        }
      }
    });
  });
});
