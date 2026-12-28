/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { 
  TrendingUp, 
  Flame, 
  Award, 
  AlertTriangle, 
  Calendar, 
  Dumbbell, 
  Zap, 
  Sparkles,
  BarChart3,
  CheckCircle2,
  RefreshCw,
  ArrowUpRight,
  Info,
  Activity
} from 'lucide-react';
import { NativeLineChart, NativeBarChart } from './common/NativeCharts';
import { WorkoutSessionSummary } from '../types/workout';
import { calculate1RM } from '../utils/storage';
import { isConditioningExercise } from '../utils/conditioningFilter';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';
import { formatWeight, formatWeightDelta, kgToDisplay, useWeightUnit } from '../utils/weightUnit';

interface HomeAnalyticsDashboardProps {
  sessions: WorkoutSessionSummary[];
  onGoToWorkout?: () => void;
  onOpenAnalyticsModal?: (exerciseName: string) => void;
}

interface ProgressionPoint {
  date: string;
  fullDate: string;
  rawDate?: number;
  maxWeight: number;
  max1RM: number;
  volume: number;
  reps: number;
  totalReps: number;
}

export const HomeAnalyticsDashboard: React.FC<HomeAnalyticsDashboardProps> = ({
  sessions,
  onGoToWorkout,
  onOpenAnalyticsModal,
}) => {
  const { t, language, dateLocale, tr } = useI18n();
  const { isLight } = useTheme();
  const [weightUnit] = useWeightUnit();
  // Lista de todos os exercícios registrados em sessões concluídas com ao menos 1 série efetiva (sem duplicatas por caixa)
  const loggedExercises = useMemo(() => {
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
  }, [sessions]);

  // Se o usuário não tiver treinos, podemos oferecer dados de exemplo para demonstração interativa
  const [showDemoData, setShowDemoData] = useState<boolean>(false);

  // Exercício selecionado para análise
  const [selectedExercise, setSelectedExercise] = useState<string>(() => {
    return loggedExercises[0] || 'Supino Reto com Barra';
  });

  // Sai automaticamente do Modo Demonstração assim que existirem dados reais
  React.useEffect(() => {
    if (loggedExercises.length > 0 && showDemoData) {
      setShowDemoData(false);
    }
  }, [loggedExercises.length, showDemoData]);

  // Atualiza exercício selecionado se a lista mudar e o atual não existir
  React.useEffect(() => {
    if (showDemoData) return;
    if (loggedExercises.length === 0) {
      if (selectedExercise !== 'Supino Reto com Barra') {
        setSelectedExercise('Supino Reto com Barra');
      }
      return;
    }
    if (!loggedExercises.includes(selectedExercise)) {
      setSelectedExercise(loggedExercises[0]);
    }
  }, [loggedExercises, selectedExercise, showDemoData]);

  // Tipo de gráfico ativo: 'progression' (1RM e Cargas) | 'monthly' (Volume Mensal)
  const [activeChartType, setActiveChartType] = useState<'progression' | 'monthly'>('progression');

  // Dados sintéticos de demonstração para quando o app ainda está vazio (datas localizadas pelo idioma ativo)
  const demoProgressionData: ProgressionPoint[] = useMemo(() => {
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
  }, [dateLocale]);

  const demoMonthlyData = useMemo(() => {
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
  }, [dateLocale]);

  // Pré-ordena sessões válidas em ordem cronológica uma única vez (evita re-sort ao trocar exercício no seletor)
  const sortedValidSessions = useMemo(() => {
    return [...sessions]
      .filter((s) => !Number.isNaN(new Date(s.date).getTime()))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [sessions]);

  // 1. Processamento dos dados de Progressão de Carga e 1RM
  const progressionData: ProgressionPoint[] = useMemo(() => {
    if (showDemoData) {
      return demoProgressionData;
    }
    if (loggedExercises.length === 0) {
      return [];
    }

    const points: ProgressionPoint[] = [];
    const targetNorm = selectedExercise.trim().toLowerCase();

    sortedValidSessions.forEach((sess) => {
      const matches = (sess.completedExercises || []).filter(
        (ex) => !isConditioningExercise(ex) && (ex.name || '').trim().toLowerCase() === targetNorm && Array.isArray(ex.sets) && ex.sets.length > 0
      );

      if (matches.length > 0) {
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
      }
    });

    return points;
  }, [sortedValidSessions, selectedExercise, loggedExercises.length, showDemoData, demoProgressionData, dateLocale]);

  // 2. Processamento do Volume Total Mensal (Agrupado por Ano/Mês)
  const monthlyData = useMemo(() => {
    if (showDemoData) {
      return demoMonthlyData;
    }
    if (loggedExercises.length === 0) {
      return [];
    }

    const monthMap = new Map<string, { label: string; volume: number; sets: number; sessionsCount: number; totalReps: number; timestamp: number }>();

    const targetNorm = selectedExercise.trim().toLowerCase();

    sessions.forEach((sess) => {
      const d = new Date(sess.date);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
      const label = d.toLocaleDateString(dateLocale, { month: 'short', year: '2-digit' });

      // Agrega todas as ocorrências do exercício na sessão
      const matches = (sess.completedExercises || []).filter(
        (ex) => !isConditioningExercise(ex) && (ex.name || '').trim().toLowerCase() === targetNorm && Array.isArray(ex.sets) && ex.sets.length > 0
      );

      if (matches.length > 0) {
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
      }
    });

    const list = Array.from(monthMap.values()).sort((a, b) => a.timestamp - b.timestamp);

    return list.map((item) => ({
      month: item.label,
      volume: item.volume,
      sets: item.sets,
      sessionsCount: item.sessionsCount,
      totalReps: item.totalReps,
    }));
  }, [sessions, selectedExercise, loggedExercises.length, showDemoData, demoMonthlyData, dateLocale]);

  // 3. Algoritmo de Identificação de Estagnações & Métricas de Performance
  const diagnosis = useMemo(() => {
    if (progressionData.length === 0) {
      return {
        status: 'baseline' as const,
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
        status: 'baseline' as const,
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

    // Detecção de Estagnação: para peso corporal compara repetições; para carga externa compara peso, 1RM e repetições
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
        status: 'plateau' as const,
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
          status: 'progressing' as const,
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
        status: 'consolidating' as const,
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
        status: 'progressing' as const,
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
      status: 'consolidating' as const,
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
  }, [progressionData, tr, weightUnit]);

  const hasRealData = loggedExercises.length > 0;

  return (
    <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-sm space-y-5">
      {/* Header do Dashboard de Analytics */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/75">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
            {t.analytics.tonnageEvolutionTitle}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {t.analytics.tonnageEvolutionDesc}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {!hasRealData && (
            <button
              type="button"
              onClick={() => setShowDemoData(!showDemoData)}
              className={`min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border cursor-pointer active:scale-95 touch-manipulation ${
                showDemoData
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                  : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {showDemoData
                ? language === 'en'
                  ? 'Demo Active'
                  : language === 'es'
                  ? 'Demo Activo'
                  : 'Demo Ativo'
                : language === 'en'
                ? 'View Sample Data'
                : language === 'es'
                ? 'Ver Datos de Ejemplo'
                : 'Ver Exemplo'}
            </button>
          )}

          {onOpenAnalyticsModal && (
            <button
              type="button"
              onClick={() => onOpenAnalyticsModal(selectedExercise)}
              className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation"
              title={t.modals.exerciseAnalyticsTitle}
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {language === 'en'
                  ? 'Detailed View'
                  : language === 'es'
                  ? 'Vista Detallada'
                  : 'Análise Completa'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Seletor de Exercício e Alternador de Gráficos */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex-1 sm:max-w-md">
          <label className="text-[11px] font-semibold text-slate-400 block mb-1.5">
            {t.modals.exerciseAnalyticsSelect}
          </label>
          <select
            value={selectedExercise}
            onChange={(e) => setSelectedExercise(e.target.value)}
            disabled={!hasRealData && !showDemoData}
            className="w-full min-h-[44px] sm:min-h-[40px] bg-[#090f1d] border border-slate-700 hover:border-slate-600 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-[16px] sm:text-sm font-semibold text-white focus:outline-none transition-colors cursor-pointer"
          >
            {hasRealData ? (
              loggedExercises.map((name) => (
                <option key={name} value={name} className="bg-slate-900 text-white">
                  {name}
                </option>
              ))
            ) : (
              <option value="Supino Reto com Barra" className="bg-slate-900 text-white">
                {tr('Supino Reto com Barra (Exemplo)', 'Barbell Bench Press (Sample)', 'Press de Banca con Barra (Ejemplo)')}
              </option>
            )}
          </select>
        </div>

        <div className="flex items-center gap-1 bg-[#090f1d] p-1 rounded-xl border border-slate-800 w-full sm:w-auto sm:self-end">
          <button
            type="button"
            onClick={() => setActiveChartType('progression')}
            className={`flex-1 sm:flex-none min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 touch-manipulation ${
              activeChartType === 'progression'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>
              {diagnosis.isBodyweightOnly
                ? tr('Reps & Sessão', 'Reps & Session', 'Reps y Sesión')
                : language === 'en'
                ? 'Loads & 1RM'
                : language === 'es'
                ? 'Cargas y 1RM'
                : 'Cargas & 1RM'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveChartType('monthly')}
            className={`flex-1 sm:flex-none min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 touch-manipulation ${
              activeChartType === 'monthly'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>
              {diagnosis.isBodyweightOnly
                ? tr('Reps Mensais', 'Monthly Reps', 'Reps Mensuales')
                : language === 'en'
                ? 'Monthly Volume'
                : language === 'es'
                ? 'Volumen Mensual'
                : 'Volume Mensal'}
            </span>
          </button>
        </div>
      </div>

      {/* Faixa Unificada de KPIs do Exercício Selecionado */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-2xl py-3 px-2 text-center">
        <div className="px-2 py-1 min-w-0">
          <span className="text-[11px] font-medium text-slate-400 block truncate">
            {diagnosis.isBodyweightOnly ? tr('PR Reps', 'Rep PR', 'PR Reps') : t.modals.exerciseAnalyticsPR}
          </span>
          <strong className="text-lg sm:text-xl font-extrabold font-mono text-emerald-400 tabular-nums mt-0.5 block">
            {diagnosis.isBodyweightOnly ? `${diagnosis.prReps} reps` : formatWeight(diagnosis.prWeight, weightUnit)}
          </strong>
        </div>

        <div className="px-2 py-1 min-w-0">
          <span className="text-[11px] font-medium text-slate-400 block truncate">
            {diagnosis.isBodyweightOnly ? tr('Melhor Sessão', 'Best Session', 'Mejor Sesión') : t.modals.exerciseAnalyticsEst1RM}
          </span>
          <strong className="text-lg sm:text-xl font-extrabold font-mono text-white tabular-nums mt-0.5 block">
            {diagnosis.isBodyweightOnly ? `${diagnosis.bestSessionReps} reps` : formatWeight(diagnosis.pr1RM, weightUnit)}
          </strong>
        </div>

        <div className="px-2 py-1 min-w-0">
          <span className="text-[11px] font-medium text-slate-400 block truncate">
            {diagnosis.isBodyweightOnly ? tr('Reps Totais', 'Total Reps', 'Reps Totales') : t.modals.exerciseAnalyticsTotalVol}
          </span>
          <strong className="text-lg sm:text-xl font-extrabold font-mono text-slate-100 tabular-nums mt-0.5 block truncate">
            {diagnosis.isBodyweightOnly
              ? `${diagnosis.totalRepsAccumulated.toLocaleString(dateLocale)} reps`
              : `${Math.round(kgToDisplay(diagnosis.totalVolume, weightUnit)).toLocaleString(dateLocale)}${weightUnit}`}
          </strong>
        </div>

        <div className="px-2 py-1 min-w-0">
          <span className="text-[11px] font-medium text-slate-400 block truncate">
            {language === 'en' ? 'Progression' : language === 'es' ? 'Evolución' : 'Evolução'}
          </span>
          <strong className={`text-lg sm:text-xl font-extrabold font-mono tabular-nums mt-0.5 block ${
            diagnosis.growthPercent > 0 ? 'text-emerald-400' : 'text-slate-300'
          }`}>
            {diagnosis.growthPercent > 0 ? `+${diagnosis.growthPercent}%` : `${diagnosis.growthPercent}%`}
          </strong>
        </div>
      </div>

      {/* Diagnóstico Biomecânico & Alerta de Estagnação */}
      <div className={`px-3.5 py-2.5 rounded-xl border flex items-start gap-2.5 ${
        diagnosis.isPlateau
          ? 'bg-amber-500/8 border-amber-500/25 text-amber-200'
          : diagnosis.status === 'progressing'
          ? 'bg-emerald-500/8 border-emerald-500/20 text-emerald-100'
          : 'bg-[#090f1d] border-slate-800/80 text-slate-200'
      }`}>
        <div className={`mt-0.5 shrink-0 ${
          diagnosis.isPlateau
            ? 'text-amber-400'
            : diagnosis.status === 'progressing'
            ? 'text-emerald-400'
            : 'text-slate-400'
        }`}>
          {diagnosis.isPlateau ? (
            <AlertTriangle className="w-4 h-4" />
          ) : diagnosis.status === 'progressing' ? (
            <Flame className="w-4 h-4" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
        </div>
        <div className="min-w-0 text-xs leading-relaxed">
          <strong className="font-bold mr-1.5">{diagnosis.badgeTitle}:</strong>
          <span className="text-slate-300">{diagnosis.message}</span>
        </div>
      </div>

      {/* ÁREA GRÁFICA INTERATIVA NATIVA (SVG) */}
      <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-4 sm:p-5">
        {!hasRealData && !showDemoData ? (
          <div className="py-12 text-center px-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-800/60 border border-slate-700/80 flex items-center justify-center mx-auto mb-4 text-slate-400">
              <TrendingUp className="w-7 h-7 opacity-70" />
            </div>
            <h3 className="text-base font-bold text-white mb-1.5">
              {tr('Nenhum dado de carga registrado ainda', 'No load data recorded yet', 'Aún no hay datos de carga registrados')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-relaxed mb-5">
              {tr(
                'Inicie um treino para registrar cargas e repetições. A curva de progressão e análise de volume mensal serão traçadas automaticamente.',
                'Start a workout to log weights and reps. Your progression curve and monthly volume analysis will be plotted automatically.',
                'Inicia un entreno para registrar cargas y repeticiones. Tu curva de progresión y volumen mensual se trazarán automáticamente.'
              )}
            </p>
            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => setShowDemoData(true)}
                className="min-h-[44px] sm:min-h-[40px] px-4 py-2.5 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer active:scale-95 transition-colors touch-manipulation"
              >
                {tr('Visualizar Exemplo', 'View Sample', 'Ver Ejemplo')}
              </button>
              {onGoToWorkout && (
                <button
                  type="button"
                  onClick={onGoToWorkout}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2.5 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 active:scale-95 transition-colors cursor-pointer touch-manipulation"
                >
                  {tr('Iniciar Treino Agora', 'Start Workout Now', 'Iniciar Entreno Ahora')}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-3 text-xs text-slate-400 font-mono tabular-nums">
              <span className="font-bold text-white">
                {activeChartType === 'progression'
                  ? tr(`Curva de Evolução: ${selectedExercise}`, `Progression Curve: ${selectedExercise}`, `Curva de Evolución: ${selectedExercise}`)
                  : diagnosis.isBodyweightOnly
                  ? tr(`Repetições Mensais: ${selectedExercise}`, `Monthly Reps: ${selectedExercise}`, `Repeticiones Mensuales: ${selectedExercise}`)
                  : tr(`Volume Total Mensal (${weightUnit}): ${selectedExercise}`, `Monthly Total Volume (${weightUnit}): ${selectedExercise}`, `Volumen Mensual Total (${weightUnit}): ${selectedExercise}`)}
              </span>
              <span>
                {activeChartType === 'monthly'
                  ? tr(`${monthlyData.length} meses registrados`, `${monthlyData.length} months logged`, `${monthlyData.length} meses registrados`)
                  : tr(`${progressionData.length} pontos de dados`, `${progressionData.length} data points`, `${progressionData.length} puntos de datos`)}
              </span>
            </div>

            <div className="h-72 sm:h-80 w-full min-w-0">
              {activeChartType === 'progression' ? (
                <NativeLineChart
                  data={progressionData}
                  getXLabel={(d) => d.date}
                  yUnit={diagnosis.isBodyweightOnly ? 'reps' : weightUnit}
                  isLight={isLight}
                  ariaLabel={tr(`Curva de Evolução: ${selectedExercise}`, `Progression Curve: ${selectedExercise}`, `Curva de Evolución: ${selectedExercise}`)}
                  series={
                    diagnosis.isBodyweightOnly
                      ? [
                          {
                            key: 'reps',
                            label: tr('Melhor Série (reps)', 'Best Set (reps)', 'Mejor Serie (reps)'),
                            getValue: (d) => d.reps,
                            color: '#10b981',
                            strokeWidth: 3,
                            dotRadius: 4,
                            dotStroke: isLight ? '#047857' : '#022c22',
                          },
                          {
                            key: 'totalReps',
                            label: tr('Total na Sessão (reps)', 'Session Total (reps)', 'Total en Sesión (reps)'),
                            getValue: (d) => d.totalReps,
                            color: isLight ? '#d97706' : '#f59e0b',
                            strokeWidth: 2.5,
                            dashed: true,
                            dotRadius: 3,
                            dotStroke: isLight ? '#b45309' : '#78350f',
                          },
                        ]
                      : [
                          {
                            key: 'maxWeight',
                            label: `${t.analytics.maxLoadLabel} (${weightUnit})`,
                            getValue: (d) => kgToDisplay(d.maxWeight, weightUnit),
                            color: '#10b981',
                            strokeWidth: 3,
                            dotRadius: 4,
                            dotStroke: isLight ? '#047857' : '#022c22',
                          },
                          {
                            key: 'max1RM',
                            label: `${t.modals.exerciseAnalyticsEst1RM} (${weightUnit})`,
                            getValue: (d) => kgToDisplay(d.max1RM, weightUnit),
                            color: isLight ? '#d97706' : '#f59e0b',
                            strokeWidth: 2.5,
                            dashed: true,
                            dotRadius: 3,
                            dotStroke: isLight ? '#b45309' : '#78350f',
                          },
                        ]
                  }
                  renderTooltip={(data) => (
                    <div className="bg-[#0b1220] border border-slate-700 p-3 rounded-xl shadow-2xl text-xs font-mono tabular-nums min-w-[190px]">
                      <span className="text-slate-400 block mb-1 font-sans">{data.fullDate}</span>
                      {diagnosis.isBodyweightOnly ? (
                        <div className="space-y-1">
                          <div className="text-emerald-400 font-bold">
                            {tr('Melhor Série', 'Best Set', 'Mejor Serie')}: {data.reps} {t.common.repsShort}
                          </div>
                          <div className="text-amber-400 font-bold">
                            {tr('Total na Sessão', 'Session Total', 'Total en Sesión')}: {data.totalReps} {t.common.repsShort}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="text-emerald-400 font-bold">
                            {t.analytics.maxLoadLabel}: {formatWeight(data.maxWeight, weightUnit, { space: true })} ({data.reps} {t.common.repsShort})
                          </div>
                          <div className="text-amber-400 font-bold">
                            {t.modals.exerciseAnalyticsEst1RM}: {formatWeight(data.max1RM, weightUnit, { space: true })}
                          </div>
                          <div className="text-slate-300">
                            {t.analytics.totalVolume}: {Math.round(kgToDisplay(data.volume, weightUnit)).toLocaleString(dateLocale)} {weightUnit}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                />
              ) : (
                <NativeBarChart
                  data={monthlyData}
                  getXLabel={(d) => d.month}
                  getValue={(d) => (diagnosis.isBodyweightOnly ? d.totalReps : Math.round(kgToDisplay(d.volume, weightUnit)))}
                  seriesLabel={
                    diagnosis.isBodyweightOnly
                      ? tr('Reps Totais', 'Total Reps', 'Reps Totales')
                      : `${t.analytics.totalVolume} (${weightUnit})`
                  }
                  yUnit={diagnosis.isBodyweightOnly ? 'reps' : weightUnit}
                  barColor={isLight ? '#059669' : '#10b981'}
                  barHoverColor={isLight ? '#047857' : '#34d399'}
                  isLight={isLight}
                  ariaLabel={
                    diagnosis.isBodyweightOnly
                      ? tr(`Repetições Mensais: ${selectedExercise}`, `Monthly Reps: ${selectedExercise}`, `Repeticiones Mensuales: ${selectedExercise}`)
                      : tr(`Volume Total Mensal: ${selectedExercise}`, `Monthly Total Volume: ${selectedExercise}`, `Volumen Mensual Total: ${selectedExercise}`)
                  }
                  renderTooltip={(data) => (
                    <div className="bg-[#0b1220] border border-slate-700 p-3 rounded-xl shadow-2xl text-xs font-mono tabular-nums min-w-[180px]">
                      <span className="text-slate-400 block mb-1 font-sans">{data.month}</span>
                      <div className="space-y-1">
                        <div className="text-emerald-400 font-bold">
                          {diagnosis.isBodyweightOnly
                            ? `${tr('Reps Totais', 'Total Reps', 'Reps Totales')}: ${data.totalReps.toLocaleString(dateLocale)} ${t.common.repsShort}`
                            : `${t.analytics.totalVolume}: ${Math.round(kgToDisplay(data.volume, weightUnit)).toLocaleString(dateLocale)} ${weightUnit}`}
                        </div>
                        <div className="text-slate-300">
                          {t.analytics.setsSeriesLabel}: {data.sets}
                        </div>
                        <div className="text-amber-300">
                          {t.analytics.sessionsSeriesLabel}: {data.sessionsCount}
                        </div>
                      </div>
                    </div>
                  )}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
