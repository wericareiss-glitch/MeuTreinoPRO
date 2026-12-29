/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { doc, Firestore } from 'firebase/firestore';
import {
  UserProfile,
  GeneratedWorkoutRoutine,
  WorkoutSessionSummary,
  BodyMeasurement,
} from '../../types/workout';
import { sanitizeFirestoreDocId } from '../../utils/sessionRebuilder';
import {
  deepCleanForFirestore,
  buildAllowedUserProfilePayload,
  buildAllowedRoutinePayload,
  buildAllowedSessionPayload,
  buildAllowedMeasurementPayload,
} from './firebaseSanitizers';
import { BatchWriteOp } from './firebaseBatch';

export function createCloudOpBuilders(db: Firestore) {
  const buildProfileCloudOp = (profile: UserProfile, currentUid: string): BatchWriteOp => ({
    type: 'set',
    ref: doc(db, 'users', currentUid),
    data: buildAllowedUserProfilePayload(profile, currentUid),
    merge: true,
    label: `perfil ${currentUid}`,
  });

  const buildRoutineCloudOp = (currentUid: string, routine: GeneratedWorkoutRoutine): BatchWriteOp => {
    const safeDocId = sanitizeFirestoreDocId(routine.id, 'routine', routine.letter || 'A');
    return {
      type: 'set',
      ref: doc(db, 'users', currentUid, 'routines', safeDocId),
      data: buildAllowedRoutinePayload({ ...routine, id: safeDocId }, currentUid),
      merge: true,
      label: `rotina ${safeDocId}`,
    };
  };

  const buildRoutineTombstoneCloudOp = (
    currentUid: string,
    routineId: string,
    deletedAtIso?: string
  ): BatchWriteOp => {
    const safeDocId = sanitizeFirestoreDocId(routineId, 'routine');
    const nowIso = deletedAtIso || new Date().toISOString();
    return {
      type: 'set',
      ref: doc(db, 'users', currentUid, 'routines', safeDocId),
      data: deepCleanForFirestore({
        id: safeDocId,
        userId: currentUid,
        name: 'deleted',
        deleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
      }),
      label: `exclusão rotina ${safeDocId}`,
    };
  };

  const buildSessionCloudOp = (currentUid: string, session: WorkoutSessionSummary): BatchWriteOp => {
    const safeDocId = sanitizeFirestoreDocId(session.id, 'session', session.date);
    return {
      type: 'set',
      ref: doc(db, 'users', currentUid, 'sessions', safeDocId),
      data: buildAllowedSessionPayload({ ...session, id: safeDocId }, currentUid),
      merge: true,
      label: `sessão ${safeDocId}`,
    };
  };

  const buildSessionTombstoneCloudOp = (
    currentUid: string,
    sessionId: string,
    deletedAtIso?: string
  ): BatchWriteOp => {
    const safeDocId = sanitizeFirestoreDocId(sessionId, 'session');
    const nowIso = deletedAtIso || new Date().toISOString();
    return {
      type: 'set',
      ref: doc(db, 'users', currentUid, 'sessions', safeDocId),
      data: deepCleanForFirestore({
        id: safeDocId,
        userId: currentUid,
        date: nowIso,
        deleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
      }),
      label: `exclusão sessão ${safeDocId}`,
    };
  };

  const buildMeasurementCloudOp = (currentUid: string, measurement: BodyMeasurement): BatchWriteOp => {
    const safeDocId = sanitizeFirestoreDocId(measurement.id, 'm', measurement.date);
    return {
      type: 'set',
      ref: doc(db, 'users', currentUid, 'measurements', safeDocId),
      data: buildAllowedMeasurementPayload({ ...measurement, id: safeDocId }, currentUid),
      merge: true,
      label: `medida ${safeDocId}`,
    };
  };

  const buildMeasurementTombstoneCloudOp = (
    currentUid: string,
    measurementId: string,
    deletedAtIso?: string
  ): BatchWriteOp => {
    const safeDocId = sanitizeFirestoreDocId(measurementId, 'm');
    const nowIso = deletedAtIso || new Date().toISOString();
    return {
      type: 'set',
      ref: doc(db, 'users', currentUid, 'measurements', safeDocId),
      data: deepCleanForFirestore({
        id: safeDocId,
        userId: currentUid,
        date: nowIso,
        deleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
      }),
      label: `exclusão medida ${safeDocId}`,
    };
  };

  return {
    buildProfileCloudOp,
    buildRoutineCloudOp,
    buildRoutineTombstoneCloudOp,
    buildSessionCloudOp,
    buildSessionTombstoneCloudOp,
    buildMeasurementCloudOp,
    buildMeasurementTombstoneCloudOp,
  };
}
