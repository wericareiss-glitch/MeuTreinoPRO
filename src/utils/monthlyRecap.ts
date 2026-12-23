/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MuscleGroup, WorkoutSessionSummary } from '../types/workout';
import { Language, pickLang } from './i18n';
import { isConditioningExercise, isConditioningSession } from './conditioningFilter';
import { resolveExerciseMuscleKey } from './sessionEditor';

export interface RecapMonthOption {
  year: number;
  month: number; // 0-11
  key: string; // YYYY-MM
}

export interface TonnageComparison {
  objectLabel: string;
  countText: string;
  headline: string;
}

export interface TopEvolvingExercise {
  name: string;
  startKg: number;
  endKg: number;
  deltaKg: number;
  deltaPct: number;
}

export interface MonthlyPRHighlight {
  exerciseName: string;
  weightKg: number;
  reps: number;
  date: string;
}

export interface MonthlyRecapData {
  year: number;
  month: number;
  monthKey: string;
  workoutsCount: number;
  activeDaysCount: number;
  totalSets: number;
  totalTonnageKg: number;
  previousMonthTonnageKg: number;
  tonnageDeltaPct: number | null;
  totalMinutes: number;
  avgDurationMinutes: number;
  consistencyPct: number;
  targetWorkoutsInMonth: number;
  tonnageComparison: TonnageComparison;
  topEvolvingExercise: TopEvolvingExercise | null;
  prsCount: number;
  prHighlights: MonthlyPRHighlight[];
  topMuscle: { muscleKey: MuscleGroup; sets: number } | null;
}

function toMonthKey(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

export function getAvailableRecapMonths(
  sessions: WorkoutSessionSummary[],
  now: Date = new Date()
): RecapMonthOption[] {
  const map = new Map<string, RecapMonthOption>();
  const currYear = now.getFullYear();
  const currMonth = now.getMonth();
  map.set(toMonthKey(currYear, currMonth), {
    year: currYear,
    month: currMonth,
    key: toMonthKey(currYear, currMonth),
  });

  for (const s of sessions) {
    if (!s?.date || isConditioningSession(s)) continue;
    const dt = new Date(s.date);
    if (isNaN(dt.getTime())) continue;
    const y = dt.getFullYear();
    const m = dt.getMonth();
    const key = toMonthKey(y, m);
    if (!map.has(key)) {
      map.set(key, { year: y, month: m, key });
    }
  }

  return Array.from(map.values()).sort((a, b) => (a.year !== b.year ? b.year - a.year : b.month - a.month));
}

export function getDefaultRecapMonth(
  sessions: WorkoutSessionSummary[],
  now: Date = new Date()
): RecapMonthOption {
  const currYear = now.getFullYear();
  const currMonth = now.getMonth();
  const available = getAvailableRecapMonths(sessions, now);

  // Nos primeiros 5 dias do mês, prioriza o mês recém-encerrado se houver treinos nele
  if (now.getDate() <= 5) {
    const prevDate = new Date(currYear, currMonth - 1, 1);
    const prevKey = toMonthKey(prevDate.getFullYear(), prevDate.getMonth());
    const foundPrev = available.find((m) => m.key === prevKey);
    if (foundPrev) return foundPrev;
  }

  // Se o mês atual ainda não tem treinos, abre no mês mais recente com dados
  const hasCurrentMonthData = sessions.some((s) => {
    if (!s?.date || isConditioningSession(s)) return false;
    const dt = new Date(s.date);
    return !isNaN(dt.getTime()) && dt.getFullYear() === currYear && dt.getMonth() === currMonth;
  });

  if (!hasCurrentMonthData && available.length > 1) {
    return available[1];
  }

  return available[0];
}

interface ComparisonTier {
  maxKg: number;
  unitKg: number;
  singular: { pt: string; en: string; es: string };
  plural: { pt: string; en: string; es: string };
}

const COMPARISON_TIERS: ComparisonTier[] = [
  {
    maxKg: 900,
    unitKg: 180,
    singular: { pt: 'moto esportiva', en: 'sport motorcycle', es: 'moto deportiva' },
    plural: { pt: 'motos esportivas', en: 'sport motorcycles', es: 'motos deportivas' },
  },
  {
    maxKg: 4200,
    unitKg: 450,
    singular: { pt: 'urso polar', en: 'polar bear', es: 'oso polar' },
    plural: { pt: 'ursos polares', en: 'polar bears', es: 'osos polares' },
  },
  {
    maxKg: 14000,
    unitKg: 1200,
    singular: { pt: 'carro popular', en: 'compact car', es: 'auto compacto' },
    plural: { pt: 'carros populares', en: 'compact cars', es: 'autos compactos' },
  },
  {
    maxKg: 42000,
    unitKg: 5500,
    singular: { pt: 'elefante africano', en: 'African elephant', es: 'elefante africano' },
    plural: { pt: 'elefantes africanos', en: 'African elephants', es: 'elefantes africanos' },
  },
  {
    maxKg: 120000,
    unitKg: 12000,
    singular: { pt: 'ônibus urbano', en: 'city bus', es: 'autobús urbano' },
    plural: { pt: 'ônibus urbanos', en: 'city buses', es: 'autobuses urbanos' },
  },
  {
    maxKg: 350000,
    unitKg: 41000,
    singular: { pt: 'Boeing 737', en: 'Boeing 737', es: 'Boeing 737' },
    plural: { pt: 'Boeing 737', en: 'Boeing 737s', es: 'Boeing 737' },
  },
  {
    maxKg: Infinity,
    unitKg: 140000,
    singular: { pt: 'baleia azul', en: 'blue whale', es: 'ballena azul' },
    plural: { pt: 'baleias azuis', en: 'blue whales', es: 'ballenas azules' },
  },
];

export function getTonnageComparison(tonnageKg: number, lang: Language = 'pt'): TonnageComparison {
  if (!Number.isFinite(tonnageKg) || tonnageKg <= 0) {
    return {
      objectLabel: '',
      countText: '0',
      headline: pickLang(
        lang,
        'Complete treinos neste mês para desbloquear sua comparação.',
        'Log workouts this month to unlock your comparison.',
        'Registra entrenos este mes para desbloquear tu comparación.'
      ),
    };
  }

  const tier = COMPARISON_TIERS.find((t) => tonnageKg < t.maxKg) || COMPARISON_TIERS[COMPARISON_TIERS.length - 1];
  const rawCount = tonnageKg / tier.unitKg;
  const rounded = rawCount >= 10 ? Math.round(rawCount) : Math.max(0.5, Math.round(rawCount * 10) / 10);
  const isSingular = rounded <= 1.05;
  const label = isSingular
    ? pickLang(lang, tier.singular.pt, tier.singular.en, tier.singular.es)
    : pickLang(lang, tier.plural.pt, tier.plural.en, tier.plural.es);

  const countText =
    lang === 'en'
      ? rounded.toString()
      : rounded.toString().replace('.', ',');

  const headline = pickLang(
    lang,
    `Equivalente a ${countText} ${label}`,
    `Equivalent to ${countText} ${label}`,
    `Equivalente a ${countText} ${label}`
  );

  return {
    objectLabel: label,
    countText,
    headline,
  };
}

export function computeMonthlyRecap(
  sessions: WorkoutSessionSummary[],
  year: number,
  month: number,
  lang: Language = 'pt',
  weeklyFrequencyGoal: number = 4
): MonthlyRecapData {
  const monthKey = toMonthKey(year, month);
  const monthStartMs = new Date(year, month, 1, 0, 0, 0, 0).getTime();
  const monthEndMs = new Date(year, month + 1, 1, 0, 0, 0, 0).getTime();
  const prevMonthStartMs = new Date(year, month - 1, 1, 0, 0, 0, 0).getTime();

  const strengthSessions = sessions
    .filter((s) => s?.date && !isConditioningSession(s) && !isNaN(new Date(s.date).getTime()))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const priorSessions: WorkoutSessionSummary[] = [];
  const monthSessions: WorkoutSessionSummary[] = [];
  let previousMonthTonnageKg = 0;

  for (const s of strengthSessions) {
    const ts = new Date(s.date).getTime();
    if (ts < monthStartMs) {
      priorSessions.push(s);
      if (ts >= prevMonthStartMs) {
        const vol = Number(s.totalVolumeLoadKg);
        if (Number.isFinite(vol) && vol > 0) previousMonthTonnageKg += vol;
      }
    } else if (ts >= monthStartMs && ts < monthEndMs) {
      monthSessions.push(s);
    }
  }

  const activeDayKeys = new Set<string>();
  let totalSets = 0;
  let totalTonnageKg = 0;
  let totalMinutes = 0;
  const muscleSetCounts = new Map<MuscleGroup, number>();

  // Rastreamento histórico anterior ao mês para calcular PRs reais e evolução de carga
  const bestPriorWeightByEx = new Map<string, number>();
  for (const s of priorSessions) {
    for (const ex of s.completedExercises || []) {
      if (isConditioningExercise(ex)) continue;
      const key = (ex.name || '').trim().toLowerCase();
      if (!key) continue;
      let maxW = bestPriorWeightByEx.get(key) || 0;
      for (const set of ex.sets || []) {
        if (set.setType === 'warmup') continue;
        const w = Number(set.weight) || 0;
        if (Number.isFinite(w) && w > maxW) maxW = w;
      }
      if (maxW > 0) bestPriorWeightByEx.set(key, maxW);
    }
  }

  const runningBestWeightByEx = new Map<string, number>(bestPriorWeightByEx);
  const monthExerciseFirstLast = new Map<
    string,
    { displayName: string; baselineKg: number; latestKg: number; appearances: number }
  >();
  const prHighlightsAll: MonthlyPRHighlight[] = [];

  for (const s of monthSessions) {
    const dt = new Date(s.date);
    activeDayKeys.add(`${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`);
    const safeSets = Number.isFinite(s.totalSets) && s.totalSets > 0 ? s.totalSets : 0;
    const safeVol = Number.isFinite(s.totalVolumeLoadKg) && s.totalVolumeLoadKg > 0 ? s.totalVolumeLoadKg : 0;
    totalSets += safeSets;
    totalTonnageKg += safeVol;
    totalMinutes +=
      typeof s.durationMinutes === 'number' && Number.isFinite(s.durationMinutes) && s.durationMinutes > 0
        ? s.durationMinutes
        : Math.max(20, Math.round(safeSets * 2.5));

    for (const ex of s.completedExercises || []) {
      if (isConditioningExercise(ex)) continue;
      const workingSets = (ex.sets || []).filter((st) => st.setType !== 'warmup');
      if (workingSets.length === 0) continue;

      const resolvedMuscle = resolveExerciseMuscleKey(ex);
      if (resolvedMuscle) {
        muscleSetCounts.set(resolvedMuscle, (muscleSetCounts.get(resolvedMuscle) || 0) + workingSets.length);
      }

      const key = (ex.name || '').trim().toLowerCase();
      if (!key) continue;

      let sessionMaxW = 0;
      let sessionMaxRepsAtW = 0;
      for (const st of workingSets) {
        const w = Number(st.weight) || 0;
        const r = Number(st.reps) || 0;
        if (w > sessionMaxW || (w === sessionMaxW && r > sessionMaxRepsAtW)) {
          sessionMaxW = w;
          sessionMaxRepsAtW = r;
        }
      }

      if (sessionMaxW > 0) {
        const prevBest = runningBestWeightByEx.get(key) || 0;
        if (prevBest > 0 && sessionMaxW > prevBest) {
          prHighlightsAll.push({
            exerciseName: ex.name.trim(),
            weightKg: sessionMaxW,
            reps: sessionMaxRepsAtW,
            date: s.date,
          });
        }
        if (sessionMaxW > prevBest) {
          runningBestWeightByEx.set(key, sessionMaxW);
        }

        const tracker = monthExerciseFirstLast.get(key);
        if (!tracker) {
          const priorBaseline = bestPriorWeightByEx.get(key);
          monthExerciseFirstLast.set(key, {
            displayName: ex.name.trim(),
            baselineKg: priorBaseline && priorBaseline > 0 ? priorBaseline : sessionMaxW,
            latestKg: sessionMaxW,
            appearances: priorBaseline && priorBaseline > 0 ? 2 : 1,
          });
        } else {
          tracker.latestKg = Math.max(tracker.latestKg, sessionMaxW);
          tracker.appearances += 1;
        }
      }
    }
  }

  // Exercício que mais evoluiu no mês
  let topEvolvingExercise: TopEvolvingExercise | null = null;
  for (const entry of monthExerciseFirstLast.values()) {
    if (entry.appearances < 2) continue;
    const deltaKg = Math.round((entry.latestKg - entry.baselineKg) * 10) / 10;
    if (deltaKg <= 0 || entry.baselineKg <= 0) continue;
    const deltaPct = Math.round((deltaKg / entry.baselineKg) * 100);
    if (
      !topEvolvingExercise ||
      deltaPct > topEvolvingExercise.deltaPct ||
      (deltaPct === topEvolvingExercise.deltaPct && deltaKg > topEvolvingExercise.deltaKg)
    ) {
      topEvolvingExercise = {
        name: entry.displayName,
        startKg: entry.baselineKg,
        endKg: entry.latestKg,
        deltaKg,
        deltaPct,
      };
    }
  }

  // Músculo mais treinado no mês
  let topMuscle: { muscleKey: MuscleGroup; sets: number } | null = null;
  for (const [mKey, count] of muscleSetCounts.entries()) {
    if (!topMuscle || count > topMuscle.sets) {
      topMuscle = { muscleKey: mKey, sets: count };
    }
  }

  // Deduplica destaques de PR por exercício (mantendo o maior peso batido no mês)
  const prByEx = new Map<string, MonthlyPRHighlight>();
  for (const pr of prHighlightsAll) {
    const k = pr.exerciseName.toLowerCase();
    const curr = prByEx.get(k);
    if (!curr || pr.weightKg > curr.weightKg) {
      prByEx.set(k, pr);
    }
  }
  const prHighlights = Array.from(prByEx.values())
    .sort((a, b) => b.weightKg - a.weightKg)
    .slice(0, 3);

  const safeFreq = Math.min(7, Math.max(1, weeklyFrequencyGoal || 4));
  const targetWorkoutsInMonth = Math.round(safeFreq * 4.33);
  const consistencyPct =
    targetWorkoutsInMonth > 0
      ? Math.min(100, Math.round((monthSessions.length / targetWorkoutsInMonth) * 100))
      : 0;

  const roundedTonnage = Math.round(totalTonnageKg);
  const roundedPrevTonnage = Math.round(previousMonthTonnageKg);
  const tonnageDeltaPct =
    roundedPrevTonnage > 0
      ? Math.round(((roundedTonnage - roundedPrevTonnage) / roundedPrevTonnage) * 100)
      : null;

  return {
    year,
    month,
    monthKey,
    workoutsCount: monthSessions.length,
    activeDaysCount: activeDayKeys.size,
    totalSets,
    totalTonnageKg: roundedTonnage,
    previousMonthTonnageKg: roundedPrevTonnage,
    tonnageDeltaPct,
    totalMinutes: Math.round(totalMinutes),
    avgDurationMinutes: monthSessions.length > 0 ? Math.round(totalMinutes / monthSessions.length) : 0,
    consistencyPct,
    targetWorkoutsInMonth,
    tonnageComparison: getTonnageComparison(roundedTonnage, lang),
    topEvolvingExercise,
    prsCount: prHighlightsAll.length,
    prHighlights,
    topMuscle,
  };
}
