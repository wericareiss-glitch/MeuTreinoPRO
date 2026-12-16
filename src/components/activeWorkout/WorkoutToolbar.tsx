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
    <div className="bg-[#0b1220] border border-slate-800/90 rounded-2xl px-2.5 sm:px-3 py-2 shadow-md space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {onSelectPeriodizationStrategy ? (
            <button
              type="button"
              onClick={() => setShowPhasePicker((prev) => !prev)}
              aria-expanded={showPhasePicker}
              className={`min-h-[38px] px-2.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                showPhasePicker
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/45'
                  : 'bg-slate-900/80 text-slate-200 border-slate-800 hover:border-slate-700'
              }`}
              title={tr('Alterar fase de periodização', 'Change periodization phase', 'Cambiar fase de periodización')}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">{phaseLabel(activePhase)}</span>
              <span className="text-[10px] font-mono text-slate-400 hidden xs:inline">{activeCfg.repRange}</span>
              {showPhasePicker ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
            </button>
          ) : (
            <span className="text-xs font-extrabold text-white px-1">
              {tr('Exercícios', 'Exercises', 'Ejercicios')} ({workoutItemsCount})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenMobility}
            className="min-h-[38px] flex px-2.5 rounded-xl text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95 whitespace-nowrap shrink-0"
            title={tr('Rotina de Aquecimento Articular Específica (3-5 min)', 'Targeted Joint Warm-Up Routine (3-5 min)', 'Rutina de Calentamiento Articular (3-5 min)')}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>{tr('Mobilidade', 'Mobility', 'Movilidad')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddExercise}
            className="min-h-[38px] flex px-2.5 rounded-xl text-xs font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 items-center gap-1 transition-all cursor-pointer shadow-sm active:scale-95 whitespace-nowrap shrink-0"
            title={tr('Adicionar novo exercício ao treino ativo', 'Add a new exercise to active workout', 'Agregar nuevo ejercicio al entreno activo')}
          >
            <Plus className="w-3.5 h-3.5 text-emerald-400" />
            <span>{tr('Exercício', 'Exercise', 'Ejercicio')}</span>
          </button>
        </div>
      </div>

      {onSelectPeriodizationStrategy && showPhasePicker && (
        <div className="pt-2 border-t border-slate-800/70 flex items-center gap-1.5 flex-wrap animate-fadeIn" role="group" aria-label={tr('Fase de periodização', 'Periodization phase', 'Fase de periodización')}>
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
                className={`min-h-[36px] flex-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                  isSelected
                    ? 'bg-sky-500 text-slate-950 font-extrabold shadow-sm'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/70'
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
