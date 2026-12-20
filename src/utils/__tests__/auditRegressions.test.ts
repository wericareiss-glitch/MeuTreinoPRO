/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi } from 'vitest';
import {
  sanitizeFirestoreDocId,
  resolveCompletedSetForSave,
  isBodyweightExercise,
  rebuildHistoryLogsFromSessions,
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
import {
  recalculateSessionSummary,
  removeSetFromSessionExercise,
} from '../sessionEditor';
import { getExerciseHistoricalPR } from '../prEngine';
import { applyRestoredBackup } from '../backupRestore';
import { buildSessionsTcxXml } from '../healthExport';
import { getEquipmentFilterLabel } from '../exerciseFilters';
import { formatConditioningSummaryLine, resolveConditioningRounds } from '../conditioningFilter';
import { heartRateBleManager } from '../heartRateBle';
import { Exercise, UserProfile, WorkoutSessionSummary } from '../../types/workout';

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

    it('normalizes tombstone keys with sanitizeFirestoreDocId so special legacy IDs match cloud sync', () => {
      const uid = `u_tomb_norm_${Date.now()}`;
      const rawId = 'routine / treino A #1';
      const expectedKey = sanitizeFirestoreDocId(rawId, 'routine');

      recordDeletedTombstone(uid, 'routines', rawId);
      const stored = readTombstones(uid);
      expect(stored.routines[expectedKey]).toBeTruthy();
      expect(stored.routines[rawId]).toBeUndefined();

      clearDeletedTombstone(uid, 'routines', rawId);
      expect(readTombstones(uid).routines[expectedKey]).toBeUndefined();
      safeStorage.remove(`alex_u_${uid}_deleted_tombstones`);
    });

    it('recalculateSessionSummary excludes warmup sets from totalSets and totalVolumeLoadKg', () => {
      const session: WorkoutSessionSummary = {
        id: 'sess_edit_warmup_test',
        date: '2026-04-10T10:00:00.000Z',
        splitName: 'A — Peito',
        totalSets: 99,
        totalVolumeLoadKg: 99999,
        completedExercises: [
          {
            exerciseId: 'chest_bench',
            name: 'Supino Reto',
            muscleKey: 'chest',
            muscleGroup: 'Peitoral',
            sets: [
              { weight: 40, reps: 15, setType: 'warmup' },
              { weight: 60, reps: 10, setType: 'warmup' },
              { weight: 100, reps: 8 },
              { weight: 90, reps: 10, setType: 'drop' },
            ],
          },
        ],
      };

      const recalculated = recalculateSessionSummary(session);
      expect(recalculated.totalSets).toBe(2);
      expect(recalculated.totalVolumeLoadKg).toBe(100 * 8 + 90 * 10);
      expect(recalculated.completedExercises[0].sets).toHaveLength(4);
    });

    it('getExerciseHistoricalPR never falls back to warmup sets when an exercise only has warmups', () => {
      const warmupOnlySession: WorkoutSessionSummary = {
        id: 'sess_warmup_only_pr',
        date: '2026-04-01T10:00:00.000Z',
        splitName: 'A — Peito',
        totalSets: 0,
        totalVolumeLoadKg: 0,
        completedExercises: [
          {
            exerciseId: 'chest_bench',
            name: 'Supino Reto com Barra Olímpica',
            muscleKey: 'chest',
            muscleGroup: 'Peitoral',
            sets: [{ weight: 60, reps: 12, setType: 'warmup' }],
          },
        ],
      };

      const pr = getExerciseHistoricalPR(
        'Supino Reto com Barra Olímpica',
        [warmupOnlySession],
        {},
        'chest_bench'
      );
      expect(pr.maxWeight).toBe(0);
      expect(pr.best1RM).toBe(0);
    });

    it('soundManager keep-alive isolates tokens so HIIT stopping does not kill RestTimer keep-alive', () => {
      const playMock = vi.fn(() => Promise.resolve());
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
      (soundManager as unknown as { silentAudioEl: HTMLAudioElement | null }).silentAudioEl = null;

      try {
        soundManager.stopBackgroundKeepAlive();
        soundManager.startBackgroundKeepAlive('rest_timer');
        soundManager.startBackgroundKeepAlive('hiit_timer');

        const pausesBefore = pauseMock.mock.calls.length;
        soundManager.stopBackgroundKeepAlive('hiit_timer');
        expect(pauseMock.mock.calls.length).toBe(pausesBefore);

        soundManager.stopBackgroundKeepAlive('rest_timer');
        expect(pauseMock.mock.calls.length).toBeGreaterThan(pausesBefore);
      } finally {
        soundManager.stopBackgroundKeepAlive();
        (soundManager as unknown as { silentAudioEl: HTMLAudioElement | null }).silentAudioEl = null;
        globalThis.Audio = originalAudio;
        URL.createObjectURL = originalCreateObjectURL;
        if (!hadWindow) {
          delete (globalThis as { window?: unknown }).window;
        } else {
          (globalThis as { window?: unknown }).window = originalWindow;
        }
      }
    });

    it('applyRestoredBackup enqueues restored IDs in dirty_sync_queue, normalizes tombstones, and clears incremental cursor', async () => {
      const uid = `u_backup_reconcile_${Date.now()}`;
      const user: UserProfile = {
        id: uid,
        username: 'atleta_backup',
        name: 'Atleta Backup',
        weightKg: 75,
        heightM: 175,
        age: 28,
        gender: 'male',
        level: 'intermediate',
        focus: 'balanced',
        frequency: 4,
        preferredSplit: 'upper_lower',
        equip: 'full_gym',
        exercisesPerMuscle: 1,
        weeklyBudget: 80,
        muscleBudgets: {
          chest: 10, back: 10, quadriceps: 10, hamstrings: 8,
          shoulders: 8, rear_delts: 6, biceps: 6, triceps: 6,
          glutes: 8, calves: 4, abs: 4,
        },
        password: '',
        createdAt: '2026-04-01T10:00:00.000Z',
      };

      safeStorage.set(`alex_u_${uid}_sessions`, [{ id: 'old / legacy session', date: '2026-04-01T10:00:00.000Z' }]);
      safeStorage.set(`firebase_last_incremental_sync_${uid}`, '2026-04-10T10:00:00.000Z');

      await applyRestoredBackup(
        {
          app: 'MeuTreinoPro',
          sessions: [
            {
              id: 'sess_restored_1',
              date: '2026-04-05T10:00:00.000Z',
              splitName: 'A — Peito',
              totalSets: 3,
              totalVolumeLoadKg: 1200,
              completedExercises: [],
            },
          ],
        },
        user
      );

      const dirty = readDirtySyncQueue(uid);
      expect(dirty.sessions).toContain('sess_restored_1');

      const tombstones = readTombstones(uid);
      const expectedOldKey = sanitizeFirestoreDocId('old / legacy session', 'session');
      expect(tombstones.sessions[expectedOldKey]).toBeTruthy();

      expect(safeStorage.get(`firebase_last_incremental_sync_${uid}`, null)).toBeNull();

      clearAllDirtySyncQueue(uid);
      safeStorage.remove(`alex_u_${uid}_sessions`);
      safeStorage.remove(`alex_u_${uid}_deleted_tombstones`);
    });
  });

  describe('Pass 3 audit regressions', () => {
    it('rebuildHistoryLogsFromSessions prunes stale higher-index sets from older sessions', () => {
      const olderSession: WorkoutSessionSummary = {
        id: 'sess_old_5sets',
        date: '2026-04-01T10:00:00.000Z',
        splitName: 'Treino A',
        totalSets: 5,
        totalVolumeLoadKg: 5000,
        completedExercises: [
          {
            exerciseId: 'chest_bench',
            name: 'Supino Reto',
            muscleKey: 'chest',
            muscleGroup: 'Peitoral',
            sets: [
              { weight: 80, reps: 10 },
              { weight: 80, reps: 10 },
              { weight: 80, reps: 10 },
              { weight: 75, reps: 10 },
              { weight: 70, reps: 10 },
            ],
          },
        ],
      };
      const newerSession: WorkoutSessionSummary = {
        id: 'sess_new_3sets',
        date: '2026-04-10T10:00:00.000Z',
        splitName: 'Treino A',
        totalSets: 3,
        totalVolumeLoadKg: 2700,
        completedExercises: [
          {
            exerciseId: 'chest_bench',
            name: 'Supino Reto',
            muscleKey: 'chest',
            muscleGroup: 'Peitoral',
            sets: [
              { weight: 90, reps: 10 },
              { weight: 90, reps: 10 },
              { weight: 90, reps: 10 },
            ],
          },
        ],
      };

      const history = rebuildHistoryLogsFromSessions([newerSession, olderSession]);
      expect(history['chest_bench_1']?.weight).toBe('90');
      expect(history['chest_bench_3']?.weight).toBe('90');
      expect(history['chest_bench_4']).toBeUndefined();
      expect(history['chest_bench_5']).toBeUndefined();
    });

    it('removeSetFromSessionExercise prevents removing the last working set when warmups remain', () => {
      const session: WorkoutSessionSummary = {
        id: 'sess_warmup_guard',
        date: '2026-04-10T10:00:00.000Z',
        splitName: 'Treino A',
        totalSets: 1,
        totalVolumeLoadKg: 1000,
        completedExercises: [
          {
            exerciseId: 'chest_bench',
            name: 'Supino Reto',
            muscleKey: 'chest',
            muscleGroup: 'Peitoral',
            sets: [
              { weight: 40, reps: 12, setType: 'warmup' },
              { weight: 100, reps: 10 },
            ],
          },
        ],
      };

      // Attempting to remove the only working set (index 1) must be blocked
      const blocked = removeSetFromSessionExercise(session, 0, 1);
      expect(blocked.totalSets).toBe(1);
      expect(blocked.completedExercises[0].sets).toHaveLength(2);

      // Removing the warmup set (index 0) is allowed
      const allowed = removeSetFromSessionExercise(session, 0, 0);
      expect(allowed.totalSets).toBe(1);
      expect(allowed.completedExercises[0].sets).toHaveLength(1);
      expect(allowed.completedExercises[0].sets[0].weight).toBe(100);
    });

    it('recalculateSessionSummary preserves 0-round AMRAP and keeps conditioning tonnage at 0', () => {
      const amrapSession: WorkoutSessionSummary = {
        id: 'hiit_amrap_0',
        date: '2026-04-10T10:00:00.000Z',
        splitName: 'AMRAP 10min · 0 rounds',
        durationMinutes: 10,
        totalSets: 0,
        totalVolumeLoadKg: 0,
        notes: '0 rounds completed',
        completedExercises: [
          {
            exerciseId: 'conditioning_amrap',
            name: 'AMRAP 10min · 0 rounds',
            muscleGroup: 'Cardio & Conditioning',
            sets: [{ weight: 0, reps: 10 }],
          },
        ],
      };

      const recalculated = recalculateSessionSummary({
        ...amrapSession,
        notes: 'Edited note',
      });
      expect(recalculated.totalSets).toBe(0);
      expect(recalculated.totalVolumeLoadKg).toBe(0);
      expect(recalculated.notes).toBe('Edited note');
    });

    it('buildSessionsTcxXml excludes warmup sets, uses athlete weight, and localizes labels', () => {
      const session: WorkoutSessionSummary = {
        id: 'sess_tcx_1',
        date: '2026-04-10T10:00:00.000Z',
        splitName: '',
        durationMinutes: 45,
        totalSets: 2,
        totalVolumeLoadKg: 1600,
        completedExercises: [
          {
            exerciseId: 'chest_bench',
            name: 'Bench Press',
            muscleKey: 'chest',
            muscleGroup: 'Chest',
            sets: [
              { weight: 120, reps: 5, setType: 'warmup' },
              { weight: 80, reps: 10 },
              { weight: 80, reps: 10 },
            ],
          },
        ],
      };

      const xmlLightEn = buildSessionsTcxXml([session], 55, 'en');
      const xmlHeavyEn = buildSessionsTcxXml([session], 110, 'en');

      expect(xmlLightEn).toContain('Strength Workout');
      expect(xmlLightEn).toContain('Sets: 2');
      expect(xmlLightEn).toContain('Bench Press (2x @ 80kg)');
      expect(xmlLightEn).not.toContain('120kg');

      const calLight = Number(xmlLightEn.match(/<Calories>(\d+)<\/Calories>/)?.[1] || 0);
      const calHeavy = Number(xmlHeavyEn.match(/<Calories>(\d+)<\/Calories>/)?.[1] || 0);
      expect(calHeavy).toBeGreaterThan(calLight);

      const xmlEs = buildSessionsTcxXml([session], 75, 'es');
      expect(xmlEs).toContain('Entrenamiento de Fuerza');
      expect(xmlEs).toContain('Series: 2');
      expect(xmlEs).toContain('Volumen: 1600 kg');
    });

    it('authStorage.updateUserPreservingPassword preserves remote updatedAt when preserveUpdatedAt is true', () => {
      const uid = `u_cloud_ts_${Date.now()}`;
      const remoteTs = '2026-03-15T08:30:00.000Z';
      const profile: UserProfile = {
        id: uid,
        username: `user_${uid}`,
        name: 'Cloud User',
        weightKg: 80,
        heightM: 178,
        age: 30,
        gender: 'male',
        level: 'intermediate',
        focus: 'balanced',
        frequency: 4,
        preferredSplit: 'upper_lower',
        equip: 'full_gym',
        exercisesPerMuscle: 1,
        weeklyBudget: 80,
        muscleBudgets: {
          chest: 10, back: 10, quadriceps: 10, hamstrings: 8,
          shoulders: 8, rear_delts: 6, biceps: 6, triceps: 6,
          glutes: 8, calves: 4, abs: 4,
        },
        password: '',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: remoteTs,
      };

      const saved = authStorage.updateUserPreservingPassword(profile, { preserveUpdatedAt: true });
      expect(saved.updatedAt).toBe(remoteTs);

      // Without preserveUpdatedAt, local edits still bump updatedAt
      const edited = authStorage.updateUserPreservingPassword({ ...saved, name: 'Edited Locally' });
      expect(edited.updatedAt).not.toBe(remoteTs);

      authStorage.deleteUser(uid);
    });

    it('getEquipmentFilterLabel returns localized strings for pt, en, and es', () => {
      expect(getEquipmentFilterLabel('dumbbell', 'pt')).toBe('Halteres');
      expect(getEquipmentFilterLabel('dumbbell', 'en')).toBe('Dumbbells');
      expect(getEquipmentFilterLabel('dumbbell', 'es')).toBe('Mancuernas');
      expect(getEquipmentFilterLabel('bodyweight', 'en')).toBe('Bodyweight');
    });
  });

  describe('Pass 4 audit regressions', () => {
    it('resolveConditioningRounds and formatConditioningSummaryLine preserve AMRAP 0 rounds and legacy >20 HIIT rounds', () => {
      const amrapZero: WorkoutSessionSummary['completedExercises'][number] = {
        exerciseId: 'conditioning_amrap',
        name: 'AMRAP 10min · 0 rounds',
        muscleGroup: 'Cardio & HIIT',
        sets: [{ weight: 0, reps: 10 }],
      };
      expect(resolveConditioningRounds(amrapZero, 0)).toBe(0);
      expect(
        formatConditioningSummaryLine(amrapZero, {
          durationMinutes: 10,
          totalRounds: 0,
          roundSingular: 'round',
          roundPlural: 'rounds',
          cardioLabel: 'Steady cardio',
        })
      ).toBe('0 rounds · 10 min');

      const legacyHiit: WorkoutSessionSummary['completedExercises'][number] = {
        exerciseId: 'conditioning_tabata',
        name: 'Tabata 24 rounds',
        muscleGroup: 'Cardio & HIIT',
        sets: Array.from({ length: 20 }, () => ({ weight: 0, reps: 20 })),
      };
      expect(resolveConditioningRounds(legacyHiit, 24)).toBe(24);
      expect(
        formatConditioningSummaryLine(legacyHiit, {
          totalRounds: 24,
          roundSingular: 'round',
          roundPlural: 'rounds',
          cardioLabel: 'Steady cardio',
        })
      ).toBe('24 rounds × 20s');
    });

    it('heartRateBleManager.connect blocks concurrent re-entry while connecting', async () => {
      let rejectRequest!: (err: Error) => void;
      const requestDevice = vi.fn(
        () =>
          new Promise<never>((_, reject) => {
            rejectRequest = reject;
          })
      );
      const originalBluetooth = (navigator as Navigator & { bluetooth?: unknown }).bluetooth;
      Object.defineProperty(navigator, 'bluetooth', {
        configurable: true,
        value: { requestDevice },
      });

      try {
        heartRateBleManager.disconnect();
        const firstAttempt = heartRateBleManager.connect();
        const secondAttempt = await heartRateBleManager.connect();
        expect(secondAttempt).toEqual({ ok: false, error: 'already_connecting' });
        expect(requestDevice).toHaveBeenCalledTimes(1);

        const abortErr = new Error('User cancelled');
        abortErr.name = 'NotFoundError';
        rejectRequest(abortErr);
        const firstRes = await firstAttempt;
        expect(firstRes).toEqual({ ok: false, error: 'cancelled' });
      } finally {
        Object.defineProperty(navigator, 'bluetooth', {
          configurable: true,
          value: originalBluetooth,
        });
        heartRateBleManager.disconnect();
      }
    });

    it('calendar translations expose a distinct consistencyLabel across pt, en, and es', async () => {
      const pt = getTranslations('pt');
      const en = await ensureLanguageLoaded('en');
      const es = await ensureLanguageLoaded('es');

      expect(pt.calendar.consistencyLabel).toBe('Consistência');
      expect(pt.calendar.consistencyLabel).not.toBe(pt.calendar.streakLabel);
      expect(en.calendar.consistencyLabel).toBe('Consistency');
      expect(en.calendar.consistencyLabel).not.toBe(en.calendar.streakLabel);
      expect(es.calendar.consistencyLabel).toBe('Constancia');
      expect(es.calendar.consistencyLabel).not.toBe(es.calendar.streakLabel);
    });
  });
});
