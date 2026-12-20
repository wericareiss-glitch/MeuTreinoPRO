/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Trophy, History, Copy, Disc } from 'lucide-react';
import { SmartTermTooltip } from '../SmartTermTooltip';
import { useI18n } from '../../utils/i18n';

interface ExerciseCardToolbarProps {
  historicalPR: { maxWeight: number; best1RM: number };
  isEssential: boolean;
  canFillFromLastSession: boolean;
  onFillFromLastSession: () => void;
  weightStep: number;
  onCycleWeightStep: () => void;
  onSelectWeightStep: (step: 1 | 2.5 | 5) => void;
  setsCount: number;
  onReplicateFirstSetToAll: () => void;
  onOpenPlateCalculator?: () => void;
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
}) => {
  const { tr } = useI18n();

  return (
    <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-0.5 text-xs flex-nowrap">
      <div className="flex items-center gap-1.5 text-theme-muted text-xs sm:text-[11px] min-w-0">
        <Trophy className="w-3.5 h-3.5 text-amber-400/90 shrink-0" />
        {historicalPR.maxWeight > 0 ? (
          <span className="inline-flex items-center gap-1 truncate tabular-nums">
            <SmartTermTooltip term="PR" align="left">
              <span>PR</span>
            </SmartTermTooltip>
            <strong className="text-theme-heading font-mono">{historicalPR.maxWeight}kg</strong>
            {!isEssential && historicalPR.best1RM > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1">
                <span aria-hidden="true" className="text-theme-faint">·</span>
                <SmartTermTooltip term="1RM" align="left" showIcon={false}>
                  <span className="text-theme-muted font-mono">1RM ~{historicalPR.best1RM}kg</span>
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
      </div>

      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 justify-end">
        {canFillFromLastSession && (
          <button
            type="button"
            onClick={onFillFromLastSession}
            className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1 text-xs sm:text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 px-2.5 py-1 rounded-lg transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0 touch-manipulation"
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
            {/* Mobile: botão limpo sem caixa que alterna o passo (±1 → ±2.5 → ±5 kg) */}
            <button
              type="button"
              onClick={onCycleWeightStep}
              className="sm:hidden min-h-[38px] px-2 py-1 rounded-lg text-theme-muted hover:text-emerald-400 hover:bg-theme-card-subtle font-mono text-xs font-bold inline-flex items-center justify-center cursor-pointer active:scale-95 transition-colors whitespace-nowrap shrink-0 touch-manipulation tabular-nums"
              title={tr(
                `Incremento atual: ±${weightStep}kg. Toque para alternar (±1 / ±2.5 / ±5)`,
                `Current step: ±${weightStep}kg. Tap to cycle (±1 / ±2.5 / ±5)`,
                `Incremento actual: ±${weightStep}kg. Toca para cambiar (±1 / ±2.5 / ±5)`
              )}
              aria-label={tr(
                `Alternar incremento de carga (atual ±${weightStep} kg)`,
                `Cycle weight increment (current ±${weightStep} kg)`,
                `Cambiar incremento de carga (actual ±${weightStep} kg)`
              )}
            >
              <span>±{weightStep}</span>
            </button>

            {/* Desktop/Tablet: seletor direto (±1 / ±2.5 / ±5 kg) */}
            <div
              className="hidden sm:inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-theme-input border border-theme-subtle"
              role="group"
              aria-label={tr('Incremento de carga', 'Weight increment', 'Incremento de carga')}
            >
              {([1, 2.5, 5] as const).map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => onSelectWeightStep(step)}
                  className={`px-2 py-1 rounded-md font-mono text-[11px] font-bold transition-colors cursor-pointer ${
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
            className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:text-sky-200 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 px-2 py-1 rounded-lg transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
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
            } min-h-[38px] sm:min-h-0 items-center gap-1 text-xs sm:text-[11px] font-semibold text-theme-body hover:text-theme-heading bg-theme-card-subtle hover:bg-slate-700 border border-theme-subtle px-2.5 py-1 rounded-lg transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0 touch-manipulation`}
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
