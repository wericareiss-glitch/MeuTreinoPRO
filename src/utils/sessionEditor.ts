/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MUSCLE_NAMES } from '../data/muscleNames';
import { MuscleGroup, WorkoutSessionSummary } from '../types/workout';
import { isConditioningExercise, isConditioningSession } from './conditioningFilter';

function normalizeMuscleLabel(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const MUSCLE_ALIASES: Record<string, MuscleGroup> = {
  // PT
  peito: 'chest',
  peitoral: 'chest',
  costas: 'back',
  dorsal: 'back',
  dorsais: 'back',
  'costas / dorsal': 'back',
  ombro: 'shoulders',
  ombros: 'shoulders',
  deltoide: 'shoulders',
  'deltoide lateral': 'shoulders',
  'deltoide anterior': 'shoulders',
  'deltoide posterior': 'rear_delts',
  'posterior de ombro': 'rear_delts',
  quadriceps: 'quadriceps',
  'anterior de coxa': 'quadriceps',
  isquiotibiais: 'hamstrings',
  'posterior de coxa': 'hamstrings',
  posteriores: 'hamstrings',
  gluteo: 'glutes',
  gluteos: 'glutes',
  panturrilha: 'calves',
  panturrilhas: 'calves',
  triceps: 'triceps',
  biceps: 'biceps',
  abdomen: 'abs',
  'abdomen & core': 'abs',
  core: 'abs',
  // EN
  chest: 'chest',
  back: 'back',
  lats: 'back',
  shoulders: 'shoulders',
  'lateral delts': 'shoulders',
  'rear delts': 'rear_delts',
  'posterior delts': 'rear_delts',
  quads: 'quadriceps',
  hamstrings: 'hamstrings',
  glutes: 'glutes',
  calves: 'calves',
  abs: 'abs',
  'abs & core': 'abs',
  // ES
  pecho: 'chest',
  pectoral: 'chest',
  espalda: 'back',
  hombro: 'shoulders',
  hombros: 'shoulders',
  'deltoides lateral': 'shoulders',
  'deltoides posterior': 'rear_delts',
  cuadriceps: 'quadriceps',
  isquios: 'hamstrings',
  isquiotibial: 'hamstrings',
  pantorrilla: 'calves',
  pantorrillas: 'calves',
  gemelo: 'calves',
  gemelos: 'calves',
  bicep: 'biceps',
  tricep: 'triceps',
  abdominales: 'abs',
  'abdomen y core': 'abs',
};

const MUSCLE_NAME_TO_KEY: Record<string, MuscleGroup> = Object.entries(MUSCLE_NAMES).reduce(
  (acc, [key, label]) => {
    acc[normalizeMuscleLabel(label)] = key as MuscleGroup;
    return acc;
  },
  { ...MUSCLE_ALIASES } as Record<string, MuscleGroup>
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
      sets: (ex.sets || []).map((st) => ({
        weight: sanitizeWeight(Number(st.weight)),
        reps: sanitizeReps(Number(st.reps)),
        ...(st.setType && st.setType !== 'working' ? { setType: st.setType } : {}),
      })),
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
  const normalizedLabel = normalizeMuscleLabel(ex.muscleGroup || '');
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
  const nextMonday = new Date(monday);
  nextMonday.setDate(monday.getDate() + 7);

  const counts = {} as Record<MuscleGroup, number>;

  for (const sess of sessions) {
    if (!sess?.date) continue;
    const sessDate = new Date(sess.date);
    if (Number.isNaN(sessDate.getTime()) || sessDate < monday || sessDate >= nextMonday) continue;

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
