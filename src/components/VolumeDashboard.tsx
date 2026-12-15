/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { 
  BarChart3, 
  LayoutGrid, 
  Activity, 
  TrendingUp, 
  Target, 
  CheckCircle, 
  Zap, 
  Layers
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  Cell,
  CartesianGrid,
} from 'recharts';
import { MuscleGroup, LevelOption } from '../types/workout';
import { MUSCLE_NAMES } from '../data/exerciseDatabase';
import { getVolumeLandmarks, evaluateVolumeZone } from '../utils/volumeEngine';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';

interface VolumeDashboardProps {
  completedSetsByMuscle: Record<MuscleGroup, number>;
  activeWorkoutMuscles: MuscleGroup[];
  muscleBudgets?: Record<MuscleGroup, number>;
  totalWeeklyBudget?: number;
  userLevel?: LevelOption;
  onOpenVolumeBudget?: () => void;
}

const SHORT_NAMES: Record<MuscleGroup, string> = {
  quadriceps: 'Quad',
  hamstrings: 'Isquios',
  glutes: 'Glúteos',
  calves: 'Panturr.',
  chest: 'Peitoral',
  back: 'Dorsal',
  shoulders: 'Delt. Lat.',
  rear_delts: 'Delt. Post.',
  triceps: 'Tríceps',
  biceps: 'Bíceps',
  abs: 'Core/Abs',
};

// Periodization classification relative to custom muscle target
function getPeriodizationStatus(sets: number, target: number) {
  if (sets === 0) return { label: 'Sem Estímulo', color: 'text-slate-500' };
  const pct = (sets / target) * 100;
  if (pct < 50) return { label: 'Acúmulo Inicial', color: 'text-sky-400' };
  if (pct < 90) return { label: 'Volume Efetivo', color: 'text-emerald-400' };
  if (pct <= 115) return { label: 'Meta Ótima Atingida', color: 'text-teal-300' };
  return { label: 'Sobretreino / Limite', color: 'text-amber-400' };
}

const ALL_MUSCLES = Object.keys(MUSCLE_NAMES) as MuscleGroup[];

export const VolumeDashboard: React.FC<VolumeDashboardProps> = ({
  completedSetsByMuscle,
  activeWorkoutMuscles,
  muscleBudgets,
  totalWeeklyBudget,
  userLevel = 'intermediate',
  onOpenVolumeBudget,
}) => {
  const { t, language } = useI18n();
  const { isLight } = useTheme();
  const [viewMode, setViewMode] = useState<'chart' | 'grid'>('chart');

  // Global calculations across all muscle groups based on user's custom budget
  const totalTargetSets = totalWeeklyBudget || (
    muscleBudgets
      ? Object.values(muscleBudgets).reduce((a, b) => a + b, 0)
      : 90
  );

  const totalCompletedSets = useMemo(
    () => ALL_MUSCLES.reduce((acc, m) => acc + (completedSetsByMuscle[m] || 0), 0),
    [completedSetsByMuscle]
  );

  const globalPercentage = totalTargetSets > 0 
    ? Math.min(100, Math.round((totalCompletedSets / totalTargetSets) * 100))
    : 0;

  const activeMusclesCount = useMemo(
    () => ALL_MUSCLES.filter((m) => (muscleBudgets?.[m] ?? 8) > 0).length,
    [muscleBudgets]
  );

  const musclesAtTarget = useMemo(
    () =>
      ALL_MUSCLES.filter((m) => {
        const target = muscleBudgets?.[m] ?? 8;
        return target > 0 && (completedSetsByMuscle[m] || 0) >= target;
      }).length,
    [completedSetsByMuscle, muscleBudgets]
  );

  const musclesWithProgress = useMemo(
    () =>
      ALL_MUSCLES.filter((m) => {
        const target = muscleBudgets?.[m] ?? 8;
        return target > 0 && (completedSetsByMuscle[m] || 0) > 0;
      }).length,
    [completedSetsByMuscle, muscleBudgets]
  );

  // Global progress cycle status (localized)
  const getCycleStatus = (pct: number) => {
    if (pct === 0) {
      return {
        title: language === 'en' ? 'Start of Week' : language === 'es' ? 'Inicio de la Semana' : 'Início da Semana',
        desc: language === 'en' ? 'No sets logged yet' : language === 'es' ? 'Aún no hay series registradas' : 'Nenhuma série registrada ainda',
        badge: 'bg-slate-800 text-slate-400',
      };
    }
    if (pct < 30) {
      return {
        title: language === 'en' ? 'Initial Accumulation' : language === 'es' ? 'Acumulación Inicial' : 'Fase de Acúmulo Inicial',
        desc: language === 'en' ? 'Building minimum effective volume' : language === 'es' ? 'Construyendo volumen mínimo efectivo' : 'Construindo volume mínimo efetivo',
        badge: 'bg-sky-500/15 text-sky-400 border border-sky-500/30',
      };
    }
    if (pct < 70) {
      return {
        title: language === 'en' ? 'Optimal Adaptive Range' : language === 'es' ? 'Rango Adaptativo Óptimo' : 'Faixa Adaptativa Ótima',
        desc: language === 'en' ? 'Hypertrophy stimulus on track' : language === 'es' ? 'Estímulo de hipertrofia en curso' : 'Estímulo de hipertrofia máxima em andamento',
        badge: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
      };
    }
    if (pct < 100) {
      return {
        title: language === 'en' ? 'Approaching Peak' : language === 'es' ? 'Acercándose al Pico' : 'Aproximação de Pico',
        desc: language === 'en' ? 'Weekly volume nearly complete' : language === 'es' ? 'Volumen semanal casi completo' : 'Volume semanal quase completo nas séries programadas',
        badge: 'bg-teal-500/15 text-teal-300 border border-teal-500/30',
      };
    }
    return {
      title: language === 'en' ? 'Weekly Goal Reached' : language === 'es' ? 'Meta Semanal Alcanzada' : 'Meta Semanal Atingida',
      desc: language === 'en' ? '100% of weekly sets completed' : language === 'es' ? '100% de las series semanales completadas' : '100% das séries semanais completas',
      badge: 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
    };
  };

  const cycleStatus = getCycleStatus(globalPercentage);

  // SVG circular ring geometry
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (globalPercentage / 100) * circumference;

  // Dataset with user's specific muscle budget & physiological volume landmarks
  const chartData = useMemo(() => {
    return ALL_MUSCLES.map((muscle) => {
      const sets = completedSetsByMuscle[muscle] || 0;
      const muscleTarget = muscleBudgets?.[muscle] ?? 8;
      const isActive = activeWorkoutMuscles.includes(muscle);
      const landmarks = getVolumeLandmarks(muscle, userLevel);
      const zone = evaluateVolumeZone(sets, landmarks);
      const translatedFullName = t.muscles[muscle] || MUSCLE_NAMES[muscle];
      const shortAxisName =
        translatedFullName.length > 10
          ? language === 'pt'
            ? SHORT_NAMES[muscle]
            : `${translatedFullName.slice(0, 9)}.`
          : translatedFullName;

      return {
        key: muscle,
        name: shortAxisName,
        fullName: translatedFullName,
        sets: sets,
        target: muscleTarget,
        isActive,
        landmarks,
        zone,
        statusLabel: zone.badge,
      };
    });
  }, [completedSetsByMuscle, muscleBudgets, activeWorkoutMuscles, userLevel, t.muscles, language]);

  return (
    <div className="bg-[#101828] border border-[#1e2c45] rounded-2xl p-4 sm:p-5 shadow-xl shadow-black/20 mb-6 transition-all">
      {/* =========================================================
          INDICADOR VISUAL DE PROGRESSO GLOBAL (CIRCULAR & LINEAR)
          ========================================================= */}
      <div className="bg-[#0b1220] border border-sky-500/20 rounded-2xl p-4 sm:p-5 mb-5 shadow-lg relative overflow-hidden">
        {/* Subtle background glow */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-sky-500/5 rounded-full blur-3xl pointer-events-none -mr-16 -mt-16" />

        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-5">
          {/* Left: Circular Progress Ring with % */}
          <div className="flex items-center gap-4 w-full md:w-auto">
            <div className="relative w-18 h-18 sm:w-20 sm:h-20 shrink-0 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 68 68">
                {/* Background Track */}
                <circle
                  cx="34"
                  cy="34"
                  r={radius}
                  className="stroke-slate-800"
                  strokeWidth="6"
                  fill="transparent"
                />
                {/* Progress Stroke */}
                <circle
                  cx="34"
                  cy="34"
                  r={radius}
                  className={`transition-all duration-700 ease-out ${
                    globalPercentage >= 100
                      ? 'stroke-amber-400'
                      : globalPercentage >= 50
                      ? 'stroke-emerald-400'
                      : 'stroke-sky-400'
                  }`}
                  strokeWidth="6"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  fill="transparent"
                />
              </svg>

              {/* Inner Center Text */}
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-base sm:text-lg font-black font-mono tabular-nums text-white">
                  {globalPercentage}%
                </span>
                <span className="text-[9px] uppercase font-bold text-slate-400 -mt-0.5">
                  {language === 'en' ? 'Goal' : 'Meta'}
                </span>
              </div>
            </div>

            {/* Title & Overview Metrics */}
            <div>
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${cycleStatus.badge}`}>
                  {cycleStatus.title}
                </span>
                <span className="text-xs text-slate-400 hidden sm:inline">
                  {cycleStatus.desc}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white">
                  {totalCompletedSets}
                </span>
                <span className="text-xs text-slate-400 font-mono">
                  {t.home.microcycleOf}{' '}
                  <strong className="text-slate-200">
                    {totalTargetSets} {t.common.setsShort}
                  </strong>
                </span>
              </div>

              <p className="text-[11px] text-slate-400 mt-0.5 sm:hidden">
                {cycleStatus.desc}
              </p>
            </div>
          </div>

          {/* Right: Key Performance Pillars */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 w-full md:w-auto shrink-0">
            {/* Grupos na Meta */}
            <div className="bg-[#0f172a] p-2.5 rounded-xl border border-slate-800 text-center">
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-semibold mb-0.5">
                <Target className="w-3 h-3 text-amber-400" />
                <span>{language === 'en' ? 'At Target' : language === 'es' ? 'En Meta' : 'Na Meta'}</span>
              </div>
              <div className="text-sm sm:text-base font-black font-mono text-amber-400">
                {musclesAtTarget} <span className="text-[10px] font-normal text-slate-500">/ {activeMusclesCount}</span>
              </div>
            </div>

            {/* Grupos Estimulados */}
            <div className="bg-[#0f172a] p-2.5 rounded-xl border border-slate-800 text-center">
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-semibold mb-0.5">
                <Zap className="w-3 h-3 text-emerald-400" />
                <span>{language === 'en' ? 'Trained' : 'Estimulados'}</span>
              </div>
              <div className="text-sm sm:text-base font-black font-mono text-emerald-400">
                {musclesWithProgress} <span className="text-[10px] font-normal text-slate-500">/ {activeMusclesCount || ALL_MUSCLES.length}</span>
              </div>
            </div>

            {/* Divisão Ativa */}
            <div className="bg-[#0f172a] p-2.5 rounded-xl border border-slate-800 text-center col-span-2 sm:col-span-1">
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-semibold mb-0.5">
                <Layers className="w-3 h-3 text-sky-400" />
                <span>{t.common.today}</span>
              </div>
              <div className="text-sm sm:text-base font-black font-mono text-sky-400">
                {activeWorkoutMuscles.length}{' '}
                <span className="text-[10px] font-normal text-slate-500">
                  {language === 'en' ? 'groups' : 'grupos'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Global Horizontal Progress Bar with Milestones */}
        <div className="mt-4 pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5 font-mono">
            <span>0%</span>
            <span className="text-sky-400">50% MEV ({Math.round(totalTargetSets / 2)}s)</span>
            <span className="text-emerald-400 font-bold">
              100% {t.volume.plannedLabel} ({totalTargetSets} {t.common.setsShort})
            </span>
          </div>

          <div className="w-full h-2 bg-slate-800/90 rounded-full overflow-hidden p-0.5 border border-slate-700/60">
            <div
              className={`h-full rounded-full transition-all duration-700 ease-out ${
                globalPercentage >= 100
                  ? 'bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-400'
                  : globalPercentage >= 50
                  ? 'bg-gradient-to-r from-sky-400 to-emerald-400'
                  : 'bg-gradient-to-r from-sky-500 to-sky-400'
              }`}
              style={{ width: `${globalPercentage}%` }}
            />
          </div>
        </div>
      </div>

        {/* Header & View Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-white tracking-wider uppercase flex items-center gap-2">
              <span>{t.volume.dashboardTitle}</span>
            </h2>
            <p className="text-[11px] text-slate-400">
              {t.volume.dashboardSubtitle}
            </p>
          </div>
        </div>

        {/* Segmented Controller */}
        <div className="flex items-center gap-1 bg-[#0b1120] p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('chart')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              viewMode === 'chart'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{t.home.tabAnalytics}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{t.active.viewModeList}</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {viewMode === 'chart' ? (
        <div className="space-y-4">
          {/* Recharts Bar Chart Container */}
          <div className="w-full min-w-0 overflow-hidden h-[260px] sm:h-[280px] bg-[#0c1220] rounded-xl p-3 border border-slate-800/80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 20, right: 12, left: -18, bottom: 25 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={isLight ? '#e2e8f0' : '#1e293b'}
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  stroke={isLight ? '#94a3b8' : '#64748b'}
                  tick={{ fill: isLight ? '#475569' : '#94a3b8', fontSize: 11, fontWeight: 600 }}
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  tickLine={false}
                />
                <YAxis
                  stroke={isLight ? '#94a3b8' : '#64748b'}
                  tick={{ fill: isLight ? '#475569' : '#94a3b8', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                  domain={[0, (dataMax: number) => Math.max(18, Math.ceil((dataMax + 2) / 2) * 2)]}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(56, 189, 248, 0.06)' }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      const sets = data.sets;
                      const target = data.target ?? 8;
                      const landmarks = data.landmarks;
                      const zone = data.zone;

                      return (
                        <div className="bg-[#0b1220] border border-sky-500/40 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md text-xs space-y-2 min-w-[220px]">
                          <div className="font-bold text-white text-sm flex items-center justify-between gap-3 border-b border-slate-800 pb-1.5">
                            <span>{data.fullName}</span>
                            {data.isActive && (
                              <span className="text-[10px] text-sky-400 font-semibold bg-sky-500/15 px-1.5 py-0.5 rounded border border-sky-500/30">
                                Treino de Hoje
                              </span>
                            )}
                          </div>
                          <div className="text-slate-300 font-mono text-xs flex items-center justify-between">
                            <span>Séries Concluídas:</span>
                            <span className="text-base font-extrabold text-white">
                              {sets}{' '}
                              <span className="text-slate-500 text-[11px] font-normal">
                                {target === 0 ? '· Excluído' : `/ ${target}s meta`}
                              </span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-slate-400">Zona Fisiológica:</span>
                            <span className={zone.color}>
                              {zone.badge}
                            </span>
                          </div>
                          {/* Landmarks MEV - MAV - MRV */}
                          <div className="bg-[#070c17] p-2 rounded-xl border border-slate-800 text-[10px] font-mono grid grid-cols-3 gap-1 text-center">
                            <div>
                              <span className="text-slate-500 block">MEV Mín.</span>
                              <strong className="text-sky-300">{landmarks.mev}s</strong>
                            </div>
                            <div>
                              <span className="text-slate-500 block">MAV Ótimo</span>
                              <strong className="text-emerald-400">{landmarks.mavMin}-{landmarks.mavMax}s</strong>
                            </div>
                            <div>
                              <span className="text-slate-500 block">MRV Máx.</span>
                              <strong className="text-rose-400">{landmarks.mrv}s</strong>
                            </div>
                          </div>
                          <p className="text-[10px] text-slate-400 leading-tight italic pt-0.5">
                            {zone.recommendation}
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />

                {/* Bars with dynamic physiological landmark colors (MEV, MAV, MRV) */}
                <Bar
                  dataKey="sets"
                  radius={[6, 6, 2, 2]}
                  animationDuration={600}
                >
                  {chartData.map((entry) => {
                    let fillColor = isLight ? '#cbd5e1' : '#334155'; // 0 sets
                    if (entry.zone.zone === 'over_mrv') {
                      fillColor = '#f43f5e'; // Rose (Over MRV)
                    } else if (entry.zone.zone === 'mav_mrv') {
                      fillColor = '#f59e0b'; // Amber (MAV to MRV)
                    } else if (entry.zone.zone === 'mev_mav') {
                      fillColor = '#10b981'; // Emerald (Optimal MEV-MAV)
                    } else if (entry.sets > 0) {
                      fillColor = '#38bdf8'; // Sky (Sub-MEV)
                    }

                    return (
                      <Cell
                        key={`cell-${entry.key}`}
                        fill={fillColor}
                        opacity={entry.isActive ? 1 : 0.85}
                        stroke={entry.isActive ? (isLight ? '#0284c7' : '#e0f2fe') : 'transparent'}
                        strokeWidth={entry.isActive ? 1.5 : 0}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Periodization Benchmark Legend with MEV/MAV/MRV */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-400 px-1 pt-1 border-t border-slate-800/60">
            <div className="flex items-center gap-3.5 flex-wrap font-medium">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#38bdf8]" />
                <span className="text-slate-300">{t.volume.statusBelow}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#10b981]" />
                <span className="text-slate-300">{t.volume.statusOptimal}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#f59e0b]" />
                <span className="text-slate-300">{t.volume.statusAbove}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#f43f5e]" />
                <span className="text-slate-300">
                  {language === 'en'
                    ? 'Overreaching (> MRV)'
                    : language === 'es'
                    ? 'Sobreentrenamiento (> MRV)'
                    : 'Sobretreino (> MRV)'}
                </span>
              </span>
            </div>
            {onOpenVolumeBudget && (
              <button
                type="button"
                onClick={onOpenVolumeBudget}
                className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 underline underline-offset-2 flex items-center gap-1 cursor-pointer"
              >
                {t.volume.clickToEditTarget}
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Detailed Grid View with MEV and MRV references */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-2.5">
          {chartData.map((item) => {
            const target = item.target ?? 8;
            const landmarks = item.landmarks;
            const zone = item.zone;
            const pct = Math.min(100, Math.round((item.sets / landmarks.mrv) * 100));

            return (
              <div
                key={item.key}
                className={`rounded-2xl p-3 transition-all border ${
                  item.isActive
                    ? 'bg-[#0d1424] border-sky-500/40 ring-1 ring-sky-500/20'
                    : target === 0
                    ? 'bg-[#0a0f1d]/50 border-slate-800/50 opacity-65'
                    : 'bg-[#0a0f1d] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 mb-1">
                  <span className="truncate pr-1">{item.fullName}</span>
                  {item.isActive && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0 animate-pulse"
                      title="No treino de hoje"
                    />
                  )}
                </div>

                <div className="flex items-baseline justify-between mb-1">
                  <div className="flex items-baseline gap-1">
                    <span className="text-lg font-black font-mono tabular-nums text-white">
                      {item.sets}
                    </span>
                    <span className="text-[10px] font-medium text-slate-500 font-mono">
                      {target === 0
                        ? language === 'en'
                          ? '· Off'
                          : language === 'es'
                          ? '· Excluido'
                          : '· Excluído'
                        : `/ ${target}s`}
                    </span>
                  </div>
                  <span className={`text-[9px] font-bold font-mono px-1.5 py-0.2 rounded ${zone.bgColor} ${zone.color}`}>
                    {target === 0
                      ? 'Off'
                      : zone.zone === 'over_mrv'
                      ? language === 'en'
                        ? 'Over MRV'
                        : language === 'es'
                        ? 'Sobreentreno'
                        : 'Sobretreino'
                      : zone.zone === 'mev_mav'
                      ? language === 'en'
                        ? 'Optimal'
                        : 'Ótimo'
                      : zone.zone === 'mav_mrv'
                      ? language === 'en'
                        ? 'Peak'
                        : 'Pico'
                      : 'Sub-MEV'}
                  </span>
                </div>

                {/* Progress bar relative to MRV */}
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mb-1.5">
                  <div
                    className={`h-full transition-all duration-300 rounded-full ${
                      zone.zone === 'over_mrv'
                        ? 'bg-rose-500'
                        : zone.zone === 'mav_mrv'
                        ? 'bg-amber-400'
                        : zone.zone === 'mev_mav'
                        ? 'bg-emerald-400'
                        : 'bg-sky-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* MEV & MRV range hint */}
                <div className="flex items-center justify-between text-[9px] text-slate-500 font-mono">
                  <span>MEV: {landmarks.mev}s</span>
                  <span className="text-slate-400">MRV: {landmarks.mrv}s</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

