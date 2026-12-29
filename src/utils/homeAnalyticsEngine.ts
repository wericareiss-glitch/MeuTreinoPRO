/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutSessionSummary, WeightUnit } from '../types/workout';
import { calculate1RM } from './storage';
import { isConditioningExercise } from './conditioningFilter';
import { formatWeight, formatWeightDelta } from './weightUnit';

export interface ProgressionPoint {
  date: string;
  fullDate: string;
  rawDate?: number;
  maxWeight: number;
  max1RM: number;
  volume: number;
  reps: number;
  totalReps: number;
}

export interface MonthlyExercisePoint {
  month: string;
  volume: number;
  sets: number;
  sessionsCount: number;
  totalReps: number;
}

export interface OverloadDiagnosis {
  status: 'baseline' | 'plateau' | 'progressing' | 'consolidating';
  badgeTitle: string;
  message: string;
  color: 'sky' | 'amber' | 'emerald';
  prWeight: number;
  pr1RM: number;
  prReps: number;
  bestSessionReps: number;
  totalRepsAccumulated: number;
  isBodyweightOnly: boolean;
  totalVolume: number;
  growthPercent: number;
  isPlateau: boolean;
}

type TranslatorFn = (pt: string, en: string, es: string) => string;

/**
 * Extracts unique resistance exercises with at least one working set, sorted by frequency.
 */
export function extractLoggedExercises(sessions: WorkoutSessionSummary[]): string[] {
  const map = new Map<string, { displayName: string; count: number; lastDate: string }>();
  sessions.forEach((s) => {
    (s.completedExercises || []).forEach((ex) => {
      if (isConditioningExercise(ex)) return;
      const cleanName = ex.name?.trim();
      const hasWorkingSets = Array.isArray(ex.sets) && ex.sets.some((set) => set.setType !== 'warmup');
      if (cleanName && hasWorkingSets) {
        const normKey = cleanName.toLowerCase();
        const prev = map.get(normKey);
        if (prev) {
          prev.count += 1;
          prev.lastDate = s.date;
        } else {
          map.set(normKey, { displayName: cleanName, count: 1, lastDate: s.date });
        }
      }
    });
  });

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count)
    .map((entry) => entry.displayName);
}

export function sortValidSessionsChronologically(
  sessions: WorkoutSessionSummary[]
): WorkoutSessionSummary[] {
  return [...sessions]
    .filter((s) => !Number.isNaN(new Date(s.date).getTime()))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

export function buildDemoProgressionData(dateLocale: string): ProgressionPoint[] {
  const raw = [
    { m: 8, d: 1, maxWeight: 70, max1RM: 84, volume: 1680, reps: 8, totalReps: 24 },
    { m: 8, d: 8, maxWeight: 72.5, max1RM: 87, volume: 1740, reps: 8, totalReps: 24 },
    { m: 8, d: 15, maxWeight: 75, max1RM: 90, volume: 1800, reps: 8, totalReps: 24 },
    { m: 8, d: 22, maxWeight: 75, max1RM: 90, volume: 1800, reps: 8, totalReps: 24 },
    { m: 8, d: 29, maxWeight: 75, max1RM: 90, volume: 1800, reps: 8, totalReps: 24 },
    { m: 9, d: 6, maxWeight: 77.5, max1RM: 93, volume: 1860, reps: 8, totalReps: 24 },
    { m: 9, d: 13, maxWeight: 80, max1RM: 96, volume: 1920, reps: 8, totalReps: 24 },
  ];
  return raw.map((item) => {
    const dt = new Date(2026, item.m, item.d);
    return {
      date: dt.toLocaleDateString(dateLocale, { day: '2-digit', month: 'short' }),
      fullDate: dt.toLocaleDateString(dateLocale, { day: '2-digit', month: 'short', year: 'numeric' }),
      maxWeight: item.maxWeight,
      max1RM: item.max1RM,
      volume: item.volume,
      reps: item.reps,
      totalReps: item.totalReps,
    };
  });
}

export function buildDemoMonthlyData(dateLocale: string): MonthlyExercisePoint[] {
  const raw = [
    { m: 6, volume: 5200, sets: 48, sessionsCount: 4, totalReps: 96 },
    { m: 7, volume: 6800, sets: 60, sessionsCount: 5, totalReps: 120 },
    { m: 8, volume: 7220, sets: 64, sessionsCount: 5, totalReps: 128 },
    { m: 9, volume: 8400, sets: 72, sessionsCount: 6, totalReps: 144 },
  ];
  return raw.map((item) => ({
    month: new Date(2026, item.m, 1).toLocaleDateString(dateLocale, { month: 'short', year: '2-digit' }),
    volume: item.volume,
    sets: item.sets,
    sessionsCount: item.sessionsCount,
    totalReps: item.totalReps,
  }));
}

export function buildExerciseProgressionSeries(
  sortedValidSessions: WorkoutSessionSummary[],
  selectedExercise: string,
  dateLocale: string
): ProgressionPoint[] {
  const points: ProgressionPoint[] = [];
  const targetNorm = selectedExercise.trim().toLowerCase();

  sortedValidSessions.forEach((sess) => {
    const matches = (sess.completedExercises || []).filter(
      (ex) =>
        !isConditioningExercise(ex) &&
        (ex.name || '').trim().toLowerCase() === targetNorm &&
        Array.isArray(ex.sets) &&
        ex.sets.length > 0
    );

    if (matches.length === 0) return;

    let maxWeight = 0;
    let max1RM = 0;
    let volume = 0;
    let bestReps = 0;
    let totalReps = 0;

    const rawSets = matches.flatMap((m) => m.sets);
    const setsToAnalyze = rawSets.filter((s) => s.setType !== 'warmup');
    if (setsToAnalyze.length === 0) return;

    setsToAnalyze.forEach((set) => {
      const w = Number(set.weight) || 0;
      const r = Number(set.reps) || 0;
      if (!Number.isFinite(w) || !Number.isFinite(r) || w < 0 || r < 0) return;
      volume += w * r;
      totalReps += r;

      if (w > maxWeight || (w === maxWeight && r > bestReps)) {
        maxWeight = w;
        bestReps = r;
      }

      const calc1RM = calculate1RM(w, r);
      if (calc1RM && calc1RM > max1RM) {
        max1RM = calc1RM;
      }
    });

    const d = new Date(sess.date);
    if (Number.isNaN(d.getTime())) return;
    const day = d.getDate().toString().padStart(2, '0');
    const month = (d.getMonth() + 1).toString().padStart(2, '0');

    points.push({
      date: `${day}/${month}`,
      fullDate: d.toLocaleDateString(dateLocale, { day: '2-digit', month: 'short', year: 'numeric' }),
      rawDate: d.getTime(),
      maxWeight,
      max1RM,
      volume,
      reps: bestReps,
      totalReps,
    });
  });

  return points;
}

export function buildMonthlyExerciseVolume(
  sessions: WorkoutSessionSummary[],
  selectedExercise: string,
  dateLocale: string
): MonthlyExercisePoint[] {
  const monthMap = new Map<
    string,
    { label: string; volume: number; sets: number; sessionsCount: number; totalReps: number; timestamp: number }
  >();
  const targetNorm = selectedExercise.trim().toLowerCase();

  sessions.forEach((sess) => {
    const d = new Date(sess.date);
    if (Number.isNaN(d.getTime())) return;
    const key = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
    const label = d.toLocaleDateString(dateLocale, { month: 'short', year: '2-digit' });

    const matches = (sess.completedExercises || []).filter(
      (ex) =>
        !isConditioningExercise(ex) &&
        (ex.name || '').trim().toLowerCase() === targetNorm &&
        Array.isArray(ex.sets) &&
        ex.sets.length > 0
    );

    if (matches.length === 0) return;

    let exVolume = 0;
    let exSets = 0;
    let exTotalReps = 0;

    const rawSets = matches.flatMap((m) => m.sets);
    const setsToCount = rawSets.filter((s) => s.setType !== 'warmup');
    if (setsToCount.length === 0) return;
    exSets += setsToCount.length;
    setsToCount.forEach((set) => {
      const w = Number(set.weight) || 0;
      const r = Number(set.reps) || 0;
      if (!Number.isFinite(w) || !Number.isFinite(r) || w < 0 || r < 0) return;
      exVolume += w * r;
      exTotalReps += r;
    });

    const current = monthMap.get(key) || {
      label,
      volume: 0,
      sets: 0,
      sessionsCount: 0,
      totalReps: 0,
      timestamp: new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
    };

    current.volume += exVolume;
    current.sets += exSets;
    current.sessionsCount += 1;
    current.totalReps += exTotalReps;
    monthMap.set(key, current);
  });

  return Array.from(monthMap.values())
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((item) => ({
      month: item.label,
      volume: item.volume,
      sets: item.sets,
      sessionsCount: item.sessionsCount,
      totalReps: item.totalReps,
    }));
}

export function computeOverloadDiagnosis(
  progressionData: ProgressionPoint[],
  weightUnit: WeightUnit,
  tr: TranslatorFn
): OverloadDiagnosis {
  if (progressionData.length === 0) {
    return {
      status: 'baseline',
      badgeTitle: tr('Aguardando Primeiro Treino', 'Awaiting First Workout', 'Esperando Primer Entreno'),
      message: tr(
        'Conclua seu primeiro treino para desbloquear recordes pessoais, 1RM estimado e diagnóstico automático de sobrecarga.',
        'Complete your first workout to unlock personal records, estimated 1RM, and automatic overload diagnostics.',
        'Completa tu primer entreno para desbloquear récords personales, 1RM estimado y diagnóstico automático de sobrecarga.'
      ),
      color: 'sky',
      prWeight: 0,
      pr1RM: 0,
      prReps: 0,
      bestSessionReps: 0,
      totalRepsAccumulated: 0,
      isBodyweightOnly: false,
      totalVolume: 0,
      growthPercent: 0,
      isPlateau: false,
    };
  }

  const prWeight = Math.max(...progressionData.map((p) => p.maxWeight));
  const pr1RM = Math.max(...progressionData.map((p) => p.max1RM));
  const prReps = Math.max(...progressionData.map((p) => p.reps));
  const bestSessionReps = Math.max(...progressionData.map((p) => p.totalReps));
  const totalRepsAccumulated = progressionData.reduce((acc, p) => acc + p.totalReps, 0);
  const totalVolume = progressionData.reduce((acc, p) => acc + p.volume, 0);
  const isBodyweightOnly = prWeight === 0 && (prReps > 0 || totalRepsAccumulated > 0);

  if (progressionData.length < 2) {
    return {
      status: 'baseline',
      badgeTitle: tr('Fase de Linha de Base', 'Baseline Phase', 'Fase de Línea Base'),
      message: tr(
        'Poucos dados históricos para determinar platô. Registre ao menos 2 a 3 sessões para ativar o diagnóstico de sobrecarga.',
        'Not enough history yet to detect a plateau. Log at least 2 to 3 sessions to enable overload diagnostics.',
        'Pocos datos históricos para determinar un estancamiento. Registra al menos 2 o 3 sesiones para activar el diagnóstico.'
      ),
      color: 'sky',
      prWeight,
      pr1RM,
      prReps,
      bestSessionReps,
      totalRepsAccumulated,
      isBodyweightOnly,
      totalVolume,
      growthPercent: 0,
      isPlateau: false,
    };
  }

  const first = progressionData[0];
  const last = progressionData[progressionData.length - 1];

  const growthPercent = isBodyweightOnly
    ? first.reps > 0
      ? Math.round(((last.reps - first.reps) / first.reps) * 100)
      : 0
    : first.maxWeight > 0
    ? Math.round(((last.maxWeight - first.maxWeight) / first.maxWeight) * 100)
    : 0;

  const recent = progressionData.slice(-3);
  const isPlateau = isBodyweightOnly
    ? recent.length >= 3 &&
      recent[2].reps <= recent[1].reps &&
      recent[1].reps <= recent[0].reps &&
      recent[2].totalReps <= recent[0].totalReps
    : recent.length >= 3 &&
      last.maxWeight > 0 &&
      recent.every((p) => p.maxWeight === recent[0].maxWeight) &&
      recent[2].max1RM <= recent[0].max1RM &&
      recent[2].reps <= recent[0].reps;

  if (isPlateau) {
    return {
      status: 'plateau',
      badgeTitle: tr('Estagnação de Força Detectada', 'Strength Plateau Detected', 'Estancamiento de Fuerza Detectado'),
      message: isBodyweightOnly
        ? tr(
            `Repetições estabilizadas em ${last.reps} reps nas últimas ${recent.length} sessões de peso corporal. Sugestão: reduza a cadência, adicione pausa isométrica ou introduza sobrecarga externa leve.`,
            `Reps have stayed flat at ${last.reps} reps for the last ${recent.length} bodyweight sessions. Suggestion: slow your tempo, add isometric pauses, or introduce light external load.`,
            `Repeticiones estancadas en ${last.reps} reps en las últimas ${recent.length} sesiones de peso corporal. Sugerencia: frena el tempo, añade pausas isométricas o una carga ligera.`
          )
        : tr(
            `Carga travada em ${formatWeight(last.maxWeight, weightUnit)} nas últimas ${recent.length} sessões sem aumento de repetições. Intervenção sugerida: realize um microciclo de deload (-10% a -15% volume), alterne para uma faixa de repetições mais baixa ou varie o ângulo de pegada.`,
            `Load stalled at ${formatWeight(last.maxWeight, weightUnit)} for the last ${recent.length} sessions with no rep increase. Suggested action: run a deload week (-10% to -15% volume), switch to a lower rep range, or vary grip/angle.`,
            `Carga estancada en ${formatWeight(last.maxWeight, weightUnit)} en las últimas ${recent.length} sesiones sin aumento de repeticiones. Sugerencia: realiza un microciclo de descarga (-10% a -15% volumen) o cambia el rango de repeticiones.`
          ),
      color: 'amber',
      prWeight,
      pr1RM,
      prReps,
      bestSessionReps,
      totalRepsAccumulated,
      isBodyweightOnly,
      totalVolume,
      growthPercent,
      isPlateau: true,
    };
  }

  if (isBodyweightOnly) {
    const repsGain = last.reps - first.reps;
    if (repsGain > 0) {
      return {
        status: 'progressing',
        badgeTitle: tr('Sobrecarga Progressiva Ativa', 'Active Progressive Overload', 'Sobrecarga Progresiva Activa'),
        message: tr(
          `Evolução de +${repsGain} reps (+${growthPercent}%) na melhor série de peso corporal desde o início. Continue buscando +1 repetição limpa por sessão.`,
          `Gain of +${repsGain} reps (+${growthPercent}%) on your best bodyweight set since start. Keep aiming for +1 clean rep per session.`,
          `Progreso de +${repsGain} reps (+${growthPercent}%) en tu mejor serie de peso corporal desde el inicio. Sigue sumando +1 repetición limpia por sesión.`
        ),
        color: 'emerald',
        prWeight,
        pr1RM,
        prReps,
        bestSessionReps,
        totalRepsAccumulated,
        isBodyweightOnly,
        totalVolume,
        growthPercent,
        isPlateau: false,
      };
    }
    return {
      status: 'consolidating',
      badgeTitle: tr('Adaptação Neural & Consolidação', 'Neural Adaptation & Consolidation', 'Adaptación Neural y Consolidación'),
      message: tr(
        'Volume de repetições estável em peso corporal. Busque adicionar +1 repetição limpa na primeira série para engatilhar a próxima sobrecarga.',
        'Steady bodyweight rep volume. Aim to add +1 clean rep on your first set to trigger your next progression.',
        'Volumen de repeticiones estable en peso corporal. Busca añadir +1 repetición limpia en la primera serie para activar la próxima sobrecarga.'
      ),
      color: 'emerald',
      prWeight,
      pr1RM,
      prReps,
      bestSessionReps,
      totalRepsAccumulated,
      isBodyweightOnly,
      totalVolume,
      growthPercent,
      isPlateau: false,
    };
  }

  const weightGain = Math.round((last.maxWeight - first.maxWeight) * 10) / 10;
  if (weightGain > 0) {
    const gainStr = formatWeightDelta(weightGain, weightUnit);
    return {
      status: 'progressing',
      badgeTitle: tr('Sobrecarga Progressiva Ativa', 'Active Progressive Overload', 'Sobrecarga Progresiva Activa'),
      message: tr(
        `Evolução sólida de ${gainStr} (+${growthPercent}%) desde o início. O estímulo adaptativo está ocorrendo conforme o planejado. Continue incrementando 2.5% a 5% ao atingir o teto de repetições.`,
        `Solid gain of ${gainStr} (+${growthPercent}%) since start. Adaptation is on track. Keep adding 2.5%–5% when you hit the top of your rep range.`,
        `Evolución sólida de ${gainStr} (+${growthPercent}%) desde el inicio. El estímulo progresa según lo planeado. Sigue aumentando 2.5% a 5% al alcanzar el tope de repeticiones.`
      ),
      color: 'emerald',
      prWeight,
      pr1RM,
      prReps,
      bestSessionReps,
      totalRepsAccumulated,
      isBodyweightOnly,
      totalVolume,
      growthPercent,
      isPlateau: false,
    };
  }

  return {
    status: 'consolidating',
    badgeTitle: tr('Adaptação Neural & Consolidação', 'Neural Adaptation & Consolidation', 'Adaptación Neural y Consolidación'),
    message: tr(
      'Carga estável com acúmulo de repetições e volume. Busque adicionar +1 repetição na primeira série para engatilhar a próxima sobrecarga.',
      'Stable load while building reps and volume. Aim to add +1 rep on the first set to trigger your next progression.',
      'Carga estable acumulando repeticiones y volumen. Busca añadir +1 repetición en la primera serie para activar la próxima sobrecarga.'
    ),
    color: 'emerald',
    prWeight,
    pr1RM,
    prReps,
    bestSessionReps,
    totalRepsAccumulated,
    isBodyweightOnly,
    totalVolume,
    growthPercent,
    isPlateau: false,
  };
}
