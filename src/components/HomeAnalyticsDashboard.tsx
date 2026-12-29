/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  Flame,
  AlertTriangle,
  Sparkles,
  BarChart3,
  ArrowUpRight,
} from 'lucide-react';
import { NativeLineChart, NativeBarChart } from './common/NativeCharts';
import { WorkoutSessionSummary } from '../types/workout';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';
import { formatWeight, kgToDisplay, useWeightUnit } from '../utils/weightUnit';
import {
  ProgressionPoint,
  extractLoggedExercises,
  sortValidSessionsChronologically,
  buildDemoProgressionData,
  buildDemoMonthlyData,
  buildExerciseProgressionSeries,
  buildMonthlyExerciseVolume,
  computeOverloadDiagnosis,
} from '../utils/homeAnalyticsEngine';

interface HomeAnalyticsDashboardProps {
  sessions: WorkoutSessionSummary[];
  onGoToWorkout?: () => void;
  onOpenAnalyticsModal?: (exerciseName: string) => void;
}

export const HomeAnalyticsDashboard: React.FC<HomeAnalyticsDashboardProps> = ({
  sessions,
  onGoToWorkout,
  onOpenAnalyticsModal,
}) => {
  const { t, language, dateLocale, tr } = useI18n();
  const { isLight } = useTheme();
  const [weightUnit] = useWeightUnit();

  const loggedExercises = useMemo(() => extractLoggedExercises(sessions), [sessions]);

  const [showDemoData, setShowDemoData] = useState<boolean>(false);
  const [selectedExercise, setSelectedExercise] = useState<string>(() => {
    return loggedExercises[0] || 'Supino Reto com Barra';
  });

  React.useEffect(() => {
    if (loggedExercises.length > 0 && showDemoData) {
      setShowDemoData(false);
    }
  }, [loggedExercises.length, showDemoData]);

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

  const [activeChartType, setActiveChartType] = useState<'progression' | 'monthly'>('progression');

  const demoProgressionData = useMemo(() => buildDemoProgressionData(dateLocale), [dateLocale]);
  const demoMonthlyData = useMemo(() => buildDemoMonthlyData(dateLocale), [dateLocale]);
  const sortedValidSessions = useMemo(() => sortValidSessionsChronologically(sessions), [sessions]);

  const progressionData: ProgressionPoint[] = useMemo(() => {
    if (showDemoData) return demoProgressionData;
    if (loggedExercises.length === 0) return [];
    return buildExerciseProgressionSeries(sortedValidSessions, selectedExercise, dateLocale);
  }, [sortedValidSessions, selectedExercise, loggedExercises.length, showDemoData, demoProgressionData, dateLocale]);

  const monthlyData = useMemo(() => {
    if (showDemoData) return demoMonthlyData;
    if (loggedExercises.length === 0) return [];
    return buildMonthlyExerciseVolume(sessions, selectedExercise, dateLocale);
  }, [sessions, selectedExercise, loggedExercises.length, showDemoData, demoMonthlyData, dateLocale]);

  const diagnosis = useMemo(
    () => computeOverloadDiagnosis(progressionData, weightUnit, tr),
    [progressionData, tr, weightUnit]
  );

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
