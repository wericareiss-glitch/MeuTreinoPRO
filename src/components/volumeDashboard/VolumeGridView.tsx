/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { MuscleGroup } from '../../types/workout';
import { formatFractionalSets } from '../../utils/volumeEngine';
import { useI18n } from '../../utils/i18n';
import { VolumeChartEntry } from './types';
import { VolumeMuscleInspector } from './VolumeMuscleInspector';

interface VolumeGridViewProps {
  chartData: VolumeChartEntry[];
  countMode: 'direct' | 'effective';
  pinnedMuscle: MuscleGroup | null;
  inspectedEntry: VolumeChartEntry | null;
  canAdjustRoutines: boolean;
  onTogglePinned: (muscle: MuscleGroup) => void;
  onCloseInspector: () => void;
  onAdjustRoutineSet: (
    muscleKey: MuscleGroup,
    routineId: string,
    itemId: string,
    delta: number
  ) => void;
}

export const VolumeGridView: React.FC<VolumeGridViewProps> = ({
  chartData,
  countMode,
  pinnedMuscle,
  inspectedEntry,
  canAdjustRoutines,
  onTogglePinned,
  onCloseInspector,
  onAdjustRoutineSet,
}) => {
  const { tr, language } = useI18n();

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {chartData.map((item) => {
          const target = item.target ?? 8;
          const landmarks = item.landmarks;
          const zone = item.zone;
          const pct = Math.min(100, Math.round((item.sets / landmarks.mrv) * 100));
          const isSelected = pinnedMuscle === item.key;

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onTogglePinned(item.key)}
              aria-pressed={isSelected}
              className={`min-h-[44px] text-left rounded-2xl p-3 transition-colors border cursor-pointer active:scale-[0.99] touch-manipulation ${
                isSelected
                  ? 'bg-[#090f1d] border-sky-400/70'
                  : item.isActive
                  ? 'bg-[#090f1d] border-emerald-500/40'
                  : target === 0
                  ? 'bg-[#090f1d]/50 border-slate-800/50 opacity-65'
                  : 'bg-[#090f1d] border-slate-800/80 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-200 mb-1">
                <span className="truncate pr-1">{item.fullName}</span>
                {item.isActive && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
                    title={tr('No treino de hoje', "In today's workout", 'En el entreno de hoy')}
                  />
                )}
              </div>

              <div className="flex items-baseline justify-between mb-1">
                <div className="flex items-baseline gap-1">
                  <span className="text-lg font-extrabold font-mono tabular-nums text-white">
                    {formatFractionalSets(item.sets)}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 font-mono tabular-nums">
                    {target === 0
                      ? language === 'en'
                        ? '· Off'
                        : language === 'es'
                        ? '· Excluido'
                        : '· Excluído'
                      : `/ ${target}s`}
                  </span>
                </div>
                <span className={`text-[11px] font-semibold font-mono ${zone.color}`}>
                  {target === 0
                    ? 'Off'
                    : zone.zone === 'over_mrv'
                    ? tr('Alto', 'High', 'Alto')
                    : zone.zone === 'mev_mav'
                    ? tr('Ótimo', 'Optimal', 'Óptimo')
                    : zone.zone === 'mav_mrv'
                    ? tr('Pico', 'Peak', 'Pico')
                    : 'Sub'}
                </span>
              </div>

              {countMode === 'effective' && item.indirectSets > 0 && (
                <div className="text-[10px] font-mono text-sky-400 tabular-nums mb-1">
                  {formatFractionalSets(item.directSets)} + {formatFractionalSets(item.indirectSets)}{' '}
                  {tr('sin.', 'syn.', 'sin.')}
                </div>
              )}

              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mb-1.5">
                <div
                  className={`h-full transition-colors duration-300 rounded-full ${
                    zone.zone === 'over_mrv'
                      ? 'bg-rose-500'
                      : zone.zone === 'mav_mrv'
                      ? 'bg-amber-400'
                      : zone.zone === 'mev_mav'
                      ? 'bg-emerald-400'
                      : 'bg-slate-400'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono tabular-nums">
                <span>
                  {tr('Plan', 'Plan', 'Plan')} {formatFractionalSets(item.plannedDisplay)}
                </span>
                <span>MEV {landmarks.mev}</span>
              </div>
            </button>
          );
        })}
      </div>

      {pinnedMuscle && inspectedEntry && (
        <VolumeMuscleInspector
          entry={inspectedEntry}
          allowClose
          canAdjustRoutines={canAdjustRoutines && inspectedEntry.contributors.length > 0}
          onClose={onCloseInspector}
          onAdjustRoutineSet={onAdjustRoutineSet}
        />
      )}
    </div>
  );
};
