/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  GeneratedWorkoutRoutine,
  MuscleGroup,
  WorkoutSessionSummary,
} from '../types/workout';
import { isConditioningExercise } from './conditioningFilter';
import { resolveExerciseMuscleKey } from './sessionEditor';

export type MuscleRecoveryStatus = 'fatigued' | 'recovering' | 'ready';

export interface MuscleRecoveryInfo {
  muscleKey: MuscleGroup;
  recoveryPercent: number; // 0..100
  status: MuscleRecoveryStatus;
  recoveryWindowHours: number;
  hoursSinceLastTrained: number | null;
  recentSetsCount: number;
  estimatedReadyInHours: number;
}

export interface MuscleRecoverySnapshot {
  byMuscle: Record<MuscleGroup, MuscleRecoveryInfo>;
  orderedMuscles: MuscleRecoveryInfo[];
  hasRecentTraining: boolean;
  readyCount: number;
  recoveringCount: number;
  fatiguedCount: number;
}

export interface RoutineRecoveryScore {
  routine: GeneratedWorkoutRoutine;
  avgRecoveryPercent: number;
  minRecoveryPercent: number;
  fatiguedMuscles: MuscleGroup[];
  status: 'optimal' | 'moderate' | 'fatigued';
}

export const ALL_MUSCLE_GROUPS: MuscleGroup[] = [
  'chest',
  'back',
  'shoulders',
  'rear_delts',
  'biceps',
  'triceps',
  'quadriceps',
  'hamstrings',
  'glutes',
  'calves',
  'abs',
];

/**
 * Janela fisiológica estimada de recuperação (48h–72h) conforme massa muscular e dano excêntrico típico.
 */
export const MUSCLE_RECOVERY_HOURS: Record<MuscleGroup, number> = {
  quadriceps: 72,
  hamstrings: 72,
  glutes: 72,
  back: 72,
  chest: 60,
  shoulders: 54,
  rear_delts: 48,
  biceps: 48,
  triceps: 48,
  calves: 48,
  abs: 48,
};

const LOOKBACK_HOURS = 96;
const READY_THRESHOLD_PERCENT = 85;
const FATIGUED_THRESHOLD_PERCENT = 50;

interface MuscleStimulusEvent {
  hoursAgo: number;
  sessionFatigueLoad: number;
  workingSets: number;
}

function getSetFatigueWeight(set: { setType?: string; rir?: number }): number {
  let weight = 1.0;
  if (set.rir === 0 || set.setType === 'failure') {
    weight = 1.25;
  } else if (set.rir === 1) {
    weight = 1.1;
  } else if (typeof set.rir === 'number' && set.rir >= 3) {
    weight = 0.85;
  }
  if (set.setType === 'drop') {
    weight += 0.15;
  }
  return weight;
}

function computeTotalFatigueAtOffset(
  events: MuscleStimulusEvent[],
  windowHours: number,
  extraHoursFromNow: number
): number {
  let totalFatigue = 0;
  for (const ev of events) {
    const elapsed = ev.hoursAgo + extraHoursFromNow;
    if (elapsed >= windowHours) continue;
    const decay = Math.max(0, 1 - elapsed / windowHours);
    totalFatigue += ev.sessionFatigueLoad * decay;
  }
  return Math.min(1, totalFatigue);
}

/**
 * Calcula o mapa de recuperação muscular (48h–72h) a partir das sessões recentes do atleta.
 * Séries de aquecimento e sessões de cardio/condicionamento são excluídas.
 */
export function calculateMuscleRecovery(
  sessions: WorkoutSessionSummary[],
  nowMs: number = Date.now()
): MuscleRecoverySnapshot {
  const eventsByMuscle: Record<MuscleGroup, MuscleStimulusEvent[]> = {} as Record<
    MuscleGroup,
    MuscleStimulusEvent[]
  >;
  for (const m of ALL_MUSCLE_GROUPS) {
    eventsByMuscle[m] = [];
  }

  let hasRecentTraining = false;

  for (const session of sessions || []) {
    if (!session?.date || !Array.isArray(session.completedExercises)) continue;
    const sessMs = new Date(session.date).getTime();
    if (!Number.isFinite(sessMs) || sessMs > nowMs + 5 * 60 * 1000) continue;

    const hoursAgo = Math.max(0, (nowMs - sessMs) / 3600000);
    if (hoursAgo > LOOKBACK_HOURS) continue;

    const sessionEffectiveByMuscle = new Map<MuscleGroup, { effective: number; rawSets: number }>();

    for (const ex of session.completedExercises) {
      if (isConditioningExercise(ex)) continue;
      const muscleKey = resolveExerciseMuscleKey(ex);
      if (!muscleKey || !(muscleKey in MUSCLE_RECOVERY_HOURS)) continue;

      const workingSets = (ex.sets || []).filter((st) => st?.setType !== 'warmup');
      if (workingSets.length === 0) continue;

      let effective = 0;
      for (const st of workingSets) {
        effective += getSetFatigueWeight(st);
      }

      const prev = sessionEffectiveByMuscle.get(muscleKey) || { effective: 0, rawSets: 0 };
      sessionEffectiveByMuscle.set(muscleKey, {
        effective: prev.effective + effective,
        rawSets: prev.rawSets + workingSets.length,
      });
    }

    sessionEffectiveByMuscle.forEach(({ effective, rawSets }, muscleKey) => {
      hasRecentTraining = true;
      // 1 série gera ~43% de fadiga inicial; ~8 séries efetivas saturam 100% da carga recuperativa local
      const sessionFatigueLoad = Math.min(1, 0.35 + (effective / 8) * 0.65);
      eventsByMuscle[muscleKey].push({
        hoursAgo,
        sessionFatigueLoad,
        workingSets: rawSets,
      });
    });
  }

  const byMuscle = {} as Record<MuscleGroup, MuscleRecoveryInfo>;
  const orderedMuscles: MuscleRecoveryInfo[] = [];
  let readyCount = 0;
  let recoveringCount = 0;
  let fatiguedCount = 0;

  for (const muscleKey of ALL_MUSCLE_GROUPS) {
    const windowHours = MUSCLE_RECOVERY_HOURS[muscleKey];
    const events = eventsByMuscle[muscleKey];
    const totalFatigue = computeTotalFatigueAtOffset(events, windowHours, 0);
    const recoveryPercent = Math.round(Math.max(0, Math.min(100, (1 - totalFatigue) * 100)));

    const status: MuscleRecoveryStatus =
      recoveryPercent < FATIGUED_THRESHOLD_PERCENT
        ? 'fatigued'
        : recoveryPercent < READY_THRESHOLD_PERCENT
        ? 'recovering'
        : 'ready';

    if (status === 'ready') readyCount += 1;
    else if (status === 'recovering') recoveringCount += 1;
    else fatiguedCount += 1;

    const hoursSinceLastTrained =
      events.length > 0 ? Math.min(...events.map((e) => e.hoursAgo)) : null;

    const recentSetsCount = events
      .filter((e) => e.hoursAgo <= 72)
      .reduce((sum, e) => sum + e.workingSets, 0);

    let estimatedReadyInHours = 0;
    if (status !== 'ready') {
      const targetMaxFatigue = (100 - READY_THRESHOLD_PERCENT) / 100;
      for (let h = 1; h <= windowHours; h++) {
        if (computeTotalFatigueAtOffset(events, windowHours, h) <= targetMaxFatigue) {
          estimatedReadyInHours = h;
          break;
        }
      }
      if (estimatedReadyInHours === 0) {
        estimatedReadyInHours = windowHours;
      }
    }

    const info: MuscleRecoveryInfo = {
      muscleKey,
      recoveryPercent,
      status,
      recoveryWindowHours: windowHours,
      hoursSinceLastTrained,
      recentSetsCount,
      estimatedReadyInHours,
    };

    byMuscle[muscleKey] = info;
    orderedMuscles.push(info);
  }

  return {
    byMuscle,
    orderedMuscles,
    hasRecentTraining,
    readyCount,
    recoveringCount,
    fatiguedCount,
  };
}

/**
 * Classifica as fichas do usuário conforme a prontidão dos músculos-alvo hoje.
 */
export function rankRoutinesByRecovery(
  routines: GeneratedWorkoutRoutine[],
  snapshot: MuscleRecoverySnapshot
): RoutineRecoveryScore[] {
  if (!Array.isArray(routines) || routines.length === 0) return [];

  const scored = routines.map((routine, originalIdx) => {
    const rawMuscles =
      Array.isArray(routine.muscleGroups) && routine.muscleGroups.length > 0
        ? routine.muscleGroups
        : Array.from(new Set((routine.items || []).map((it) => it.muscleKey)));

    const validMuscles = rawMuscles.filter((m): m is MuscleGroup => m in snapshot.byMuscle);
    if (validMuscles.length === 0) {
      return {
        routine,
        avgRecoveryPercent: 100,
        minRecoveryPercent: 100,
        fatiguedMuscles: [] as MuscleGroup[],
        status: 'optimal' as const,
        score: 100,
        originalIdx,
      };
    }

    const infos = validMuscles.map((m) => snapshot.byMuscle[m]);
    const avgRecoveryPercent = Math.round(
      infos.reduce((sum, i) => sum + i.recoveryPercent, 0) / infos.length
    );
    const minRecoveryPercent = Math.min(...infos.map((i) => i.recoveryPercent));
    const fatiguedMuscles = infos.filter((i) => i.status === 'fatigued').map((i) => i.muscleKey);

    const status: 'optimal' | 'moderate' | 'fatigued' =
      fatiguedMuscles.length > 0 || avgRecoveryPercent < 60
        ? 'fatigued'
        : avgRecoveryPercent >= READY_THRESHOLD_PERCENT
        ? 'optimal'
        : 'moderate';

    const score = avgRecoveryPercent * 0.7 + minRecoveryPercent * 0.3 - fatiguedMuscles.length * 15;

    return {
      routine,
      avgRecoveryPercent,
      minRecoveryPercent,
      fatiguedMuscles,
      status,
      score,
      originalIdx,
    };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.5) return b.score - a.score;
    return a.originalIdx - b.originalIdx;
  });

  return scored.map(({ routine, avgRecoveryPercent, minRecoveryPercent, fatiguedMuscles, status }) => ({
    routine,
    avgRecoveryPercent,
    minRecoveryPercent,
    fatiguedMuscles,
    status,
  }));
}
