/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import { Check, ChevronLeft, ChevronRight, Focus, List } from 'lucide-react';
import { WorkoutItem, WorkoutLogs } from '../../types/workout';
import { getWorkoutSetLog } from '../../utils/workoutLogKeys';
import { useI18n } from '../../utils/i18n';
import { getPreferredScrollBehavior } from '../../utils/mobileInput';
import { soundManager } from '../../utils/audio';

export type ActiveWorkoutViewMode = 'focus' | 'list';

export interface ActiveExerciseNavProps {
  workoutItems: WorkoutItem[];
  logs: WorkoutLogs;
  focusedIndex: number;
  viewMode: ActiveWorkoutViewMode;
  onSelectExercise: (index: number) => void;
  onChangeViewMode: (mode: ActiveWorkoutViewMode) => void;
}

export function getExerciseCompletionStats(
  item: WorkoutItem,
  logs: WorkoutLogs,
  workoutItems?: WorkoutItem[]
): { doneSets: number; totalSets: number; isComplete: boolean } {
  let doneSets = 0;
  for (let s = 1; s <= item.sets; s++) {
    if (getWorkoutSetLog(logs, item, s, workoutItems)?.done) {
      doneSets++;
    }
  }
  return {
    doneSets,
    totalSets: item.sets,
    isComplete: item.sets > 0 && doneSets >= item.sets,
  };
}

export function findNextIncompleteExerciseIndex(
  workoutItems: WorkoutItem[],
  logs: WorkoutLogs,
  fromIndex: number
): number {
  if (workoutItems.length === 0) return -1;

  for (let i = fromIndex + 1; i < workoutItems.length; i++) {
    if (!getExerciseCompletionStats(workoutItems[i], logs, workoutItems).isComplete) {
      return i;
    }
  }
  for (let i = 0; i < fromIndex; i++) {
    if (!getExerciseCompletionStats(workoutItems[i], logs, workoutItems).isComplete) {
      return i;
    }
  }
  return -1;
}

export function findFirstIncompleteExerciseIndex(
  workoutItems: WorkoutItem[],
  logs: WorkoutLogs
): number {
  const idx = workoutItems.findIndex(
    (item) => !getExerciseCompletionStats(item, logs, workoutItems).isComplete
  );
  return idx >= 0 ? idx : 0;
}

export const ActiveExerciseNav: React.FC<ActiveExerciseNavProps> = ({
  workoutItems,
  logs,
  focusedIndex,
  viewMode,
  onSelectExercise,
  onChangeViewMode,
}) => {
  const { t, tr } = useI18n();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const chipRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    const container = scrollContainerRef.current;
    const activeChip = chipRefs.current[focusedIndex];
    if (!container || !activeChip) return;

    const targetLeft =
      activeChip.offsetLeft - container.clientWidth / 2 + activeChip.clientWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: getPreferredScrollBehavior(),
    });
  }, [focusedIndex, workoutItems.length]);

  if (workoutItems.length === 0) return null;

  const safeFocused = Math.max(0, Math.min(focusedIndex, workoutItems.length - 1));

  return (
    <div className="sm:bg-[#0e1628] sm:border sm:border-slate-800/80 sm:rounded-2xl sm:p-3 sm:shadow-sm sm:space-y-2.5">
      {/* Desktop/Tablet: Contador + Seletor de Modo (1 por vez | Lista) */}
      <div className="hidden sm:flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-slate-400 tabular-nums whitespace-nowrap">
            {t.active.exerciseOf
              .replace('{current}', String(safeFocused + 1))
              .replace('{total}', String(workoutItems.length))}
          </span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className="text-xs font-bold text-slate-100 truncate">
            {workoutItems[safeFocused]?.exercise.name}
          </span>
        </div>

        <div
          className="relative grid grid-cols-2 items-center p-0.5 rounded-xl bg-[#090f1d] border border-slate-800 shrink-0"
          role="group"
          aria-label={t.active.viewModeFocus}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-lg bg-emerald-500 shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform"
            style={{
              transform: viewMode === 'list' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
            }}
          />
          <button
            type="button"
            onClick={() => {
              if (viewMode !== 'focus') soundManager.vibrate(8);
              onChangeViewMode('focus');
            }}
            className={`relative z-10 min-h-[44px] sm:min-h-[36px] px-3 rounded-lg text-xs font-semibold select-none inline-flex items-center justify-center gap-1.5 transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.97] touch-manipulation ${
              viewMode === 'focus'
                ? 'text-slate-950 font-bold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
            title={t.active.viewModeFocus}
          >
            <Focus className="w-3.5 h-3.5 shrink-0" />
            <span>{t.active.viewModeFocus}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (viewMode !== 'list') soundManager.vibrate(8);
              onChangeViewMode('list');
            }}
            className={`relative z-10 min-h-[44px] sm:min-h-[36px] px-3 rounded-lg text-xs font-semibold select-none inline-flex items-center justify-center gap-1.5 transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.97] touch-manipulation ${
              viewMode === 'list'
                ? 'text-slate-950 font-bold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
            title={t.active.viewModeList}
          >
            <List className="w-3.5 h-3.5 shrink-0" />
            <span>{t.active.viewModeList}</span>
          </button>
        </div>
      </div>

      {/* Faixa horizontal única no mobile (chips + botão alternar Foco/Lista) */}
      <div className="flex items-center gap-1.5">
        <div
          ref={scrollContainerRef}
          role="tablist"
          aria-label={tr(
            'Navegação rápida entre exercícios',
            'Quick exercise navigation',
            'Navegación rápida entre ejercicios'
          )}
          className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto overscroll-x-contain no-scrollbar scroll-smooth h-scroll-snap h-scroll-fade pr-5 sm:pr-0 scroll-px-1"
        >
          {workoutItems.map((item, idx) => {
            const { doneSets, totalSets, isComplete } = getExerciseCompletionStats(item, logs, workoutItems);
            const isActive = idx === safeFocused;
            const showCompactCount = isActive || doneSets > 0;

            return (
              <button
                key={item.id}
                ref={(el) => {
                  chipRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectExercise(idx)}
                className={`min-h-[44px] sm:min-h-[42px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-left select-none inline-flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer shrink-0 snap-start active:scale-[0.98] touch-manipulation ${
                  isActive
                    ? 'bg-emerald-500/15 border-emerald-400/60 text-white'
                    : isComplete
                    ? 'bg-emerald-500/6 border-emerald-500/25 text-emerald-300/90 hover:border-emerald-500/50'
                    : 'bg-slate-900/55 sm:bg-[#0e1628] border-slate-800/60 sm:border-slate-800/80 text-slate-400 sm:text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                    isComplete || isActive
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800/90 text-slate-400'
                  }`}
                >
                  {isComplete ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : idx + 1}
                </span>

                <span className="text-xs font-semibold whitespace-nowrap max-w-[104px] sm:max-w-[140px] truncate">
                  {item.exercise.name}
                </span>

                <span
                  className={`text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
                    showCompactCount ? 'inline' : 'hidden sm:inline'
                  } ${
                    isComplete || isActive
                      ? 'text-emerald-300 font-bold'
                      : 'text-slate-500'
                  }`}
                >
                  {doneSets}/{totalSets}
                </span>
              </button>
            );
          })}
        </div>

        {/* Toggle compacto de modo no Mobile (1 toque alterna Foco ↔ Lista sem gastar linha extra) */}
        <button
          type="button"
          onClick={() => {
            soundManager.vibrate(8);
            onChangeViewMode(viewMode === 'focus' ? 'list' : 'focus');
          }}
          className="sm:hidden min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-[#0e1628] border border-slate-800/80 text-slate-200 hover:text-white select-none flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-colors touch-manipulation"
          title={viewMode === 'focus' ? t.active.viewModeList : t.active.viewModeFocus}
          aria-label={viewMode === 'focus' ? t.active.viewModeList : t.active.viewModeFocus}
        >
          {viewMode === 'focus' ? (
            <List className="w-4 h-4 text-emerald-400" />
          ) : (
            <Focus className="w-4 h-4 text-emerald-400" />
          )}
        </button>
      </div>
    </div>
  );
};

export interface FocusExercisePagerProps {
  workoutItems: WorkoutItem[];
  logs: WorkoutLogs;
  focusedIndex: number;
  onSelectExercise: (index: number) => void;
}

export const FocusExercisePager: React.FC<FocusExercisePagerProps> = ({
  workoutItems,
  logs,
  focusedIndex,
  onSelectExercise,
}) => {
  const { t, language } = useI18n();
  if (workoutItems.length <= 1) return null;

  const hasPrev = focusedIndex > 0;
  const hasNext = focusedIndex < workoutItems.length - 1;
  const prevItem = hasPrev ? workoutItems[focusedIndex - 1] : null;
  const nextItem = hasNext ? workoutItems[focusedIndex + 1] : null;
  const nextDone = nextItem ? getExerciseCompletionStats(nextItem, logs, workoutItems).isComplete : false;
  const startLabel =
    language === 'en' ? 'Start of workout' : language === 'es' ? 'Inicio del entrenamiento' : 'Início do treino';
  const endLabel =
    language === 'en' ? 'Last exercise' : language === 'es' ? 'Último ejercicio' : 'Último exercício';

  return (
    <div className="grid grid-cols-2 gap-2.5 pt-1">
      <button
        type="button"
        disabled={!hasPrev}
        onClick={() => hasPrev && onSelectExercise(focusedIndex - 1)}
        className={`min-h-[48px] px-3 py-2 rounded-2xl border select-none flex items-center gap-2 transition-colors text-left touch-manipulation ${
          hasPrev
            ? 'bg-[#0e1628] hover:bg-slate-800/80 border-slate-800 text-slate-200 cursor-pointer active:scale-[0.98]'
            : 'bg-slate-950/50 border-slate-900 text-slate-600 cursor-not-allowed opacity-60'
        }`}
      >
        <ChevronLeft className="w-4 h-4 shrink-0 text-slate-400" />
        <div className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium text-slate-500">
            {t.active.prevExercise}
          </span>
          <span className="block text-xs font-bold truncate">
            {prevItem ? `${focusedIndex}. ${prevItem.exercise.name}` : startLabel}
          </span>
        </div>
      </button>

      <button
        type="button"
        disabled={!hasNext}
        onClick={() => hasNext && onSelectExercise(focusedIndex + 1)}
        className={`min-h-[48px] px-3 py-2 rounded-2xl border select-none flex items-center justify-end gap-2 transition-colors text-right touch-manipulation ${
          hasNext
            ? nextDone
              ? 'bg-emerald-500/8 hover:bg-emerald-500/15 border-emerald-500/30 text-emerald-200 cursor-pointer active:scale-[0.98]'
              : 'bg-emerald-500/12 hover:bg-emerald-500/20 border-emerald-500/35 text-white cursor-pointer active:scale-[0.98]'
            : 'bg-slate-950/50 border-slate-900 text-slate-600 cursor-not-allowed opacity-60'
        }`}
      >
        <div className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium text-slate-400">
            {t.active.nextExercise}
          </span>
          <span className="block text-xs font-bold truncate">
            {nextItem ? `${focusedIndex + 2}. ${nextItem.exercise.name}` : endLabel}
          </span>
        </div>
        <ChevronRight className="w-4 h-4 shrink-0 text-emerald-400" />
      </button>
    </div>
  );
};
