/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { 
  Play, 
  Clock, 
  Layers, 
  Flame, 
  Pencil, 
  Trash2, 
  MoreVertical, 
  Share2, 
  GripVertical,
  Dumbbell,
  ChevronDown,
  ChevronUp,
  Copy,
  BookOpen
} from 'lucide-react';
import { Exercise } from '../../types/workout';
import { MUSCLE_NAMES } from '../../data/muscleNames';
import { getExerciseAnatomy } from '../../utils/exerciseAnatomy';
import { useI18n } from '../../utils/i18n';
import { soundManager } from '../../utils/audio';
import { ActionSheet, ActionSheetItem } from '../common/ActionSheet';
import { AnatomicalMuscleMap } from '../common/AnatomicalMuscleMap';
import { ExerciseGuideModal } from '../ExerciseGuideModal';
import { 
  RoutineCardProps, 
  CarouselItemData, 
  areRoutineCardPropsEqual 
} from './types';

export const RoutineCard = React.memo<RoutineCardProps>(({
  entry,
  isActive,
  isMenuOpen,
  isConfirmingDelete,
  isDraggingThis,
  dragOffset,
  isHoldingThis,
  isDropTargetThis,
  canReorder,
  hasEditHandler,
  hasDuplicateHandler,
  hasDeleteHandler,
  onToggleMenu,
  onCloseMenu,
  onRequestDeleteConfirm,
  onConfirmDelete,
  onStartWorkout,
  onEditRoutine,
  onDuplicateRoutine,
  onShareRoutineClick,
  onPointerDownGrip,
  onCardDragStart,
  onCardDragOver,
  onCardDrop,
  onCardDragEnd,
}) => {
  const { t, tr } = useI18n();
  const { routine, visualIdx } = entry;
  const [isExpanded, setIsExpanded] = useState(false);
  const [expandedExIdx, setExpandedExIdx] = useState<number | null>(null);
  const [guideExercise, setGuideExercise] = useState<Exercise | null>(null);

  return (
    <div
      data-routine-card-index={visualIdx}
      draggable={Boolean(canReorder && isDraggingThis)}
      onDragStart={(e) => onCardDragStart(visualIdx, e)}
      onDragOver={(e) => onCardDragOver(visualIdx, e)}
      onDrop={(e) => onCardDrop(visualIdx, e)}
      onDragEnd={onCardDragEnd}
      style={{
        ...(isDraggingThis && dragOffset && (dragOffset.x !== 0 || dragOffset.y !== 0)
          ? {
              transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(1.025) rotate(-0.5deg)`,
            }
          : {}),
        transition: isDraggingThis
          ? 'none'
          : 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.2s ease',
        zIndex: isDraggingThis ? 50 : undefined,
      }}
      className={`p-4 sm:p-5 rounded-2xl sm:rounded-3xl border transition-colors relative flex flex-col justify-between ${
        isDraggingThis ? 'card-dragging' : ''
      } ${isDropTargetThis ? 'card-drop-target' : ''} ${
        isActive
          ? 'bg-[#0e1628] border-emerald-500/60 shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-400/25'
          : 'bg-[#0e1628] border-slate-800/80 hover:border-slate-700 shadow-sm'
      }`}
    >
      <div className="flex flex-col flex-1 min-h-0">
        {/* Header do Card */}
        <div className="flex items-start justify-between gap-2 mb-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {canReorder && (
              <button
                type="button"
                onPointerDown={(e) => onPointerDownGrip(visualIdx, e)}
                className={`drag-handle-touch touch-none select-none min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] p-2 -ml-2 sm:-ml-1.5 rounded-xl border cursor-grab active:cursor-grabbing shrink-0 flex items-center justify-center transition-[background-color,border-color,color,transform,opacity] ${
                  isDraggingThis
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400 ring-2 ring-emerald-500/30 scale-105'
                    : isHoldingThis
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400/70 ring-2 ring-amber-400/30'
                    : 'bg-transparent hover:bg-slate-800/70 text-slate-500 hover:text-emerald-400 border-transparent'
                }`}
                title={tr(
                  'Mantenha pressionado e arraste para mover este card de treino',
                  'Press and hold to drag and reorder this workout card',
                  'Mantén presionado y arrastra para mover esta tarjeta de entreno'
                )}
                aria-label={tr(
                  `Mantenha pressionado e arraste ${routine.name}`,
                  `Press and hold to drag ${routine.name}`,
                  `Mantén presionado y arrastra ${routine.name}`
                )}
              >
                <GripVertical className="w-4 h-4" />
              </button>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight truncate">
                  {routine.name}
                </h2>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5 flex-wrap">
                <span className="truncate">{routine.subtitle}</span>
                {routine.isCustom && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-300 font-medium">{tr('Personalizado', 'Custom', 'Personalizado')}</span>
                  </>
                )}
                {isActive && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-emerald-400 font-semibold">{tr('Em andamento', 'In progress', 'En curso')}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Botão de 3 Pontos e ActionSheet */}
          <div className="relative shrink-0 flex items-center">
            <button
              type="button"
              onClick={() => onToggleMenu(routine.id)}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-transparent hover:bg-black/5 dark:hover:bg-white/10 text-theme-muted hover:text-theme-heading flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
              title={tr('Mais opções da rotina', 'More routine options', 'Más opciones de la rutina')}
              aria-label={tr('Mais opções da rotina', 'More routine options', 'Más opciones de la rutina')}
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            <ActionSheet
              isOpen={isMenuOpen}
              onClose={onCloseMenu}
              title={routine.name}
              subtitle={routine.subtitle || tr('Ficha de Treino', 'Workout Routine', 'Rutina de Entreno')}
              icon={<Dumbbell className="w-5 h-5 text-emerald-400" />}
              badge={isActive ? tr('ATIVO', 'ACTIVE', 'ACTIVO') : undefined}
            >
              <ActionSheetItem
                onClick={() => {
                  onCloseMenu();
                  onStartWorkout(routine);
                }}
                icon={<Play className="w-5 h-5 fill-current" />}
                title={isActive ? t.continueWorkoutCta : t.workout.startWorkoutBtn}
                description={isActive ? t.nav.returnToActiveTitle : t.startWorkoutCta}
                variant={isActive ? 'accent' : 'default'}
              />

              {hasEditHandler && onEditRoutine && (
                <ActionSheetItem
                  onClick={() => {
                    onCloseMenu();
                    onEditRoutine(routine);
                  }}
                  icon={<Pencil className="w-5 h-5" />}
                  title={t.workout.editBtn}
                  description={t.workout.manualSubtitle}
                />
              )}

              {hasDuplicateHandler && onDuplicateRoutine && (
                <ActionSheetItem
                  onClick={() => {
                    onCloseMenu();
                    onDuplicateRoutine(routine);
                  }}
                  icon={<Copy className="w-5 h-5" />}
                  title={t.workout.duplicateBtn}
                />
              )}

              <ActionSheetItem
                onClick={() => {
                  onCloseMenu();
                  onShareRoutineClick(routine);
                }}
                icon={<Share2 className="w-5 h-5" />}
                title={t.shareBtn}
              />

              {hasDeleteHandler && (
                <div className="pt-2 mt-2 border-t border-theme-menu-subtle">
                  {isConfirmingDelete ? (
                    <div className="p-3 bg-rose-500/10 rounded-2xl border border-rose-500/30 space-y-2.5">
                      <span className="text-xs font-bold text-rose-400 block">
                        {t.workout.confirmDeleteRoutineDesc}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onConfirmDelete(routine.id)}
                          className="flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer text-center active:scale-95 touch-manipulation"
                        >
                          {t.common.delete}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteConfirm(null)}
                          className="flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-bold menu-item-btn border border-theme-subtle bg-theme-surface transition-colors cursor-pointer text-center active:scale-95 text-theme-heading touch-manipulation"
                        >
                          {t.common.cancel}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <ActionSheetItem
                      onClick={() => onRequestDeleteConfirm(routine.id)}
                      icon={<Trash2 className="w-5 h-5" />}
                      title={t.workout.deleteBtn}
                      variant="danger"
                    />
                  )}
                </div>
              )}
            </ActionSheet>
          </div>
        </div>

        {/* Metadados unificados sem caixas extras */}
        <div className="pb-3 mb-3 border-b border-slate-800/75 space-y-1.5 shrink-0">
          {routine.muscleGroups.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-300 font-medium">
              {routine.muscleGroups.map((m, i) => (
                <React.Fragment key={m}>
                  {i > 0 && <span aria-hidden="true" className="text-slate-600">·</span>}
                  <span>{t.muscles[m] || MUSCLE_NAMES[m] || m}</span>
                </React.Fragment>
              ))}
            </div>
          )}

          <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-slate-500" />
              <strong className="text-slate-200">{routine.items.length}</strong> {t.workout.exercisesCountLabel}
            </span>
            <span aria-hidden="true" className="text-slate-700">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-slate-500" />
              <strong className="text-slate-200">{routine.totalSets}</strong> {t.workout.setsUnit}
            </span>
            <span aria-hidden="true" className="text-slate-700">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              ~{routine.estimatedMinutes} {t.workout.minutesAbbr}
            </span>
          </div>
        </div>

        {/* Lista de Exercícios limpa com divisores hairline (sem scroll duplo no mobile) */}
        <div className="mb-3">
          <div className="native-list-group divide-y divide-slate-800/60">
            {(isExpanded ? routine.items : routine.items.slice(0, 4)).map((it, idx) => {
              const isExOpen = expandedExIdx === idx;
              return (
                <div key={idx} className="transition-colors">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.vibrate(8);
                      setExpandedExIdx(isExOpen ? null : idx);
                    }}
                    aria-expanded={isExOpen}
                    className="w-full min-h-[44px] text-left py-2.5 px-1.5 flex items-center justify-between gap-2.5 hover:bg-slate-800/35 active:bg-slate-800/55 rounded-lg transition-colors cursor-pointer active:scale-[0.99] touch-manipulation"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-mono font-semibold text-slate-500 w-5 text-right shrink-0 tabular-nums">
                        {idx + 1}.
                      </span>
                      <span className="text-[13px] font-semibold text-slate-100 truncate">
                        {it.exercise.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-xs text-slate-400 hidden sm:inline">
                        {t.muscles[it.muscleKey] || MUSCLE_NAMES[it.muscleKey] || it.muscleKey}
                      </span>
                      <span className="text-xs text-emerald-400 font-mono font-semibold tabular-nums whitespace-nowrap">
                        {it.sets}×{it.reps}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                          isExOpen ? 'rotate-180 text-emerald-400' : 'text-slate-500'
                        }`}
                      />
                    </div>
                  </button>

                  {isExOpen && (() => {
                    const anatomy = getExerciseAnatomy(it.exercise);
                    return (
                      <div className="ml-5 sm:ml-7 mr-1 mb-2.5 p-3 rounded-xl bg-[#090f1d]/90 border border-slate-800/70 text-xs text-slate-300 flex items-start gap-3 animate-accordionOpen">
                        <div className="shrink-0 pt-0.5">
                          <AnatomicalMuscleMap
                            primaryMuscle={anatomy.primary}
                            secondaryMuscles={anatomy.secondary}
                            mode="primary-only"
                            size="sm"
                            showLabels={false}
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-400">
                            <span className="text-emerald-300 font-semibold">{it.exercise.target}</span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span>{it.exercise.profile}</span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span className="font-mono text-slate-300">{anatomy.tempo.code}</span>
                          </div>
                          <p className="text-slate-200 leading-relaxed font-medium">
                            {tr('Execução', 'Cue', 'Ejecución')}: {it.exercise.cue}
                          </p>
                          <button
                            type="button"
                            onClick={() => setGuideExercise(it.exercise)}
                            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-2 -mx-2 rounded-lg text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                          >
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {tr('Ver mapa muscular completo', 'View full muscle map', 'Ver mapa muscular completo')}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>

          {routine.items.length > 4 && (
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="w-full min-h-[44px] sm:min-h-[36px] text-center py-2 mt-1.5 text-xs font-semibold text-slate-400 hover:text-emerald-400 transition-colors flex items-center justify-center gap-1 cursor-pointer rounded-xl hover:bg-slate-800/35 active:scale-[0.98] touch-manipulation"
            >
              <span>
                {isExpanded
                  ? tr('Recolher exercícios', 'Collapse exercises', 'Ocultar ejercicios')
                  : tr(
                      `Ver todos os ${routine.items.length} exercícios`,
                      `View all ${routine.items.length} exercises`,
                      `Ver los ${routine.items.length} ejercicios`
                    )}
              </span>
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Ações: Iniciar Treino + Editar */}
      <div className="pt-3.5 border-t border-slate-800/75 flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => onStartWorkout(routine)}
          className="min-h-[44px] flex-1 py-2.5 px-4 rounded-xl font-bold text-sm bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center gap-2 transition-[background-color,border-color,color,transform,opacity] cursor-pointer shadow-md shadow-emerald-500/20 active:scale-[0.98] whitespace-nowrap touch-manipulation"
        >
          <Play className="w-4 h-4 fill-slate-950 shrink-0" />
          <span>{isActive ? t.continueWorkoutCta : t.workout.startWorkoutBtn}</span>
        </button>

        {hasEditHandler && onEditRoutine && (
          <button
            type="button"
            onClick={() => onEditRoutine(routine)}
            className="min-h-[44px] min-w-[44px] py-2.5 px-3.5 rounded-xl font-semibold text-xs bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 active:scale-[0.98] whitespace-nowrap touch-manipulation"
            title={t.workout.editBtn}
          >
            <Pencil className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden xs:inline">{t.common.edit}</span>
          </button>
        )}
      </div>
      <ExerciseGuideModal
        exercise={guideExercise}
        isOpen={Boolean(guideExercise)}
        onClose={() => setGuideExercise(null)}
      />
    </div>
  );
}, areRoutineCardPropsEqual);

RoutineCard.displayName = 'RoutineCard';

interface HorizontalRoutineSlotProps {
  index: number;
  itemWidth: number;
  data: CarouselItemData;
}

export const HorizontalRoutineSlot = React.memo(({ index, itemWidth, data }: HorizontalRoutineSlotProps) => {
  const entry = data.entries[index];
  if (!entry) return null;

  return (
    <div
      style={{
        width: itemWidth,
      }}
      className="shrink-0 snap-start pr-3 sm:pr-4 pt-1 pb-2"
    >
      <RoutineCard
        entry={entry}
        isActive={data.activeRoutineId === entry.routine.id}
        isMenuOpen={data.openMenuId === entry.routine.id}
        isConfirmingDelete={data.confirmDeleteId === entry.routine.id}
        isDraggingThis={data.draggingIdx === entry.visualIdx}
        dragOffset={data.draggingIdx === entry.visualIdx ? data.dragOffset : undefined}
        isHoldingThis={data.holdingIdx === entry.visualIdx}
        isDropTargetThis={data.dropTargetIdx === entry.visualIdx && data.draggingIdx !== entry.visualIdx}
        canReorder={data.canReorder}
        hasEditHandler={data.hasEditHandler}
        hasDuplicateHandler={data.hasDuplicateHandler}
        hasDeleteHandler={data.hasDeleteHandler}
        onToggleMenu={data.onToggleMenu}
        onCloseMenu={data.onCloseMenu}
        onRequestDeleteConfirm={data.onRequestDeleteConfirm}
        onConfirmDelete={data.onConfirmDelete}
        onStartWorkout={data.onStartWorkout}
        onEditRoutine={data.onEditRoutine}
        onDuplicateRoutine={data.onDuplicateRoutine}
        onShareRoutineClick={data.onShareRoutineClick}
        onPointerDownGrip={data.onPointerDownGrip}
        onCardDragStart={data.onCardDragStart}
        onCardDragOver={data.onCardDragOver}
        onCardDrop={data.onCardDrop}
        onCardDragEnd={data.onCardDragEnd}
      />
    </div>
  );
});

HorizontalRoutineSlot.displayName = 'HorizontalRoutineSlot';
