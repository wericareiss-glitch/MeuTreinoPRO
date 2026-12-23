/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import {
  buildConflictPreservedSessionId,
  detectMultiDeviceConflicts,
  DetectMultiDeviceConflictsParams,
} from '../syncConflict';
import { WorkoutSessionSummary } from '../../types/workout';
import type { DirtySyncQueue, TombstoneStore } from '../syncQueue';

const emptyDirtyQueue: DirtySyncQueue = {
  sessions: [],
  routines: [],
  measurements: [],
};

const emptyTombstones: TombstoneStore = {
  sessions: {},
  routines: {},
  measurements: {},
};

const parseTimestampValue = (val: unknown): number => {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
};

const extractTimestamp = (item: unknown): number => {
  if (!item || typeof item !== 'object') return 0;
  const rec = item as { updatedAt?: unknown; date?: unknown };
  return parseTimestampValue(rec.updatedAt) || parseTimestampValue(rec.date);
};

function makeSession(id: string, splitName: string, updatedAt: string): WorkoutSessionSummary {
  return {
    id,
    date: updatedAt,
    updatedAt,
    splitName,
    totalSets: 4,
    totalVolumeLoadKg: 1600,
    durationMinutes: 42,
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
}

function buildBaseParams(
  overrides: Partial<DetectMultiDeviceConflictsParams> = {}
): DetectMultiDeviceConflictsParams {
  return {
    userId: 'athlete_1',
    localSessions: [],
    remoteSessions: [],
    localRoutines: [],
    remoteRoutines: [],
    localMeasurements: [],
    remoteMeasurements: [],
    localProfile: null,
    remoteProfile: null,
    dirtyQueue: emptyDirtyQueue,
    tombstones: emptyTombstones,
    savedIncrementalCursorMs: 0,
    sessionsIncremental: false,
    routinesIncremental: false,
    measurementsIncremental: false,
    extractTimestamp,
    parseTimestampValue,
    ...overrides,
  };
}

describe('detectMultiDeviceConflicts & offline workout preservation', () => {
  it('returns null when there are only local pending offline workouts (clean upload)', () => {
    const localOffline = makeSession('sess_local_1', 'Treino A — Offline', '2026-06-20T14:00:00.000Z');
    const report = detectMultiDeviceConflicts(
      buildBaseParams({
        localSessions: [localOffline],
        remoteSessions: [],
        dirtyQueue: { ...emptyDirtyQueue, sessions: ['sess_local_1'] },
      })
    );

    expect(report).toBeNull();
  });

  it('returns null when there are only newer cloud updates and zero local pending changes (clean pull)', () => {
    const remoteNew = makeSession('sess_remote_1', 'Treino B — Outro aparelho', '2026-06-20T15:00:00.000Z');
    const report = detectMultiDeviceConflicts(
      buildBaseParams({
        localSessions: [],
        remoteSessions: [remoteNew],
      })
    );

    expect(report).toBeNull();
  });

  it('detects conflict when user has BOTH a pending offline workout AND a newer workout from another device', () => {
    const localOffline = makeSession('sess_offline_1', 'Treino A — Feito sem internet', '2026-06-20T14:00:00.000Z');
    const remoteFromPhone2 = makeSession('sess_cloud_2', 'Treino B — Feito no tablet', '2026-06-20T16:30:00.000Z');

    const report = detectMultiDeviceConflicts(
      buildBaseParams({
        localSessions: [localOffline],
        remoteSessions: [remoteFromPhone2],
        dirtyQueue: { ...emptyDirtyQueue, sessions: ['sess_offline_1'] },
      })
    );

    expect(report).not.toBeNull();
    expect(report!.localPendingCount).toBe(1);
    expect(report!.remoteNewerCount).toBe(1);
    expect(report!.directConflictCount).toBe(0);
    expect(report!.hasLocalPendingSessions).toBe(true);
    expect(report!.items.map((i) => i.kind)).toEqual(
      expect.arrayContaining(['local_pending', 'remote_newer'])
    );
  });

  it('flags a direct divergent_edit conflict when the same workout was edited both locally offline and more recently in cloud', () => {
    const localEdited = makeSession('sess_shared', 'Treino Pernas (Local)', '2026-06-20T14:00:00.000Z');
    const remoteEdited = makeSession('sess_shared', 'Treino Pernas (Nuvem)', '2026-06-20T14:15:00.000Z');

    const report = detectMultiDeviceConflicts(
      buildBaseParams({
        localSessions: [localEdited],
        remoteSessions: [remoteEdited],
        dirtyQueue: { ...emptyDirtyQueue, sessions: ['sess_shared'] },
      })
    );

    expect(report).not.toBeNull();
    expect(report!.directConflictCount).toBe(1);
    expect(report!.localPendingCount).toBe(1);
    expect(report!.remoteNewerCount).toBe(1);
    expect(report!.hasLocalPendingSessions).toBe(true);
    expect(report!.items[0].kind).toBe('divergent_edit');
  });

  it('builds unique non-colliding Firestore-safe sibling IDs even within the same millisecond', () => {
    const idA = buildConflictPreservedSessionId('sess_shared_2026');
    const idB = buildConflictPreservedSessionId('sess_shared_2026');
    expect(idA).not.toBe('sess_shared_2026');
    expect(idA).toContain('sess_shared_2026_offline_');
    expect(idA).not.toContain('/');
    expect(idA).not.toBe(idB);
  });
});
