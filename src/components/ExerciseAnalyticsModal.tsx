/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useId } from 'react';
import {
  X,
  TrendingUp,
  Award,
  AlertTriangle,
  Dumbbell,
  BarChart3,
  Info,
  Sparkles,
  Target,
  Check,
  Trash2,
} from 'lucide-react';
import { WorkoutSessionSummary, Exercise } from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { getStoredCustomExercises } from '../utils/exerciseFilters';
import {
  getExerciseGoal,
  formatExerciseGoalLabel,
  EXERCISE_GOALS_UPDATED_EVENT,
} from '../utils/exerciseGoals';
import { parseDecimalNumber } from '../utils/storage';
import { isConditioningExercise } from '../utils/conditioningFilter';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';
import {
  displayToKg,
  formatWeight,
  formatWeightDelta,
  formatWeightValue,
  kgToDisplay,
  useWeightUnit,
} from '../utils/weightUnit';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import {
  buildSimulatedProgression,
  computeExerciseKpis,
  extractExerciseProgression,
} from './analytics/analyticsHelpers';
import { ExerciseProgressCharts } from './analytics/ExerciseProgressCharts';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp } from '../utils/mobileInput';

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
  const titleId = useId();
  const { isLight } = useTheme();
  const [weightUnit] = useWeightUnit();
  const { currentUser, saveUserExerciseGoal, removeUserExerciseGoal } = useAuth();
  const resolvedUserId = userId || currentUser?.id;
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
  const [goalRevision, setGoalRevision] = useState(0);
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [goalWeightInput, setGoalWeightInput] = useState('');
  const [goalRepsInput, setGoalRepsInput] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onGoalsUpdated = () => setGoalRevision((n) => n + 1);
    window.addEventListener(EXERCISE_GOALS_UPDATED_EVENT, onGoalsUpdated);
    return () => window.removeEventListener(EXERCISE_GOALS_UPDATED_EVENT, onGoalsUpdated);
  }, []);

  const currentGoal = useMemo(
    () => getExerciseGoal(selectedExerciseName, resolvedUserId, currentUser?.exerciseGoals),
    [selectedExerciseName, resolvedUserId, currentUser?.exerciseGoals, goalRevision]
  );

  useEffect(() => {
    setIsEditingGoal(false);
    setGoalWeightInput(
      currentGoal?.targetWeightKg ? formatWeightValue(currentGoal.targetWeightKg, weightUnit) : ''
    );
    setGoalRepsInput(currentGoal?.targetReps ? String(currentGoal.targetReps) : '');
  }, [selectedExerciseName, currentGoal?.targetWeightKg, currentGoal?.targetReps, weightUnit]);

  const savedGoal = useMemo(() => {
    if (!currentGoal) return '';
    if (currentGoal.target1RMKg) return String(currentGoal.target1RMKg);
    if (currentGoal.targetWeightKg) return String(currentGoal.targetWeightKg);
    return '';
  }, [currentGoal]);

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
    () => computeExerciseKpis(chartData, tr, weightUnit),
    [chartData, tr, weightUnit]
  );

  const handleSave1RMGoal = (nextTarget: string) => {
    const val = parseDecimalNumber(nextTarget);
    if (!Number.isFinite(val) || val <= 0) return;
    saveUserExerciseGoal({
      exerciseName: selectedExerciseName,
      ...(currentGoal?.targetWeightKg ? { targetWeightKg: currentGoal.targetWeightKg } : {}),
      ...(currentGoal?.targetReps ? { targetReps: currentGoal.targetReps } : {}),
      target1RMKg: Math.round(val * 10) / 10,
    });
  };

  const handleSubmitCustomGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseDecimalNumber(goalWeightInput);
    const r = parseInt(goalRepsInput, 10);
    const cleanW = Number.isFinite(w) && w > 0 ? Math.round(displayToKg(w, weightUnit) * 10) / 10 : undefined;
    const cleanR = Number.isFinite(r) && r > 0 ? Math.round(r) : undefined;
    if (!cleanW && !cleanR) {
      removeUserExerciseGoal(selectedExerciseName);
      setIsEditingGoal(false);
      return;
    }
    saveUserExerciseGoal({
      exerciseName: selectedExerciseName,
      targetWeightKg: cleanW,
      targetReps: cleanR,
    });
    setIsEditingGoal(false);
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1.25rem,env(safe-area-inset-top))] sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pl-[max(1.25rem,env(safe-area-inset-left))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] bg-black/90 sm:bg-black/85 sm:backdrop-blur-md animate-fadeIn"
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
                <h2 id={titleId} className="text-base sm:text-lg font-extrabold text-white truncate">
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
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto overscroll-contain space-y-5">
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
                className="w-full min-h-[44px] sm:min-h-[40px] bg-[#090f1d] border border-slate-700 hover:border-slate-600 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-semibold text-white focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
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
              className={`min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer active:scale-95 touch-manipulation ${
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
                className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold shrink-0 transition-colors cursor-pointer active:scale-95 touch-manipulation"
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
                  ? formatWeight(kpis.prWeight, weightUnit)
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
                  ? `~${formatWeight(kpis.recent1RM, weightUnit)}`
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
                    {formatWeightDelta(kpis.weightDelta, weightUnit)}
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
                  ? `${Math.round(kgToDisplay(kpis.totalVolumeAccumulated, weightUnit)).toLocaleString(dateLocale)}${weightUnit}`
                  : '—'}
              </strong>
            </div>
          </div>

          {/* Meta por Exercício (avisa discretamente no treino ativo ao atingir) */}
          <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <Target className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-white block truncate">
                    {tr('Meta deste Exercício', 'Exercise Goal', 'Meta de este Ejercicio')}
                  </span>
                  <span className="text-[11px] text-slate-400 block truncate">
                    {currentGoal
                      ? `${formatExerciseGoalLabel(currentGoal, weightUnit)}${
                          currentGoal.achievedAt
                            ? ` · ${tr('Atingida ✓', 'Achieved ✓', 'Lograda ✓')}`
                            : ` · ${tr('Aviso ativo no treino', 'Active workout alert on', 'Aviso activo en entreno')}`
                        }`
                      : tr(
                          'Defina carga ou reps alvo para receber um aviso discreto ao atingir no treino.',
                          'Set a target weight or reps to get a subtle alert when hit during your workout.',
                          'Define carga o reps objetivo para recibir un aviso discreto al lograrlo entrenando.'
                        )}
                  </span>
                </div>
              </div>

              {!isEditingGoal && (
                <button
                  type="button"
                  onClick={() => setIsEditingGoal(true)}
                  className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
                >
                  {currentGoal
                    ? tr('Editar Meta', 'Edit Goal', 'Editar Meta')
                    : tr('Definir Meta', 'Set Goal', 'Definir Meta')}
                </button>
              )}
            </div>

            {isEditingGoal && (
              <form
                onSubmit={handleSubmitCustomGoal}
                className="pt-2.5 border-t border-slate-800/80 flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5 animate-fadeIn"
              >
                {!kpis.isBodyweightOnly && (
                  <div className="flex-1">
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      {tr(`Carga Alvo (${weightUnit})`, `Target Load (${weightUnit})`, `Carga Objetivo (${weightUnit})`)}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      enterKeyHint="next"
                      value={goalWeightInput}
                      onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                      onMouseUp={preserveFocusSelectionOnMouseUp}
                      onChange={(e) => setGoalWeightInput(e.target.value)}
                      placeholder={
                        kpis.prWeight > 0
                          ? formatWeightValue(Math.round((kpis.prWeight + 2.5) * 2) / 2, weightUnit)
                          : weightUnit === 'lb'
                          ? '175'
                          : '80'
                      }
                      className="w-full min-h-[44px] sm:min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-mono tabular-nums font-bold text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                )}

                <div className="flex-1">
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                    {kpis.isBodyweightOnly
                      ? tr('Reps Alvo', 'Target Reps', 'Reps Objetivo')
                      : tr('Reps Alvo (opcional)', 'Target Reps (optional)', 'Reps Objetivo (opcional)')}
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    enterKeyHint="done"
                    min="1"
                    max="200"
                    value={goalRepsInput}
                    onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                    onMouseUp={preserveFocusSelectionOnMouseUp}
                    onChange={(e) => setGoalRepsInput(e.target.value)}
                    placeholder={kpis.isBodyweightOnly && kpis.prReps > 0 ? String(kpis.prReps + 2) : '8'}
                    className="w-full min-h-[44px] sm:min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-mono tabular-nums font-bold text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {currentGoal && (
                    <button
                      type="button"
                      onClick={() => {
                        removeUserExerciseGoal(selectedExerciseName);
                        setIsEditingGoal(false);
                      }}
                      className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-xs font-bold cursor-pointer flex items-center justify-center active:scale-95 touch-manipulation"
                      title={tr('Remover meta', 'Remove goal', 'Eliminar meta')}
                      aria-label={tr('Remover meta', 'Remove goal', 'Eliminar meta')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsEditingGoal(false)}
                    className="min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer flex items-center justify-center gap-1 active:scale-95 touch-manipulation"
                  >
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>{t.common.save}</span>
                  </button>
                </div>
              </form>
            )}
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
                className={`min-h-[44px] sm:min-h-[36px] py-1.5 px-3 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 active:scale-95 touch-manipulation ${
                  chartView === 'load_rpe'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{kpis.isBodyweightOnly ? tr('Reps', 'Reps', 'Reps') : tr(`Carga (${weightUnit})`, `Load (${weightUnit})`, `Carga (${weightUnit})`)}</span>
              </button>

              <button
                type="button"
                onClick={() => setChartView('estimated_1rm')}
                className={`min-h-[44px] sm:min-h-[36px] py-1.5 px-3 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 active:scale-95 touch-manipulation ${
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
                className={`min-h-[44px] sm:min-h-[36px] py-1.5 px-3 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 active:scale-95 touch-manipulation ${
                  chartView === 'volume'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>{kpis.isBodyweightOnly ? tr('Reps Totais', 'Total Reps', 'Reps Totales') : tr(`Volume (${weightUnit})`, `Volume (${weightUnit})`, `Volumen (${weightUnit})`)}</span>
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
            onSaveGoal={handleSave1RMGoal}
            onEnableDemoMode={() => setIsDemoMode(true)}
          />
        </div>
      </div>
    </div>
  );
};
