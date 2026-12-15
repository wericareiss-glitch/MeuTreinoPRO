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
import { 
  ResponsiveContainer, 
  ComposedChart,
  LineChart, 
  Line, 
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  ZAxis,
  Area,
  XAxis, 
  YAxis, 
  Tooltip, 
  Legend, 
  CartesianGrid,
  ReferenceLine 
} from 'recharts';
import { WorkoutSessionSummary, Exercise } from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { calculate1RM, safeStorage, parseDecimalNumber } from '../utils/storage';
import { useI18n } from '../utils/i18n';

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

// Custom Tooltip component for Recharts load progression
const CustomLoadRpeTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload || !payload.length) return null;
  const data: ProgressionPoint = payload[0]?.payload;
  if (!data) return null;

  return (
    <div className="bg-[#0a101f]/95 border border-[#223354] rounded-2xl p-3.5 shadow-2xl backdrop-blur-md text-white text-xs min-w-[220px]">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2.5">
        <div className="flex items-center gap-1.5 font-bold text-slate-200">
          <Calendar className="w-3.5 h-3.5 text-sky-400" />
          <span>Sessão {data.sessionIndex} · {label}</span>
        </div>
        {data.isSimulated && (
          <span className="text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-mono">
            Simulação
          </span>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
            Carga Máxima:
          </span>
          <span className="font-mono font-bold text-sky-300 text-sm">
            {data.maxWeight} kg
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-slate-400" />
            Carga Média:
          </span>
          <span className="font-mono font-medium text-slate-300">
            {data.avgWeight} kg
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
            1RM Estimado:
          </span>
          <span className="font-mono font-bold text-cyan-300 text-sm">
            ~{data.estimated1RM} kg
          </span>
        </div>

        <div className="border-t border-slate-800/80 pt-2 flex items-center justify-between text-[11px] text-slate-400">
          <span>{data.setsCount} séries · média {data.avgReps} reps</span>
          <span className="font-mono text-purple-300">{data.totalVolume.toLocaleString('pt-BR')} kg vol</span>
        </div>
      </div>
    </div>
  );
};

export const ExerciseAnalyticsModal: React.FC<ExerciseAnalyticsModalProps> = ({
  isOpen,
  onClose,
  sessions,
  initialExerciseName,
  userId,
}) => {
  const { t } = useI18n();
  // Collect all available exercises from database
  const allExercises = useMemo(() => {
    const list: Exercise[] = [];
    Object.values(EXERCISE_DATABASE).forEach((muscleList) => {
      muscleList.forEach((ex) => {
        if (!list.some((item) => item.name === ex.name)) {
          list.push(ex);
        }
      });
    });
    return list;
  }, []);

  // Exercises that have at least one logged session (case-insensitive deduplication)
  const exercisesWithData = useMemo(() => {
    const map = new Map<string, string>();
    sessions.forEach((s) => {
      (s.completedExercises || []).forEach((e) => {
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

  // Reseta aba e modo simulação ao reabrir o modal (Bug #39)
  useEffect(() => {
    if (isOpen) {
      setChartView('load_rpe');
      setIsDemoMode(false);
    }
  }, [isOpen]);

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
        (e) => (e.name || '').trim().toLowerCase() === targetKey && Array.isArray(e.sets) && e.sets.length > 0
      );
      if (matchedExercises.length > 0) {
        const allSets = matchedExercises.flatMap((m) => m.sets);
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
      { deltaW: 0, reps: 10, date: '10/10' },
      { deltaW: 2.5, reps: 10, date: '17/10' },
      { deltaW: 2.5, reps: 11, date: '24/10' },
      { deltaW: 5.0, reps: 9, date: '31/10' },
      { deltaW: 5.0, reps: 10, date: '07/11' },
      { deltaW: 7.5, reps: 10, date: '14/11' },
    ];

    return progressionSteps.map((step, idx) => {
      const maxWeight = baseWeight + step.deltaW;
      const avgWeight = maxWeight - 2.5;
      const totalReps = step.reps * 3;
      const totalVol = Math.round(maxWeight * totalReps);
      const e1rm = computeFormula1RM(maxWeight, step.reps, formula1RM);

      return {
        sessionDate: `2026-${idx + 10}-01`,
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
        totalSessionsCount: 0,
        growthPercent: 0,
        weightDelta: 0,
        isPlateaued: false,
        recent1RM: 0,
        totalVolumeAccumulated: 0,
        maxSessionVolume: 0,
        avgVolumePerSession: 0,
        diagnosticType: 'neutral' as 'effective' | 'pushing' | 'efficiency' | 'plateau' | 'neutral',
        diagnosticMessage: 'Registre mais sessões para gerar diagnósticos biomecânicos automáticos de sobrecarga.',
        nextSessionSuggestion: null,
      };
    }

    let prWeight = 0;
    let pr1RM = 0;
    let totalVolAcc = 0;
    let maxVol = 0;

    chartData.forEach((d) => {
      if (d.maxWeight > prWeight) prWeight = d.maxWeight;
      if (d.estimated1RM > pr1RM) pr1RM = d.estimated1RM;
      totalVolAcc += d.totalVolume;
      if (d.totalVolume > maxVol) maxVol = d.totalVolume;
    });

    const firstPoint = chartData[0];
    const lastPoint = chartData[chartData.length - 1];
    const weightDelta = Math.round((lastPoint.maxWeight - firstPoint.maxWeight) * 10) / 10;
    const growthPercent = firstPoint.maxWeight > 0 
      ? Math.round((weightDelta / firstPoint.maxWeight) * 100) 
      : 0;

    const recent1RM = lastPoint.estimated1RM || pr1RM;

    // Detect plateau: skip bodyweight (0kg) and check weight + 1RM/reps progression across last 3 sessions
    let isPlateaued = false;
    if (chartData.length >= 3 && lastPoint.maxWeight > 0) {
      const last3 = chartData.slice(-3);
      if (
        last3[2].maxWeight <= last3[1].maxWeight &&
        last3[1].maxWeight <= last3[0].maxWeight &&
        last3[2].estimated1RM <= last3[0].estimated1RM &&
        last3[2].avgReps <= last3[0].avgReps
      ) {
        isPlateaued = true;
      }
    }

    // Diagnostic of Overload (Carga e Repetições)
    let diagnosticType: 'effective' | 'pushing' | 'efficiency' | 'plateau' | 'neutral' = 'neutral';
    let diagnosticMessage = 'Registre sessões subsequentes para comparar a taxa de evolução.';

    if (chartData.length >= 2) {
      if (isPlateaued) {
        diagnosticType = 'plateau';
        diagnosticMessage = 'Carga estável nas últimas 3 sessões sem ganho de repetições. Considere deload, variação de cadência ou aumento sutil de repetições.';
      } else if (weightDelta > 0) {
        diagnosticType = 'effective';
        diagnosticMessage = `Sobrecarga Progressiva Efetiva: Ganho de +${weightDelta}kg em relação à primeira sessão. Excelente ganho de força e adaptação muscular!`;
      } else if (weightDelta === 0) {
        diagnosticType = 'efficiency';
        diagnosticMessage = 'Carga mantida com consolidação técnica. Busque adicionar repetições extras antes de aumentar o peso.';
      } else {
        diagnosticType = 'neutral';
        diagnosticMessage = 'Variação normal de intensidade de treino.';
      }
    }

    // Predictive recommendation for next workout (arredondado para passo de 0.5 kg, ou reps para peso corporal)
    let nextSessionSuggestion: string | null = null;
    if (lastPoint) {
      const curW = lastPoint.maxWeight;
      if (curW <= 0) {
        nextSessionSuggestion = `Peso corporal: buscar +1 a 2 repetições com técnica controlada`;
      } else if (isPlateaued) {
        nextSessionSuggestion = `Manter ${curW}kg e buscar +1 repetição com técnica estrita antes de elevar a carga`;
      } else {
        const nextW = Math.max(curW + 0.5, Math.round(curW * 1.025 * 2) / 2);
        nextSessionSuggestion = `Carga sugerida: ~${nextW}kg (+${Math.round((nextW - curW) * 10) / 10}kg) mantendo repetições completas`;
      }
    }

    return {
      prWeight,
      pr1RM,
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
  }, [chartData]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-fadeIn">
      <div className="bg-[#0f172a] border border-[#223354] rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden relative">
        {/* Ambient Glow */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-[#0d1424] border-b border-slate-800 flex items-center justify-between gap-3 relative z-10">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-sky-500/15 text-sky-400 border border-sky-500/30">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white">
                  {t.modals.exerciseAnalyticsTitle}
                </h2>
                {isDemoMode && (
                  <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full font-bold">
                    Demo
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {t.nav.evolutionChartsDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 relative z-10">
          {/* Exercise Selector & Demo Mode Bar */}
          <div className="bg-[#080d19] border border-slate-800 rounded-2xl p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1">
              <label className="text-xs font-bold text-slate-300 flex items-center gap-2 shrink-0">
                <Dumbbell className="w-4 h-4 text-sky-400" />
                <span>{t.modals.exerciseAnalyticsSelect}:</span>
              </label>

              <select
                value={selectedExerciseName}
                onChange={(e) => {
                  setSelectedExerciseName(e.target.value);
                  setIsDemoMode(false);
                }}
                className="w-full bg-[#0e172a] border border-slate-700 hover:border-slate-600 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-sky-500 transition-colors cursor-pointer"
              >
                {/* Prioritize exercises with recorded data */}
                {exercisesWithData.length > 0 && (
                  <optgroup label="Exercícios com Histórico Gravado">
                    {exercisesWithData.map((name) => (
                      <option key={name} value={name}>
                        ★ {name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Todos os Exercícios do Banco">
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

            {/* Demo Toggle Button */}
            <button
              type="button"
              onClick={() => setIsDemoMode((prev) => !prev)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                isDemoMode
                  ? 'bg-amber-500 text-slate-950 font-black shadow-md'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700'
              }`}
              title="Alternar entre dados reais registrados e demonstração de 6 semanas de sobrecarga progressiva"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isDemoMode ? 'Ver Dados Reais' : 'Simular 6 Semanas'}</span>
            </button>
          </div>

          {/* Info Banner if Exercise Has No Real Data */}
          {!isDemoMode && realChartData.length === 0 && (
            <div className="bg-sky-500/10 border border-sky-500/30 rounded-2xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sky-200">
              <div className="flex items-center gap-2.5">
                <Info className="w-5 h-5 text-sky-400 shrink-0" />
                <span className="text-xs">
                  Ainda não há sessões salvas para este exercício. Você pode testar o gráfico ativando a demonstração de progressão.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsDemoMode(true)}
                className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black shrink-0 transition-colors cursor-pointer"
              >
                Ativar Demonstração
              </button>
            </div>
          )}

          {/* KPI Stat Cards (Carga, 1RM, Evolução e Volume) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">{t.modals.exerciseAnalyticsPR}</span>
              <span className="text-lg font-black font-mono text-sky-400 block mt-0.5">
                {kpis.prWeight > 0 ? `${kpis.prWeight} kg` : '—'}
              </span>
              <span className="text-[10px] text-slate-500">{t.modals.exerciseAnalyticsEst1RM}: ~{kpis.pr1RM || 0}kg</span>
            </div>

            <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">{t.modals.exerciseAnalyticsEst1RM}</span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-lg font-black font-mono text-amber-400">
                  {kpis.recent1RM > 0 ? `~${kpis.recent1RM} kg` : '—'}
                </span>
                {kpis.recent1RM > 0 && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-amber-500/20 text-amber-300">
                    {formula1RM === 'epley' ? 'Epley' : 'Brzycki'}
                  </span>
                )}
              </div>
              <span className="text-[10px] text-slate-500">
                1RM
              </span>
            </div>

            <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Delta</span>
              <div className="flex items-center gap-1 mt-0.5">
                <span className={`text-lg font-black font-mono ${
                  kpis.weightDelta > 0 ? 'text-emerald-400' : kpis.weightDelta < 0 ? 'text-rose-400' : 'text-slate-300'
                }`}>
                  {kpis.weightDelta > 0 ? `+${kpis.weightDelta} kg` : `${kpis.weightDelta} kg`}
                </span>
                {kpis.growthPercent !== 0 && (
                  <span className={`text-[10px] font-bold flex items-center ${
                    kpis.growthPercent > 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}>
                    {kpis.growthPercent > 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                    {Math.abs(kpis.growthPercent)}%
                  </span>
                )}
              </div>
              <span className="text-[10px] text-slate-500">{kpis.totalSessionsCount} {t.modals.exerciseAnalyticsSessions}</span>
            </div>

            <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">{t.modals.exerciseAnalyticsTotalVol}</span>
              <span className="text-lg font-black font-mono text-purple-400 block mt-0.5">
                {kpis.totalVolumeAccumulated > 0 ? `${kpis.totalVolumeAccumulated.toLocaleString('pt-BR')} kg` : '—'}
              </span>
              <span className="text-[10px] text-slate-500">{kpis.totalSessionsCount} {t.modals.exerciseAnalyticsSessions}</span>
            </div>
          </div>

          {/* Plateau Warning if detected */}
          {kpis.isPlateaued && !isDemoMode && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 flex items-start gap-3 text-amber-300">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <strong className="text-xs font-bold block">Alerta de Platô de Sobrecarga</strong>
                <p className="text-[11px] text-amber-200/80 mt-0.5 leading-relaxed">
                  A carga máxima deste exercício está estável há 3 ou mais sessões consecutivas.
                  Recomendado: aumentar o tempo de descanso entre séries, variar pegada/inclinação ou aplicar um ciclo de deload para ressensibilizar as fibras musculares.
                </p>
              </div>
            </div>
          )}

          {/* Chart View Switcher Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#090f1d] rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setChartView('load_rpe')}
                className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  chartView === 'load_rpe'
                    ? 'bg-sky-500 text-slate-950 shadow-md font-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Evolução de Carga (kg)</span>
              </button>

              <button
                type="button"
                onClick={() => setChartView('estimated_1rm')}
                className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  chartView === 'estimated_1rm'
                    ? 'bg-cyan-500 text-slate-950 shadow-md font-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>1RM & Calculadora Preditiva</span>
              </button>

              <button
                type="button"
                onClick={() => setChartView('volume')}
                className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  chartView === 'volume'
                    ? 'bg-emerald-500 text-slate-950 shadow-md font-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Volume de Carga (kg)</span>
              </button>
            </div>

            <span className="text-[10px] font-mono text-slate-400">
              {chartData.length} {chartData.length === 1 ? 'sessão mapeada' : 'sessões mapeadas'}
            </span>
          </div>

          {/* ============================================================== */}
          {/* 1. VISUALIZAÇÃO RECHARTS: CARGA (KG) E RPE AO LONGO DAS SESSÕES */}
          {/* ============================================================== */}
          {chartView === 'load_rpe' && (
            <div className="bg-[#090f1d] border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-400 animate-pulse" />
                  <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
                    Progressão de Carga (kg) por Sessão
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold bg-sky-500/10 text-sky-300 border border-sky-500/20 px-2 py-0.5 rounded">
                    Eixo Y: Carga (kg)
                  </span>
                </div>
              </div>

              {chartData.length > 0 ? (
                <div className="space-y-4">
                  {/* Container Recharts de Carga */}
                  <div className="h-64 sm:h-72 w-full min-w-0 overflow-hidden">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart 
                        data={chartData} 
                        margin={{ top: 15, right: 10, left: -10, bottom: 5 }}
                      >
                        <defs>
                          <linearGradient id="loadAreaGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1f2d47" opacity={0.6} />

                        {/* Eixo X: Sessões cronológicas */}
                        <XAxis 
                          dataKey="displayDate" 
                          stroke="#64748b" 
                          fontSize={11} 
                          tickLine={false} 
                        />

                        {/* Eixo Y: Carga (kg) */}
                        <YAxis 
                          yAxisId="weight"
                          stroke="#38bdf8" 
                          fontSize={11} 
                          unit="kg"
                          tickLine={false}
                          domain={[
                            (dataMin: number) => Math.max(0, Math.floor(dataMin - 5)),
                            (dataMax: number) => Math.ceil(dataMax + 5),
                          ]}
                        />

                        {/* Tooltip com formatação detalhada */}
                        <Tooltip content={<CustomLoadRpeTooltip />} />

                        {/* Legenda Customizada */}
                        <Legend 
                          verticalAlign="top" 
                          height={36}
                          formatter={(val) => {
                            if (val === 'maxWeight') return <span className="text-xs text-sky-300 font-bold">Carga Máxima Real (kg)</span>;
                            if (val === 'avgWeight') return <span className="text-xs text-slate-400 font-medium">Carga Média (kg)</span>;
                            return val;
                          }}
                        />

                        {/* Curva de Área & Linha: Carga Máxima (kg) */}
                        <Area
                          yAxisId="weight"
                          type="monotone"
                          dataKey="maxWeight"
                          fill="url(#loadAreaGradient)"
                          stroke="transparent"
                          legendType="none"
                        />
                        <Line 
                          yAxisId="weight"
                          type="monotone" 
                          dataKey="maxWeight" 
                          stroke="#38bdf8" 
                          strokeWidth={3} 
                          dot={{ fill: '#38bdf8', r: 4, stroke: '#0369a1', strokeWidth: 2 }} 
                          activeDot={{ r: 7, fill: '#38bdf8', stroke: '#fff', strokeWidth: 2 }} 
                          name="maxWeight"
                        />

                        {/* Curva Pontilhada: Carga Média de Trabalho */}
                        <Line 
                          yAxisId="weight"
                          type="monotone" 
                          dataKey="avgWeight" 
                          stroke="#94a3b8" 
                          strokeWidth={2} 
                          strokeDasharray="4 4"
                          dot={{ fill: '#94a3b8', r: 2.5 }} 
                          name="avgWeight"
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Painel Diagnóstico de Sobrecarga Progressiva */}
                  <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Activity className={`w-4 h-4 ${
                          kpis.diagnosticType === 'effective' ? 'text-emerald-400' :
                          kpis.diagnosticType === 'pushing' ? 'text-amber-400' :
                          kpis.diagnosticType === 'efficiency' ? 'text-cyan-400' :
                          kpis.diagnosticType === 'plateau' ? 'text-rose-400' : 'text-slate-400'
                        }`} />
                        <span className="text-xs font-bold text-white">
                          Diagnóstico Biomecânico de Sobrecarga:
                        </span>
                      </div>

                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                        kpis.diagnosticType === 'effective' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                        kpis.diagnosticType === 'pushing' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                        kpis.diagnosticType === 'efficiency' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' :
                        kpis.diagnosticType === 'plateau' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' :
                        'bg-slate-800 text-slate-300'
                      }`}>
                        {kpis.diagnosticType === 'effective' ? 'Sobrecarga Efetiva' :
                         kpis.diagnosticType === 'pushing' ? 'Alta Intensidade' :
                         kpis.diagnosticType === 'efficiency' ? 'Eficiência Neuromuscular' :
                         kpis.diagnosticType === 'plateau' ? 'Platô Detectado' : 'Estabilidade'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      {kpis.diagnosticMessage}
                    </p>

                    {/* Sugestão Automatizada para a Próxima Sessão */}
                    {kpis.nextSessionSuggestion && (
                      <div className="pt-2 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <span className="text-slate-400 flex items-center gap-1.5">
                          <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Recomendação p/ próxima sessão:</span>
                        </span>
                        <span className="font-mono font-bold text-emerald-300 bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20">
                          {kpis.nextSessionSuggestion}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="py-14 text-center text-slate-500 text-xs space-y-2">
                  <Dumbbell className="w-8 h-8 mx-auto opacity-30 text-slate-400" />
                  <p>Nenhuma sessão concluída ainda com este exercício.</p>
                  <p className="text-[11px] text-slate-600 max-w-sm mx-auto">
                    Assim que você registrar séries com peso e repetições e finalizar um treino, o gráfico de evolução será preenchido automaticamente!
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsDemoMode(true)}
                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 font-bold transition-all cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ver Demonstração de Progressão</span>
                  </button>
                </div>
              )}
            </div>
          )}


          {/* ============================================================== */}
          {/* 2. VISUALIZAÇÃO: 1RM ESTIMADO + CALCULADORA E META MENSAL      */}
          {/* ============================================================== */}
          {chartView === 'estimated_1rm' && (() => {
            const savedGoalNum = parseDecimalNumber(savedGoal);
            const latestPt = chartData[chartData.length - 1];
            const baseW = latestPt?.bestSetWeight || latestPt?.maxWeight || kpis.prWeight || 0;
            const baseR = latestPt?.bestSetReps || latestPt?.avgReps || 0;
            const epley1RM = computeFormula1RM(baseW, baseR, 'epley');
            const brzycki1RM = computeFormula1RM(baseW, baseR, 'brzycki');
            const activePred1RM = formula1RM === 'epley' ? epley1RM : brzycki1RM;

            return (
              <div className="bg-[#090f1d] border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
                    <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
                      Evolução do 1RM Estimado & Calculadora Preditiva
                    </h3>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setFormula1RM('epley')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        formula1RM === 'epley'
                          ? 'bg-cyan-500 text-slate-950 font-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Fórmula Epley (~{epley1RM}kg)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormula1RM('brzycki')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        formula1RM === 'brzycki'
                          ? 'bg-cyan-500 text-slate-950 font-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Fórmula Brzycki (~{brzycki1RM}kg)
                    </button>
                  </div>
                </div>

                {chartData.length > 0 ? (
                  <div className="space-y-4">
                    <div className="h-64 sm:h-72 w-full min-w-0 overflow-hidden">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 15, right: 20, left: -10, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1f2d47" opacity={0.6} />
                          <XAxis 
                            dataKey="displayDate" 
                            stroke="#64748b" 
                            fontSize={11} 
                            tickLine={false} 
                          />
                          <YAxis 
                            stroke="#64748b" 
                            fontSize={11} 
                            unit="kg"
                            tickLine={false}
                            domain={[
                              (dataMin: number) => Math.max(0, Math.floor(dataMin - 5)),
                              (dataMax: number) => Math.ceil(Math.max(dataMax, savedGoalNum, kpis.pr1RM) + 12),
                            ]}
                          />
                          <Tooltip content={<CustomLoadRpeTooltip />} />
                          <Legend 
                            verticalAlign="top" 
                            height={36}
                            formatter={(val) => {
                              if (val === 'estimated1RM') return <span className="text-xs text-cyan-300 font-bold">1RM Estimado (kg)</span>;
                              if (val === 'maxWeight') return <span className="text-xs text-emerald-300 font-bold">Carga Real Levantada (kg)</span>;
                              return val;
                            }}
                          />
                          {kpis.pr1RM > 0 && (
                            <ReferenceLine 
                              y={kpis.pr1RM} 
                              stroke="#f59e0b" 
                              strokeDasharray="4 4" 
                              strokeWidth={1.5}
                              label={{ 
                                value: `Recorde 1RM: ${kpis.pr1RM}kg`, 
                                fill: '#f59e0b', 
                                fontSize: 10, 
                                position: 'top' 
                              }} 
                            />
                          )}
                          {savedGoalNum > 0 && (
                            <ReferenceLine 
                              y={savedGoalNum} 
                              stroke="#10b981" 
                              strokeDasharray="3 3" 
                              strokeWidth={2}
                              label={{ 
                                value: `Meta Próx. Mês: ${savedGoalNum}kg`, 
                                fill: '#10b981', 
                                fontSize: 10, 
                                position: 'insideBottomRight' 
                              }} 
                            />
                          )}
                          <Line 
                            type="monotone" 
                            dataKey="estimated1RM" 
                            stroke="#06b6d4" 
                            strokeWidth={3} 
                            dot={{ fill: '#06b6d4', r: 4, stroke: '#0891b2', strokeWidth: 2 }} 
                            activeDot={{ r: 7, fill: '#06b6d4', stroke: '#fff', strokeWidth: 2 }} 
                          />
                          <Line 
                            type="monotone" 
                            dataKey="maxWeight" 
                            stroke="#10b981" 
                            strokeWidth={2} 
                            strokeDasharray="5 5"
                            dot={{ fill: '#10b981', r: 3 }} 
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Resumo Preditivo Epley vs Brzycki & Meta Mensal */}
                    <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center text-xs">
                      <div className="flex items-center gap-2.5">
                        <Calculator className="w-4 h-4 text-cyan-400 shrink-0" />
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-bold block">
                            1RM Preditivo ({formula1RM === 'epley' ? 'Epley' : 'Brzycki'})
                          </span>
                          <span className="font-mono font-black text-sm text-white">
                            ~{activePred1RM} kg <span className="text-[11px] text-slate-400">({baseW}kg × {baseR} reps)</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <Target className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-bold block">
                            Meta de 1RM (Próximo Mês)
                          </span>
                          <span className="font-mono font-black text-sm text-emerald-400">
                            {savedGoalNum > 0
                              ? `${savedGoalNum} kg`
                              : activePred1RM > 0
                              ? `Sugerida: ${Math.round(activePred1RM * 1.05 * 2) / 2} kg (+5%)`
                              : '—'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={activePred1RM <= 0}
                          onClick={() => {
                            if (activePred1RM <= 0) return;
                            const nextTarget = (Math.round(activePred1RM * 1.05 * 2) / 2).toString();
                            safeStorage.set(goalKey, nextTarget);
                            setSavedGoal(nextTarget);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/30 font-bold text-xs cursor-pointer transition-colors"
                        >
                          {activePred1RM > 0
                            ? `Definir Meta +5% (${Math.round(activePred1RM * 1.05 * 2) / 2}kg)`
                            : 'Registre carga para meta'}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-14 text-center text-slate-500 text-xs">
                    <Dumbbell className="w-8 h-8 mx-auto mb-2 opacity-30 text-slate-400" />
                    <p>Nenhuma sessão concluída ainda com este exercício.</p>
                  </div>
                )}
              </div>
            );
          })()}

          {/* ============================================================== */}
          {/* 3. VISUALIZAÇÃO: VOLUME DE CARGA TOTAL (KG)                     */}
          {/* ============================================================== */}
          {chartView === 'volume' && (
            <div className="bg-[#090f1d] border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
                    Volume de Carga Total ao Longo das Sessões (kg movimentados)
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-emerald-400 font-bold">
                  Volume Load = Séries × Reps × Peso
                </span>
              </div>

              {chartData.length > 0 ? (
                <div className="h-64 sm:h-72 w-full min-w-0 overflow-hidden">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 15, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1f2d47" opacity={0.6} />
                      <XAxis 
                        dataKey="displayDate" 
                        stroke="#64748b" 
                        fontSize={11} 
                        tickLine={false} 
                      />
                      <YAxis 
                        stroke="#64748b" 
                        fontSize={11} 
                        unit="kg"
                        tickLine={false}
                        domain={[0, 'auto']}
                      />
                      <Tooltip content={<CustomLoadRpeTooltip />} />
                      <Legend 
                        verticalAlign="top" 
                        height={36}
                        formatter={() => <span className="text-xs text-emerald-300 font-bold">Volume Total por Sessão (kg)</span>}
                      />
                      <Bar 
                        dataKey="totalVolume" 
                        fill="#10b981" 
                        radius={[8, 8, 0, 0]} 
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="py-14 text-center text-slate-500 text-xs">
                  <Dumbbell className="w-8 h-8 mx-auto mb-2 opacity-30 text-slate-400" />
                  <p>Nenhuma sessão concluída ainda com este exercício.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
