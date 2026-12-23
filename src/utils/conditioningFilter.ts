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
export function isConditioningExercise(
  ex:
    | (Partial<Pick<CompletedExerciseEntry, 'exerciseId' | 'name' | 'muscleKey' | 'muscleGroup'>> & {
        sets?: unknown[];
      })
    | undefined
    | null
): boolean {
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
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 7);

  let sessionsCount = 0;
  let totalMinutes = 0;

  for (const sess of sessions) {
    if (!isConditioningSession(sess)) continue;
    const d = new Date(sess.date);
    if (Number.isNaN(d.getTime()) || d.getTime() < startOfWeek.getTime() || d.getTime() >= endOfWeek.getTime()) continue;
    sessionsCount += 1;
    totalMinutes += Math.max(1, Math.round(sess.durationMinutes || 0));
  }

  return { sessionsCount, totalMinutes };
}

/**
 * Retorna a unidade temporal armazenada em `set.reps` para sessões de Cardio/HIIT
 * ('min' para cardio livre e AMRAP; 's' para Tabata/EMOM).
 */
export function getConditioningSetUnit(ex: CompletedExerciseEntry | undefined | null): 'min' | 's' {
  const id = typeof ex?.exerciseId === 'string' ? ex.exerciseId.toLowerCase() : '';
  if (id === 'conditioning_cardio' || id === 'conditioning_amrap') {
    return 'min';
  }
  const label = `${ex?.name || ''}`.toLowerCase();
  if (/\b(cardio|amrap)\b/.test(label)) {
    return 'min';
  }
  return 's';
}

/**
 * Resolve a contagem real de rounds/blocos de um exercício de condicionamento:
 * - Para AMRAP, respeita `totalRounds` explícito (incluindo 0 rounds), já que `sets` guarda um item placeholder de duração.
 * - Para HIIT/Tabata/EMOM (inclusive sessões legadas com >20 rounds), preserva o maior entre `sets.length` e `totalRounds`.
 */
export function resolveConditioningRounds(
  ex: CompletedExerciseEntry,
  totalRounds?: number
): number {
  const sets = ex.sets || [];
  const id = typeof ex.exerciseId === 'string' ? ex.exerciseId.toLowerCase() : '';
  const hasExplicit = typeof totalRounds === 'number' && Number.isFinite(totalRounds) && totalRounds >= 0;
  if (id === 'conditioning_amrap' && hasExplicit) {
    return Math.round(totalRounds);
  }
  if (hasExplicit) {
    return Math.max(sets.length, Math.round(totalRounds));
  }
  return sets.length;
}

/**
 * Formata uma linha legível de resumo para um exercício de Cardio/HIIT
 * (evita exibir "0kg × 20" ou repetir "20 rounds" 8 vezes).
 */
export function formatConditioningSummaryLine(
  ex: CompletedExerciseEntry,
  options: {
    durationMinutes?: number;
    totalRounds?: number;
    roundSingular: string;
    roundPlural: string;
    cardioLabel: string;
  }
): string {
  const sets = ex.sets || [];
  const id = typeof ex.exerciseId === 'string' ? ex.exerciseId.toLowerCase() : '';
  const unit = getConditioningSetUnit(ex);
  const rounds = resolveConditioningRounds(ex, options.totalRounds);
  const dur =
    typeof options.durationMinutes === 'number' && options.durationMinutes > 0
      ? Math.round(options.durationMinutes)
      : 0;

  if (id === 'conditioning_cardio') {
    const mins = dur || Number(sets[0]?.reps) || 1;
    return `${options.cardioLabel} · ${mins} min`;
  }

  const firstVal = Number(sets[0]?.reps) || 0;
  const roundLabel = rounds === 1 ? options.roundSingular : options.roundPlural;

  if (id === 'conditioning_amrap') {
    const mins = dur || firstVal;
    return mins > 0 ? `${rounds} ${roundLabel} · ${mins} min` : `${rounds} ${roundLabel}`;
  }

  if (rounds > 0 && firstVal > 0) {
    const allSame = sets.every((s) => Number(s?.reps) === firstVal);
    if (allSame) {
      return dur > 0
        ? `${rounds} ${roundLabel} × ${firstVal}${unit} · ${dur} min`
        : `${rounds} ${roundLabel} × ${firstVal}${unit}`;
    }
    return sets.map((s) => `${Number(s?.reps) || 0}${unit}`).join(' · ');
  }

  if (dur > 0) {
    return `${dur} min`;
  }
  return `${rounds} ${roundLabel}`;
}

