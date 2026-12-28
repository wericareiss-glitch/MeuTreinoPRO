/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { RoutineVisualEntry } from './types';
import { useI18n } from '../../utils/i18n';

export interface RoutineCarouselNavProps {
  entries: RoutineVisualEntry[];
  currentVisibleIdx: number;
  activeRoutineId: string | null;
  onSelectIndex: (idx: number) => void;
  onPrev: () => void;
  onNext: () => void;
}

export const RoutineCarouselNav: React.FC<RoutineCarouselNavProps> = ({
  entries,
  currentVisibleIdx,
  activeRoutineId,
  onSelectIndex,
  onPrev,
  onNext,
}) => {
  const { tr } = useI18n();
  if (entries.length <= 1) return null;

  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-1 w-full max-w-full">
      <div className="flex flex-wrap items-center gap-1.5 py-1 min-w-0 flex-1">
        {entries.map((entry, idx) => {
          const isCurrent = idx === currentVisibleIdx;
          const isActiveRoutine = entry.routine.id === activeRoutineId;
          return (
            <button
              key={entry.routine.id}
              type="button"
              onClick={() => onSelectIndex(idx)}
              className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold transition-[background-color,border-color,color,transform,opacity] shrink-0 flex items-center gap-1.5 cursor-pointer border active:scale-95 touch-manipulation ${
                isCurrent
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                  : isActiveRoutine
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                  : 'bg-[#101828] text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
              }`}
            >
              <span className="font-black">{entry.routine.letter}</span>
              <span className="max-w-[96px] truncate font-semibold opacity-90">
                {entry.routine.name.replace(/^Treino\s+[A-Z]\s*[-–—]?\s*/i, '') || entry.routine.name}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onPrev}
          disabled={currentVisibleIdx <= 0}
          className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-xl bg-[#101828] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-slate-200 border border-slate-800 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
          aria-label={tr('Treino anterior', 'Previous workout', 'Entreno anterior')}
          title={tr('Treino anterior', 'Previous workout', 'Entreno anterior')}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-[11px] font-mono font-bold text-slate-400 px-1 tabular-nums">
          {Math.min(currentVisibleIdx + 1, entries.length)}/{entries.length}
        </span>
        <button
          type="button"
          onClick={onNext}
          disabled={currentVisibleIdx >= entries.length - 1}
          className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-xl bg-[#101828] hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-slate-200 border border-slate-800 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
          aria-label={tr('Próximo treino', 'Next workout', 'Siguiente entreno')}
          title={tr('Próximo treino', 'Next workout', 'Siguiente entreno')}
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
