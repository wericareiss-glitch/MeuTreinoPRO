/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Sparkles, Plus, ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import { PeriodizationStrategy, PERIODIZATION_PHASES } from '../../types/workout';
import { useI18n } from '../../utils/i18n';

export interface WorkoutToolbarProps {
  workoutItemsCount: number;
  activePhase?: PeriodizationStrategy;
  onSelectPeriodizationStrategy?: (phase: PeriodizationStrategy) => void;
  onOpenMobility: () => void;
  onOpenAddExercise: () => void;
}

const PHASE_OPTIONS: PeriodizationStrategy[] = ['strength', 'hypertrophy', 'metabolic'];

export const WorkoutToolbar: React.FC<WorkoutToolbarProps> = ({
  workoutItemsCount,
  activePhase = 'hypertrophy',
  onSelectPeriodizationStrategy,
  onOpenMobility,
  onOpenAddExercise,
}) => {
  const { tr } = useI18n();
  const [showPhasePicker, setShowPhasePicker] = useState(false);

  const phaseLabel = (phase: PeriodizationStrategy) => {
    if (phase === 'strength') return tr('Força', 'Strength', 'Fuerza');
    if (phase === 'metabolic') return tr('Metabólico', 'Metabolic', 'Metabólico');
    return tr('Hipertrofia', 'Hypertrophy', 'Hipertrofia');
  };

  const activeCfg = PERIODIZATION_PHASES[activePhase] || PERIODIZATION_PHASES.hypertrophy;

  return (
    <div className="hidden sm:block space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {onSelectPeriodizationStrategy ? (
            <button
              type="button"
              onClick={() => setShowPhasePicker((prev) => !prev)}
              aria-expanded={showPhasePicker}
              className={`min-h-[44px] sm:min-h-[40px] px-3 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation ${
                showPhasePicker
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-[#0e1628] text-slate-200 border-slate-800/80 hover:border-slate-700'
              }`}
              title={tr('Alterar fase de periodização', 'Change periodization phase', 'Cambiar fase de periodización')}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">{phaseLabel(activePhase)}</span>
              <span className="text-[11px] font-mono text-slate-400 hidden xs:inline">{activeCfg.repRange}</span>
              {showPhasePicker ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
            </button>
          ) : (
            <span className="text-xs font-bold text-slate-300 px-1">
              {tr('Exercícios', 'Exercises', 'Ejercicios')} ({workoutItemsCount})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenMobility}
            className="min-h-[44px] sm:min-h-[40px] flex px-3 rounded-xl text-xs font-semibold bg-[#0e1628] hover:bg-slate-800/80 text-slate-200 border border-slate-800/80 hover:border-slate-700 items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 touch-manipulation"
            title={tr('Rotina de Aquecimento Articular Específica (3-5 min)', 'Targeted Joint Warm-Up Routine (3-5 min)', 'Rutina de Calentamiento Articular (3-5 min)')}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>{tr('Mobilidade', 'Mobility', 'Movilidad')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddExercise}
            className="min-h-[44px] sm:min-h-[40px] flex px-3 rounded-xl text-xs font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 items-center gap-1 transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 touch-manipulation"
            title={tr('Adicionar novo exercício ao treino ativo', 'Add a new exercise to active workout', 'Agregar nuevo ejercicio al entreno activo')}
          >
            <Plus className="w-3.5 h-3.5 text-emerald-400" />
            <span>{tr('Exercício', 'Exercise', 'Ejercicio')}</span>
          </button>
        </div>
      </div>

      {onSelectPeriodizationStrategy && showPhasePicker && (
        <div
          className="p-2 rounded-2xl bg-[#0e1628] border border-slate-800/80 flex items-center gap-1.5 flex-wrap animate-fadeIn"
          role="group"
          aria-label={tr('Fase de periodização', 'Periodization phase', 'Fase de periodización')}
        >
          {PHASE_OPTIONS.map((phase) => {
            const cfg = PERIODIZATION_PHASES[phase];
            const isSelected = activePhase === phase;
            return (
              <button
                key={phase}
                type="button"
                onClick={() => {
                  onSelectPeriodizationStrategy(phase);
                  setShowPhasePicker(false);
                }}
                className={`min-h-[44px] sm:min-h-[40px] flex-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap touch-manipulation ${
                  isSelected
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
                }`}
                title={`${phaseLabel(phase)} (${cfg.repBadge} · ${cfg.intensityPct})`}
              >
                {phaseLabel(phase)} · {cfg.repRange}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
