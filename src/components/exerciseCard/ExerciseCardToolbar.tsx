/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Trophy, History, Copy, Disc, Target } from 'lucide-react';
import { SmartTermTooltip } from '../SmartTermTooltip';
import { useI18n } from '../../utils/i18n';
import { formatWeight, getWeightStepOptions, useWeightUnit } from '../../utils/weightUnit';

interface ExerciseCardToolbarProps {
  historicalPR: { maxWeight: number; best1RM: number };
  isEssential: boolean;
  canFillFromLastSession: boolean;
  onFillFromLastSession: () => void;
  weightStep: number;
  onCycleWeightStep: () => void;
  onSelectWeightStep: (step: number) => void;
  setsCount: number;
  onReplicateFirstSetToAll: () => void;
  onOpenPlateCalculator?: () => void;
  goalLabel?: string;
  goalAchieved?: boolean;
  onOpenGoalEditor?: () => void;
}

export const ExerciseCardToolbar: React.FC<ExerciseCardToolbarProps> = ({
  historicalPR,
  isEssential,
  canFillFromLastSession,
  onFillFromLastSession,
  weightStep,
  onCycleWeightStep,
  onSelectWeightStep,
  setsCount,
  onReplicateFirstSetToAll,
  onOpenPlateCalculator,
  goalLabel,
  goalAchieved = false,
  onOpenGoalEditor,
}) => {
  const { tr } = useI18n();
  const [weightUnit] = useWeightUnit();
  const stepOptions = getWeightStepOptions(weightUnit);
  const stepListLabel = stepOptions.map((s) => `±${s}`).join(' / ');

  return (
    <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-0.5 text-xs flex-nowrap">
      <div className="flex items-center gap-1.5 text-theme-muted text-xs sm:text-[11px] min-w-0">
        <Trophy className="w-3.5 h-3.5 text-amber-400/90 shrink-0" />
        {historicalPR.maxWeight > 0 ? (
          <span className="inline-flex items-center gap-1 truncate tabular-nums">
            <SmartTermTooltip term="PR" align="left">
              <span>PR</span>
            </SmartTermTooltip>
            <strong className="text-theme-heading font-mono">
              {formatWeight(historicalPR.maxWeight, weightUnit)}
            </strong>
            {!isEssential && historicalPR.best1RM > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1">
                <span aria-hidden="true" className="text-theme-faint">·</span>
                <SmartTermTooltip term="1RM" align="left" showIcon={false}>
                  <span className="text-theme-muted font-mono">
                    1RM ~{formatWeight(historicalPR.best1RM, weightUnit)}
                  </span>
                </SmartTermTooltip>
              </span>
            )}
          </span>
        ) : (
          <span className="text-theme-faint truncate">
            <span className="sm:hidden">{tr('Sem PR', 'No PR', 'Sin PR')}</span>
            <span className="hidden sm:inline">
              {tr('Sem histórico anterior', 'No previous history', 'Sin historial previo')}
            </span>
          </span>
        )}
        {goalLabel && onOpenGoalEditor && (
          <button
            type="button"
            onClick={onOpenGoalEditor}
            className={`min-h-[44px] sm:min-h-0 px-1.5 sm:px-0 -mx-1 sm:mx-0 rounded-lg inline-flex items-center gap-1 ml-1 shrink-0 text-xs sm:text-[11px] font-mono font-semibold cursor-pointer transition-colors hover:underline tabular-nums active:scale-95 touch-manipulation ${
              goalAchieved ? 'text-emerald-400' : 'text-sky-400/90 hover:text-sky-300'
            }`}
            title={tr('Toque para editar a meta deste exercício', 'Tap to edit goal for this exercise', 'Toca para editar la meta de este ejercicio')}
          >
            <span aria-hidden="true" className="text-theme-faint">·</span>
            <Target className="w-3 h-3 shrink-0" />
            <span>{goalLabel}</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 justify-end">
        {canFillFromLastSession && (
          <button
            type="button"
            onClick={onFillFromLastSession}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 text-xs sm:text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 px-2.5 py-1 rounded-lg transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0 touch-manipulation"
            title={tr(
              'Preenche todas as séries pendentes com as cargas e repetições do último treino',
              'Fill all pending sets using weights and reps from your last workout',
              'Rellena todas las series pendientes con las cargas y reps del último entreno'
            )}
            aria-label={tr('Usar último treino', 'Use last session', 'Usar último entreno')}
          >
            <History className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
            <span className="sm:hidden">{tr('Último', 'Last', 'Último')}</span>
            <span className="hidden sm:inline">{tr('Usar último treino', 'Use last session', 'Usar último entreno')}</span>
          </button>
        )}

        {!isEssential && (
          <>
            {/* Mobile: botão limpo sem caixa que alterna o passo */}
            <button
              type="button"
              onClick={onCycleWeightStep}
              className="sm:hidden min-h-[44px] min-w-[44px] px-2 py-1 rounded-lg text-theme-muted hover:text-emerald-400 hover:bg-theme-card-subtle font-mono text-xs font-bold inline-flex items-center justify-center cursor-pointer active:scale-95 transition-colors whitespace-nowrap shrink-0 touch-manipulation tabular-nums"
              title={tr(
                `Incremento atual: ±${weightStep}${weightUnit}. Toque para alternar (${stepListLabel})`,
                `Current step: ±${weightStep}${weightUnit}. Tap to cycle (${stepListLabel})`,
                `Incremento actual: ±${weightStep}${weightUnit}. Toca para cambiar (${stepListLabel})`
              )}
              aria-label={tr(
                `Alternar incremento de carga (atual ±${weightStep} ${weightUnit})`,
                `Cycle weight increment (current ±${weightStep} ${weightUnit})`,
                `Cambiar incremento de carga (actual ±${weightStep} ${weightUnit})`
              )}
            >
              <span>±{weightStep}</span>
            </button>

            {/* Desktop/Tablet: seletor direto */}
            <div
              className="hidden sm:inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-theme-input border border-theme-subtle"
              role="group"
              aria-label={tr('Incremento de carga', 'Weight increment', 'Incremento de carga')}
            >
              {stepOptions.map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => onSelectWeightStep(step)}
                  className={`px-2 py-1 rounded-md font-mono text-[11px] font-bold transition-colors cursor-pointer touch-manipulation ${
                    weightStep === step
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-theme-muted hover:text-theme-heading'
                  }`}
                >
                  ±{step}
                </button>
              ))}
            </div>
          </>
        )}

        {onOpenPlateCalculator && !isEssential && (
          <button
            type="button"
            onClick={onOpenPlateCalculator}
            className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:text-sky-200 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 px-2 py-1 rounded-lg transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0 touch-manipulation"
            title={tr('Abrir calculadora visual de anilhas', 'Open visual plate calculator', 'Abrir calculadora visual de discos')}
            aria-label={tr('Calculadora de anilhas', 'Plate calculator', 'Calculadora de discos')}
          >
            <Disc className="w-3 h-3 shrink-0" />
            <span>{tr('Anilhas', 'Plates', 'Discos')}</span>
          </button>
        )}

        {setsCount > 1 && (
          <button
            type="button"
            onClick={onReplicateFirstSetToAll}
            className={`${
              canFillFromLastSession ? 'hidden sm:inline-flex' : 'inline-flex'
            } min-h-[44px] sm:min-h-0 items-center gap-1 text-xs sm:text-[11px] font-semibold text-theme-body hover:text-theme-heading bg-theme-card-subtle hover:bg-slate-700 border border-theme-subtle px-2.5 py-1 rounded-lg transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0 touch-manipulation`}
            title={tr(
              'Preenche todas as séries pendentes com o peso e reps da Série #1',
              'Fills all pending sets with Set #1 weight and reps',
              'Rellena todas las series pendientes con el peso y reps de la Serie #1'
            )}
            aria-label={tr('Copiar Série #1 para todas', 'Copy Set #1 to all', 'Copiar Serie #1 a todas')}
          >
            <Copy className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-theme-muted shrink-0" />
            <span className="sm:hidden">{tr('Copiar #1', 'Copy #1', 'Copiar #1')}</span>
            <span className="hidden sm:inline">{tr('Copiar #1', 'Copy #1', 'Copiar #1')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
