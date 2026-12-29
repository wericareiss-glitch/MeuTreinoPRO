/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  LayoutGrid,
  Activity,
} from 'lucide-react';
import {
  MuscleGroup,
  LevelOption,
  GeneratedWorkoutRoutine,
  WorkoutSessionSummary,
  WorkoutItem,
  WorkoutLogs,
} from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import {
  getVolumeLandmarks,
  evaluateVolumeZone,
  computeWeeklyFractionalVolume,
  formatFractionalSets,
} from '../utils/volumeEngine';
import { useI18n, Language } from '../utils/i18n';
import { useTheme } from '../utils/theme';
import { soundManager } from '../utils/audio';
import { VolumeChartEntry } from './volumeDashboard/types';
import { VolumeMuscleInspector } from './volumeDashboard/VolumeMuscleInspector';
import { VolumeGridView } from './volumeDashboard/VolumeGridView';

interface VolumeDashboardProps {
  completedSetsByMuscle: Record<MuscleGroup, number>;
  activeWorkoutMuscles: MuscleGroup[];
  routines?: GeneratedWorkoutRoutine[];
  sessions?: WorkoutSessionSummary[];
  activeWorkoutItems?: WorkoutItem[];
  activeWorkoutLogs?: WorkoutLogs;
  muscleBudgets?: Record<MuscleGroup, number>;
  totalWeeklyBudget?: number;
  userLevel?: LevelOption;
  onOpenVolumeBudget?: () => void;
  onAdjustRoutineItemSets?: (routineId: string, itemId: string, delta: number) => void;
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
  routines = [],
  sessions = [],
  activeWorkoutItems,
  activeWorkoutLogs,
  muscleBudgets,
  totalWeeklyBudget,
  userLevel = 'intermediate',
  onOpenVolumeBudget,
  onAdjustRoutineItemSets,
}) => {
  const { t, tr, language } = useI18n();
  const { isLight } = useTheme();
  const [viewMode, setViewMode] = useState<'chart' | 'grid'>('chart');
  const [countMode, setCountMode] = useState<'direct' | 'effective'>('effective');
  const [hoveredMuscle, setHoveredMuscle] = useState<MuscleGroup | null>(null);
  const [pinnedMuscle, setPinnedMuscle] = useState<MuscleGroup | null>(null);

  const fractionalByMuscle = useMemo(
    () =>
      computeWeeklyFractionalVolume(routines, sessions, {
        activeItems: activeWorkoutItems,
        activeLogs: activeWorkoutLogs,
      }),
    [routines, sessions, activeWorkoutItems, activeWorkoutLogs]
  );

  // Global calculations across all muscle groups based on user's custom budget
  const totalTargetSets =
    totalWeeklyBudget ||
    (muscleBudgets
      ? Object.values(muscleBudgets).reduce((a, b) => a + b, 0)
      : 90);

  const totalCompletedDirectSets = useMemo(
    () => ALL_MUSCLES.reduce((acc, m) => acc + (completedSetsByMuscle[m] || 0), 0),
    [completedSetsByMuscle]
  );

  const totalCompletedIndirectSets = useMemo(
    () =>
      Math.round(
        ALL_MUSCLES.reduce((acc, m) => acc + (fractionalByMuscle[m]?.realizedIndirect || 0), 0) * 2
      ) / 2,
    [fractionalByMuscle]
  );

  const globalPercentage =
    totalTargetSets > 0
      ? Math.min(100, Math.round((totalCompletedDirectSets / totalTargetSets) * 100))
      : 0;

  const activeMusclesCount = useMemo(
    () => ALL_MUSCLES.filter((m) => (muscleBudgets?.[m] ?? 8) > 0).length,
    [muscleBudgets]
  );

  const getCycleStatus = (pct: number) => {
    if (pct === 0) {
      return {
        title: language === 'en' ? 'Start of Week' : language === 'es' ? 'Inicio de la Semana' : 'Início da Semana',
        desc: language === 'en' ? 'No sets logged yet' : language === 'es' ? 'Aún no hay series registradas' : 'Nenhuma série registrada ainda',
        badge: 'text-slate-400',
      };
    }
    if (pct < 30) {
      return {
        title: language === 'en' ? 'Initial Accumulation' : language === 'es' ? 'Acumulación Inicial' : 'Fase de Acúmulo Inicial',
        desc: language === 'en' ? 'Building minimum effective volume' : language === 'es' ? 'Construyendo volumen mínimo efectivo' : 'Construindo volume mínimo efetivo',
        badge: 'text-slate-300',
      };
    }
    if (pct < 70) {
      return {
        title: language === 'en' ? 'Optimal Adaptive Range' : language === 'es' ? 'Rango Adaptativo Óptimo' : 'Faixa Adaptativa Ótima',
        desc: language === 'en' ? 'Hypertrophy stimulus on track' : language === 'es' ? 'Estímulo de hipertrofia en curso' : 'Estímulo de hipertrofia em andamento',
        badge: 'text-emerald-400',
      };
    }
    if (pct < 100) {
      return {
        title: language === 'en' ? 'Approaching Peak' : language === 'es' ? 'Acercándose al Pico' : 'Aproximação de Pico',
        desc: language === 'en' ? 'Weekly volume nearly complete' : language === 'es' ? 'Volumen semanal casi completo' : 'Volume semanal quase completo',
        badge: 'text-emerald-300',
      };
    }
    return {
      title: language === 'en' ? 'Weekly Goal Reached' : language === 'es' ? 'Meta Semanal Alcanzada' : 'Meta Semanal Atingida',
      desc: language === 'en' ? '100% of weekly sets completed' : language === 'es' ? '100% de las series semanales completadas' : '100% das séries semanais completas',
      badge: 'text-amber-300',
    };
  };

  const cycleStatus = getCycleStatus(globalPercentage);

  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (globalPercentage / 100) * circumference;

  // Dataset with direct, synergist (+0.5x), planned routine volume & MEV/MAV/MRV zones
  const chartData = useMemo(() => {
    const shortMap = LOCALIZED_SHORT_NAMES[language] || LOCALIZED_SHORT_NAMES.pt;
    return ALL_MUSCLES.map((muscle) => {
      const directSets = completedSetsByMuscle[muscle] || 0;
      const frac = fractionalByMuscle[muscle];
      const indirectSets = frac?.realizedIndirect || 0;
      const effectiveSets = Math.round((directSets + indirectSets) * 2) / 2;
      const displaySets = countMode === 'effective' ? effectiveSets : directSets;

      const plannedDirect = frac?.plannedDirect || 0;
      const plannedIndirect = frac?.plannedIndirect || 0;
      const plannedEffective = frac?.plannedEffective || 0;
      const plannedDisplay = countMode === 'effective' ? plannedEffective : plannedDirect;

      const muscleTarget = muscleBudgets?.[muscle] ?? 8;
      const isActive = activeWorkoutMuscles.includes(muscle);
      const landmarks = getVolumeLandmarks(muscle, userLevel);
      const zone = evaluateVolumeZone(displaySets, landmarks, language);
      const plannedZone = evaluateVolumeZone(plannedDisplay, landmarks, language);
      const translatedFullName = t.muscles[muscle] || MUSCLE_NAMES[muscle];

      return {
        key: muscle,
        name: shortMap[muscle] || translatedFullName,
        fullName: translatedFullName,
        sets: displaySets,
        directSets,
        indirectSets,
        effectiveSets,
        plannedDirect,
        plannedIndirect,
        plannedEffective,
        plannedDisplay,
        plannedZone,
        contributors: frac?.contributors || [],
        target: muscleTarget,
        isActive,
        landmarks,
        zone,
        statusLabel: zone.badge,
      };
    });
  }, [
    completedSetsByMuscle,
    fractionalByMuscle,
    countMode,
    muscleBudgets,
    activeWorkoutMuscles,
    userLevel,
    t.muscles,
    language,
  ]);

  const musclesAtTarget = useMemo(
    () => chartData.filter((d) => d.target > 0 && d.sets >= d.target).length,
    [chartData]
  );

  const musclesWithProgress = useMemo(
    () => chartData.filter((d) => d.target > 0 && d.sets > 0).length,
    [chartData]
  );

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

  const getBarColor = (entry: VolumeChartEntry): string => {
    if (entry.zone.zone === 'over_mrv') return '#f43f5e';
    if (entry.zone.zone === 'mav_mrv') return '#f59e0b';
    if (entry.zone.zone === 'mev_mav') return '#10b981';
    if (entry.sets > 0) return '#38bdf8';
    return isLight ? '#cbd5e1' : '#334155';
  };

  const handleAdjustRoutineSet = (
    muscleKey: MuscleGroup,
    routineId: string,
    itemId: string,
    delta: number
  ) => {
    if (!onAdjustRoutineItemSets) return;
    setPinnedMuscle(muscleKey);
    soundManager.vibrate(12);
    onAdjustRoutineItemSets(routineId, itemId, delta);
  };

  return (
    <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-sm mb-6 space-y-5">
      {/* Indicador de Progresso Global */}
      <div className="pb-4 border-b border-slate-800/75 space-y-4">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Left: Circular Progress Ring with % */}
          <div className="flex items-center gap-4 w-full md:w-auto">
            <div className="relative w-16 h-16 sm:w-18 sm:h-18 shrink-0 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 68 68">
                <circle
                  cx="34"
                  cy="34"
                  r={radius}
                  className="stroke-slate-800"
                  strokeWidth="6"
                  fill="transparent"
                />
                <circle
                  cx="34"
                  cy="34"
                  r={radius}
                  className={`transition-colors duration-700 ease-out ${
                    globalPercentage >= 100 ? 'stroke-amber-400' : 'stroke-emerald-400'
                  }`}
                  strokeWidth="6"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  fill="transparent"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-base font-extrabold font-mono tabular-nums text-white">
                  {globalPercentage}%
                </span>
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={`text-xs font-bold ${cycleStatus.badge}`}>
                  {cycleStatus.title}
                </span>
                <span aria-hidden="true" className="text-slate-600 hidden sm:inline">·</span>
                <span className="text-xs text-slate-400 hidden sm:inline">
                  {cycleStatus.desc}
                </span>
              </div>

              <div className="flex items-baseline gap-2 flex-wrap mt-0.5">
                <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-white">
                  {totalCompletedDirectSets}
                </span>
                <span className="text-xs text-slate-400 font-mono tabular-nums">
                  {t.home.microcycleOf}{' '}
                  <strong className="text-slate-200">
                    {totalTargetSets} {t.common.setsShort}
                  </strong>
                </span>
                {countMode === 'effective' && totalCompletedIndirectSets > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-600 text-xs">·</span>
                    <span className="text-[11px] font-mono text-sky-400 tabular-nums">
                      +{formatFractionalSets(totalCompletedIndirectSets)} {tr('sin.', 'syn.', 'sin.')}
                    </span>
                  </>
                )}
              </div>

              <p className="text-xs text-slate-400 mt-0.5 sm:hidden">
                {cycleStatus.desc}
              </p>
            </div>
          </div>

          {/* Right: Unified 3-column summary strip */}
          <div className="grid grid-cols-3 divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-xl py-2 px-1 w-full md:w-auto shrink-0 text-center">
            <div className="px-3">
              <span className="text-[11px] text-slate-400 font-medium block truncate">
                {language === 'en' ? 'At Target' : language === 'es' ? 'En Meta' : 'Na Meta'}
              </span>
              <strong className="text-sm sm:text-base font-extrabold font-mono text-amber-300 tabular-nums mt-0.5 block">
                {musclesAtTarget}<span className="text-[11px] font-normal text-slate-500">/{activeMusclesCount}</span>
              </strong>
            </div>

            <div className="px-3">
              <span className="text-[11px] text-slate-400 font-medium block truncate">
                {tr('Estimulados', 'Trained', 'Entrenados')}
              </span>
              <strong className="text-sm sm:text-base font-extrabold font-mono text-emerald-400 tabular-nums mt-0.5 block">
                {musclesWithProgress}<span className="text-[11px] font-normal text-slate-500">/{activeMusclesCount || ALL_MUSCLES.length}</span>
              </strong>
            </div>

            <div className="px-3">
              <span className="text-[11px] text-slate-400 font-medium block truncate">
                {t.common.today}
              </span>
              <strong className="text-sm sm:text-base font-extrabold font-mono text-white tabular-nums mt-0.5 block">
                {activeWorkoutMuscles.length}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Header & Dual Segmented Switches (Counting Mode + Chart/Grid) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-white tracking-tight">
            {t.volume.dashboardTitle}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {countMode === 'effective'
              ? tr(
                  'Séries diretas (1×) + sinergistas fracionadas (0,5×) · Toque para ajustar rotinas',
                  'Direct sets (1×) + fractional synergists (0.5×) · Tap to adjust routines',
                  'Series directas (1×) + sinergistas fraccionadas (0,5×) · Toca para ajustar rutinas'
                )
              : t.volume.dashboardSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Direct vs Effective (+0.5x Synergists) Toggle */}
          <div className="flex items-center gap-1 bg-[#090f1d] p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setCountMode('direct')}
              className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                countMode === 'direct'
                  ? 'bg-slate-200 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tr('Direto', 'Direct', 'Directo')}
            </button>
            <button
              type="button"
              onClick={() => setCountMode('effective')}
              className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                countMode === 'effective'
                  ? 'bg-sky-400 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tr('Efetivo (+0,5×)', 'Effective (+0.5×)', 'Efectivo (+0,5×)')}
            </button>
          </div>

          {/* Chart vs List Toggle */}
          <div className="flex items-center gap-1 bg-[#090f1d] p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              className={`min-h-[44px] sm:min-h-[34px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                viewMode === 'chart'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>{t.home.tabAnalytics}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`min-h-[44px] sm:min-h-[34px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                viewMode === 'grid'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t.active.viewModeList}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {viewMode === 'chart' ? (
        <div className="space-y-4">
          {/* Lightweight Native Stacked Bar Chart Container */}
          <div
            className="relative w-full min-w-0 bg-[#0c1220] rounded-xl p-3 sm:p-4 border border-slate-800/80"
            onMouseLeave={() => setHoveredMuscle(null)}
          >
            <div className="flex items-stretch h-[225px] sm:h-[245px]">
              {/* Y-Axis Labels */}
              <div
                aria-hidden="true"
                className="flex flex-col justify-between pr-2 pb-10 pt-2 text-[11px] font-mono tabular-nums text-slate-400 select-none shrink-0 w-7 text-right"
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
                    role="group"
                    aria-label={t.volume.dashboardTitle}
                    className="relative z-10 h-full grid grid-cols-11 gap-1 sm:gap-2 items-end px-0.5"
                  >
                    {chartData.map((entry) => {
                      const totalHeightPct = Math.min(100, (entry.sets / yAxisMax) * 100);
                      const directSharePct =
                        entry.sets > 0 ? Math.min(100, (entry.directSets / entry.sets) * 100) : 100;
                      const showSynergistCap = countMode === 'effective' && entry.indirectSets > 0;
                      const targetLinePct =
                        entry.target > 0 ? Math.min(100, (entry.target / yAxisMax) * 100) : null;
                      const isInspected = inspectedMuscleKey === entry.key;
                      const fillColor = getBarColor(entry);

                      return (
                        <button
                          key={entry.key}
                          type="button"
                          onMouseEnter={() => setHoveredMuscle(entry.key)}
                          onFocus={() => setHoveredMuscle(entry.key)}
                          onBlur={() => setHoveredMuscle((curr) => (curr === entry.key ? null : curr))}
                          onClick={() =>
                            setPinnedMuscle((curr) => (curr === entry.key ? null : entry.key))
                          }
                          aria-label={`${entry.fullName}: ${formatFractionalSets(entry.sets)} / ${entry.target} ${t.common.setsShort} (${entry.zone.badge})`}
                          aria-pressed={pinnedMuscle === entry.key}
                          className={`group relative h-full flex flex-col justify-end items-center rounded-t-lg transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 touch-manipulation ${
                            isInspected ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'
                          }`}
                        >
                          {targetLinePct !== null && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0.5 sm:inset-x-1 border-t border-dashed border-slate-400/55 pointer-events-none z-20"
                              style={{ bottom: `${targetLinePct}%` }}
                            />
                          )}

                          {entry.sets > 0 && (
                            <span
                              aria-hidden="true"
                              className={`text-[10px] sm:text-[11px] font-mono font-bold tabular-nums mb-0.5 leading-none transition-opacity ${
                                isInspected ? 'text-white opacity-100' : 'text-slate-300 opacity-85'
                              }`}
                            >
                              {formatFractionalSets(entry.sets)}
                            </span>
                          )}

                          <div
                            className="w-full max-w-[26px] rounded-t-md overflow-hidden flex flex-col justify-end transition-colors duration-500 ease-out"
                            style={{
                              height: entry.sets > 0 ? `${Math.max(4, totalHeightPct)}%` : '3px',
                              backgroundColor: entry.sets === 0 ? fillColor : undefined,
                              opacity: entry.isActive || isInspected ? 1 : 0.88,
                              boxShadow: entry.isActive
                                ? `inset 0 0 0 1.5px ${isLight ? '#059669' : '#a7f3d0'}`
                                : undefined,
                            }}
                          >
                            {showSynergistCap && (
                              <div
                                className="w-full shrink-0"
                                style={{
                                  height: `${Math.max(0, 100 - directSharePct)}%`,
                                  backgroundColor: fillColor,
                                  opacity: 0.45,
                                }}
                              />
                            )}
                            {entry.sets > 0 && (
                              <div
                                className="w-full shrink-0"
                                style={{
                                  height: `${showSynergistCap ? directSharePct : 100}%`,
                                  backgroundColor: fillColor,
                                }}
                              />
                            )}
                          </div>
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
                          className={`text-[11px] font-medium whitespace-nowrap origin-top-right -rotate-35 sm:-rotate-25 translate-x-1 transition-colors select-none ${
                            isInspected
                              ? 'text-emerald-300 font-bold'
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

            {/* Inline Diagnosis & Guided Routine Adjustment Panel */}
            {inspectedEntry ? (
              <VolumeMuscleInspector
                entry={inspectedEntry}
                allowClose={Boolean(pinnedMuscle)}
                canAdjustRoutines={Boolean(onAdjustRoutineItemSets && inspectedEntry.contributors.length > 0)}
                onClose={() => setPinnedMuscle(null)}
                onAdjustRoutineSet={handleAdjustRoutineSet}
              />
            ) : (
              <p className="text-[11px] text-slate-500 text-center mt-2">
                {tr(
                  'Toque em qualquer músculo para ver diagnóstico MEV / MAV / MRV e ajustar séries das rotinas',
                  'Tap any muscle to inspect MEV / MAV / MRV diagnosis and adjust routine sets',
                  'Toca cualquier músculo para ver diagnóstico MEV / MAV / MRV y ajustar series de tus rutinas'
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
              {countMode === 'effective' && (
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#10b981]/45 border border-emerald-400/50" />
                  <span className="text-slate-300">{tr('Sinergista (+0,5×)', 'Synergist (+0.5×)', 'Sinergista (+0,5×)')}</span>
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <span className="w-3 border-t border-dashed border-slate-400" />
                <span className="text-slate-400">{tr('Meta', 'Target', 'Meta')}</span>
              </span>
            </div>
            {onOpenVolumeBudget && (
              <button
                type="button"
                onClick={onOpenVolumeBudget}
                className="min-h-[44px] sm:min-h-[32px] px-2.5 sm:px-0 -mx-2.5 sm:mx-0 rounded-xl text-xs font-semibold text-emerald-400 hover:text-emerald-300 underline underline-offset-2 flex items-center gap-1 cursor-pointer active:scale-95 touch-manipulation"
              >
                {t.volume.clickToEditTarget}
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Detailed Grid View with MEV/MRV, Synergist breakdown & Tap-to-Adjust */
        <VolumeGridView
          chartData={chartData}
          countMode={countMode}
          pinnedMuscle={pinnedMuscle}
          inspectedEntry={inspectedEntry}
          canAdjustRoutines={Boolean(onAdjustRoutineItemSets)}
          onTogglePinned={(muscle) =>
            setPinnedMuscle((curr) => (curr === muscle ? null : muscle))
          }
          onCloseInspector={() => setPinnedMuscle(null)}
          onAdjustRoutineSet={handleAdjustRoutineSet}
        />
      )}
    </div>
  );
};
