/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutSessionSummary, WorkoutLogs } from '../types/workout';
import { EXERCISE_DATABASE } from '../data/exerciseDatabase';
import { parseDecimalNumber } from './storage';

export interface ExercisePRData {
  maxWeight: number;
  maxWeightReps: number;
  best1RM: number;
  lastDate?: string;
}

export interface PRCheckResult {
  isWeightPR: boolean;
  is1RMPR: boolean;
  currentWeight: number;
  currentReps: number;
  current1RM: number;
  historicalMaxWeight: number;
  historicalBest1RM: number;
  diffWeight: number;
  diff1RM: number;
}

/**
 * Fórmula de Epley unificada para estimativa de 1RM (consistente com storage.ts / Analytics / PDF)
 */
export function estimate1RM(weight: number, reps: number): number {
  if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weight * 10) / 10;
  const safeReps = Math.min(reps, 30);
  return Math.round(weight * (1 + safeReps / 30) * 10) / 10;
}

/**
 * Recupera o histórico de recordes (PR) de um exercício em todas as sessões anteriores
 */
export function getExerciseHistoricalPR(
  exerciseName: string,
  sessions: WorkoutSessionSummary[] = [],
  historyLogs: WorkoutLogs = {},
  exerciseId?: string
): ExercisePRData {
  let maxWeight = 0;
  let maxWeightReps = 0;
  let best1RM = 0;
  let lastDate: string | undefined = undefined;

  const targetName = (exerciseName || '').trim().toLowerCase();

  // 1. Vasculha sessões anteriores salvas
  for (const session of sessions) {
    if (!session?.completedExercises) continue;

    for (const ex of session.completedExercises) {
      if (!ex) continue;
      const idMatches = Boolean(exerciseId && ex.exerciseId && ex.exerciseId === exerciseId);
      const nameMatches = Boolean(targetName) && (ex.name || '').trim().toLowerCase() === targetName;

      if ((idMatches || nameMatches) && Array.isArray(ex.sets)) {
        const workingSets = ex.sets.filter((st) => st.setType !== 'warmup');
        for (const s of workingSets) {
          const w = typeof s.weight === 'number' ? s.weight : parseDecimalNumber(s.weight);
          const r = typeof s.reps === 'number' ? s.reps : parseInt(String(s.reps ?? ''), 10) || 0;

          if (w > 0 && r > 0) {
            const current1RM = estimate1RM(w, r);

            if (w > maxWeight || (w === maxWeight && r > maxWeightReps)) {
              maxWeight = w;
              maxWeightReps = r;
              lastDate = session.date;
            }

            if (current1RM > best1RM) {
              best1RM = current1RM;
            }
          }
        }
      }
    }
  }

  // 2. Vasculha histórico legado isolando estritamente chaves deste exercício
  if (maxWeight === 0 && historyLogs) {
    const allowedIds = new Set<string>();
    if (exerciseId) {
      allowedIds.add(exerciseId);
    }
    for (const muscleExercises of Object.values(EXERCISE_DATABASE)) {
      for (const dbEx of muscleExercises) {
        if (dbEx.name.trim().toLowerCase() === targetName) {
          allowedIds.add(dbEx.id);
        }
      }
    }

    Object.keys(historyLogs).forEach((k) => {
      const lastUnderscore = k.lastIndexOf('_');
      if (lastUnderscore <= 0) return;

      const keyExercisePrefix = k.slice(0, lastUnderscore);
      const matchesExercise =
        allowedIds.has(keyExercisePrefix) ||
        keyExercisePrefix.trim().toLowerCase() === targetName;

      if (!matchesExercise) return;

      const entry = historyLogs[k];
      if (entry && entry.setType !== 'warmup' && entry.weight && entry.reps) {
        const w = parseDecimalNumber(entry.weight);
        const r = parseInt(entry.reps, 10) || 0;
        if (w > 0 && r > 0) {
          const current1RM = estimate1RM(w, r);
          if (w > maxWeight || (w === maxWeight && r > maxWeightReps)) {
            maxWeight = w;
            maxWeightReps = r;
          }
          if (current1RM > best1RM) {
            best1RM = current1RM;
          }
        }
      }
    });
  }

  return {
    maxWeight,
    maxWeightReps,
    best1RM,
    lastDate,
  };
}

/**
 * Avalia se o set atual bate o recorde pessoal histórico
 */
export function checkSetPR(
  exerciseName: string,
  weight: number,
  reps: number,
  historicalPR: ExercisePRData
): PRCheckResult | null {
  if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) return null;

  const current1RM = estimate1RM(weight, reps);
  const isWeightPR = historicalPR.maxWeight > 0 && weight > historicalPR.maxWeight;
  const is1RMPR = historicalPR.best1RM > 0 && current1RM > historicalPR.best1RM;

  if (!isWeightPR && !is1RMPR) return null;

  return {
    isWeightPR,
    is1RMPR,
    currentWeight: weight,
    currentReps: reps,
    current1RM,
    historicalMaxWeight: historicalPR.maxWeight,
    historicalBest1RM: historicalPR.best1RM,
    diffWeight: Math.round((weight - historicalPR.maxWeight) * 10) / 10,
    diff1RM: Math.round((current1RM - historicalPR.best1RM) * 10) / 10,
  };
}

/**
 * Extrai todos os recordes pessoais batidos em uma sessão de treino
 */
export interface SessionPR {
  exerciseName: string;
  weight: number;
  reps: number;
  isWeightPR: boolean;
  is1RMPR: boolean;
  diffWeight: number;
  diff1RM: number;
}

export function extractSessionPRs(
  session: WorkoutSessionSummary,
  previousSessions: WorkoutSessionSummary[]
): SessionPR[] {
  const prs: SessionPR[] = [];

  if (!session.completedExercises) return prs;

  for (const ex of session.completedExercises) {
    if (!ex) continue;
    const safeExName = (ex.name || '').trim();
    if (!safeExName && !ex.exerciseId) continue;

    const historicalPR = getExerciseHistoricalPR(safeExName, previousSessions, {}, ex.exerciseId);
    let bestWeightResult: PRCheckResult | null = null;
    let best1RMResult: PRCheckResult | null = null;

    const candidateSets = (ex.sets || []).filter((st) => st.setType !== 'warmup');
    for (const s of candidateSets) {
      const w = typeof s.weight === 'number' ? s.weight : parseDecimalNumber(s.weight);
      const r = typeof s.reps === 'number' ? s.reps : parseInt(String(s.reps ?? ''), 10) || 0;

      const check = checkSetPR(safeExName, w, r, historicalPR);
      if (!check) continue;

      if (
        check.isWeightPR &&
        (!bestWeightResult ||
          check.diffWeight > bestWeightResult.diffWeight ||
          (check.diffWeight === bestWeightResult.diffWeight && check.currentReps > bestWeightResult.currentReps))
      ) {
        bestWeightResult = check;
      }

      if (check.is1RMPR && (!best1RMResult || check.diff1RM > best1RMResult.diff1RM)) {
        best1RMResult = check;
      }
    }

    const primaryResult = bestWeightResult || best1RMResult;
    if (primaryResult) {
      prs.push({
        exerciseName: safeExName,
        weight: primaryResult.currentWeight,
        reps: primaryResult.currentReps,
        isWeightPR: Boolean(bestWeightResult),
        is1RMPR: Boolean(best1RMResult),
        diffWeight: bestWeightResult ? bestWeightResult.diffWeight : primaryResult.diffWeight,
        diff1RM: best1RMResult ? best1RMResult.diff1RM : primaryResult.diff1RM,
      });
    }
  }

  return prs;
}
