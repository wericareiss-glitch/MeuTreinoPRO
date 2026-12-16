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
import { 
  ResponsiveContainer, 
  LineChart, 
  Line, 
  BarChart, 
  Bar, 
  ScatterChart,
  Scatter,
  ZAxis,
  ReferenceLine,
  XAxis, 
  YAxis, 
  Tooltip, 
  Legend, 
  CartesianGrid 
} from 'recharts';
import { WorkoutSessionSummary } from '../types/workout';
import { calculate1RM } from '../utils/storage';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';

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
}

export const HomeAnalyticsDashboard: React.FC<HomeAnalyticsDashboardProps> = ({
  sessions,
  onGoToWorkout,
  onOpenAnalyticsModal,
}) => {
  const { t, language, dateLocale, tr } = useI18n();
  const { isLight } = useTheme();
  // Lista de todos os exercícios registrados em sessões concluídas (normalizados sem duplicatas por caixa)
  const loggedExercises = useMemo(() => {
    const map = new Map<string, { displayName: string; count: number; lastDate: string }>();
    sessions.forEach((s) => {
      (s.completedExercises || []).forEach((ex) => {
        const cleanName = ex.name?.trim();
        if (cleanName && Array.isArray(ex.sets) && ex.sets.length > 0) {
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
    if (loggedExercises.length > 0 && !loggedExercises.includes(selectedExercise) && !showDemoData) {
      setSelectedExercise(loggedExercises[0]);
    }
  }, [loggedExercises, selectedExercise, showDemoData]);

  // Tipo de gráfico ativo: 'progression' (1RM e Cargas) | 'monthly' (Volume Mensal)
  const [activeChartType, setActiveChartType] = useState<'progression' | 'monthly'>('progression');

  // Dados sintéticos de demonstração para quando o app ainda está vazio
  const demoProgressionData: ProgressionPoint[] = useMemo(() => [
    { date: '01/Set', fullDate: '01/09/2026', maxWeight: 70, max1RM: 84, volume: 1680, reps: 8 },
    { date: '08/Set', fullDate: '08/09/2026', maxWeight: 72.5, max1RM: 87, volume: 1740, reps: 8 },
    { date: '15/Set', fullDate: '15/09/2026', maxWeight: 75, max1RM: 90, volume: 1800, reps: 8 },
    { date: '22/Set', fullDate: '22/09/2026', maxWeight: 75, max1RM: 90, volume: 1800, reps: 8 },
    { date: '29/Set', fullDate: '29/09/2026', maxWeight: 75, max1RM: 90, volume: 1800, reps: 8 },
    { date: '06/Out', fullDate: '06/10/2026', maxWeight: 77.5, max1RM: 93, volume: 1860, reps: 8 },
    { date: '13/Out', fullDate: '13/10/2026', maxWeight: 80, max1RM: 96, volume: 1920, reps: 8 },
  ], []);

  const demoMonthlyData = useMemo(() => [
    { month: 'Jul/26', volume: 5200, sets: 48, sessionsCount: 4 },
    { month: 'Ago/26', volume: 6800, sets: 60, sessionsCount: 5 },
    { month: 'Set/26', volume: 7220, sets: 64, sessionsCount: 5 },
    { month: 'Out/26', volume: 8400, sets: 72, sessionsCount: 6 },
  ], []);

  // 1. Processamento dos dados de Progressão de Carga e 1RM
  const progressionData: ProgressionPoint[] = useMemo(() => {
    if (showDemoData) {
      return demoProgressionData;
    }
    if (loggedExercises.length === 0) {
      return [];
    }

    const points: ProgressionPoint[] = [];

    // Percorre sessões válidas em ordem cronológica (da mais antiga para a mais recente)
    const sortedSessions = [...sessions]
      .filter((s) => !Number.isNaN(new Date(s.date).getTime()))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const targetNorm = selectedExercise.trim().toLowerCase();

    sortedSessions.forEach((sess) => {
      const matches = (sess.completedExercises || []).filter(
        (ex) => (ex.name || '').trim().toLowerCase() === targetNorm && Array.isArray(ex.sets) && ex.sets.length > 0
      );

      if (matches.length > 0) {
        let maxWeight = 0;
        let max1RM = 0;
        let volume = 0;
        let bestReps = 0;

        matches.forEach((match) => {
          match.sets.forEach((set) => {
            const w = set.weight || 0;
            const r = set.reps || 0;
            volume += w * r;

            if (w > maxWeight || (w === maxWeight && r > bestReps)) {
              maxWeight = w;
              bestReps = r;
            }

            const calc1RM = calculate1RM(w.toString(), r.toString());
            if (calc1RM && calc1RM > max1RM) {
              max1RM = calc1RM;
            }
          });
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
        });
      }
    });

    return points;
  }, [sessions, selectedExercise, loggedExercises.length, showDemoData, demoProgressionData, dateLocale]);

  // 2. Processamento do Volume Total Mensal (Agrupado por Ano/Mês)
  const monthlyData = useMemo(() => {
    if (showDemoData) {
      return demoMonthlyData;
    }
    if (loggedExercises.length === 0) {
      return [];
    }

    const monthMap = new Map<string, { label: string; volume: number; sets: number; sessionsCount: number; timestamp: number }>();

    const targetNorm = selectedExercise.trim().toLowerCase();

    sessions.forEach((sess) => {
      const d = new Date(sess.date);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
      const label = d.toLocaleDateString(dateLocale, { month: 'short', year: '2-digit' });

      // Agrega todas as ocorrências do exercício na sessão
      const matches = (sess.completedExercises || []).filter(
        (ex) => (ex.name || '').trim().toLowerCase() === targetNorm && Array.isArray(ex.sets) && ex.sets.length > 0
      );

      if (matches.length > 0) {
        let exVolume = 0;
        let exSets = 0;

        matches.forEach((match) => {
          exSets += match.sets.length;
          match.sets.forEach((set) => {
            exVolume += (set.weight || 0) * (set.reps || 0);
          });
        });

        const current = monthMap.get(key) || {
          label,
          volume: 0,
          sets: 0,
          sessionsCount: 0,
          timestamp: new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
        };

        current.volume += exVolume;
        current.sets += exSets;
        current.sessionsCount += 1;
        monthMap.set(key, current);
      }
    });

    const list = Array.from(monthMap.values()).sort((a, b) => a.timestamp - b.timestamp);

    return list.map((item) => ({
      month: item.label,
      volume: item.volume,
      sets: item.sets,
      sessionsCount: item.sessionsCount,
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
        totalVolume: 0,
        growthPercent: 0,
        isPlateau: false,
      };
    }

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
        prWeight: progressionData[0]?.maxWeight || 0,
        pr1RM: progressionData[0]?.max1RM || 0,
        totalVolume: progressionData.reduce((acc, p) => acc + p.volume, 0),
        growthPercent: 0,
        isPlateau: false,
      };
    }

    const first = progressionData[0];
    const last = progressionData[progressionData.length - 1];
    const prWeight = Math.max(...progressionData.map((p) => p.maxWeight));
    const pr1RM = Math.max(...progressionData.map((p) => p.max1RM));
    const totalVolume = progressionData.reduce((acc, p) => acc + p.volume, 0);

    const growthPercent = first.maxWeight > 0
      ? Math.round(((last.maxWeight - first.maxWeight) / first.maxWeight) * 100)
      : 0;

    // Detecção de Estagnação (Bug #28): ignora exercícios peso-corporal (0kg) e verifica se houve ganho em carga, 1RM ou repetições
    const recent = progressionData.slice(-3);
    const isPlateau =
      recent.length >= 3 &&
      last.maxWeight > 0 &&
      recent.every((p) => p.maxWeight === recent[0].maxWeight) &&
      recent[2].max1RM <= recent[0].max1RM &&
      recent[2].reps <= recent[0].reps;

    if (isPlateau) {
      return {
        status: 'plateau' as const,
        badgeTitle: tr('⚠️ Estagnação de Força Detectada', '⚠️ Strength Plateau Detected', '⚠️ Estancamiento de Fuerza Detectado'),
        message: tr(
          `Carga travada em ${last.maxWeight}kg nas últimas ${recent.length} sessões sem aumento de repetições. Intervenção sugerida: realize um microciclo de deload (-10% a -15% volume), alterne para uma faixa de repetições mais baixa ou varie o ângulo de pegada.`,
          `Load stalled at ${last.maxWeight}kg for the last ${recent.length} sessions with no rep increase. Suggested action: run a deload week (-10% to -15% volume), switch to a lower rep range, or vary grip/angle.`,
          `Carga estancada en ${last.maxWeight}kg en las últimas ${recent.length} sesiones sin aumento de repeticiones. Sugerencia: realiza un microciclo de descarga (-10% a -15% volumen) o cambia el rango de repeticiones.`
        ),
        color: 'amber',
        prWeight,
        pr1RM,
        totalVolume,
        growthPercent,
        isPlateau: true,
      };
    }

    const weightGain = Math.round((last.maxWeight - first.maxWeight) * 10) / 10;
    if (weightGain > 0) {
      return {
        status: 'progressing' as const,
        badgeTitle: tr('🚀 Sobrecarga Progressiva Ativa', '🚀 Active Progressive Overload', '🚀 Sobrecarga Progresiva Activa'),
        message: tr(
          `Evolução sólida de +${weightGain}kg (+${growthPercent}%) desde o início. O estímulo adaptativo está ocorrendo conforme o planejado. Continue incrementando 2.5% a 5% ao atingir o teto de repetições.`,
          `Solid gain of +${weightGain}kg (+${growthPercent}%) since start. Adaptation is on track. Keep adding 2.5%–5% when you hit the top of your rep range.`,
          `Evolución sólida de +${weightGain}kg (+${growthPercent}%) desde el inicio. El estímulo progresa según lo planeado. Sigue aumentando 2.5% a 5% al alcanzar el tope de repeticiones.`
        ),
        color: 'emerald',
        prWeight,
        pr1RM,
        totalVolume,
        growthPercent,
        isPlateau: false,
      };
    }

    return {
      status: 'consolidating' as const,
      badgeTitle: tr('⚡ Adaptação Neural & Consolidando Cargas', '⚡ Neural Adaptation & Load Consolidation', '⚡ Adaptación Neural y Consolidación'),
      message: tr(
        'Carga estável com acúmulo de repetições e volume. Busque adicionar +1 repetição na primeira série para engatilhar a próxima sobrecarga.',
        'Stable load while building reps and volume. Aim to add +1 rep on the first set to trigger your next progression.',
        'Carga estable acumulando repeticiones y volumen. Busca añadir +1 repetición en la primera serie para activar la próxima sobrecarga.'
      ),
      color: 'teal',
      prWeight,
      pr1RM,
      totalVolume,
      growthPercent,
      isPlateau: false,
    };
  }, [progressionData, tr]);

  const hasRealData = loggedExercises.length > 0;

  return (
    <div className="bg-[#0f172a]/95 border border-[#1f2b42] rounded-3xl p-5 sm:p-7 shadow-2xl space-y-6">
      {/* Header do Dashboard de Analytics */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-400 text-slate-950 font-black shadow-lg shadow-emerald-500/20">
              <TrendingUp className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                {t.analytics.tonnageEvolutionTitle}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {t.analytics.tonnageEvolutionDesc}
              </p>
            </div>
          </div>
        </div>

        {/* Controles de Demonstração / Ação rápida */}
        <div className="flex items-center gap-2 flex-wrap">
          {!hasRealData && (
            <button
              type="button"
              onClick={() => setShowDemoData(!showDemoData)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                showDemoData
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-extrabold shadow-md shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {showDemoData
                ? language === 'en'
                  ? 'Demo Mode (Active)'
                  : language === 'es'
                  ? 'Modo Demo (Activo)'
                  : 'Modo Demonstração (Ativo)'
                : language === 'en'
                ? 'View Sample Data'
                : language === 'es'
                ? 'Ver Datos de Ejemplo'
                : 'Ver Dados Exemplo'}
            </button>
          )}

          {onOpenAnalyticsModal && (
            <button
              type="button"
              onClick={() => onOpenAnalyticsModal(selectedExercise)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#142036] hover:bg-[#1a2d4f] text-sky-300 border border-sky-500/30 flex items-center gap-1.5 transition-colors cursor-pointer"
              title={t.modals.exerciseAnalyticsTitle}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>
                {language === 'en'
                  ? 'Detailed Modal'
                  : language === 'es'
                  ? 'Vista Detallada'
                  : 'Modal Detalhado'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Seletor de Exercício e Alternador de Gráficos */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Dropdown do Exercício */}
        <div className="flex-1 sm:max-w-md">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
            <Dumbbell className="w-3.5 h-3.5 text-emerald-400" />
            <span>{t.modals.exerciseAnalyticsSelect}</span>
          </label>
          <div className="relative">
            <select
              value={selectedExercise}
              onChange={(e) => setSelectedExercise(e.target.value)}
              disabled={!hasRealData && !showDemoData}
              className="w-full bg-[#090f1d] border border-slate-700 hover:border-slate-600 focus:border-emerald-500 rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white focus:outline-none transition-all cursor-pointer shadow-inner"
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
        </div>

        {/* Toggle Tipo de Gráfico */}
        <div className="flex flex-wrap items-center gap-1 bg-[#090f1d] p-1 rounded-2xl border border-slate-800 self-start sm:self-end">
          <button
            type="button"
            onClick={() => setActiveChartType('progression')}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeChartType === 'progression'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-black shadow-md shadow-emerald-500/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>
              {language === 'en'
                ? 'Loads & 1RM'
                : language === 'es'
                ? 'Cargas y 1RM'
                : 'Cargas & 1RM'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveChartType('monthly')}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeChartType === 'monthly'
                ? 'bg-gradient-to-r from-teal-500 to-sky-500 text-slate-950 font-black shadow-md shadow-teal-500/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>
              {language === 'en'
                ? 'Monthly Volume (kg)'
                : language === 'es'
                ? 'Volumen Mensual (kg)'
                : 'Volume Mensal (kg)'}
            </span>
          </button>
        </div>
      </div>

      {/* Cartões de KPIs Rápidos do Exercício Selecionado */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#090f1d] p-3.5 rounded-2xl border border-slate-800 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
            {t.modals.exerciseAnalyticsPR}
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl sm:text-2xl font-black font-mono text-emerald-400">
              {diagnosis.prWeight}
            </span>
            <span className="text-xs text-slate-400 font-mono">kg</span>
          </div>
          <span className="text-[10px] text-slate-500 block mt-0.5">
            {t.analytics.maxLoadLabel}
          </span>
        </div>

        <div className="bg-[#090f1d] p-3.5 rounded-2xl border border-slate-800 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
            {t.modals.exerciseAnalyticsEst1RM}
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl sm:text-2xl font-black font-mono text-sky-400">
              {diagnosis.pr1RM}
            </span>
            <span className="text-xs text-slate-400 font-mono">kg</span>
          </div>
          <span className="text-[10px] text-slate-500 block mt-0.5">
            1RM (1 rep)
          </span>
        </div>

        <div className="bg-[#090f1d] p-3.5 rounded-2xl border border-slate-800 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
            {t.modals.exerciseAnalyticsTotalVol}
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl sm:text-2xl font-black font-mono text-teal-300">
              {diagnosis.totalVolume.toLocaleString(dateLocale)}
            </span>
            <span className="text-xs text-slate-400 font-mono">kg</span>
          </div>
          <span className="text-[10px] text-slate-500 block mt-0.5">
            {t.analytics.setsSeriesLabel} × {t.colReps} × kg
          </span>
        </div>

        <div className="bg-[#090f1d] p-3.5 rounded-2xl border border-slate-800 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
            {language === 'en'
              ? 'Load Progression'
              : language === 'es'
              ? 'Evolución de Carga'
              : 'Evolução de Carga'}
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className={`text-xl sm:text-2xl font-black font-mono ${
              diagnosis.growthPercent > 0 ? 'text-emerald-400' : 'text-slate-300'
            }`}>
              {diagnosis.growthPercent > 0 ? `+${diagnosis.growthPercent}%` : `${diagnosis.growthPercent}%`}
            </span>
          </div>
          <span className="text-[10px] text-slate-500 block mt-0.5">
            {progressionData.length} {t.analytics.sessionsSeriesLabel.toLowerCase()}
          </span>
        </div>
      </div>

      {/* Diagnóstico Biomecânico & Alerta de Estagnação */}
      <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        diagnosis.isPlateau
          ? 'bg-amber-950/20 border-amber-500/40 text-amber-200'
          : diagnosis.status === 'progressing'
          ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
          : 'bg-sky-950/20 border-sky-500/30 text-sky-200'
      }`}>
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-xl shrink-0 mt-0.5 ${
            diagnosis.isPlateau
              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              : diagnosis.status === 'progressing'
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
              : 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
          }`}>
            {diagnosis.isPlateau ? (
              <AlertTriangle className="w-5 h-5" />
            ) : diagnosis.status === 'progressing' ? (
              <Flame className="w-5 h-5 fill-emerald-400" />
            ) : (
              <Sparkles className="w-5 h-5" />
            )}
          </div>
          <div>
            <strong className="text-xs sm:text-sm font-black block mb-0.5">
              {diagnosis.badgeTitle}
            </strong>
            <p className="text-xs leading-relaxed opacity-90">
              {diagnosis.message}
            </p>
          </div>
        </div>

        {diagnosis.isPlateau && (
          <div className="shrink-0">
            <span className="text-[10px] font-mono font-extrabold uppercase px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40">
              {tr('Intervenção Recomendada', 'Action Recommended', 'Intervención Recomendada')}
            </span>
          </div>
        )}
      </div>

      {/* ÁREA GRÁFICA INTERATIVA COM RECHARTS */}
      <div className="bg-[#090f1d] border border-slate-800 rounded-2xl p-4 sm:p-5">
        {!hasRealData && !showDemoData ? (
          <div className="py-14 text-center px-4">
            <div className="w-16 h-16 rounded-3xl bg-slate-800/60 border border-slate-700 flex items-center justify-center mx-auto mb-4 text-slate-500">
              <TrendingUp className="w-8 h-8 opacity-60 text-slate-400" />
            </div>
            <h3 className="text-base font-bold text-white mb-1.5">
              {tr('Nenhum dado de carga registrado ainda', 'No load data recorded yet', 'Aún no hay datos de carga registrados')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-relaxed mb-6">
              {tr(
                'Inicie um treino para registrar cargas e repetições. A curva de progressão e análise de volume mensal serão traçadas automaticamente.',
                'Start a workout to log weights and reps. Your progression curve and monthly volume analysis will be plotted automatically.',
                'Inicia un entreno para registrar cargas y repeticiones. Tu curva de progresión y volumen mensual se trazarán automáticamente.'
              )}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setShowDemoData(true)}
                className="px-5 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer transition-colors"
              >
                {tr('Visualizar Gráficos de Exemplo', 'View Sample Charts', 'Ver Gráficos de Ejemplo')}
              </button>
              {onGoToWorkout && (
                <button
                  type="button"
                  onClick={onGoToWorkout}
                  className="px-5 py-2.5 rounded-xl font-bold text-xs bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-md shadow-emerald-500/20 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                >
                  {tr('Iniciar Treino Agora', 'Start Workout Now', 'Iniciar Entreno Ahora')}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-3 text-xs text-slate-400 font-mono">
              <span className="font-bold text-white">
                {activeChartType === 'progression'
                  ? tr(`Curva de Evolução: ${selectedExercise}`, `Progression Curve: ${selectedExercise}`, `Curva de Evolución: ${selectedExercise}`)
                  : tr(`Volume Total Mensal (kg): ${selectedExercise}`, `Monthly Total Volume (kg): ${selectedExercise}`, `Volumen Mensual Total (kg): ${selectedExercise}`)}
              </span>
              <span>
                {activeChartType === 'monthly'
                  ? tr(`${monthlyData.length} meses registrados`, `${monthlyData.length} months logged`, `${monthlyData.length} meses registrados`)
                  : tr(`${progressionData.length} pontos de dados`, `${progressionData.length} data points`, `${progressionData.length} puntos de datos`)}
              </span>
            </div>

            <div className="h-72 sm:h-80 w-full min-w-0 overflow-hidden">
              {activeChartType === 'progression' ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={progressionData} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isLight ? '#e2e8f0' : '#1f293d'} vertical={false} />
                    <XAxis 
                      dataKey="date" 
                      stroke={isLight ? '#94a3b8' : '#64748b'} 
                      tick={{ fill: isLight ? '#475569' : '#94a3b8', fontSize: 11 }}
                      tickLine={{ stroke: isLight ? '#cbd5e1' : '#334155' }}
                    />
                    <YAxis 
                      stroke={isLight ? '#94a3b8' : '#64748b'} 
                      tick={{ fill: isLight ? '#475569' : '#94a3b8', fontSize: 11 }}
                      tickLine={{ stroke: isLight ? '#cbd5e1' : '#334155' }}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const data = payload[0].payload;
                          return (
                            <div className="bg-[#0b1220] border border-slate-700 p-3 rounded-xl shadow-2xl text-xs font-mono">
                              <span className="text-slate-400 block mb-1 font-sans">{data.fullDate}</span>
                              <div className="space-y-1">
                                <div className="text-emerald-400 font-bold">
                                  {t.analytics.maxLoadLabel}: {data.maxWeight} kg ({data.reps} {t.common.repsShort})
                                </div>
                                <div className="text-sky-400 font-bold">
                                  {t.modals.exerciseAnalyticsEst1RM}: {data.max1RM} kg
                                </div>
                                <div className="text-teal-300">
                                  {t.analytics.totalVolume}: {data.volume.toLocaleString(dateLocale)} kg
                                </div>
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Legend 
                      wrapperStyle={{ paddingTop: 10, fontSize: 12 }} 
                      formatter={(val) => <span className="text-slate-300 font-bold">{val}</span>}
                    />
                    <Line
                      type="monotone"
                      name={`${t.analytics.maxLoadLabel} (kg)`}
                      dataKey="maxWeight"
                      stroke="#10b981"
                      strokeWidth={3}
                      dot={{ r: 4, fill: '#10b981', stroke: isLight ? '#047857' : '#022c22', strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: '#34d399' }}
                    />
                    <Line
                      type="monotone"
                      name={`${t.modals.exerciseAnalyticsEst1RM} (kg)`}
                      dataKey="max1RM"
                      stroke={isLight ? '#0284c7' : '#38bdf8'}
                      strokeWidth={2.5}
                      strokeDasharray="4 4"
                      dot={{ r: 3, fill: isLight ? '#0284c7' : '#38bdf8', stroke: isLight ? '#0369a1' : '#082f49', strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: '#7dd3fc' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isLight ? '#e2e8f0' : '#1f293d'} vertical={false} />
                    <XAxis 
                      dataKey="month" 
                      stroke={isLight ? '#94a3b8' : '#64748b'} 
                      tick={{ fill: isLight ? '#475569' : '#94a3b8', fontSize: 11 }}
                      tickLine={{ stroke: isLight ? '#cbd5e1' : '#334155' }}
                    />
                    <YAxis 
                      stroke={isLight ? '#94a3b8' : '#64748b'} 
                      tick={{ fill: isLight ? '#475569' : '#94a3b8', fontSize: 11 }}
                      tickLine={{ stroke: isLight ? '#cbd5e1' : '#334155' }}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const data = payload[0].payload;
                          return (
                            <div className="bg-[#0b1220] border border-slate-700 p-3 rounded-xl shadow-2xl text-xs font-mono">
                              <span className="text-slate-400 block mb-1 font-sans">{data.month}</span>
                              <div className="space-y-1">
                                <div className="text-teal-400 font-bold">
                                  {t.analytics.totalVolume}: {data.volume.toLocaleString(dateLocale)} kg
                                </div>
                                <div className="text-slate-300">
                                  {t.analytics.setsSeriesLabel}: {data.sets}
                                </div>
                                <div className="text-sky-300">
                                  {t.analytics.sessionsSeriesLabel}: {data.sessionsCount}
                                </div>
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Legend 
                      wrapperStyle={{ paddingTop: 10, fontSize: 12 }} 
                      formatter={(val) => <span className="text-slate-300 font-bold">{val}</span>}
                    />
                    <Bar 
                      dataKey="volume" 
                      name={`${t.analytics.totalVolume} (kg)`} 
                      fill={isLight ? '#0d9488' : '#14b8a6'} 
                      radius={[8, 8, 0, 0]} 
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
