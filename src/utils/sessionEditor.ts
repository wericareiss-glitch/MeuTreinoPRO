/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MUSCLE_NAMES } from '../data/muscleNames';
import { MuscleGroup, WorkoutSessionSummary } from '../types/workout';
import { isConditioningExercise, isConditioningSession } from './conditioningFilter';

const MUSCLE_NAME_TO_KEY: Record<string, MuscleGroup> = Object.entries(MUSCLE_NAMES).reduce(
  (acc, [key, label]) => {
    acc[label.trim().toLowerCase()] = key as MuscleGroup;
    return acc;
  },
  {} as Record<string, MuscleGroup>
);

export function sanitizeWeight(val: number): number {
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.round(val * 100) / 100;
}

export function sanitizeReps(val: number): number {
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.round(val);
}

export function recalculateSessionSummary(
  session: WorkoutSessionSummary
): WorkoutSessionSummary {
  const normalizedExercises = (session.completedExercises || [])
    .map((ex) => ({
      ...ex,
      sets: (ex.sets || []).map((st) => {
        const hasValidRir =
          typeof st.rir === 'number' && Number.isFinite(st.rir) && st.setType !== 'warmup';
        return {
          weight: sanitizeWeight(Number(st.weight)),
          reps: sanitizeReps(Number(st.reps)),
          ...(st.setType && st.setType !== 'working' ? { setType: st.setType } : {}),
          ...(hasValidRir ? { rir: Math.max(0, Math.min(4, Math.round(st.rir as number))) } : {}),
        };
      }),
    }))
    .filter((ex) => ex.sets.length > 0);

  let totalSets = 0;
  let volumeLoad = 0;
  const conditioningOnly =
    normalizedExercises.length > 0 &&
    normalizedExercises.every((ex) => isConditioningExercise(ex));

  for (const ex of normalizedExercises) {
    const exIsCond = isConditioningExercise(ex);
    for (const st of ex.sets) {
      if (!exIsCond && st.setType === 'warmup') continue;
      totalSets += 1;
      if (!exIsCond) {
        volumeLoad += st.weight * st.reps;
      }
    }
  }

  // Preserve 0-round AMRAP sessions that store a single duration placeholder block
  if (
    conditioningOnly &&
    normalizedExercises.length === 1 &&
    normalizedExercises[0].exerciseId === 'conditioning_amrap' &&
    session.totalSets === 0 &&
    normalizedExercises[0].sets.length === 1
  ) {
    totalSets = 0;
  }

  const trimmedNotes = (session.notes ?? '').trim();

  return {
    ...session,
    totalSets,
    totalVolumeLoadKg: conditioningOnly ? 0 : Math.round(volumeLoad),
    notes: trimmedNotes ? trimmedNotes : undefined,
    completedExercises: normalizedExercises,
    updatedAt: new Date().toISOString(),
  };
}

export function resolveExerciseMuscleKey(
  ex: WorkoutSessionSummary['completedExercises'][number]
): MuscleGroup | undefined {
  if (ex.muscleKey && ex.muscleKey in MUSCLE_NAMES) {
    return ex.muscleKey;
  }
  const normalizedLabel = (ex.muscleGroup || '').trim().toLowerCase();
  return MUSCLE_NAME_TO_KEY[normalizedLabel];
}

export function recomputeWeeklyVolumeFromSessions(
  sessions: WorkoutSessionSummary[],
  referenceDate: Date = new Date()
): Record<MuscleGroup, number> {
  const day = referenceDate.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  const monday = new Date(referenceDate);
  monday.setDate(referenceDate.getDate() + diff);
  monday.setHours(0, 0, 0, 0);

  const counts = {} as Record<MuscleGroup, number>;

  for (const sess of sessions) {
    if (!sess?.date) continue;
    const sessDate = new Date(sess.date);
    if (Number.isNaN(sessDate.getTime()) || sessDate < monday) continue;

    for (const ex of sess.completedExercises || []) {
      if (isConditioningExercise(ex)) continue;
      const mKey = resolveExerciseMuscleKey(ex);
      if (mKey) {
        const workingSetsCount = (ex.sets || []).filter((st) => st.setType !== 'warmup').length;
        counts[mKey] = (counts[mKey] || 0) + workingSetsCount;
      }
    }
  }

  return counts;
}

export function getTotalSessionSetsCount(session: WorkoutSessionSummary): number {
  return (session.completedExercises || []).reduce(
    (sum, ex) => sum + (ex.sets?.length || 0),
    0
  );
}

export function getWorkingSessionSetsCount(session: WorkoutSessionSummary): number {
  return (session.completedExercises || []).reduce(
    (sum, ex) =>
      sum +
      (isConditioningExercise(ex)
        ? ex.sets?.length || 0
        : (ex.sets || []).filter((st) => st.setType !== 'warmup').length),
    0
  );
}

export function updateSessionSetValue(
  session: WorkoutSessionSummary,
  exerciseIdx: number,
  setIdx: number,
  field: 'weight' | 'reps',
  rawValue: number
): WorkoutSessionSummary {
  const nextExercises = session.completedExercises.map((ex, eIdx) => {
    if (eIdx !== exerciseIdx) return ex;
    return {
      ...ex,
      sets: ex.sets.map((st, sIdx) => {
        if (sIdx !== setIdx) return st;
        return {
          ...st,
          [field]: field === 'weight' ? sanitizeWeight(rawValue) : sanitizeReps(rawValue),
        };
      }),
    };
  });

  return recalculateSessionSummary({
    ...session,
    completedExercises: nextExercises,
  });
}

export function addSetToSessionExercise(
  session: WorkoutSessionSummary,
  exerciseIdx: number
): WorkoutSessionSummary {
  const nextExercises = session.completedExercises.map((ex, eIdx) => {
    if (eIdx !== exerciseIdx) return ex;
    const lastSet = ex.sets[ex.sets.length - 1] || { weight: 0, reps: 10 };
    return {
      ...ex,
      sets: [...ex.sets, { weight: lastSet.weight, reps: lastSet.reps }],
    };
  });

  const isLegacyZeroAmrap =
    session.totalSets === 0 &&
    session.completedExercises.length === 1 &&
    session.completedExercises[0].exerciseId === 'conditioning_amrap';

  return recalculateSessionSummary({
    ...session,
    totalSets: isLegacyZeroAmrap ? nextExercises[0].sets.length : session.totalSets,
    completedExercises: nextExercises,
  });
}

export function removeSetFromSessionExercise(
  session: WorkoutSessionSummary,
  exerciseIdx: number,
  setIdx: number
): WorkoutSessionSummary {
  if (getTotalSessionSetsCount(session) <= 1) {
    return session;
  }

  const targetExercise = session.completedExercises[exerciseIdx];
  const targetSet = targetExercise?.sets?.[setIdx];
  if (
    !isConditioningSession(session) &&
    targetExercise &&
    !isConditioningExercise(targetExercise) &&
    targetSet &&
    targetSet.setType !== 'warmup' &&
    getWorkingSessionSetsCount(session) <= 1
  ) {
    return session;
  }

  const nextExercises = session.completedExercises.map((ex, eIdx) => {
    if (eIdx !== exerciseIdx) return ex;
    return {
      ...ex,
      sets: ex.sets.filter((_, sIdx) => sIdx !== setIdx),
    };
  });

  return recalculateSessionSummary({
    ...session,
    completedExercises: nextExercises,
  });
}
