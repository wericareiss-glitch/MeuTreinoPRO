/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MuscleGroup, SetType, WeightUnit, WorkoutSessionSummary } from '../../types/workout';
import { estimate1RM, SessionPR } from '../../utils/prEngine';
import { isConditioningExercise, isConditioningSession } from '../../utils/conditioningFilter';
import { formatWeight, getWeightUnit, kgToDisplay } from '../../utils/weightUnit';

export interface ExercisePerformanceHistoryEntry {
  sessionId: string;
  dateIso: string;
  formattedDate: string;
  splitName: string;
  isCurrentSession: boolean;
  setsCount: number;
  topWeight: number;
  topReps: number;
  estimated1RM: number;
  volumeLoadKg: number;
  setsDetail: string;
  dateLocale: string;
  currentSessionLabel: string;
  setSingularLabel: string;
  setPluralLabel: string;
  isConditioning: boolean;
  isBodyweightOnly: boolean;
  durationMinutes?: number;
  condRoundsCount?: number;
  bodyweightLabel: string;
  roundsLabel: string;
  repsLabel: string;
}

export interface EditableExerciseDraft {
  exerciseId?: string;
  name: string;
  muscleKey?: MuscleGroup;
  muscleGroup: string;
  sets: { weight: string; reps: string; setType?: SetType }[];
}

export type TrFn = (pt: string, en: string, es: string) => string;

export function buildExercisePerformanceHistory(
  session: WorkoutSessionSummary,
  previousSessions: WorkoutSessionSummary[],
  selectedExerciseName: string,
  dateLocale: string,
  tr: TrFn,
  weightUnit: WeightUnit = getWeightUnit()
): ExercisePerformanceHistoryEntry[] {
  if (!session || !selectedExerciseName) return [];
  const targetKey = selectedExerciseName.trim().toLowerCase();

  const sessionMap = new Map<string, WorkoutSessionSummary>();
  sessionMap.set(session.id, session);
  for (const prev of previousSessions) {
    if (prev && prev.id && !sessionMap.has(prev.id)) {
      sessionMap.set(prev.id, prev);
    }
  }

  const safeTime = (iso?: string) => {
    const t = new Date(iso || 0).getTime();
    return Number.isNaN(t) ? 0 : t;
  };

  const sortedSessions = Array.from(sessionMap.values()).sort(
    (a, b) => safeTime(b.date) - safeTime(a.date)
  );

  const entries: ExercisePerformanceHistoryEntry[] = [];
  for (const sess of sortedSessions) {
    const matchedExercises = (sess.completedExercises || []).filter(
      (ex) => ex.name.trim().toLowerCase() === targetKey && ex.sets && ex.sets.length > 0
    );
    if (matchedExercises.length === 0) continue;

    const allSets = matchedExercises.flatMap((ex) => ex.sets);
    const isCondEntry = matchedExercises.every((ex) => isConditioningExercise(ex));
    const nonWarmupSets = allSets.filter((st) => st.setType !== 'warmup');
    const metricSets = isCondEntry
      ? allSets
      : nonWarmupSets.length > 0
      ? nonWarmupSets
      : allSets;

    let topWeight = 0;
    let topReps = 0;
    let best1RM = 0;
    let volumeLoadKg = 0;

    for (const st of metricSets) {
      const w = Number(st.weight) || 0;
      const r = Number(st.reps) || 0;
      if (!isCondEntry) {
        volumeLoadKg += w * r;
        const est1RM = estimate1RM(w, r);
        if (est1RM > best1RM) {
          best1RM = est1RM;
        }
      }
      if (w > topWeight || (w === topWeight && r > topReps)) {
        topWeight = w;
        topReps = r;
      }
    }

    const d = new Date(sess.date);
    const formattedDate = Number.isNaN(d.getTime())
      ? '—'
      : d.toLocaleDateString(dateLocale, {
          day: '2-digit',
          month: 'short',
          year: '2-digit',
        });

    const isBwOnly = !isCondEntry && topWeight <= 0;
    const roundsLabel = tr('rounds', 'rounds', 'rondas');
    const repsLabel = tr('reps', 'reps', 'reps');
    const firstCondId = matchedExercises[0]?.exerciseId || '';
    const condRoundsCount = isCondEntry
      ? matchedExercises.length === 1 &&
        (sess.completedExercises?.length || 0) === 1 &&
        typeof sess.totalSets === 'number'
        ? sess.totalSets
        : allSets.length
      : undefined;

    const setsDetail = isCondEntry
      ? (() => {
          const roundsCount = condRoundsCount ?? allSets.length;
          const intervalVal = Number(allSets[0]?.reps) || 0;
          if (firstCondId === 'conditioning_cardio') {
            return `${intervalVal || sess.durationMinutes || 0} min`;
          }
          if (firstCondId === 'conditioning_tabata' || firstCondId === 'conditioning_emom') {
            return intervalVal > 0
              ? `${roundsCount} ${roundsLabel} · ${intervalVal}s`
              : `${roundsCount} ${roundsLabel}`;
          }
          return `${roundsCount} ${roundsLabel}`;
        })()
      : allSets
          .map((st) => {
            const w = Number(st.weight) || 0;
            const prefix = st.setType === 'warmup' ? '[W] ' : '';
            return w > 0
              ? `${prefix}${formatWeight(w, weightUnit)}×${st.reps || 0}`
              : `${prefix}${st.reps || 0} ${repsLabel}`;
          })
          .join(' · ');

    entries.push({
      sessionId: sess.id,
      dateIso: sess.date,
      formattedDate,
      splitName: sess.splitName,
      isCurrentSession: sess.id === session.id,
      setsCount: isCondEntry ? condRoundsCount ?? allSets.length : nonWarmupSets.length || allSets.length,
      topWeight,
      topReps,
      estimated1RM: best1RM,
      volumeLoadKg: Math.round(volumeLoadKg),
      setsDetail,
      dateLocale,
      currentSessionLabel: tr('Sessão Atual', 'Current Session', 'Sesión Actual'),
      setSingularLabel: isCondEntry ? tr('bloco', 'round', 'ronda') : tr('série', 'set', 'serie'),
      setPluralLabel: isCondEntry ? roundsLabel : tr('séries', 'sets', 'series'),
      isConditioning: isCondEntry,
      isBodyweightOnly: isBwOnly,
      durationMinutes: sess.durationMinutes,
      condRoundsCount,
      bodyweightLabel: tr('Peso corporal', 'Bodyweight', 'Peso corporal'),
      roundsLabel,
      repsLabel,
    });
  }

  return entries;
}

export function buildSessionShareText({
  session,
  athleteName,
  sessionDate,
  sessionPRs,
  maxLift,
  conditioningTotalRounds,
  dateLocale,
  tr,
  weightUnit = getWeightUnit(),
}: {
  session: WorkoutSessionSummary;
  athleteName: string;
  sessionDate: string;
  sessionPRs: SessionPR[];
  maxLift: number;
  conditioningTotalRounds: number;
  dateLocale: string;
  tr: TrFn;
  weightUnit?: WeightUnit;
}): string {
  const safeCompletedExercises = session.completedExercises || [];
  const isCardioHiitSession = isConditioningSession(session);

  const lines = [
    `🏆 *${tr('TREINO CONCLUÍDO COM SUCESSO!', 'WORKOUT COMPLETED!', '¡ENTRENO COMPLETADO!')}*`,
    `⚡ *${tr('MeuTreino Pro — Hipertrofia Individualizada', 'MeuTreino Pro — Individualized Hypertrophy', 'MeuTreino Pro — Hipertrofia Individualizada')}*`,
    `👤 ${tr('Atleta', 'Athlete', 'Atleta')}: *${athleteName}*`,
    `📅 ${sessionDate}`,
    `💪 ${tr('Divisão', 'Split', 'División')}: *${session.splitName}*`,
  ];

  if (isCardioHiitSession) {
    if (session.durationMinutes) {
      lines.push(`⏱️ ${tr('Duração Total', 'Total Duration', 'Duración Total')}: *${session.durationMinutes} min*`);
    }
    if (conditioningTotalRounds > 0) {
      lines.push(`🔥 ${tr('Rounds / Blocos Concluídos', 'Completed Rounds', 'Rondas Completadas')}: *${conditioningTotalRounds}*`);
    }
  } else {
    const tonnageDisplay = Math.round(kgToDisplay(session.totalVolumeLoadKg || 0, weightUnit)).toLocaleString(
      dateLocale
    );
    lines.push(
      `🏋️‍♂️ ${tr('Tonelagem Total', 'Total Tonnage', 'Tonelaje Total')}: *${tonnageDisplay} ${weightUnit}*`,
      `🔥 ${tr('Séries Efetivas Concluídas', 'Completed Working Sets', 'Series Efectivas Completadas')}: *${session.totalSets || 0}*`
    );
    if (maxLift > 0) {
      lines.push(
        `⚡ ${tr('Carga Máxima da Sessão', 'Session Max Load', 'Carga Máxima de la Sesión')}: *${formatWeight(maxLift, weightUnit, { space: true })}*`
      );
    }
  }

  if (sessionPRs.length > 0) {
    lines.push('');
    lines.push(`🔥 *${tr('NOVOS RECORDES PESSOAIS (PRs):', 'NEW PERSONAL RECORDS (PRs):', 'NUEVOS RÉCORDS PERSONALES (PRs):')}*`);
    sessionPRs.forEach((pr) => {
      lines.push(
        `• *${pr.exerciseName}*: ${formatWeight(pr.weight, weightUnit)} × ${pr.reps} reps (+${
          pr.isWeightPR
            ? `${formatWeight(pr.diffWeight, weightUnit)} ${tr('na carga', 'load', 'en carga')}`
            : `${formatWeight(pr.diff1RM, weightUnit)} ${tr('no 1RM', 'est. 1RM', 'en 1RM')}`
        })`
      );
    });
  }

  if (session.notes) {
    lines.push(`📝 ${tr('Observações', 'Notes', 'Notas')}: _"${session.notes}"_`);
  }

  lines.push('');
  lines.push(`📋 *${tr('Destaques dos Exercícios:', 'Exercise Highlights:', 'Destacados de los Ejercicios:')}*`);
  safeCompletedExercises.forEach((ex, idx) => {
    const sets = ex.sets || [];
    const exIsCond = isConditioningExercise(ex);
    const nonWarmupSets = sets.filter((s) => s.setType !== 'warmup');
    const workingSets = exIsCond ? sets : nonWarmupSets.length > 0 ? nonWarmupSets : sets;
    let maxSet = workingSets[0];
    workingSets.forEach((s) => {
      if (!maxSet || s.weight > maxSet.weight || (s.weight === maxSet.weight && s.reps > maxSet.reps)) {
        maxSet = s;
      }
    });

    if (exIsCond) {
      const rounds =
        safeCompletedExercises.length === 1 && typeof session.totalSets === 'number'
          ? session.totalSets
          : sets.length;
      lines.push(
        `${idx + 1}. *${ex.name}* · ${session.durationMinutes ? `${session.durationMinutes} min` : `${rounds} ${tr('rounds', 'rounds', 'rondas')}`}`
      );
    } else if ((maxSet?.weight || 0) <= 0) {
      lines.push(
        `${idx + 1}. *${ex.name}* (${workingSets.length} ${tr('séries', 'sets', 'series')}) · Top: *${maxSet?.reps || 0} reps (${tr('Peso corporal', 'Bodyweight', 'Peso corporal')})*`
      );
    } else {
      lines.push(
        `${idx + 1}. *${ex.name}* (${workingSets.length} ${tr('séries', 'sets', 'series')}) · Top: *${formatWeight(maxSet?.weight || 0, weightUnit)} x ${maxSet?.reps || 0}*`
      );
    }
  });

  lines.push('');
  lines.push(
    `⚡ _${tr(
      'Hipertrofia individualizada e periodização com MeuTreino Pro.',
      'Individualized hypertrophy & periodization with MeuTreino Pro.',
      'Hipertrofia individualizada y periodización con MeuTreino Pro.'
    )}_`
  );
  return lines.join('\n');
}

export function exportSessionToCsv(
  session: WorkoutSessionSummary,
  dateLocale: string,
  tr: TrFn,
  weightUnit: WeightUnit = getWeightUnit()
): void {
  const escapeCsvCell = (raw: unknown): string => {
    let str = String(raw ?? '').replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  };

  const parsedDate = new Date(session.date);
  const validDate = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const localDateKey = `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(2, '0')}-${String(
    validDate.getDate()
  ).padStart(2, '0')}`;
  const dStr = validDate.toLocaleDateString(dateLocale);

  const headers = [
    tr('Data', 'Date', 'Fecha'),
    tr('Divisao', 'Split', 'Division'),
    tr('Exercicio', 'Exercise', 'Ejercicio'),
    tr('Serie', 'Set', 'Serie'),
    tr(`Carga (${weightUnit})`, `Load (${weightUnit})`, `Carga (${weightUnit})`),
    'Reps',
  ];
  const rows: string[][] = [];
  (session.completedExercises || []).forEach((ex) => {
    (ex.sets || []).forEach((s, sIdx) => {
      rows.push([
        escapeCsvCell(dStr),
        escapeCsvCell(session.splitName),
        escapeCsvCell(ex.name),
        escapeCsvCell(sIdx + 1),
        escapeCsvCell(kgToDisplay(s.weight, weightUnit)),
        escapeCsvCell(s.reps),
      ]);
    });
  });
  const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(';'), ...rows.map((r) => r.join(';'))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeSlug = session.splitName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'sessao';
  a.download = `treino_${safeSlug}_${localDateKey}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
