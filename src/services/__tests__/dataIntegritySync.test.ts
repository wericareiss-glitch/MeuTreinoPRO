/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi } from 'vitest';

// Mock firebase module so pure merge helpers can build deterministic cloud ops without network/SDK init
vi.mock('../firebase', () => ({
  buildSessionCloudOp: vi.fn((uid: string, session: { id: string }) => ({
    kind: 'session_upsert',
    uid,
    id: session.id,
    payload: session,
  })),
  buildSessionTombstoneCloudOp: vi.fn((uid: string, id: string, deletedAt: string) => ({
    kind: 'session_tombstone',
    uid,
    id,
    deletedAt,
  })),
  buildRoutineCloudOp: vi.fn((uid: string, routine: { id: string }) => ({
    kind: 'routine_upsert',
    uid,
    id: routine.id,
    payload: routine,
  })),
  buildRoutineTombstoneCloudOp: vi.fn((uid: string, id: string, deletedAt: string) => ({
    kind: 'routine_tombstone',
    uid,
    id,
    deletedAt,
  })),
  buildMeasurementCloudOp: vi.fn((uid: string, measurement: { id: string }) => ({
    kind: 'measurement_upsert',
    uid,
    id: measurement.id,
    payload: measurement,
  })),
  buildMeasurementTombstoneCloudOp: vi.fn((uid: string, id: string, deletedAt: string) => ({
    kind: 'measurement_tombstone',
    uid,
    id,
    deletedAt,
  })),
}));

import {
  parseTimestampValue,
  extractTimestamp,
  mergeSessionsCollection,
  mergeRoutinesCollection,
  mergeMeasurementsCollection,
} from '../sync/syncMergeUtils';
import {
  WorkoutSessionSummary,
  GeneratedWorkoutRoutine,
  BodyMeasurement,
} from '../../types/workout';

const makeSession = (overrides: Partial<WorkoutSessionSummary> = {}): WorkoutSessionSummary => ({
  id: 'sess_1',
  date: '2026-06-10T10:00:00.000Z',
  updatedAt: '2026-06-10T10:00:00.000Z',
  splitName: 'Treino A - Peito',
  durationMinutes: 60,
  totalSets: 12,
  totalVolumeLoadKg: 4800,
  completedExercises: [
    {
      name: 'Supino Reto com Barra Olímpica',
      muscleKey: 'chest',
      muscleGroup: 'Peito',
      sets: [{ weight: 80, reps: 10 }],
    },
  ],
  ...overrides,
});

const makeRoutine = (
  overrides: Partial<GeneratedWorkoutRoutine> = {}
): GeneratedWorkoutRoutine => ({
  id: 'routine_a',
  letter: 'A',
  name: 'Treino A',
  subtitle: 'Peito e Tríceps',
  split: 'ppl',
  muscleGroups: ['chest', 'triceps'],
  totalSets: 16,
  estimatedMinutes: 50,
  items: [],
  version: 1,
  updatedAt: '2026-06-10T10:00:00.000Z',
  ...overrides,
});

const makeMeasurement = (overrides: Partial<BodyMeasurement> = {}): BodyMeasurement => ({
  id: 'm_1',
  date: '2026-06-10T08:00:00.000Z',
  updatedAt: '2026-06-10T08:00:00.000Z',
  weightKg: 78.5,
  ...overrides,
});

describe('syncMergeUtils — timestamp parsing & multi-device collection merge', () => {
  it('parses ISO strings, Date, epoch ms, and Firestore-like Timestamp objects', () => {
    const iso = '2026-06-10T12:00:00.000Z';
    const expected = new Date(iso).getTime();

    expect(parseTimestampValue(iso)).toBe(expected);
    expect(parseTimestampValue(new Date(iso))).toBe(expected);
    expect(parseTimestampValue(expected)).toBe(expected);
    expect(parseTimestampValue({ toDate: () => new Date(iso) })).toBe(expected);
    expect(parseTimestampValue({ seconds: Math.floor(expected / 1000), nanoseconds: 0 })).toBe(
      expected
    );
    expect(parseTimestampValue(null)).toBe(0);
    expect(parseTimestampValue('invalid-date')).toBe(0);
  });

  it('extractTimestamp prioritizes updatedAt > date > createdAt', () => {
    const item = {
      createdAt: '2026-06-01T00:00:00.000Z',
      date: '2026-06-05T00:00:00.000Z',
      updatedAt: '2026-06-10T00:00:00.000Z',
    };
    expect(extractTimestamp(item)).toBe(new Date('2026-06-10T00:00:00.000Z').getTime());
    expect(extractTimestamp({ date: '2026-06-05T00:00:00.000Z' })).toBe(
      new Date('2026-06-05T00:00:00.000Z').getTime()
    );
  });

  it('prevents resurrection of locally deleted sessions via tombstones and pushes cloud tombstone', () => {
    const tombstones: Record<string, string> = {
      sess_deleted: '2026-06-12T10:00:00.000Z',
    };
    const remoteOlder = makeSession({
      id: 'sess_deleted',
      updatedAt: '2026-06-10T10:00:00.000Z',
    });

    const result = mergeSessionsCollection({
      currentUid: 'uid_1',
      nowIso: '2026-06-13T10:00:00.000Z',
      localSessions: [],
      remoteSessions: [remoteOlder],
      sessionTombstones: tombstones,
      dirtySessionKeys: new Set(),
      resolution: 'smart_merge',
      sessionsReadFailed: false,
      sessionsIncremental: false,
      savedIncrementalCursorMs: 0,
    });

    expect(result.merged).toHaveLength(0);
    expect(result.pulled).toBe(0);
    expect(result.pushed).toBe(1);
    expect((result.batchOps[0] as unknown as { kind: string }).kind).toBe('session_tombstone');
  });

  it('applies remote tombstone deletion when remote delete is newer than local item', () => {
    const tombstones: Record<string, string> = {};
    const localOlder = makeSession({
      id: 'sess_1',
      updatedAt: '2026-06-10T10:00:00.000Z',
    });
    const remoteDeleted = {
      ...makeSession({ id: 'sess_1', updatedAt: '2026-06-12T10:00:00.000Z' }),
      deleted: true,
      deletedAt: '2026-06-12T10:00:00.000Z',
    };

    const result = mergeSessionsCollection({
      currentUid: 'uid_1',
      nowIso: '2026-06-13T10:00:00.000Z',
      localSessions: [localOlder],
      remoteSessions: [remoteDeleted],
      sessionTombstones: tombstones,
      dirtySessionKeys: new Set(),
      resolution: 'smart_merge',
      sessionsReadFailed: false,
      sessionsIncremental: false,
      savedIncrementalCursorMs: 0,
    });

    expect(result.merged).toHaveLength(0);
    expect(result.hasLocalChanges).toBe(true);
    expect(result.tombstonesChanged).toBe(true);
    expect(tombstones['sess_1']).toBe('2026-06-12T10:00:00.000Z');
  });

  it('preserves BOTH sessions under smart_merge when a dirty local session conflicts with a newer remote edit', () => {
    const localDirty = makeSession({
      id: 'sess_1',
      splitName: 'Treino A (Offline)',
      updatedAt: '2026-06-10T10:00:00.000Z',
    });
    const remoteNewer = makeSession({
      id: 'sess_1',
      splitName: 'Treino A (Outro Celular)',
      updatedAt: '2026-06-11T10:00:00.000Z',
    });

    const result = mergeSessionsCollection({
      currentUid: 'uid_1',
      nowIso: '2026-06-12T10:00:00.000Z',
      localSessions: [localDirty],
      remoteSessions: [remoteNewer],
      sessionTombstones: {},
      dirtySessionKeys: new Set(['sess_1']),
      resolution: 'smart_merge',
      sessionsReadFailed: false,
      sessionsIncremental: false,
      savedIncrementalCursorMs: 0,
    });

    expect(result.merged).toHaveLength(2);
    expect(result.merged.some((s) => s.id === 'sess_1' && s.splitName === 'Treino A (Outro Celular)')).toBe(true);
    expect(result.merged.some((s) => s.id !== 'sess_1' && s.splitName === 'Treino A (Offline)')).toBe(true);
    expect(result.pushed).toBe(1);
    expect(result.updatedFromRemote).toBe(1);
  });

  it('merges routines respecting version tie-breaker and preserving custom order', () => {
    const localA = makeRoutine({ id: 'r_a', letter: 'A', order: 1, version: 1 });
    const localB = makeRoutine({ id: 'r_b', letter: 'B', order: 0, version: 2 });
    const remoteA = makeRoutine({
      id: 'r_a',
      letter: 'A',
      name: 'Treino A v2',
      order: 1,
      version: 2,
    });

    const result = mergeRoutinesCollection({
      currentUid: 'uid_1',
      nowIso: '2026-06-12T10:00:00.000Z',
      localRoutines: [localA, localB],
      remoteRoutines: [remoteA],
      routineTombstones: {},
      dirtyRoutineKeys: new Set(),
      resolution: 'smart_merge',
      routinesReadFailed: false,
      routinesIncremental: false,
      savedIncrementalCursorMs: 0,
    });

    expect(result.merged).toHaveLength(2);
    // Custom order: r_b (order 0) before r_a (order 1)
    expect(result.merged[0].id).toBe('r_b');
    expect(result.merged[1].id).toBe('r_a');
    expect(result.merged[1].name).toBe('Treino A v2');
    expect(result.updatedFromRemote).toBe(1);
    expect(result.pushed).toBe(1); // local-only r_b pushed to cloud
  });

  it('preserves local-only measurement photos when remote measurement metadata is newer', () => {
    const localM = makeMeasurement({
      id: 'm_1',
      weightKg: 80,
      updatedAt: '2026-06-10T10:00:00.000Z',
      photoFront: 'data:image/jpeg;base64,LOCALPHOTO',
    });
    const remoteM = makeMeasurement({
      id: 'm_1',
      weightKg: 79.2,
      updatedAt: '2026-06-11T10:00:00.000Z',
      photoFront: undefined,
    });

    const result = mergeMeasurementsCollection({
      currentUid: 'uid_1',
      nowIso: '2026-06-12T10:00:00.000Z',
      localOnlyPhotos: true,
      localMeasurements: [localM],
      remoteMeasurements: [remoteM],
      measurementTombstones: {},
      dirtyMeasurementKeys: new Set(),
      resolution: 'smart_merge',
      measurementsReadFailed: false,
      measurementsIncremental: false,
      savedIncrementalCursorMs: 0,
    });

    expect(result.merged).toHaveLength(1);
    expect(result.merged[0].weightKg).toBe(79.2);
    expect(result.merged[0].photoFront).toBe('data:image/jpeg;base64,LOCALPHOTO');
    expect(result.updatedFromRemote).toBe(1);
  });
});
