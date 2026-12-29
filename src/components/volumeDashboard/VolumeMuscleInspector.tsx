/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Minus, Plus, SlidersHorizontal, X } from 'lucide-react';
import { MuscleGroup } from '../../types/workout';
import { formatFractionalSets } from '../../utils/volumeEngine';
import { useI18n } from '../../utils/i18n';
import { VolumeChartEntry } from './types';

interface VolumeMuscleInspectorProps {
  entry: VolumeChartEntry;
  allowClose: boolean;
  canAdjustRoutines: boolean;
  onClose: () => void;
  onAdjustRoutineSet: (
    muscleKey: MuscleGroup,
    routineId: string,
    itemId: string,
    delta: number
  ) => void;
}

export const VolumeMuscleInspector: React.FC<VolumeMuscleInspectorProps> = ({
  entry,
  allowClose,
  canAdjustRoutines,
  onClose,
  onAdjustRoutineSet,
}) => {
  const { tr } = useI18n();
  const hasContributors = entry.contributors.length > 0;
  const missingForMev = Math.max(0, Math.round((entry.landmarks.mev - entry.sets) * 2) / 2);

  return (
    <div className="mt-3 rounded-2xl bg-[#090f1d] border border-slate-700/80 p-3.5 sm:p-4 space-y-3 animate-fadeIn">
      {/* Top Row: Muscle Name + Zone + Close */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-800/80">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-white">{entry.fullName}</h3>
            {entry.isActive && (
              <span className="text-[11px] font-semibold text-emerald-400">
                · {tr('Treino de hoje', "Today's workout", 'Entreno de hoy')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-xs">
            <span className={`font-semibold ${entry.zone.color}`}>{entry.zone.badge}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">
              {formatFractionalSets(entry.directSets)} {tr('dir', 'dir', 'dir')}
              {entry.indirectSets > 0 && (
                <span className="text-sky-400">
                  {' '}+ {formatFractionalSets(entry.indirectSets)} {tr('sin.', 'syn.', 'sin.')}
                </span>
              )}
            </span>
          </div>
        </div>

        {allowClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Fechar detalhes', 'Close details', 'Cerrar detalles')}
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-xl sm:rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0 active:scale-95 touch-manipulation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Metrics Strip: Realizado vs Planejado + MEV/MAV/MRV */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono tabular-nums">
        <div className="rounded-xl bg-[#060b16] border border-slate-800/80 p-2">
          <span className="text-[10px] font-sans font-semibold text-slate-400 block">
            {tr('Realizado (sem.)', 'Done (wk)', 'Realizado (sem.)')}
          </span>
          <strong className="text-sm font-extrabold text-white mt-0.5 block">
            {formatFractionalSets(entry.sets)}s
          </strong>
        </div>

        <div className="rounded-xl bg-[#060b16] border border-slate-800/80 p-2">
          <span className="text-[10px] font-sans font-semibold text-slate-400 block">
            {tr('Planejado (rotinas)', 'Planned (routines)', 'Planeado (rutinas)')}
          </span>
          <strong className={`text-sm font-extrabold mt-0.5 block ${entry.plannedZone.color}`}>
            {formatFractionalSets(entry.plannedDisplay)}s
          </strong>
        </div>

        <div className="rounded-xl bg-[#060b16] border border-slate-800/80 p-2">
          <span className="text-[10px] font-sans font-semibold text-slate-400 block">
            MEV · MAV
          </span>
          <strong className="text-sm font-extrabold text-emerald-400 mt-0.5 block">
            {entry.landmarks.mev} · {entry.landmarks.mavMin}-{entry.landmarks.mavMax}
          </strong>
        </div>

        <div className="rounded-xl bg-[#060b16] border border-slate-800/80 p-2">
          <span className="text-[10px] font-sans font-semibold text-slate-400 block">
            MRV ({tr('teto', 'cap', 'techo')})
          </span>
          <strong className="text-sm font-extrabold text-rose-400 mt-0.5 block">
            {entry.landmarks.mrv}s
          </strong>
        </div>
      </div>

      <p className="text-xs text-slate-400 leading-relaxed">
        {entry.zone.recommendation}
        {entry.plannedDisplay > 0 && missingForMev > 0 && entry.plannedDisplay >= entry.landmarks.mev && (
          <span className="text-slate-300">
            {' '}
            {tr(
              `Suas rotinas já planejam ${formatFractionalSets(entry.plannedDisplay)}s/semana para este grupo.`,
              `Your routines already plan ${formatFractionalSets(entry.plannedDisplay)}s/week for this group.`,
              `Tus rutinas ya planean ${formatFractionalSets(entry.plannedDisplay)}s/semana para este grupo.`
            )}
          </span>
        )}
      </p>

      {/* Guided Routine Adjustment Drawer */}
      {hasContributors && (
        <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {tr(
                  'Ajustar séries nas suas rotinas',
                  'Adjust sets in your routines',
                  'Ajustar series en tus rutinas'
                )}
              </span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {tr(
                `Plano: ${formatFractionalSets(entry.plannedDirect)} dir + ${formatFractionalSets(entry.plannedIndirect)} sin.`,
                `Plan: ${formatFractionalSets(entry.plannedDirect)} dir + ${formatFractionalSets(entry.plannedIndirect)} syn.`,
                `Plan: ${formatFractionalSets(entry.plannedDirect)} dir + ${formatFractionalSets(entry.plannedIndirect)} sin.`
              )}
            </span>
          </div>

          <div className="space-y-1.5 max-h-52 overflow-y-auto overscroll-contain pr-0.5 theme-scrollbar">
            {entry.contributors.map((contrib) => (
              <div
                key={`${contrib.routineId}_${contrib.itemId}_${contrib.role}`}
                className="flex items-center justify-between gap-2 rounded-xl bg-[#060b16] border border-slate-800/80 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white truncate">
                    {contrib.exerciseName}
                  </div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-slate-300">
                      {tr(
                        `Treino ${contrib.routineLetter}`,
                        `Workout ${contrib.routineLetter}`,
                        `Rutina ${contrib.routineLetter}`
                      )}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        contrib.role === 'primary'
                          ? 'text-emerald-400 font-medium'
                          : 'text-sky-400 font-medium'
                      }
                    >
                      {contrib.role === 'primary'
                        ? tr('Direto (1×)', 'Direct (1×)', 'Directo (1×)')
                        : tr('Sinergista (+0,5×)', 'Synergist (+0.5×)', 'Sinergista (+0,5×)')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      +{formatFractionalSets(contrib.contribution)}s
                    </span>
                  </div>
                </div>

                {canAdjustRoutines && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={contrib.sets <= 1}
                      onClick={() =>
                        onAdjustRoutineSet(entry.key, contrib.routineId, contrib.itemId, -1)
                      }
                      aria-label={tr(
                        `Reduzir 1 série de ${contrib.exerciseName}`,
                        `Decrease 1 set for ${contrib.exerciseName}`,
                        `Reducir 1 serie de ${contrib.exerciseName}`
                      )}
                      className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 flex items-center justify-center cursor-pointer active:scale-95 transition-colors touch-manipulation"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-8 text-center font-mono font-bold text-xs text-white tabular-nums">
                      {contrib.sets}s
                    </span>
                    <button
                      type="button"
                      disabled={contrib.sets >= 10}
                      onClick={() =>
                        onAdjustRoutineSet(entry.key, contrib.routineId, contrib.itemId, 1)
                      }
                      aria-label={tr(
                        `Adicionar 1 série de ${contrib.exerciseName}`,
                        `Add 1 set for ${contrib.exerciseName}`,
                        `Añadir 1 serie de ${contrib.exerciseName}`
                      )}
                      className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 flex items-center justify-center cursor-pointer active:scale-95 transition-colors touch-manipulation"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
