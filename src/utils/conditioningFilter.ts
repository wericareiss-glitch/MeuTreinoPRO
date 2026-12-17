/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutSessionSummary } from '../types/workout';

type CompletedExerciseEntry = WorkoutSessionSummary['completedExercises'][number];

const CONDITIONING_LABEL_RE = /\b(cardio|hiit|tabata|emom|amrap|condicionamento|conditioning|acondicionamiento)\b/i;

/**
 * Identifica exercícios de condicionamento/cardio (sem carga de 1RM) para evitar
 * que sessões de Tabata/EMOM/AMRAP/Cardio Livre poluam gráficos de progressão de força.
 */
export function isConditioningExercise(ex: CompletedExerciseEntry | undefined | null): boolean {
  if (!ex) return false;
  if (typeof ex.exerciseId === 'string' && ex.exerciseId.startsWith('conditioning_')) {
    return true;
  }
  if (!ex.muscleKey) {
    const label = `${ex.muscleGroup || ''} ${ex.name || ''}`;
    if (CONDITIONING_LABEL_RE.test(label)) {
      return true;
    }
  }
  return false;
}

/**
 * Identifica sessões registradas exclusivamente como Cardio / HIIT.
 */
export function isConditioningSession(session: WorkoutSessionSummary | undefined | null): boolean {
  if (!session) return false;
  if (typeof session.id === 'string' && session.id.startsWith('hiit_')) {
    return true;
  }
  const exs = session.completedExercises || [];
  return exs.length > 0 && exs.every((ex) => isConditioningExercise(ex));
}

/**
 * Calcula total de sessões e minutos de Cardio & HIIT na semana atual (segunda a domingo).
 */
export function computeWeeklyConditioningStats(
  sessions: WorkoutSessionSummary[],
  referenceDate: Date = new Date()
): { sessionsCount: number; totalMinutes: number } {
  const startOfWeek = new Date(referenceDate);
  const dayOfWeek = startOfWeek.getDay(); // 0 = Sun, 1 = Mon ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  startOfWeek.setDate(startOfWeek.getDate() + diffToMonday);
  startOfWeek.setHours(0, 0, 0, 0);

  let sessionsCount = 0;
  let totalMinutes = 0;

  for (const sess of sessions) {
    if (!isConditioningSession(sess)) continue;
    const d = new Date(sess.date);
    if (Number.isNaN(d.getTime()) || d.getTime() < startOfWeek.getTime()) continue;
    sessionsCount += 1;
    totalMinutes += Math.max(1, Math.round(sess.durationMinutes || 0));
  }

  return { sessionsCount, totalMinutes };
}
