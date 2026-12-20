/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ExerciseCard } from '../ExerciseCard';
import { WorkoutItemRowProps, areWorkoutItemRowEqual } from './types';

export const MemoizedWorkoutItemRow: React.FC<WorkoutItemRowProps> = React.memo(
  ({
    item,
    allWorkoutItems,
    index,
    totalItems,
    logs,
    history,
    sessions,
    isDragging,
    dragOffsetY,
    isHoldingDrag,
    isDropTarget,
    hideDragHandle,
    disableCardSwipeDelete,
    onMoveUp,
    onMoveDown,
    onDeleteExercise,
    onUpdateLog,
    onUpdateSetType,
    onUpdateSetRir,
    onToggleSuperset,
    onToggleSet,
    onUpdateRest,
    onOpenWarmup,
    onOpenSwap,
    onAddSet,
    onRemoveSet,
    onDeleteSet,
    onOpenAnalytics,
    onDragStartCard,
    onDragOverCard,
    onDropCard,
    onDragEndCard,
    onPointerDownDragHandle,
  }) => {
    return (
      <ExerciseCard
        item={item}
        allWorkoutItems={allWorkoutItems}
        index={index}
        logs={logs}
        history={history}
        sessions={sessions}
        canMoveUp={index > 0}
        canMoveDown={index < totalItems - 1}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onDeleteExercise={onDeleteExercise}
        onUpdateLog={onUpdateLog}
        onUpdateSetType={onUpdateSetType}
        onUpdateSetRir={onUpdateSetRir}
        onToggleSuperset={onToggleSuperset}
        onToggleSet={onToggleSet}
        onUpdateRest={onUpdateRest}
        onOpenWarmup={onOpenWarmup}
        onOpenSwap={onOpenSwap}
        onAddSet={onAddSet}
        onRemoveSet={onRemoveSet}
        onDeleteSet={onDeleteSet ? (setNum) => onDeleteSet(index, setNum) : undefined}
        onOpenAnalytics={onOpenAnalytics}
        isDragging={isDragging}
        dragOffsetY={dragOffsetY}
        isHoldingDrag={isHoldingDrag}
        isDropTarget={isDropTarget}
        hideDragHandle={hideDragHandle}
        disableCardSwipeDelete={disableCardSwipeDelete}
        onDragStartCard={onDragStartCard}
        onDragOverCard={onDragOverCard}
        onDropCard={onDropCard}
        onDragEndCard={onDragEndCard}
        onPointerDownDragHandle={onPointerDownDragHandle}
      />
    );
  },
  areWorkoutItemRowEqual
);

MemoizedWorkoutItemRow.displayName = 'MemoizedWorkoutItemRow';
