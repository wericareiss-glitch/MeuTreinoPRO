/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WeightUnit, WorkoutSessionSummary } from '../../types/workout';
import { calculate1RM } from '../../utils/storage';
import { isConditioningExercise } from '../../utils/conditioningFilter';
import { formatWeight, formatWeightDelta } from '../../utils/weightUnit';

export interface ProgressionPoint {
  sessionDate: string;
  displayDate: string;
  sessionIndex: number;
  maxWeight: number;
  avgWeight: number;
  bestSetWeight: number;
  bestSetReps: number;
  estimated1RM: number;
  avgReps: number;
  totalReps: number;
  totalVolume: number;
  setsCount: number;
  isSimulated?: boolean;
}

export interface ExerciseAnalyticsKpis {
  prWeight: number;
  pr1RM: number;
  prReps: number;
  isBodyweightOnly: boolean;
  latestAvgReps: number;
  repsDelta: number;
  repsGrowthPercent: number;
  totalSessionsCount: number;
  growthPercent: number;
  weightDelta: number;
  isPlateaued: boolean;
  recent1RM: number;
  totalVolumeAccumulated: number;
  totalRepsAccumulated: number;
  maxSessionVolume: number;
  avgVolumePerSession: number;
  diagnosticType: 'effective' | 'pushing' | 'efficiency' | 'plateau' | 'neutral';
  diagnosticMessage: string;
  nextSessionSuggestion: string | null;
}

type TranslateFn = (pt: string, en: string, es: string) => string;

export function computeFormula1RM(weight: number, reps: number, formula: 'epley' | 'brzycki'): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weight * 10) / 10;
  if (formula === 'brzycki') {
    const denom = 1.0278 - 0.0278 * Math.min(29, reps);
    if (denom <= 0) return Math.round(weight * 10) / 10;
    return Math.round((weight / denom) * 10) / 10;
  }
  const epley = calculate1RM(weight.toString(), reps.toString());
  return epley ?? Math.round(weight * (1 + reps / 30) * 10) / 10;
}

export function extractExerciseProgression(
  sessions: WorkoutSessionSummary[],
  selectedExerciseName: string,
  formula1RM: 'epley' | 'brzycki'
): ProgressionPoint[] {
  const chronological = [...sessions].sort((a, b) => {
    const ta = new Date(a.date).getTime();
    const tb = new Date(b.date).getTime();
    return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
  });
  const dataPoints: ProgressionPoint[] = [];

  const targetKey = selectedExerciseName.trim().toLowerCase();
  chronological.forEach((session) => {
    const matchedExercises = (session.completedExercises || []).filter(
      (e) =>
        !isConditioningExercise(e) &&
        (e.name || '').trim().toLowerCase() === targetKey &&
        Array.isArray(e.sets) &&
        e.sets.length > 0
    );
    if (matchedExercises.length > 0) {
      const rawSets = matchedExercises.flatMap((m) => m.sets);
      const allSets = rawSets.filter((s) => s.setType !== 'warmup');
      if (allSets.length === 0) return;
      let maxWeight = 0;
      let sumWeight = 0;
      let max1RM = 0;
      let bestSetWeight = 0;
      let bestSetReps = 0;
      let totalReps = 0;
      let totalVol = 0;

      allSets.forEach((set) => {
        const w = Number(set.weight) || 0;
        const r = Number(set.reps) || 0;
        if (w > maxWeight) maxWeight = w;
        sumWeight += w;

        const e1rm = computeFormula1RM(w, r, formula1RM);
        if (e1rm > max1RM || (e1rm === max1RM && (w > bestSetWeight || (w === bestSetWeight && r > bestSetReps)))) {
          max1RM = e1rm;
          bestSetWeight = w;
          bestSetReps = r;
        }
        totalReps += r;
        totalVol += w * r;
      });

      const d = new Date(session.date);
      const displayDate = !isNaN(d.getTime())
        ? `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}`
        : `Sessão ${dataPoints.length + 1}`;

      const avgWeight = allSets.length > 0 ? Math.round((sumWeight / allSets.length) * 10) / 10 : maxWeight;

      dataPoints.push({
        sessionDate: session.date,
        displayDate,
        sessionIndex: dataPoints.length + 1,
        maxWeight,
        avgWeight,
        bestSetWeight: bestSetWeight || maxWeight,
        bestSetReps: bestSetReps || Math.round(totalReps / allSets.length),
        estimated1RM: max1RM > 0 ? max1RM : maxWeight,
        avgReps: Math.round(totalReps / allSets.length),
        totalReps,
        totalVolume: Math.round(totalVol),
        setsCount: allSets.length,
        isSimulated: false,
      });
    }
  });

  return dataPoints;
}

export function buildSimulatedProgression(formula1RM: 'epley' | 'brzycki'): ProgressionPoint[] {
  const baseWeight = 60;
  const progressionSteps = [
    { deltaW: 0, reps: 10, date: '10/10', iso: '2026-10-10' },
    { deltaW: 2.5, reps: 10, date: '17/10', iso: '2026-10-17' },
    { deltaW: 2.5, reps: 11, date: '24/10', iso: '2026-10-24' },
    { deltaW: 5.0, reps: 9, date: '31/10', iso: '2026-10-31' },
    { deltaW: 5.0, reps: 10, date: '07/11', iso: '2026-11-07' },
    { deltaW: 7.5, reps: 10, date: '14/11', iso: '2026-11-14' },
  ];

  return progressionSteps.map((step, idx) => {
    const maxWeight = baseWeight + step.deltaW;
    const avgWeight = maxWeight - 2.5;
    const totalReps = step.reps * 3;
    const totalVol = Math.round(maxWeight * totalReps);
    const e1rm = computeFormula1RM(maxWeight, step.reps, formula1RM);

    return {
      sessionDate: step.iso,
      displayDate: step.date,
      sessionIndex: idx + 1,
      maxWeight,
      avgWeight,
      bestSetWeight: maxWeight,
      bestSetReps: step.reps,
      estimated1RM: e1rm,
      avgReps: step.reps,
      totalReps,
      totalVolume: totalVol,
      setsCount: 3,
      isSimulated: true,
    };
  });
}

export function computeExerciseKpis(
  chartData: ProgressionPoint[],
  tr: TranslateFn,
  weightUnit: WeightUnit = 'kg'
): ExerciseAnalyticsKpis {
  if (chartData.length === 0) {
    return {
      prWeight: 0,
      pr1RM: 0,
      prReps: 0,
      isBodyweightOnly: false,
      latestAvgReps: 0,
      repsDelta: 0,
      repsGrowthPercent: 0,
      totalSessionsCount: 0,
      growthPercent: 0,
      weightDelta: 0,
      isPlateaued: false,
      recent1RM: 0,
      totalVolumeAccumulated: 0,
      totalRepsAccumulated: 0,
      maxSessionVolume: 0,
      avgVolumePerSession: 0,
      diagnosticType: 'neutral',
      diagnosticMessage: tr(
        'Registre mais sessões para gerar diagnósticos biomecânicos automáticos de sobrecarga.',
        'Log more sessions to generate automatic progressive overload diagnostics.',
        'Registra más sesiones para generar diagnósticos automáticos de sobrecarga progresiva.'
      ),
      nextSessionSuggestion: null,
    };
  }

  let prWeight = 0;
  let pr1RM = 0;
  let prReps = 0;
  let totalVolAcc = 0;
  let totalRepsAcc = 0;
  let maxVol = 0;

  chartData.forEach((d) => {
    if (d.maxWeight > prWeight) prWeight = d.maxWeight;
    if (d.estimated1RM > pr1RM) pr1RM = d.estimated1RM;
    if (d.bestSetReps > prReps) prReps = d.bestSetReps;
    totalVolAcc += d.totalVolume;
    totalRepsAcc += d.totalReps;
    if (d.totalVolume > maxVol) maxVol = d.totalVolume;
  });

  const isBodyweightOnly = prWeight === 0 && (prReps > 0 || totalRepsAcc > 0);
  const firstPoint = chartData[0];
  const lastPoint = chartData[chartData.length - 1];
  const weightDelta = Math.round((lastPoint.maxWeight - firstPoint.maxWeight) * 10) / 10;
  const growthPercent = firstPoint.maxWeight > 0
    ? Math.round((weightDelta / firstPoint.maxWeight) * 100)
    : 0;
  const repsDelta = lastPoint.bestSetReps - firstPoint.bestSetReps;
  const repsGrowthPercent = firstPoint.bestSetReps > 0
    ? Math.round((repsDelta / firstPoint.bestSetReps) * 100)
    : 0;

  const recent1RM = lastPoint.estimated1RM || pr1RM;

  let isPlateaued = false;
  if (chartData.length >= 3) {
    const last3 = chartData.slice(-3);
    if (isBodyweightOnly) {
      if (
        last3[2].bestSetReps <= last3[1].bestSetReps &&
        last3[1].bestSetReps <= last3[0].bestSetReps &&
        last3[2].avgReps <= last3[0].avgReps
      ) {
        isPlateaued = true;
      }
    } else if (lastPoint.maxWeight > 0) {
      if (
        last3[2].maxWeight <= last3[1].maxWeight &&
        last3[1].maxWeight <= last3[0].maxWeight &&
        last3[2].estimated1RM <= last3[0].estimated1RM &&
        last3[2].avgReps <= last3[0].avgReps
      ) {
        isPlateaued = true;
      }
    }
  }

  let diagnosticType: ExerciseAnalyticsKpis['diagnosticType'] = 'neutral';
  let diagnosticMessage = tr(
    'Registre sessões subsequentes para comparar a taxa de evolução.',
    'Log subsequent sessions to compare your progression rate.',
    'Registra sesiones posteriores para comparar tu tasa de progreso.'
  );

  if (chartData.length >= 2) {
    if (isBodyweightOnly) {
      if (isPlateaued) {
        diagnosticType = 'plateau';
        diagnosticMessage = tr(
          'Repetições estáveis nas últimas 3 sessões de peso corporal. Experimente cadência mais lenta, pausa isométrica ou sobrecarga externa leve.',
          'Bodyweight reps have stayed flat for the last 3 sessions. Try slower tempo, isometric pauses, or light added load.',
          'Las repeticiones de peso corporal se mantuvieron estables en las últimas 3 sesiones. Prueba un tempo más lento o una carga ligera.'
        );
      } else if (repsDelta > 0) {
        diagnosticType = 'effective';
        diagnosticMessage = tr(
          `Sobrecarga Progressiva em Peso Corporal: +${repsDelta} reps na melhor série em relação à primeira sessão. Ótima evolução de resistência e força relativa!`,
          `Bodyweight Progressive Overload: +${repsDelta} reps on your best set compared to the first session. Great relative strength progression!`,
          `Sobrecarga Progresiva en Peso Corporal: +${repsDelta} reps en tu mejor serie respecto a la primera sesión. ¡Excelente progreso!`
        );
      } else if (repsDelta === 0) {
        diagnosticType = 'efficiency';
        diagnosticMessage = tr(
          'Repetições mantidas com controle técnico. Busque adicionar +1 ou 2 repetições limpas na próxima sessão.',
          'Reps maintained with solid form. Aim to add +1 or 2 clean reps in your next session.',
          'Repeticiones mantenidas con buen control. Busca sumar +1 o 2 repeticiones limpias en la próxima sesión.'
        );
      } else {
        diagnosticType = 'neutral';
        diagnosticMessage = tr(
          'Variação normal de repetições entre sessões.',
          'Normal rep fluctuation between sessions.',
          'Variación normal de repeticiones entre sesiones.'
        );
      }
    } else if (isPlateaued) {
      diagnosticType = 'plateau';
      diagnosticMessage = tr(
        'Carga estável nas últimas 3 sessões sem ganho de repetições. Considere deload, variação de cadência ou aumento sutil de repetições.',
        'Load has stayed flat for the last 3 sessions without rep gains. Consider a deload, tempo variation, or adding reps.',
        'La carga se ha mantenido estable en las últimas 3 sesiones sin ganar repeticiones. Considera una descarga, variar el tempo o sumar reps.'
      );
    } else if (weightDelta > 0) {
      const deltaStr = formatWeightDelta(weightDelta, weightUnit);
      diagnosticType = 'effective';
      diagnosticMessage = tr(
        `Sobrecarga Progressiva Efetiva: Ganho de ${deltaStr} em relação à primeira sessão. Excelente ganho de força e adaptação muscular!`,
        `Effective Progressive Overload: ${deltaStr} gain compared to the first session. Great strength and hypertrophy adaptation!`,
        `Sobrecarga Progresiva Efectiva: Ganancia de ${deltaStr} respecto a la primera sesión. ¡Excelente ganancia de fuerza y adaptación!`
      );
    } else if (weightDelta === 0) {
      diagnosticType = 'efficiency';
      diagnosticMessage = tr(
        'Carga mantida com consolidação técnica. Busque adicionar repetições extras antes de aumentar o peso.',
        'Load maintained with solid technique consolidation. Aim to add extra reps before increasing weight.',
        'Carga mantenida con consolidación técnica. Busca añadir repeticiones extra antes de subir el peso.'
      );
    } else {
      diagnosticType = 'neutral';
      diagnosticMessage = tr(
        'Variação normal de intensidade de treino.',
        'Normal training intensity fluctuation.',
        'Variación normal de la intensidad de entrenamiento.'
      );
    }
  }

  let nextSessionSuggestion: string | null = null;
  if (lastPoint) {
    const curW = lastPoint.maxWeight;
    if (curW <= 0) {
      nextSessionSuggestion = tr(
        `Peso corporal: buscar ${Math.max(1, lastPoint.bestSetReps + 1)}–${lastPoint.bestSetReps + 2} repetições com técnica controlada`,
        `Bodyweight: aim for ${Math.max(1, lastPoint.bestSetReps + 1)}–${lastPoint.bestSetReps + 2} reps with controlled form`,
        `Peso corporal: buscar ${Math.max(1, lastPoint.bestSetReps + 1)}–${lastPoint.bestSetReps + 2} repeticiones con técnica controlada`
      );
    } else if (isPlateaued) {
      const curWText = formatWeight(curW, weightUnit);
      nextSessionSuggestion = tr(
        `Manter ${curWText} e buscar +1 repetição com técnica estrita antes de elevar a carga`,
        `Hold ${curWText} and aim for +1 strict rep before increasing load`,
        `Mantener ${curWText} y buscar +1 repetición estricta antes de subir la carga`
      );
    } else {
      const nextW = Math.max(curW + 0.5, Math.round(curW * 1.025 * 2) / 2);
      const deltaW = Math.round((nextW - curW) * 10) / 10;
      const nextWText = formatWeight(nextW, weightUnit);
      const deltaWText = formatWeightDelta(deltaW, weightUnit);
      nextSessionSuggestion = tr(
        `Carga sugerida: ~${nextWText} (${deltaWText}) mantendo repetições completas`,
        `Suggested load: ~${nextWText} (${deltaWText}) keeping full target reps`,
        `Carga sugerida: ~${nextWText} (${deltaWText}) manteniendo las repeticiones`
      );
    }
  }

  return {
    prWeight,
    pr1RM,
    prReps,
    isBodyweightOnly,
    latestAvgReps: lastPoint.avgReps,
    repsDelta,
    repsGrowthPercent,
    totalSessionsCount: chartData.length,
    growthPercent,
    weightDelta,
    isPlateaued,
    recent1RM,
    totalVolumeAccumulated: totalVolAcc,
    totalRepsAccumulated: totalRepsAcc,
    maxSessionVolume: maxVol,
    avgVolumePerSession: Math.round(totalVolAcc / chartData.length),
    diagnosticType,
    diagnosticMessage,
    nextSessionSuggestion,
  };
}
