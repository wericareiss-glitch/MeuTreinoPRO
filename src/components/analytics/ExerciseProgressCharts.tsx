/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Activity, Calculator, Dumbbell, Sparkles, Target, Zap } from 'lucide-react';
import { NativeBarChart, NativeLineChart, ReferenceLineConfig } from '../common/NativeCharts';
import { parseDecimalNumber } from '../../utils/storage';
import { useI18n } from '../../utils/i18n';
import { formatWeight, kgToDisplay, useWeightUnit } from '../../utils/weightUnit';
import {
  ExerciseAnalyticsKpis,
  ProgressionPoint,
  computeFormula1RM,
} from './analyticsHelpers';
import { SessionTooltipCard } from './SessionTooltipCard';

interface ExerciseProgressChartsProps {
  chartView: 'load_rpe' | 'estimated_1rm' | 'volume';
  chartData: ProgressionPoint[];
  kpis: ExerciseAnalyticsKpis;
  formula1RM: 'epley' | 'brzycki';
  savedGoal: string;
  isDemoMode: boolean;
  isLight: boolean;
  onSelectFormula1RM: (formula: 'epley' | 'brzycki') => void;
  onSaveGoal: (nextTarget: string) => void;
  onEnableDemoMode: () => void;
}

export const ExerciseProgressCharts: React.FC<ExerciseProgressChartsProps> = ({
  chartView,
  chartData,
  kpis,
  formula1RM,
  savedGoal,
  isDemoMode,
  isLight,
  onSelectFormula1RM,
  onSaveGoal,
  onEnableDemoMode,
}) => {
  const { tr, dateLocale } = useI18n();
  const [weightUnit] = useWeightUnit();

  if (chartView === 'load_rpe') {
    return (
      <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-bold text-white">
            {kpis.isBodyweightOnly
              ? tr('Progressão de Repetições por Sessão', 'Rep Progression per Session', 'Progresión de Repeticiones por Sesión')
              : tr(`Progressão de Carga (${weightUnit}) por Sessão`, `Load Progression (${weightUnit}) per Session`, `Progresión de Carga (${weightUnit}) por Sesión`)}
          </h3>
          <span className="text-[11px] font-mono text-slate-400">
            {kpis.isBodyweightOnly
              ? tr('Eixo Y: reps', 'Y Axis: reps', 'Eje Y: reps')
              : tr(`Eixo Y: ${weightUnit}`, `Y Axis: ${weightUnit}`, `Eje Y: ${weightUnit}`)}
          </span>
        </div>

        {chartData.length > 0 ? (
          <div className="space-y-4">
            <div className="h-64 sm:h-72 w-full min-w-0">
              <NativeLineChart
                data={chartData}
                getXLabel={(d) => d.displayDate}
                yUnit={kpis.isBodyweightOnly ? 'reps' : weightUnit}
                yMin={(dataMin) => Math.max(0, Math.floor(dataMin - (kpis.isBodyweightOnly ? 2 : 5)))}
                yMax={(dataMax) => Math.ceil(dataMax + (kpis.isBodyweightOnly ? 2 : 5))}
                isLight={isLight}
                ariaLabel={
                  kpis.isBodyweightOnly
                    ? tr('Evolução de Repetições', 'Rep Progression', 'Evolución de Repeticiones')
                    : tr('Evolução de Carga', 'Load Progression', 'Evolución de Carga')
                }
                series={
                  kpis.isBodyweightOnly
                    ? [
                        {
                          key: 'bestSetReps',
                          label: tr('Melhor Série (reps)', 'Best Set (reps)', 'Mejor Serie (reps)'),
                          getValue: (d) => d.bestSetReps,
                          color: isLight ? '#059669' : '#10b981',
                          strokeWidth: 3,
                          dotRadius: 4,
                          dotStroke: '#047857',
                          areaFill: true,
                        },
                        {
                          key: 'avgReps',
                          label: tr('Média por Série (reps)', 'Average per Set (reps)', 'Media por Serie (reps)'),
                          getValue: (d) => d.avgReps,
                          color: '#94a3b8',
                          strokeWidth: 2,
                          dashed: true,
                          dotRadius: 2.5,
                        },
                      ]
                    : [
                        {
                          key: 'maxWeight',
                          label: tr(`Carga Máxima Real (${weightUnit})`, `Actual Max Load (${weightUnit})`, `Carga Máxima Real (${weightUnit})`),
                          getValue: (d) => kgToDisplay(d.maxWeight, weightUnit),
                          color: isLight ? '#059669' : '#10b981',
                          strokeWidth: 3,
                          dotRadius: 4,
                          dotStroke: '#047857',
                          areaFill: true,
                        },
                        {
                          key: 'avgWeight',
                          label: tr(`Carga Média (${weightUnit})`, `Average Load (${weightUnit})`, `Carga Media (${weightUnit})`),
                          getValue: (d) => kgToDisplay(d.avgWeight, weightUnit),
                          color: '#94a3b8',
                          strokeWidth: 2,
                          dashed: true,
                          dotRadius: 2.5,
                        },
                      ]
                }
                renderTooltip={(point) => (
                  <SessionTooltipCard
                    data={point}
                    dateLocale={dateLocale}
                    tr={tr}
                    isBodyweightOnly={kpis.isBodyweightOnly}
                    weightUnit={weightUnit}
                  />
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
              onClick={onEnableDemoMode}
              className="mt-2 min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-semibold transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{tr('Ver Demonstração', 'View Demo', 'Ver Demostración')}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  if (chartView === 'estimated_1rm') {
    const savedGoalNum = parseDecimalNumber(savedGoal);
    const safeSavedGoal = Number.isFinite(savedGoalNum) && savedGoalNum > 0 ? savedGoalNum : 0;
    const safeSavedGoalDisplay = safeSavedGoal > 0 ? kgToDisplay(safeSavedGoal, weightUnit) : 0;
    const pr1RMDisplay = kpis.pr1RM > 0 ? kgToDisplay(kpis.pr1RM, weightUnit) : 0;
    const latestPt = chartData[chartData.length - 1];
    const baseW = latestPt?.bestSetWeight || latestPt?.maxWeight || kpis.prWeight || 0;
    const baseR = latestPt?.bestSetReps || latestPt?.avgReps || 0;
    const epley1RM = computeFormula1RM(baseW, baseR, 'epley');
    const brzycki1RM = computeFormula1RM(baseW, baseR, 'brzycki');
    const activePred1RM = formula1RM === 'epley' ? epley1RM : brzycki1RM;
    const nextGoalTargetKg = activePred1RM > 0 ? Math.round(activePred1RM * 1.05 * 2) / 2 : 0;

    return (
      <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-bold text-white">
            {tr('Evolução do 1RM Estimado', 'Estimated 1RM Progression', 'Evolución del 1RM Estimado')}
          </h3>
          <div className="flex items-center gap-1 bg-[#0e1628] p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => onSelectFormula1RM('epley')}
              className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                formula1RM === 'epley'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Epley (~{formatWeight(epley1RM, weightUnit)})
            </button>
            <button
              type="button"
              onClick={() => onSelectFormula1RM('brzycki')}
              className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                formula1RM === 'brzycki'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Brzycki (~{formatWeight(brzycki1RM, weightUnit)})
            </button>
          </div>
        </div>

        {chartData.length > 0 ? (
          <div className="space-y-4">
            <div className="h-64 sm:h-72 w-full min-w-0">
              <NativeLineChart
                data={chartData}
                getXLabel={(d) => d.displayDate}
                yUnit={weightUnit}
                yMin={(dataMin) => Math.max(0, Math.floor(dataMin - 5))}
                yMax={(dataMax) => Math.ceil(Math.max(dataMax, safeSavedGoalDisplay, pr1RMDisplay) + 12)}
                isLight={isLight}
                ariaLabel={tr('Evolução do 1RM Estimado', 'Estimated 1RM Progression', 'Evolución del 1RM Estimado')}
                referenceLines={[
                  ...(pr1RMDisplay > 0
                    ? [
                        {
                          value: pr1RMDisplay,
                          label: `${tr('Recorde 1RM', '1RM PR', 'Récord 1RM')}: ${formatWeight(kpis.pr1RM, weightUnit)}`,
                          color: '#f59e0b',
                          dashed: true,
                          labelPosition: 'top-left' as const,
                        },
                      ]
                    : []),
                  ...(safeSavedGoalDisplay > 0
                    ? [
                        {
                          value: safeSavedGoalDisplay,
                          label: `${tr('Meta Próx. Mês', 'Next Month Goal', 'Meta Próx. Mes')}: ${formatWeight(safeSavedGoal, weightUnit)}`,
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
                    label: tr(`1RM Estimado (${weightUnit})`, `Estimated 1RM (${weightUnit})`, `1RM Estimado (${weightUnit})`),
                    getValue: (d) => kgToDisplay(d.estimated1RM, weightUnit),
                    color: '#10b981',
                    strokeWidth: 3,
                    dotRadius: 4,
                    dotStroke: '#047857',
                  },
                  {
                    key: 'maxWeight',
                    label: tr(`Carga Real Levantada (${weightUnit})`, `Actual Load Lifted (${weightUnit})`, `Carga Real Levantada (${weightUnit})`),
                    getValue: (d) => kgToDisplay(d.maxWeight, weightUnit),
                    color: '#94a3b8',
                    strokeWidth: 2,
                    dashed: true,
                    dotRadius: 3,
                  },
                ]}
                renderTooltip={(point) => (
                  <SessionTooltipCard data={point} dateLocale={dateLocale} tr={tr} weightUnit={weightUnit} />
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
                    ~{formatWeight(activePred1RM, weightUnit, { space: true })}{' '}
                    <span className="text-[11px] text-slate-400">
                      ({formatWeight(baseW, weightUnit)} &times; {baseR})
                    </span>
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
                      ? formatWeight(safeSavedGoal, weightUnit, { space: true })
                      : nextGoalTargetKg > 0
                      ? `${formatWeight(nextGoalTargetKg, weightUnit, { space: true })} (+5%)`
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
                    if (isDemoMode || nextGoalTargetKg <= 0) return;
                    onSaveGoal(nextGoalTargetKg.toString());
                  }}
                  className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/30 font-semibold text-xs cursor-pointer transition-colors active:scale-95 touch-manipulation"
                >
                  {isDemoMode
                    ? tr('Indisponível em simulação', 'Disabled in demo', 'Desactivado en demo')
                    : nextGoalTargetKg > 0
                    ? `${tr('Definir Meta +5%', 'Set +5% Goal', 'Definir Meta +5%')} (${formatWeight(nextGoalTargetKg, weightUnit)})`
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
  }

  return (
    <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs sm:text-sm font-bold text-white">
          {kpis.isBodyweightOnly
            ? tr('Repetições Totais por Sessão', 'Total Reps per Session', 'Repeticiones Totales por Sesión')
            : tr(`Volume de Carga Total por Sessão (${weightUnit})`, `Total Volume Load per Session (${weightUnit})`, `Volumen de Carga Total por Sesión (${weightUnit})`)}
        </h3>
        <span className="text-[11px] font-mono text-slate-400">
          {kpis.isBodyweightOnly
            ? tr('Soma das séries efetivas', 'Sum of working sets', 'Suma de series efectivas')
            : tr('Séries × Reps × Peso', 'Sets × Reps × Weight', 'Series × Reps × Peso')}
        </span>
      </div>

      {chartData.length > 0 ? (
        <div className="h-64 sm:h-72 w-full min-w-0">
          <NativeBarChart
            data={chartData}
            getXLabel={(d) => d.displayDate}
            getValue={(d) => (kpis.isBodyweightOnly ? d.totalReps : Math.round(kgToDisplay(d.totalVolume, weightUnit)))}
            seriesLabel={
              kpis.isBodyweightOnly
                ? tr('Repetições Totais por Sessão', 'Total Reps per Session', 'Repeticiones Totales por Sesión')
                : tr(`Volume Total por Sessão (${weightUnit})`, `Total Volume per Session (${weightUnit})`, `Volumen Total por Sesión (${weightUnit})`)
            }
            barColor="#10b981"
            barHoverColor="#34d399"
            yUnit={kpis.isBodyweightOnly ? 'reps' : weightUnit}
            isLight={isLight}
            ariaLabel={
              kpis.isBodyweightOnly
                ? tr('Repetições Totais por Sessão', 'Total Reps per Session', 'Repeticiones Totales por Sesión')
                : tr('Volume Total por Sessão', 'Total Volume per Session', 'Volumen Total por Sesión')
            }
            renderTooltip={(point) => (
              <SessionTooltipCard
                data={point}
                dateLocale={dateLocale}
                tr={tr}
                isBodyweightOnly={kpis.isBodyweightOnly}
                weightUnit={weightUnit}
              />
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
  );
};
