/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  TrendingUp,
  Award,
  AlertTriangle,
  Dumbbell,
  BarChart3,
  Info,
  Sparkles,
} from 'lucide-react';
import { WorkoutSessionSummary, Exercise } from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { getStoredCustomExercises } from '../utils/exerciseFilters';
import { safeStorage } from '../utils/storage';
import { isConditioningExercise } from '../utils/conditioningFilter';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import {
  buildSimulatedProgression,
  computeExerciseKpis,
  extractExerciseProgression,
} from './analytics/analyticsHelpers';
import { ExerciseProgressCharts } from './analytics/ExerciseProgressCharts';

interface ExerciseAnalyticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: WorkoutSessionSummary[];
  initialExerciseName?: string;
  userId?: string;
}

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

  const exercisesWithData = useMemo(() => {
    const map = new Map<string, string>();
    sessions.forEach((s) => {
      (s.completedExercises || []).forEach((e) => {
        if (isConditioningExercise(e)) return;
        const hasWorkingSets = Array.isArray(e.sets) && e.sets.some((set) => set.setType !== 'warmup');
        if (!hasWorkingSets) return;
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

  const [selectedExerciseName, setSelectedExerciseName] = useState<string>(() => {
    if (initialExerciseName) return initialExerciseName;
    if (exercisesWithData.length > 0) return exercisesWithData[0];
    return allExercises[0]?.name || 'Agachamento Hack Guiado';
  });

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

  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);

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

  const realChartData = useMemo(
    () => extractExerciseProgression(sessions, selectedExerciseName, formula1RM),
    [sessions, selectedExerciseName, formula1RM]
  );

  const simulatedData = useMemo(
    () => buildSimulatedProgression(formula1RM),
    [formula1RM]
  );

  const chartData = useMemo(
    () => (isDemoMode ? simulatedData : realChartData),
    [isDemoMode, simulatedData, realChartData]
  );

  const kpis = useMemo(
    () => computeExerciseKpis(chartData, tr),
    [chartData, tr]
  );

  const handleSaveGoal = (nextTarget: string) => {
    safeStorage.set(goalKey, nextTarget);
    setSavedGoal(nextTarget);
  };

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
                className="w-full bg-[#090f1d] border border-slate-700 hover:border-slate-600 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-semibold text-white focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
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
              <span className="text-[11px] font-medium text-slate-400 block truncate">
                {kpis.isBodyweightOnly ? tr('Reps Totais', 'Total Reps', 'Reps Totales') : t.modals.exerciseAnalyticsTotalVol}
              </span>
              <strong className="text-base sm:text-lg font-extrabold font-mono text-white block mt-0.5 tabular-nums truncate">
                {kpis.isBodyweightOnly
                  ? `${kpis.totalRepsAccumulated.toLocaleString(dateLocale)} reps`
                  : kpis.totalVolumeAccumulated > 0
                  ? `${kpis.totalVolumeAccumulated.toLocaleString(dateLocale)}kg`
                  : '—'}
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
                  {kpis.isBodyweightOnly
                    ? tr(
                        'As repetições deste exercício de peso corporal estão estáveis há 3 ou mais sessões consecutivas. Recomendado: reduzir a cadência, incluir pausa isométrica ou adicionar carga leve.',
                        'Reps for this bodyweight exercise have stayed flat for 3+ consecutive sessions. Recommended: slow tempo, add isometric pauses, or introduce light external load.',
                        'Las repeticiones de este ejercicio de peso corporal llevan 3 o más sesiones consecutivas estables. Recomendado: frenar el tempo, añadir pausas isométricas o carga ligera.'
                      )
                    : tr(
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
                <span>{kpis.isBodyweightOnly ? tr('Reps', 'Reps', 'Reps') : tr('Carga (kg)', 'Load (kg)', 'Carga (kg)')}</span>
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
                <span>{kpis.isBodyweightOnly ? tr('Reps Totais', 'Total Reps', 'Reps Totales') : tr('Volume (kg)', 'Volume (kg)', 'Volumen (kg)')}</span>
              </button>
            </div>

            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {chartData.length} {chartData.length === 1 ? tr('sessão', 'session', 'sesión') : tr('sessões', 'sessions', 'sesiones')}
            </span>
          </div>

          <ExerciseProgressCharts
            chartView={chartView}
            chartData={chartData}
            kpis={kpis}
            formula1RM={formula1RM}
            savedGoal={savedGoal}
            isDemoMode={isDemoMode}
            isLight={isLight}
            onSelectFormula1RM={setFormula1RM}
            onSaveGoal={handleSaveGoal}
            onEnableDemoMode={() => setIsDemoMode(true)}
          />
        </div>
      </div>
    </div>
  );
};
