/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { 
  X, 
  TrendingUp, 
  Flame, 
  Award, 
  AlertTriangle, 
  Calendar, 
  Dumbbell, 
  Zap, 
  Clock, 
  ChevronRight,
  Filter,
  BarChart3,
  Layers,
  Activity,
  Info,
  Sparkles,
  CheckCircle2,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Eye,
  RefreshCw,
  Calculator,
  Target
} from 'lucide-react';
import { NativeLineChart, NativeBarChart, ReferenceLineConfig } from './common/NativeCharts';
import { WorkoutSessionSummary, Exercise } from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { getStoredCustomExercises } from '../utils/exerciseFilters';
import { calculate1RM, safeStorage, parseDecimalNumber } from '../utils/storage';
import { isConditioningExercise } from '../utils/conditioningFilter';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';

interface ExerciseAnalyticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: WorkoutSessionSummary[];
  initialExerciseName?: string;
  userId?: string;
}

function computeFormula1RM(weight: number, reps: number, formula: 'epley' | 'brzycki'): number {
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

interface ProgressionPoint {
  sessionDate: string;
  displayDate: string;
  sessionIndex: number;
  maxWeight: number;
  avgWeight: number;
  bestSetWeight: number;
  bestSetReps: number;
  estimated1RM: number;
  avgReps: number;
  totalVolume: number;
  setsCount: number;
  isSimulated?: boolean;
}

interface SessionTooltipCardProps {
  data: ProgressionPoint;
  dateLocale: string;
  tr: (pt: string, en: string, es: string) => string;
}

const SessionTooltipCard: React.FC<SessionTooltipCardProps> = ({
  data,
  dateLocale,
  tr,
}) => (
  <div className="bg-[#0a101f]/95 border border-[#223354] rounded-2xl p-3.5 shadow-2xl backdrop-blur-md text-white text-xs min-w-[215px]">
    <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2.5">
      <div className="flex items-center gap-1.5 font-bold text-slate-200">
        <Calendar className="w-3.5 h-3.5 text-emerald-400" />
        <span>{tr('Sessão', 'Session', 'Sesión')} {data.sessionIndex} · {data.displayDate}</span>
      </div>
      {data.isSimulated && (
        <span className="text-[11px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-mono">
          {tr('Simulação', 'Simulation', 'Simulación')}
        </span>
      )}
    </div>

    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-slate-400 flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
          {tr('Carga Máxima:', 'Max Load:', 'Carga Máxima:')}
        </span>
        <span className="font-mono font-bold text-emerald-300 text-sm">
          {data.maxWeight} kg
        </span>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-slate-400 flex items-center gap-1.5">
          <span className="w-2.5 h-0.5 bg-slate-400" />
          {tr('Carga Média:', 'Avg Load:', 'Carga Media:')}
        </span>
        <span className="font-mono font-medium text-slate-300">
          {data.avgWeight} kg
        </span>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-slate-400 flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          {tr('1RM Estimado:', 'Estimated 1RM:', '1RM Estimado:')}
        </span>
        <span className="font-mono font-bold text-amber-300 text-sm">
          ~{data.estimated1RM} kg
        </span>
      </div>

      <div className="border-t border-slate-800/80 pt-2 flex items-center justify-between text-[11px] text-slate-400">
        <span>{data.setsCount} {tr('séries · média', 'sets · avg', 'series · media')} {data.avgReps} reps</span>
        <span className="font-mono text-slate-200">{data.totalVolume.toLocaleString(dateLocale)} kg vol</span>
      </div>
    </div>
  </div>
);

export const ExerciseAnalyticsModal: React.FC<ExerciseAnalyticsModalProps> = ({
  isOpen,
  onClose,
  sessions,
  initialExerciseName,
  userId,
}) => {
  const { t, tr, dateLocale } = useI18n();
  const { isLight } = useTheme();
  useModalBodyLock(isOpen);
  const { handleProps: sheetDragProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  // Collect all available exercises from database + user custom exercises
  const allExercises = useMemo(() => {
    const list: Exercise[] = [];
    const seen = new Set<string>();
    const pushUnique = (ex: Exercise) => {
      const key = (ex.name || '').trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      list.push(ex);
    };
    getStoredCustomExercises(userId).forEach(pushUnique);
    Object.values(EXERCISE_DATABASE).forEach((muscleList) => {
      muscleList.forEach(pushUnique);
    });
    return list;
  }, [isOpen, userId]);

  // Exercises that have at least one logged session (case-insensitive deduplication)
  const exercisesWithData = useMemo(() => {
    const map = new Map<string, string>();
    sessions.forEach((s) => {
      (s.completedExercises || []).forEach((e) => {
        if (isConditioningExercise(e)) return;
        const trimmed = (e.name || '').trim();
        const key = trimmed.toLowerCase();
        if (key && !map.has(key)) {
          map.set(key, trimmed);
        }
      });
    });
    return Array.from(map.values());
  }, [sessions]);

  const exercisesWithDataKeys = useMemo(
    () => new Set(exercisesWithData.map((n) => n.trim().toLowerCase())),
    [exercisesWithData]
  );

  // Selected exercise state
  const [selectedExerciseName, setSelectedExerciseName] = useState<string>(() => {
    if (initialExerciseName) return initialExerciseName;
    if (exercisesWithData.length > 0) return exercisesWithData[0];
    return allExercises[0]?.name || 'Agachamento Hack Guiado';
  });

  // Sync selectedExerciseName when prop, userId, sessions, or modal open state changes
  useEffect(() => {
    if (initialExerciseName) {
      setSelectedExerciseName(initialExerciseName);
      return;
    }
    if (!isOpen) return;
    setSelectedExerciseName((prev) => {
      const prevKey = prev.trim().toLowerCase();
      if (exercisesWithData.length > 0) {
        const matched = exercisesWithData.find((n) => n.trim().toLowerCase() === prevKey);
        return matched || exercisesWithData[0];
      }
      const inCatalog = allExercises.some((ex) => ex.name.trim().toLowerCase() === prevKey);
      return inCatalog ? prev : allExercises[0]?.name || 'Agachamento Hack Guiado';
    });
  }, [initialExerciseName, isOpen, userId, exercisesWithData, allExercises]);

  // Active chart view tab: 'load_rpe' | 'estimated_1rm' | 'volume'
  const [chartView, setChartView] = useState<'load_rpe' | 'estimated_1rm' | 'volume'>('load_rpe');
  const [formula1RM, setFormula1RM] = useState<'epley' | 'brzycki'>('epley');

  const goalKey = useMemo(
    () => `meutreino_1rm_goal_${userId || 'default'}_${selectedExerciseName.toLowerCase().trim()}`,
    [userId, selectedExerciseName]
  );
  const [savedGoal, setSavedGoal] = useState<string>(() => safeStorage.get<string>(goalKey, ''));

  useEffect(() => {
    setSavedGoal(safeStorage.get<string>(goalKey, ''));
  }, [goalKey]);

  // Demo / Simulation mode toggle for previewing overload curves
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);

  // Reseta aba e modo simulação ao reabrir o modal e fecha no Escape
  useEffect(() => {
    if (!isOpen) return;
    setChartView('load_rpe');
    setIsDemoMode(false);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Extract real historical trend data for the selected exercise across all sessions chronologically (oldest to newest)
  const realChartData = useMemo(() => {
    const chronological = [...sessions].sort((a, b) => {
      const ta = new Date(a.date).getTime();
      const tb = new Date(b.date).getTime();
      return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
    });
    const dataPoints: ProgressionPoint[] = [];

    const targetKey = selectedExerciseName.trim().toLowerCase();
    chronological.forEach((session) => {
      const matchedExercises = (session.completedExercises || []).filter(
        (e) => !isConditioningExercise(e) && (e.name || '').trim().toLowerCase() === targetKey && Array.isArray(e.sets) && e.sets.length > 0
      );
      if (matchedExercises.length > 0) {
        const rawSets = matchedExercises.flatMap((m) => m.sets);
        const workingSets = rawSets.filter((s) => s.setType !== 'warmup');
        const allSets = workingSets.length > 0 ? workingSets : rawSets;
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
          totalVolume: Math.round(totalVol),
          setsCount: allSets.length,
          isSimulated: false,
        });
      }
    });

    return dataPoints;
  }, [sessions, selectedExerciseName, formula1RM]);

  // Realistic progressive overload demo data (6 sessions progression)
  const simulatedData = useMemo((): ProgressionPoint[] => {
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
        totalVolume: totalVol,
        setsCount: 3,
        isSimulated: true,
      };
    });
  }, [formula1RM]);

  // Use real data unless demo mode is activated or real data is empty and demo is active
  const chartData = useMemo(() => {
    if (isDemoMode) {
      return simulatedData;
    }
    return realChartData;
  }, [isDemoMode, simulatedData, realChartData]);

  // Overload Diagnostic & Analytical KPIs
  const kpis = useMemo(() => {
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
        maxSessionVolume: 0,
        avgVolumePerSession: 0,
        diagnosticType: 'neutral' as 'effective' | 'pushing' | 'efficiency' | 'plateau' | 'neutral',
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
    let maxVol = 0;

    chartData.forEach((d) => {
      if (d.maxWeight > prWeight) prWeight = d.maxWeight;
      if (d.estimated1RM > pr1RM) pr1RM = d.estimated1RM;
      if (d.bestSetReps > prReps) prReps = d.bestSetReps;
      totalVolAcc += d.totalVolume;
      if (d.totalVolume > maxVol) maxVol = d.totalVolume;
    });

    const isBodyweightOnly = prWeight === 0 && prReps > 0;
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

    // Detect plateau: for weighted exercises check load + 1RM/reps; for bodyweight check reps across last 3 sessions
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

    // Diagnostic of Overload (Carga e Repetições)
    let diagnosticType: 'effective' | 'pushing' | 'efficiency' | 'plateau' | 'neutral' = 'neutral';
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
        diagnosticType = 'effective';
        diagnosticMessage = tr(
          `Sobrecarga Progressiva Efetiva: Ganho de +${weightDelta}kg em relação à primeira sessão. Excelente ganho de força e adaptação muscular!`,
          `Effective Progressive Overload: +${weightDelta}kg gain compared to the first session. Great strength and hypertrophy adaptation!`,
          `Sobrecarga Progresiva Efectiva: Ganancia de +${weightDelta}kg respecto a la primera sesión. ¡Excelente ganancia de fuerza y adaptación!`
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

    // Predictive recommendation for next workout (arredondado para passo de 0.5 kg, ou reps para peso corporal)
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
        nextSessionSuggestion = tr(
          `Manter ${curW}kg e buscar +1 repetição com técnica estrita antes de elevar a carga`,
          `Hold ${curW}kg and aim for +1 strict rep before increasing load`,
          `Mantener ${curW}kg y buscar +1 repetición estricta antes de subir la carga`
        );
      } else {
        const nextW = Math.max(curW + 0.5, Math.round(curW * 1.025 * 2) / 2);
        const deltaW = Math.round((nextW - curW) * 10) / 10;
        nextSessionSuggestion = tr(
          `Carga sugerida: ~${nextW}kg (+${deltaW}kg) mantendo repetições completas`,
          `Suggested load: ~${nextW}kg (+${deltaW}kg) keeping full target reps`,
          `Carga sugerida: ~${nextW}kg (+${deltaW}kg) manteniendo las repeticiones`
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
      maxSessionVolume: maxVol,
      avgVolumePerSession: Math.round(totalVolAcc / chartData.length),
      diagnosticType,
      diagnosticMessage,
      nextSessionSuggestion,
    };
  }, [chartData, tr]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5 bg-black/85 backdrop-blur-md animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-[#0e1628] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-3xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden relative pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...sheetDragProps} className="bg-[#0b1220]" />
        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-[#0b1220] border-b border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-emerald-500/12 text-emerald-400 border border-emerald-500/25 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-white truncate">
                  {t.modals.exerciseAnalyticsTitle}
                </h2>
                {isDemoMode && (
                  <span className="text-[11px] text-amber-300 font-semibold shrink-0">
                    · Demo
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 truncate">
                {t.nav.evolutionChartsDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Exercise Selector & Demo Mode Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <Dumbbell className="w-4 h-4 text-emerald-400 shrink-0 hidden sm:block" />
              <select
                value={selectedExerciseName}
                onChange={(e) => {
                  setSelectedExerciseName(e.target.value);
                  setIsDemoMode(false);
                }}
                aria-label={t.modals.exerciseAnalyticsSelect}
                className="w-full bg-[#090f1d] border border-slate-700 hover:border-slate-600 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
              >
                {exercisesWithData.length > 0 && (
                  <optgroup label={tr('Exercícios com Histórico Gravado', 'Exercises with Logged History', 'Ejercicios con Historial Registrado')}>
                    {exercisesWithData.map((name) => (
                      <option key={name} value={name}>
                        ★ {name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={tr('Todos os Exercícios do Banco', 'All Database Exercises', 'Todos los Ejercicios del Catálogo')}>
                  {allExercises
                    .filter((ex) => !exercisesWithDataKeys.has(ex.name.trim().toLowerCase()))
                    .map((ex) => (
                      <option key={ex.id} value={ex.name}>
                        {ex.name} ({t.muscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey]})
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setIsDemoMode((prev) => !prev)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                isDemoMode
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700'
              }`}
              title={tr('Alternar entre dados reais registrados e demonstração de 6 semanas', 'Switch between logged data and a 6-week progressive overload demo', 'Alternar entre datos reales y una demostración de 6 semanas')}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isDemoMode ? tr('Ver Dados Reais', 'View Real Data', 'Ver Datos Reales') : tr('Simular 6 Semanas', 'Simulate 6 Weeks', 'Simular 6 Semanas')}</span>
            </button>
          </div>

          {/* Info Banner if Exercise Has No Real Data */}
          {!isDemoMode && realChartData.length === 0 && (
            <div className="bg-[#090f1d] border border-slate-800 rounded-2xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-slate-300">
              <div className="flex items-center gap-2.5">
                <Info className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="text-xs">
                  {tr(
                    'Ainda não há sessões salvas para este exercício. Você pode testar o gráfico ativando a demonstração de progressão.',
                    'No saved sessions for this exercise yet. You can preview the chart by enabling the progression demo.',
                    'Aún no hay sesiones guardadas para este ejercicio. Puedes probar el gráfico activando la demostración.'
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsDemoMode(true)}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold shrink-0 transition-colors cursor-pointer"
              >
                {tr('Ativar Demonstração', 'Enable Demo', 'Activar Demostración')}
              </button>
            </div>
          )}

          {/* Faixa Unificada de KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-2xl py-3 px-1.5 text-center">
            <div className="px-2 py-1 min-w-0">
              <span className="text-[11px] font-medium text-slate-400 block truncate">
                {kpis.isBodyweightOnly ? tr('PR Reps', 'Rep PR', 'PR Reps') : t.modals.exerciseAnalyticsPR}
              </span>
              <strong className="text-base sm:text-lg font-extrabold font-mono text-emerald-400 block mt-0.5 tabular-nums">
                {kpis.isBodyweightOnly
                  ? `${kpis.prReps} reps`
                  : kpis.prWeight > 0
                  ? `${kpis.prWeight}kg`
                  : '—'}
              </strong>
            </div>

            <div className="px-2 py-1 min-w-0">
              <span className="text-[11px] font-medium text-slate-400 block truncate">
                {kpis.isBodyweightOnly ? tr('Média Recente', 'Recent Avg', 'Media Reciente') : `${t.modals.exerciseAnalyticsEst1RM} (${formula1RM === 'epley' ? 'Epley' : 'Brzycki'})`}
              </span>
              <strong className="text-base sm:text-lg font-extrabold font-mono text-amber-300 block mt-0.5 tabular-nums">
                {kpis.isBodyweightOnly
                  ? `${kpis.latestAvgReps} reps`
                  : kpis.recent1RM > 0
                  ? `~${kpis.recent1RM}kg`
                  : '—'}
              </strong>
            </div>

            <div className="px-2 py-1 min-w-0">
              <span className="text-[11px] font-medium text-slate-400 block truncate">Delta</span>
              <div className="flex items-center justify-center gap-1 mt-0.5">
                {kpis.isBodyweightOnly ? (
                  <strong className={`text-base sm:text-lg font-extrabold font-mono tabular-nums ${
                    kpis.repsDelta > 0 ? 'text-emerald-400' : kpis.repsDelta < 0 ? 'text-rose-400' : 'text-slate-300'
                  }`}>
                    {kpis.repsDelta > 0 ? `+${kpis.repsDelta}` : kpis.repsDelta} reps
                  </strong>
                ) : (
                  <strong className={`text-base sm:text-lg font-extrabold font-mono tabular-nums ${
                    kpis.weightDelta > 0 ? 'text-emerald-400' : kpis.weightDelta < 0 ? 'text-rose-400' : 'text-slate-300'
                  }`}>
                    {kpis.weightDelta > 0 ? `+${kpis.weightDelta}kg` : `${kpis.weightDelta}kg`}
                  </strong>
                )}
              </div>
            </div>

            <div className="px-2 py-1 min-w-0">
              <span className="text-[11px] font-medium text-slate-400 block truncate">{t.modals.exerciseAnalyticsTotalVol}</span>
              <strong className="text-base sm:text-lg font-extrabold font-mono text-white block mt-0.5 tabular-nums truncate">
                {kpis.totalVolumeAccumulated > 0 ? `${kpis.totalVolumeAccumulated.toLocaleString(dateLocale)}kg` : '—'}
              </strong>
            </div>
          </div>

          {/* Plateau Warning if detected */}
          {kpis.isPlateaued && !isDemoMode && (
            <div className="bg-amber-500/8 border border-amber-500/30 rounded-2xl p-3.5 flex items-start gap-3 text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <strong className="text-xs font-bold block">{tr('Alerta de Platô de Sobrecarga', 'Overload Plateau Alert', 'Alerta de Estancamiento')}</strong>
                <p className="text-xs text-amber-200/80 mt-0.5 leading-relaxed">
                  {tr(
                    'A carga máxima deste exercício está estável há 3 ou mais sessões consecutivas. Recomendado: aumentar o tempo de descanso entre séries, variar pegada/inclinação ou aplicar um ciclo de deload.',
                    'Max load for this exercise has stayed flat for 3+ consecutive sessions. Recommended: increase rest intervals, vary grip/angle, or run a deload week.',
                    'La carga máxima de este ejercicio lleva 3 o más sesiones consecutivas estable. Recomendado: aumentar el descanso, variar agarre/inclinación o aplicar una descarga.'
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Chart View Switcher Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#090f1d] rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setChartView('load_rpe')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  chartView === 'load_rpe'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{tr('Carga (kg)', 'Load (kg)', 'Carga (kg)')}</span>
              </button>

              <button
                type="button"
                onClick={() => setChartView('estimated_1rm')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  chartView === 'estimated_1rm'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>{tr('1RM & Meta', '1RM & Goal', '1RM y Meta')}</span>
              </button>

              <button
                type="button"
                onClick={() => setChartView('volume')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  chartView === 'volume'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>{tr('Volume (kg)', 'Volume (kg)', 'Volumen (kg)')}</span>
              </button>
            </div>

            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {chartData.length} {chartData.length === 1 ? tr('sessão', 'session', 'sesión') : tr('sessões', 'sessions', 'sesiones')}
            </span>
          </div>

          {/* ============================================================== */}
          {/* 1. VISUALIZAÇÃO RECHARTS: CARGA (KG) E RPE AO LONGO DAS SESSÕES */}
          {/* ============================================================== */}
          {chartView === 'load_rpe' && (
            <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-bold text-white">
                  {tr('Progressão de Carga (kg) por Sessão', 'Load Progression (kg) per Session', 'Progresión de Carga (kg) por Sesión')}
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {tr('Eixo Y: kg', 'Y Axis: kg', 'Eje Y: kg')}
                </span>
              </div>

              {chartData.length > 0 ? (
                <div className="space-y-4">
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <NativeLineChart
                      data={chartData}
                      getXLabel={(d) => d.displayDate}
                      yUnit="kg"
                      yMin={(dataMin) => Math.max(0, Math.floor(dataMin - 5))}
                      yMax={(dataMax) => Math.ceil(dataMax + 5)}
                      isLight={isLight}
                      ariaLabel={tr('Evolução de Carga', 'Load Progression', 'Evolución de Carga')}
                      series={[
                        {
                          key: 'maxWeight',
                          label: tr('Carga Máxima Real (kg)', 'Actual Max Load (kg)', 'Carga Máxima Real (kg)'),
                          getValue: (d) => d.maxWeight,
                          color: isLight ? '#059669' : '#10b981',
                          strokeWidth: 3,
                          dotRadius: 4,
                          dotStroke: '#047857',
                          areaFill: true,
                        },
                        {
                          key: 'avgWeight',
                          label: tr('Carga Média (kg)', 'Average Load (kg)', 'Carga Media (kg)'),
                          getValue: (d) => d.avgWeight,
                          color: '#94a3b8',
                          strokeWidth: 2,
                          dashed: true,
                          dotRadius: 2.5,
                        },
                      ]}
                      renderTooltip={(point) => (
                        <SessionTooltipCard data={point} dateLocale={dateLocale} tr={tr} />
                      )}
                    />
                  </div>

                  {/* Painel Diagnóstico de Sobrecarga Progressiva */}
                  <div className="pt-3 border-t border-slate-800/75 space-y-2.5">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Activity className={`w-4 h-4 ${
                          kpis.diagnosticType === 'effective' ? 'text-emerald-400' :
                          kpis.diagnosticType === 'pushing' ? 'text-amber-400' :
                          kpis.diagnosticType === 'plateau' ? 'text-rose-400' : 'text-slate-400'
                        }`} />
                        <span className="text-xs font-bold text-white">
                          {tr('Diagnóstico de sobrecarga', 'Overload diagnostic', 'Diagnóstico de sobrecarga')}
                        </span>
                      </div>

                      <span className={`text-[11px] font-semibold ${
                        kpis.diagnosticType === 'effective' ? 'text-emerald-400' :
                        kpis.diagnosticType === 'pushing' ? 'text-amber-300' :
                        kpis.diagnosticType === 'plateau' ? 'text-rose-400' : 'text-slate-300'
                      }`}>
                        {kpis.diagnosticType === 'effective' ? tr('Sobrecarga Efetiva', 'Effective Overload', 'Sobrecarga Efectiva') :
                         kpis.diagnosticType === 'pushing' ? tr('Alta Intensidade', 'High Intensity', 'Alta Intensidad') :
                         kpis.diagnosticType === 'efficiency' ? tr('Eficiência Neuromuscular', 'Neuromuscular Efficiency', 'Eficiencia Neuromuscular') :
                         kpis.diagnosticType === 'plateau' ? tr('Platô Detectado', 'Plateau Detected', 'Estancamiento Detectado') : tr('Estabilidade', 'Steady', 'Estabilidad')}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      {kpis.diagnosticMessage}
                    </p>

                    {kpis.nextSessionSuggestion && (
                      <div className="pt-2 border-t border-slate-800/75 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <span className="text-slate-400 flex items-center gap-1.5">
                          <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>{tr('Próxima sessão:', 'Next session:', 'Próxima sesión:')}</span>
                        </span>
                        <span className="font-mono font-bold text-emerald-400">
                          {kpis.nextSessionSuggestion}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-slate-400 text-xs space-y-2">
                  <Dumbbell className="w-8 h-8 mx-auto opacity-30 text-slate-400" />
                  <p>{tr('Nenhuma sessão concluída ainda com este exercício.', 'No completed sessions with this exercise yet.', 'Aún no hay sesiones completadas con este ejercicio.')}</p>
                  <button
                    type="button"
                    onClick={() => setIsDemoMode(true)}
                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-semibold transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{tr('Ver Demonstração', 'View Demo', 'Ver Demostración')}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 2. VISUALIZAÇÃO: 1RM ESTIMADO + CALCULADORA E META MENSAL */}
          {chartView === 'estimated_1rm' && (() => {
            const savedGoalNum = parseDecimalNumber(savedGoal);
            const safeSavedGoal = Number.isFinite(savedGoalNum) && savedGoalNum > 0 ? savedGoalNum : 0;
            const latestPt = chartData[chartData.length - 1];
            const baseW = latestPt?.bestSetWeight || latestPt?.maxWeight || kpis.prWeight || 0;
            const baseR = latestPt?.bestSetReps || latestPt?.avgReps || 0;
            const epley1RM = computeFormula1RM(baseW, baseR, 'epley');
            const brzycki1RM = computeFormula1RM(baseW, baseR, 'brzycki');
            const activePred1RM = formula1RM === 'epley' ? epley1RM : brzycki1RM;

            return (
              <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-sm font-bold text-white">
                    {tr('Evolução do 1RM Estimado', 'Estimated 1RM Progression', 'Evolución del 1RM Estimado')}
                  </h3>
                  <div className="flex items-center gap-1 bg-[#0e1628] p-1 rounded-xl border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setFormula1RM('epley')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        formula1RM === 'epley'
                          ? 'bg-emerald-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Epley (~{epley1RM}kg)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormula1RM('brzycki')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        formula1RM === 'brzycki'
                          ? 'bg-emerald-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Brzycki (~{brzycki1RM}kg)
                    </button>
                  </div>
                </div>

                {chartData.length > 0 ? (
                  <div className="space-y-4">
                    <div className="h-64 sm:h-72 w-full min-w-0">
                      <NativeLineChart
                        data={chartData}
                        getXLabel={(d) => d.displayDate}
                        yUnit="kg"
                        yMin={(dataMin) => Math.max(0, Math.floor(dataMin - 5))}
                        yMax={(dataMax) => Math.ceil(Math.max(dataMax, safeSavedGoal, kpis.pr1RM) + 12)}
                        isLight={isLight}
                        ariaLabel={tr('Evolução do 1RM Estimado', 'Estimated 1RM Progression', 'Evolución del 1RM Estimado')}
                        referenceLines={[
                          ...(kpis.pr1RM > 0
                            ? [
                                {
                                  value: kpis.pr1RM,
                                  label: `${tr('Recorde 1RM', '1RM PR', 'Récord 1RM')}: ${kpis.pr1RM}kg`,
                                  color: '#f59e0b',
                                  dashed: true,
                                  labelPosition: 'top-left' as const,
                                },
                              ]
                            : []),
                          ...(safeSavedGoal > 0
                            ? [
                                {
                                  value: safeSavedGoal,
                                  label: `${tr('Meta Próx. Mês', 'Next Month Goal', 'Meta Próx. Mes')}: ${safeSavedGoal}kg`,
                                  color: '#10b981',
                                  dashed: true,
                                  labelPosition: 'top-right' as const,
                                },
                              ]
                            : []),
                        ] satisfies ReferenceLineConfig[]}
                        series={[
                          {
                            key: 'estimated1RM',
                            label: tr('1RM Estimado (kg)', 'Estimated 1RM (kg)', '1RM Estimado (kg)'),
                            getValue: (d) => d.estimated1RM,
                            color: '#10b981',
                            strokeWidth: 3,
                            dotRadius: 4,
                            dotStroke: '#047857',
                          },
                          {
                            key: 'maxWeight',
                            label: tr('Carga Real Levantada (kg)', 'Actual Load Lifted (kg)', 'Carga Real Levantada (kg)'),
                            getValue: (d) => d.maxWeight,
                            color: '#94a3b8',
                            strokeWidth: 2,
                            dashed: true,
                            dotRadius: 3,
                          },
                        ]}
                        renderTooltip={(point) => (
                          <SessionTooltipCard data={point} dateLocale={dateLocale} tr={tr} />
                        )}
                      />
                    </div>

                    {/* Resumo Preditivo Epley vs Brzycki & Meta Mensal */}
                    <div className="pt-3 border-t border-slate-800/75 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center text-xs">
                      <div className="flex items-center gap-2.5">
                        <Calculator className="w-4 h-4 text-slate-400 shrink-0" />
                        <div>
                          <span className="text-[11px] text-slate-400 block">
                            {tr('1RM Preditivo', 'Predictive 1RM', '1RM Predictivo')} ({formula1RM === 'epley' ? 'Epley' : 'Brzycki'})
                          </span>
                          <span className="font-mono font-bold text-sm text-white tabular-nums">
                            ~{activePred1RM} kg <span className="text-[11px] text-slate-400">({baseW}kg &times; {baseR})</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <Target className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <span className="text-[11px] text-slate-400 block">
                            {tr('Meta de 1RM', '1RM Goal', 'Meta de 1RM')}
                          </span>
                          <span className="font-mono font-bold text-sm text-emerald-400 tabular-nums">
                            {safeSavedGoal > 0
                              ? `${safeSavedGoal} kg`
                              : activePred1RM > 0
                              ? `${Math.round(activePred1RM * 1.05 * 2) / 2} kg (+5%)`
                              : '—'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center sm:justify-end">
                        <button
                          type="button"
                          disabled={isDemoMode || activePred1RM <= 0}
                          title={
                            isDemoMode
                              ? tr(
                                  'Saia do modo simulação para salvar uma meta real.',
                                  'Exit demo mode to save a real goal.',
                                  'Sal del modo simulación para guardar una meta real.'
                                )
                              : undefined
                          }
                          onClick={() => {
                            if (isDemoMode || activePred1RM <= 0) return;
                            const nextTarget = (Math.round(activePred1RM * 1.05 * 2) / 2).toString();
                            safeStorage.set(goalKey, nextTarget);
                            setSavedGoal(nextTarget);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/30 font-semibold text-xs cursor-pointer transition-colors"
                        >
                          {isDemoMode
                            ? tr('Indisponível em simulação', 'Disabled in demo', 'Desactivado en demo')
                            : activePred1RM > 0
                            ? `${tr('Definir Meta +5%', 'Set +5% Goal', 'Definir Meta +5%')} (${Math.round(activePred1RM * 1.05 * 2) / 2}kg)`
                            : tr('Registre carga p/ meta', 'Log load for goal', 'Registra carga p/ meta')}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-12 text-center text-slate-400 text-xs">
                    <Dumbbell className="w-8 h-8 mx-auto mb-2 opacity-30 text-slate-400" />
                    <p>{tr('Nenhuma sessão concluída ainda com este exercício.', 'No completed sessions with this exercise yet.', 'Aún no hay sesiones completadas con este ejercicio.')}</p>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 3. VISUALIZAÇÃO: VOLUME DE CARGA TOTAL (KG) */}
          {chartView === 'volume' && (
            <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-bold text-white">
                  {tr('Volume de Carga Total por Sessão (kg)', 'Total Volume Load per Session (kg)', 'Volumen de Carga Total por Sesión (kg)')}
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {tr('Séries × Reps × Peso', 'Sets × Reps × Weight', 'Series × Reps × Peso')}
                </span>
              </div>

              {chartData.length > 0 ? (
                <div className="h-64 sm:h-72 w-full min-w-0">
                  <NativeBarChart
                    data={chartData}
                    getXLabel={(d) => d.displayDate}
                    getValue={(d) => d.totalVolume}
                    seriesLabel={tr('Volume Total por Sessão (kg)', 'Total Volume per Session (kg)', 'Volumen Total por Sesión (kg)')}
                    barColor="#10b981"
                    barHoverColor="#34d399"
                    yUnit="kg"
                    isLight={isLight}
                    ariaLabel={tr('Volume Total por Sessão', 'Total Volume per Session', 'Volumen Total por Sesión')}
                    renderTooltip={(point) => (
                      <SessionTooltipCard data={point} dateLocale={dateLocale} tr={tr} />
                    )}
                  />
                </div>
              ) : (
                <div className="py-14 text-center text-slate-500 text-xs">
                  <Dumbbell className="w-8 h-8 mx-auto mb-2 opacity-30 text-slate-400" />
                  <p>{tr('Nenhuma sessão concluída ainda com este exercício.', 'No completed sessions with this exercise yet.', 'Aún no hay sesiones completadas con este ejercicio.')}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
