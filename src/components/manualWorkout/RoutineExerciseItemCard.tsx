/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { ArrowDown, ArrowUp, GripVertical, RefreshCw, Trash2 } from 'lucide-react';
import { Exercise, WorkoutItem } from '../../types/workout';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp, blurOnEnterKey } from '../../utils/mobileInput';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../../data/exerciseDatabase';
import { getStoredCustomExercises } from '../../utils/exerciseFilters';
import { useI18n } from '../../utils/i18n';

export interface NumericItemDraft {
  sets?: string;
  rest?: string;
}

interface RoutineExerciseItemCardProps {
  item: WorkoutItem;
  index: number;
  totalItems: number;
  activeUserId?: string;
  isSwappingThis: boolean;
  isHoldingThis: boolean;
  isDraggingThis: boolean;
  isDropTargetThis: boolean;
  dragOffsetY: number;
  draggingIdx: number | null;
  draft?: NumericItemDraft;
  onSetDraggingIdx: (idx: number | null) => void;
  onSetHoldingIdx: (idx: number | null) => void;
  onSetDropTargetIdx: (idx: number | null) => void;
  onReorderItems: (fromIdx: number, toIdx: number) => void;
  onPointerDownHandle: (idx: number, e: React.PointerEvent<HTMLButtonElement>) => void;
  onToggleSwap: (idx: number, item: WorkoutItem) => void;
  onCloseSwap: () => void;
  onQuickSwapExercise: (ex: Exercise) => void;
  onMoveUp: (idx: number) => void;
  onMoveDown: (idx: number) => void;
  onRemove: (idx: number) => void;
  onUpdateItem: <K extends keyof WorkoutItem>(idx: number, field: K, value: WorkoutItem[K]) => void;
  onChangeSetsDraft: (itemId: string, raw: string) => void;
  onCommitSetsDraft: (itemId: string, idx: number, currentSets: number) => void;
  onChangeRestDraft: (itemId: string, raw: string) => void;
  onCommitRestDraft: (itemId: string, idx: number, currentRest: number) => void;
}

export const RoutineExerciseItemCard: React.FC<RoutineExerciseItemCardProps> = ({
  item,
  index,
  totalItems,
  activeUserId,
  isSwappingThis,
  isHoldingThis,
  isDraggingThis,
  isDropTargetThis,
  dragOffsetY,
  draggingIdx,
  draft,
  onSetDraggingIdx,
  onSetHoldingIdx,
  onSetDropTargetIdx,
  onReorderItems,
  onPointerDownHandle,
  onToggleSwap,
  onCloseSwap,
  onQuickSwapExercise,
  onMoveUp,
  onMoveDown,
  onRemove,
  onUpdateItem,
  onChangeSetsDraft,
  onCommitSetsDraft,
  onChangeRestDraft,
  onCommitRestDraft,
}) => {
  const { t, tr } = useI18n();

  const swapCandidates = useMemo(() => {
    if (!isSwappingThis) return [];
    const seen = new Set<string>();
    const combined: Exercise[] = [];
    const customSameMuscle = getStoredCustomExercises(activeUserId).filter(
      (ex) => ex.muscleKey === item.muscleKey
    );
    for (const c of [...customSameMuscle, ...(EXERCISE_DATABASE[item.muscleKey] || [])]) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        combined.push(c);
      }
    }
    return combined;
  }, [isSwappingThis, activeUserId, item.muscleKey]);

  return (
    <div
      data-manual-ex-index={index}
      draggable={isDraggingThis}
      onDragStart={(e) => {
        onSetDraggingIdx(index);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(index));
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        onSetDropTargetIdx(index);
      }}
      onDrop={(e) => {
        e.preventDefault();
        const fromIdx =
          draggingIdx !== null ? draggingIdx : parseInt(e.dataTransfer.getData('text/plain'), 10);
        if (!isNaN(fromIdx) && fromIdx !== index) {
          onReorderItems(fromIdx, index);
        }
        onSetHoldingIdx(null);
        onSetDraggingIdx(null);
        onSetDropTargetIdx(null);
      }}
      onDragEnd={() => {
        onSetHoldingIdx(null);
        onSetDraggingIdx(null);
        onSetDropTargetIdx(null);
      }}
      style={{
        ...(isDraggingThis && dragOffsetY !== 0
          ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02) rotate(-0.5deg)` }
          : undefined),
        transition: isDraggingThis
          ? 'none'
          : 'transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.2s ease',
        zIndex: isDraggingThis ? 50 : undefined,
      }}
      className={`p-3 rounded-xl bg-[#0a101d] border transition-colors flex flex-col gap-2.5 text-xs ${
        isDraggingThis ? 'card-dragging' : ''
      } ${isDropTargetThis ? 'card-drop-target' : ''} ${
        isSwappingThis
          ? 'border-emerald-400 ring-1 ring-emerald-400/40 bg-emerald-950/20'
          : 'border-slate-800 hover:border-slate-700'
      }`}
    >
      <div className="flex flex-col gap-2.5">
        {/* Linha 1: Posição + Nome/Músculo + Ações (Trocar, Ordem, Excluir) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onPointerDown={(e) => onPointerDownHandle(index, e)}
              className={`drag-handle-touch touch-none select-none min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-0 px-2.5 sm:px-2 rounded-xl sm:rounded-lg border cursor-grab active:cursor-grabbing flex items-center justify-center gap-0.5 shrink-0 transition-[background-color,border-color,color,transform,opacity] ${
                isDraggingThis
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400 ring-2 ring-emerald-500/30 scale-105'
                  : isHoldingThis
                  ? 'bg-amber-500/20 text-amber-300 border-amber-400/70 ring-2 ring-amber-400/30 animate-pulse'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-emerald-400 border-slate-800'
              }`}
              title={tr('Mantenha pressionado e arraste para mover este exercício', 'Hold and drag to reorder', 'Mantén y arrastra para mover')}
            >
              <GripVertical className="w-3.5 h-3.5" />
              <span className="font-mono font-bold text-[11px] text-slate-300">
                {index + 1}
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <strong className="text-white text-xs sm:text-sm block truncate">
                {item.exercise.name}
              </strong>
              <span className="text-[11px] font-medium text-emerald-400/90 block truncate">
                {t.muscles[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleSwap(index, item)}
              className={`min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-0 px-2.5 py-1 rounded-xl sm:rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 border transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation ${
                isSwappingThis
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold shadow-sm'
                  : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
              }`}
              title={tr('Trocar / alterar este exercício mantendo as séries e repetições', 'Swap this exercise keeping sets and reps', 'Cambiar este ejercicio manteniendo series y repeticiones')}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">
                {isSwappingThis ? tr('Cancelar', 'Cancel', 'Cancelar') : tr('Trocar', 'Swap', 'Cambiar')}
              </span>
            </button>

            <button
              type="button"
              disabled={index === 0}
              onClick={() => onMoveUp(index)}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-0 sm:min-h-0 rounded-xl sm:rounded-lg bg-[#070b14] border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer active:scale-95 touch-manipulation"
              title={tr('Mover para cima', 'Move up', 'Mover arriba')}
              aria-label={tr('Mover para cima', 'Move up', 'Mover arriba')}
            >
              <ArrowUp className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>

            <button
              type="button"
              disabled={index === totalItems - 1}
              onClick={() => onMoveDown(index)}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-0 sm:min-h-0 rounded-xl sm:rounded-lg bg-[#070b14] border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer active:scale-95 touch-manipulation"
              title={tr('Mover para baixo', 'Move down', 'Mover abajo')}
              aria-label={tr('Mover para baixo', 'Move down', 'Mover abajo')}
            >
              <ArrowDown className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onRemove(index)}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-0 sm:min-h-0 rounded-xl sm:rounded-lg text-rose-400 hover:text-rose-300 bg-rose-950/20 hover:bg-rose-950/40 border border-rose-900/30 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
              title={tr('Remover', 'Remove', 'Eliminar')}
              aria-label={tr('Remover exercício', 'Remove exercise', 'Eliminar ejercicio')}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Linha 2: Grade limpa de 3 colunas no Mobile (Séries · Reps · Descanso) */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/60">
          <label className="flex flex-col sm:flex-row sm:items-center gap-1 font-mono text-[11px]">
            <span className="text-slate-400">{tr('Séries', 'Sets', 'Series')}</span>
            <input
              type="number"
              inputMode="numeric"
              enterKeyHint="next"
              min={1}
              max={20}
              value={draft?.sets ?? String(item.sets)}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => {
                const raw = e.target.value;
                onChangeSetsDraft(item.id, raw);
                const parsed = parseInt(raw, 10);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  onUpdateItem(index, 'sets', Math.min(20, Math.max(1, parsed)));
                }
              }}
              onBlur={() => onCommitSetsDraft(item.id, index, item.sets)}
              className="w-full sm:w-14 min-h-[44px] sm:min-h-[38px] bg-[#070b14] border border-slate-700 focus:border-emerald-500 rounded-xl sm:rounded-lg px-2 py-1.5 text-center font-bold text-emerald-400 text-[16px] sm:text-xs focus:outline-none tabular-nums"
            />
          </label>

          <label className="flex flex-col sm:flex-row sm:items-center gap-1 font-mono text-[11px]">
            <span className="text-slate-400">Reps</span>
            <input
              type="text"
              enterKeyHint="next"
              value={item.reps}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => onUpdateItem(index, 'reps', e.target.value)}
              className="w-full sm:w-20 min-h-[44px] sm:min-h-[38px] bg-[#070b14] border border-slate-700 focus:border-emerald-500 rounded-xl sm:rounded-lg px-2 py-1.5 text-center text-slate-200 text-[16px] sm:text-xs focus:outline-none tabular-nums"
            />
          </label>

          <label className="flex flex-col sm:flex-row sm:items-center gap-1 font-mono text-[11px]">
            <span className="text-slate-400">{tr('Desc (s)', 'Rest (s)', 'Desc (s)')}</span>
            <input
              type="number"
              inputMode="numeric"
              enterKeyHint="done"
              step={15}
              min={10}
              max={600}
              value={draft?.rest ?? String(item.rest)}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onKeyDown={blurOnEnterKey}
              onChange={(e) => {
                const raw = e.target.value;
                onChangeRestDraft(item.id, raw);
                const parsed = parseInt(raw, 10);
                if (Number.isFinite(parsed) && parsed >= 10) {
                  onUpdateItem(index, 'rest', Math.min(600, Math.max(10, parsed)));
                }
              }}
              onBlur={() => onCommitRestDraft(item.id, index, item.rest)}
              className="w-full sm:w-16 min-h-[44px] sm:min-h-[38px] bg-[#070b14] border border-slate-700 focus:border-emerald-500 rounded-xl sm:rounded-lg px-2 py-1.5 text-center text-slate-200 text-[16px] sm:text-xs focus:outline-none tabular-nums"
            />
          </label>
        </div>
      </div>

      {/* Painel Rápido Inline quando o usuário clica em "Trocar" neste exercício */}
      {isSwappingThis && (
        <div className="pt-2 border-t border-emerald-500/30 space-y-2 animate-fadeIn">
          <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-300 font-bold">
            <span>
              🔄 {tr(
                `Escolha um substituto rápido de ${t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey} (ou use o catálogo abaixo):`,
                `Pick a quick ${t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey} swap (or use the catalog below):`,
                `Elige un sustituto rápido de ${t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey} (o usa el catálogo abajo):`
              )}
            </span>
            <button
              type="button"
              onClick={onCloseSwap}
              className="min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg text-slate-400 hover:text-white text-[11px] font-semibold cursor-pointer active:scale-95 touch-manipulation shrink-0"
            >
              {tr('Fechar', 'Close', 'Cerrar')}
            </button>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto overscroll-x-contain no-scrollbar pb-1 pr-5 sm:pr-0 h-scroll-snap h-scroll-fade scroll-px-1">
            {swapCandidates.map((candidate) => {
              const isCurrent = candidate.id === item.exercise.id;
              return (
                <button
                  key={candidate.id}
                  type="button"
                  disabled={isCurrent}
                  onClick={() => onQuickSwapExercise(candidate)}
                  className={`min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold border shrink-0 snap-start transition-[background-color,border-color,color,transform,opacity] cursor-pointer touch-manipulation ${
                    isCurrent
                      ? 'bg-slate-800/60 text-slate-500 border-slate-700 cursor-not-allowed'
                      : 'bg-[#070b14] hover:bg-emerald-500/20 text-white hover:text-emerald-200 border-emerald-500/40 active:scale-95'
                  }`}
                >
                  {isCurrent ? `✓ ${candidate.name}` : `➔ ${candidate.name}`}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
