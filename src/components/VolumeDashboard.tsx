/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  LayoutGrid,
  Activity,
  Target,
  Zap,
  Layers,
  X,
} from 'lucide-react';
import { MuscleGroup, LevelOption } from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { getVolumeLandmarks, evaluateVolumeZone } from '../utils/volumeEngine';
import { useI18n, Language } from '../utils/i18n';
import { useTheme } from '../utils/theme';

interface VolumeDashboardProps {
  completedSetsByMuscle: Record<MuscleGroup, number>;
  activeWorkoutMuscles: MuscleGroup[];
  muscleBudgets?: Record<MuscleGroup, number>;
  totalWeeklyBudget?: number;
  userLevel?: LevelOption;
  onOpenVolumeBudget?: () => void;
}

const LOCALIZED_SHORT_NAMES: Record<Language, Record<MuscleGroup, string>> = {
  pt: {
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
  },
  en: {
    quadriceps: 'Quads',
    hamstrings: 'Hams',
    glutes: 'Glutes',
    calves: 'Calves',
    chest: 'Chest',
    back: 'Back',
    shoulders: 'Delts',
    rear_delts: 'Rear D.',
    triceps: 'Triceps',
    biceps: 'Biceps',
    abs: 'Core/Abs',
  },
  es: {
    quadriceps: 'Cuád.',
    hamstrings: 'Isquios',
    glutes: 'Glúteos',
    calves: 'Gemelos',
    chest: 'Pecho',
    back: 'Espalda',
    shoulders: 'Delt.',
    rear_delts: 'Delt. P.',
    triceps: 'Tríceps',
    biceps: 'Bíceps',
    abs: 'Core/Abs',
  },
};

const ALL_MUSCLES = Object.keys(MUSCLE_NAMES) as MuscleGroup[];

export const VolumeDashboard: React.FC<VolumeDashboardProps> = ({
  completedSetsByMuscle,
  activeWorkoutMuscles,
  muscleBudgets,
  totalWeeklyBudget,
  userLevel = 'intermediate',
  onOpenVolumeBudget,
}) => {
  const { t, tr, language } = useI18n();
  const { isLight } = useTheme();
  const [viewMode, setViewMode] = useState<'chart' | 'grid'>('chart');
  const [hoveredMuscle, setHoveredMuscle] = useState<MuscleGroup | null>(null);
  const [pinnedMuscle, setPinnedMuscle] = useState<MuscleGroup | null>(null);

  // Global calculations across all muscle groups based on user's custom budget
  const totalTargetSets =
    totalWeeklyBudget ||
    (muscleBudgets
      ? Object.values(muscleBudgets).reduce((a, b) => a + b, 0)
      : 90);

  const totalCompletedSets = useMemo(
    () => ALL_MUSCLES.reduce((acc, m) => acc + (completedSetsByMuscle[m] || 0), 0),
    [completedSetsByMuscle]
  );

  const globalPercentage =
    totalTargetSets > 0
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
    const shortMap = LOCALIZED_SHORT_NAMES[language] || LOCALIZED_SHORT_NAMES.pt;
    return ALL_MUSCLES.map((muscle) => {
      const sets = completedSetsByMuscle[muscle] || 0;
      const muscleTarget = muscleBudgets?.[muscle] ?? 8;
      const isActive = activeWorkoutMuscles.includes(muscle);
      const landmarks = getVolumeLandmarks(muscle, userLevel);
      const zone = evaluateVolumeZone(sets, landmarks, language);
      const translatedFullName = t.muscles[muscle] || MUSCLE_NAMES[muscle];

      return {
        key: muscle,
        name: shortMap[muscle] || translatedFullName,
        fullName: translatedFullName,
        sets,
        target: muscleTarget,
        isActive,
        landmarks,
        zone,
        statusLabel: zone.badge,
      };
    });
  }, [completedSetsByMuscle, muscleBudgets, activeWorkoutMuscles, userLevel, t.muscles, language]);

  // Native chart Y-axis scale (clean multiples of 4 so gridlines are exact integers)
  const yAxisMax = useMemo(() => {
    const maxDataVal = chartData.reduce(
      (max, item) => Math.max(max, item.sets, item.target),
      0
    );
    const rawMax = Math.max(16, maxDataVal + 2);
    return Math.ceil(rawMax / 4) * 4;
  }, [chartData]);

  const yTicks = useMemo(
    () => [yAxisMax, Math.round(yAxisMax * 0.75), Math.round(yAxisMax * 0.5), Math.round(yAxisMax * 0.25), 0],
    [yAxisMax]
  );

  const inspectedMuscleKey = pinnedMuscle ?? hoveredMuscle;
  const inspectedEntry = useMemo(
    () => chartData.find((d) => d.key === inspectedMuscleKey) || null,
    [chartData, inspectedMuscleKey]
  );
  const inspectedIndex = useMemo(
    () => (inspectedMuscleKey ? chartData.findIndex((d) => d.key === inspectedMuscleKey) : -1),
    [chartData, inspectedMuscleKey]
  );

  const getBarColor = (entry: (typeof chartData)[number]): string => {
    if (entry.zone.zone === 'over_mrv') return '#f43f5e';
    if (entry.zone.zone === 'mav_mrv') return '#f59e0b';
    if (entry.zone.zone === 'mev_mav') return '#10b981';
    if (entry.sets > 0) return '#38bdf8';
    return isLight ? '#cbd5e1' : '#334155';
  };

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
                <span>{tr('Estimulados', 'Trained', 'Entrenados')}</span>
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
          {/* Lightweight Native Bar Chart Container */}
          <div
            className="relative w-full min-w-0 bg-[#0c1220] rounded-xl p-3 sm:p-4 border border-slate-800/80"
            onMouseLeave={() => setHoveredMuscle(null)}
          >
            <div className="flex items-stretch h-[225px] sm:h-[245px]">
              {/* Y-Axis Labels */}
              <div
                aria-hidden="true"
                className="flex flex-col justify-between pr-2 pb-10 pt-2 text-[10px] font-mono tabular-nums text-slate-400 select-none shrink-0 w-7 text-right"
              >
                {yTicks.map((tick) => (
                  <span key={tick} className="leading-none">
                    {tick}
                  </span>
                ))}
              </div>

              {/* Plot Area */}
              <div className="relative flex-1 min-w-0 flex flex-col">
                <div className="relative flex-1 pt-2">
                  {/* Horizontal Dashed Gridlines */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-2 bottom-0 flex flex-col justify-between pointer-events-none"
                  >
                    {yTicks.map((tick) => (
                      <div
                        key={tick}
                        className={`w-full border-t ${
                          tick === 0
                            ? isLight
                              ? 'border-slate-300'
                              : 'border-slate-700'
                            : isLight
                            ? 'border-dashed border-slate-200'
                            : 'border-dashed border-slate-800/90'
                        }`}
                      />
                    ))}
                  </div>

                  {/* Interactive Columns */}
                  <div
                    role="list"
                    aria-label={t.volume.dashboardTitle}
                    className="relative z-10 h-full grid grid-cols-11 gap-1 sm:gap-2 items-end px-0.5"
                  >
                    {chartData.map((entry) => {
                      const barHeightPct = Math.min(100, (entry.sets / yAxisMax) * 100);
                      const targetLinePct =
                        entry.target > 0 ? Math.min(100, (entry.target / yAxisMax) * 100) : null;
                      const isInspected = inspectedMuscleKey === entry.key;
                      const fillColor = getBarColor(entry);

                      return (
                        <button
                          key={entry.key}
                          type="button"
                          role="listitem"
                          onMouseEnter={() => setHoveredMuscle(entry.key)}
                          onFocus={() => setHoveredMuscle(entry.key)}
                          onBlur={() => setHoveredMuscle((curr) => (curr === entry.key ? null : curr))}
                          onClick={() =>
                            setPinnedMuscle((curr) => (curr === entry.key ? null : entry.key))
                          }
                          aria-label={`${entry.fullName}: ${entry.sets} / ${entry.target} ${t.common.setsShort} (${entry.zone.badge})`}
                          aria-pressed={pinnedMuscle === entry.key}
                          className={`group relative h-full flex flex-col justify-end items-center rounded-t-lg transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
                            isInspected ? 'bg-sky-500/10' : 'hover:bg-sky-500/5'
                          }`}
                        >
                          {/* Target budget tick marker */}
                          {targetLinePct !== null && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0.5 sm:inset-x-1 border-t border-dashed border-slate-400/55 pointer-events-none z-20"
                              style={{ bottom: `${targetLinePct}%` }}
                            />
                          )}

                          {/* Numeric count above bar */}
                          {entry.sets > 0 && (
                            <span
                              aria-hidden="true"
                              className={`text-[9px] sm:text-[10px] font-mono font-bold tabular-nums mb-0.5 leading-none transition-opacity ${
                                isInspected ? 'text-white opacity-100' : 'text-slate-300 opacity-85'
                              }`}
                            >
                              {entry.sets}
                            </span>
                          )}

                          {/* Vertical Bar */}
                          <div
                            className="w-full max-w-[26px] rounded-t-md transition-all duration-500 ease-out"
                            style={{
                              height: entry.sets > 0 ? `${Math.max(4, barHeightPct)}%` : '3px',
                              backgroundColor: fillColor,
                              opacity: entry.isActive || isInspected ? 1 : 0.85,
                              boxShadow: entry.isActive
                                ? `inset 0 0 0 1.5px ${isLight ? '#0284c7' : '#e0f2fe'}`
                                : undefined,
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* X-Axis Short Labels */}
                <div className="h-10 grid grid-cols-11 gap-1 sm:gap-2 px-0.5 pt-2">
                  {chartData.map((entry) => {
                    const isInspected = inspectedMuscleKey === entry.key;
                    return (
                      <div
                        key={`label-${entry.key}`}
                        className="relative flex justify-center overflow-visible"
                      >
                        <span
                          className={`text-[9px] sm:text-[10px] font-semibold whitespace-nowrap origin-top-right -rotate-35 sm:-rotate-25 translate-x-1 transition-colors select-none ${
                            isInspected
                              ? 'text-sky-300 font-bold'
                              : entry.isActive
                              ? 'text-slate-200'
                              : 'text-slate-400'
                          }`}
                        >
                          {entry.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Interactive Detail Popover (Desktop Hover / Mobile Tap) */}
            {inspectedEntry && (
              <div
                className={`mt-3 sm:mt-0 sm:absolute sm:top-3 z-30 bg-[#0b1220]/95 border border-sky-500/40 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md text-xs space-y-2 sm:w-[248px] animate-fadeIn ${
                  inspectedIndex >= 6 ? 'sm:left-3' : 'sm:right-3'
                } ${pinnedMuscle ? 'pointer-events-auto' : 'sm:pointer-events-none'}`}
              >
                <div className="font-bold text-white text-sm flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
                  <span className="truncate">{inspectedEntry.fullName}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {inspectedEntry.isActive && (
                      <span className="text-[10px] text-sky-400 font-semibold bg-sky-500/15 px-1.5 py-0.5 rounded border border-sky-500/30">
                        {tr('Treino de Hoje', "Today's Workout", 'Entreno de Hoy')}
                      </span>
                    )}
                    {pinnedMuscle && (
                      <button
                        type="button"
                        onClick={() => setPinnedMuscle(null)}
                        aria-label={tr('Fechar detalhes', 'Close details', 'Cerrar detalles')}
                        className="p-0.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-slate-300 font-mono text-xs flex items-center justify-between">
                  <span>{tr('Séries Concluídas:', 'Completed Sets:', 'Series Completadas:')}</span>
                  <span className="text-base font-extrabold text-white">
                    {inspectedEntry.sets}{' '}
                    <span className="text-slate-500 text-[11px] font-normal">
                      {inspectedEntry.target === 0
                        ? tr('· Excluído', '· Excluded', '· Excluido')
                        : `/ ${inspectedEntry.target}s ${tr('meta', 'target', 'meta')}`}
                    </span>
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-400">
                    {tr('Zona Fisiológica:', 'Physiological Zone:', 'Zona Fisiológica:')}
                  </span>
                  <span className={inspectedEntry.zone.color}>
                    {inspectedEntry.zone.badge}
                  </span>
                </div>
                {/* Landmarks MEV - MAV - MRV */}
                <div className="bg-[#070c17] p-2 rounded-xl border border-slate-800 text-[10px] font-mono grid grid-cols-3 gap-1 text-center">
                  <div>
                    <span className="text-slate-500 block">{tr('MEV Mín.', 'MEV Min.', 'MEV Mín.')}</span>
                    <strong className="text-sky-300">{inspectedEntry.landmarks.mev}s</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{tr('MAV Ótimo', 'MAV Optimal', 'MAV Óptimo')}</span>
                    <strong className="text-emerald-400">
                      {inspectedEntry.landmarks.mavMin}-{inspectedEntry.landmarks.mavMax}s
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{tr('MRV Máx.', 'MRV Max.', 'MRV Máx.')}</span>
                    <strong className="text-rose-400">{inspectedEntry.landmarks.mrv}s</strong>
                  </div>
                </div>
                <p className="text-[10px] text-slate-400 leading-tight italic pt-0.5">
                  {inspectedEntry.zone.recommendation}
                </p>
              </div>
            )}

            {!inspectedEntry && (
              <p className="text-[10px] text-slate-500 text-center mt-1 sm:hidden">
                {tr(
                  'Toque em qualquer barra para ver metas MEV / MAV / MRV',
                  'Tap any bar to inspect MEV / MAV / MRV targets',
                  'Toca cualquier barra para ver metas MEV / MAV / MRV'
                )}
              </p>
            )}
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
              <span className="flex items-center gap-1.5">
                <span className="w-3 border-t border-dashed border-slate-400" />
                <span className="text-slate-400">{tr('Meta', 'Target', 'Meta')}</span>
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
                      className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0"
                      title={tr('No treino de hoje', "In today's workout", 'En el entreno de hoy')}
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
                      ? tr('Ótimo', 'Optimal', 'Óptimo')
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
