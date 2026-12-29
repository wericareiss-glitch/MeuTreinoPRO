/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { WorkoutLogs } from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { safeStorage, parseDecimalNumber } from '../utils/storage';
import { getOptimalProgressionSuggestion } from '../utils/progressiveOverload';
import { soundManager } from '../utils/audio';
import { getExerciseHistoricalPR, checkSetPR } from '../utils/prEngine';
import { useI18n } from '../utils/i18n';
import { useExperienceMode } from '../utils/experienceMode';
import {
  getDefaultWeightStep,
  getWeightStepOptions,
  useWeightUnit,
} from '../utils/weightUnit';

import { ExerciseCardProps } from './exerciseCard/types';
import { ExerciseCardHeader } from './exerciseCard/ExerciseCardHeader';
import { ExerciseCardToolbar } from './exerciseCard/ExerciseCardToolbar';
import { ExerciseDeleteSheet } from './exerciseCard/ExerciseDeleteSheet';
import { ExerciseGoalSection, useExerciseGoalController } from './exerciseCard/ExerciseGoalSection';
import { useCardSwipeToDelete } from './exerciseCard/useCardSwipeToDelete';
import { useExerciseLocalLogs } from './exerciseCard/useExerciseLocalLogs';
import { SetRow } from './exerciseCard/SetRow';
import {
  getWorkoutSetLogKey,
  getWorkoutSetLog,
} from '../utils/workoutLogKeys';
import { isBodyweightExercise } from '../utils/sessionRebuilder';

const PlateCalculatorModal = React.lazy(() =>
  import('./PlateCalculatorModal').then((m) => ({ default: m.PlateCalculatorModal }))
);

export type { ExerciseCardProps };

export function areExerciseLogsEqualForCard(
  exerciseId: string,
  setsCount: number,
  prevLogs: WorkoutLogs,
  nextLogs: WorkoutLogs,
  itemId?: string
): boolean {
  if (prevLogs === nextLogs) return true;
  const maxSets = Math.max(setsCount, 10);
  for (let s = 1; s <= maxSets; s++) {
    const keysToCheck = itemId ? [`${itemId}__${s}`, `${exerciseId}_${s}`] : [`${exerciseId}_${s}`];
    for (const key of keysToCheck) {
      const a = prevLogs[key];
      const b = nextLogs[key];
      if (a === b) continue;
      if (!a || !b) return false;
      if (
        a.weight !== b.weight ||
        a.reps !== b.reps ||
        a.done !== b.done ||
        a.setType !== b.setType
      ) {
        return false;
      }
    }
  }
  return true;
}

export function areExerciseCardPropsEqual(
  prev: ExerciseCardProps,
  next: ExerciseCardProps
): boolean {
  if (
    prev.index !== next.index ||
    prev.canMoveUp !== next.canMoveUp ||
    prev.canMoveDown !== next.canMoveDown ||
    prev.isDragging !== next.isDragging ||
    prev.dragOffsetY !== next.dragOffsetY ||
    prev.isHoldingDrag !== next.isHoldingDrag ||
    prev.isDropTarget !== next.isDropTarget ||
    prev.hideDragHandle !== next.hideDragHandle ||
    prev.disableCardSwipeDelete !== next.disableCardSwipeDelete ||
    prev.sessions !== next.sessions
  ) {
    return false;
  }

  const prevDup = Boolean(
    prev.allWorkoutItems &&
      prev.allWorkoutItems.filter((it) => it.exercise.id === prev.item.exercise.id).length > 1
  );
  const nextDup = Boolean(
    next.allWorkoutItems &&
      next.allWorkoutItems.filter((it) => it.exercise.id === next.item.exercise.id).length > 1
  );
  if (prevDup !== nextDup) {
    return false;
  }

  if (prev.item !== next.item) {
    if (
      prev.item.id !== next.item.id ||
      prev.item.sets !== next.item.sets ||
      prev.item.reps !== next.item.reps ||
      prev.item.rest !== next.item.rest ||
      prev.item.muscleKey !== next.item.muscleKey ||
      prev.item.supersetGroup !== next.item.supersetGroup ||
      prev.item.exercise.id !== next.item.exercise.id ||
      prev.item.exercise.name !== next.item.exercise.name
    ) {
      return false;
    }
  }

  const exId = next.item.exercise.id;
  if (!areExerciseLogsEqualForCard(exId, next.item.sets, prev.logs, next.logs, next.item.id)) {
    return false;
  }
  if (!areExerciseLogsEqualForCard(exId, next.item.sets, prev.history, next.history)) {
    return false;
  }

  return true;
}

export const ExerciseCard: React.FC<ExerciseCardProps> = React.memo(({
  item,
  allWorkoutItems,
  index,
  logs,
  history,
  sessions = [],
  onUpdateLog,
  onUpdateSetType,
  onToggleSuperset,
  onToggleSet,
  onOpenWarmup,
  onOpenSwap,
  onAddSet,
  onRemoveSet,
  onDeleteSet,
  onUpdateRest,
  onOpenAnalytics,
  canMoveUp = false,
  canMoveDown = false,
  onMoveUp,
  onMoveDown,
  onDeleteExercise,
  isDragging = false,
  dragOffsetY = 0,
  isHoldingDrag = false,
  isDropTarget = false,
  hideDragHandle = false,
  disableCardSwipeDelete = false,
  onDragStartCard,
  onDragOverCard,
  onDropCard,
  onDragEndCard,
  onPointerDownDragHandle,
}) => {
  const { isEssential } = useExperienceMode();
  const [weightUnit] = useWeightUnit();
  const { t, language } = useI18n();
  const tr = useCallback(
    (ptText: string, enText: string, esText: string) =>
      language === 'en' ? enText : language === 'es' ? esText : ptText,
    [language]
  );

  const [expandedSets, setExpandedSets] = useState<Record<string, boolean>>({});
  const [isCardCollapsed, setIsCardCollapsed] = useState<boolean>(false);
  const [plateCalcState, setPlateCalcState] = useState<{
    isOpen: boolean;
    logKey: string | null;
    initialWeightKg: number;
  }>({ isOpen: false, logKey: null, initialWeightKg: 60 });

  const [weightStep, setWeightStep] = useState<number>(() => {
    const opts = getWeightStepOptions(weightUnit);
    const saved = safeStorage.get<number>('meutreino_weight_step', getDefaultWeightStep(weightUnit));
    return opts.includes(saved) ? saved : getDefaultWeightStep(weightUnit);
  });

  useEffect(() => {
    const opts = getWeightStepOptions(weightUnit);
    setWeightStep((curr) => (opts.includes(curr) ? curr : getDefaultWeightStep(weightUnit)));
  }, [weightUnit]);

  const handleSelectWeightStep = useCallback((step: number) => {
    setWeightStep(step);
    safeStorage.set('meutreino_weight_step', step);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('meutreino:weight-step-changed', { detail: { step } }));
    }
    soundManager.vibrate(10);
  }, []);

  const handleCycleWeightStep = useCallback(() => {
    const opts = getWeightStepOptions(weightUnit);
    const idx = opts.indexOf(weightStep);
    const nextStep = opts[(idx + 1) % opts.length];
    handleSelectWeightStep(nextStep);
  }, [weightStep, weightUnit, handleSelectWeightStep]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStepChange = (e: Event) => {
      const next = (e as CustomEvent<{ step?: number }>).detail?.step;
      const opts = getWeightStepOptions(weightUnit);
      if (typeof next === 'number' && opts.includes(next)) {
        setWeightStep(next);
      }
    };
    window.addEventListener('meutreino:weight-step-changed', onStepChange);
    return () => window.removeEventListener('meutreino:weight-step-changed', onStepChange);
  }, [weightUnit]);

  const ex = item.exercise;
  const isBodyweight = useMemo(() => isBodyweightExercise(ex), [ex]);
  const muscleName = t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey;

  const handleExpandCard = useCallback(() => setIsCardCollapsed(false), []);

  const {
    activeGoal,
    activeGoalLabel,
    isEditingGoal,
    setIsEditingGoal,
    goalWeightDraft,
    setGoalWeightDraft,
    goalRepsDraft,
    setGoalRepsDraft,
    goalAchievedNotice,
    setGoalAchievedNotice,
    handleOpenGoalEditor,
    handleSaveInlineGoal,
    handleRemoveGoal,
    handleBumpGoal,
    checkAndRecordGoalAchievement,
  } = useExerciseGoalController({
    exerciseName: ex.name,
    weightUnit,
    weightStep,
    isBodyweight,
    onExpandCard: handleExpandCard,
  });

  const progression = useMemo(
    () => getOptimalProgressionSuggestion(ex, item.reps, history, {}, sessions),
    // language & weightUnit ensure localized labels and kg/lb formatting stay reactive without recomputing on live typing
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ex, item.reps, history, sessions, language, weightUnit]
  );

  const prevWorkingSets = useMemo(() => {
    let latestTs = -Infinity;
    let latestSets: { weight: number; reps: number }[] = [];
    const targetNameLower = (ex.name || '').trim().toLowerCase();

    for (const sess of sessions) {
      const match = (sess.completedExercises || []).find(
        (ce) =>
          (ce.exerciseId && ce.exerciseId === ex.id) ||
          (Boolean(targetNameLower) && (ce.name || '').trim().toLowerCase() === targetNameLower)
      );
      if (match && (match.sets || []).length > 0) {
        const nonWarmup = match.sets.filter((st) => st.setType !== 'warmup');
        if (nonWarmup.length > 0) {
          const parsedTs = sess.date ? Date.parse(sess.date) : NaN;
          const ts = Number.isFinite(parsedTs) ? parsedTs : 0;
          if (latestSets.length === 0 || ts > latestTs) {
            latestTs = ts;
            latestSets = nonWarmup;
          }
        }
      }
    }
    return latestSets;
  }, [sessions, ex.id, ex.name]);

  const historyWorkingSets = useMemo(() => {
    const prefix = `${ex.id}_`;
    return Object.entries(history)
      .filter(
        ([k, v]) =>
          k.startsWith(prefix) &&
          /^\d+$/.test(k.slice(prefix.length)) &&
          v?.setType !== 'warmup' &&
          Boolean(v?.reps && (v?.weight || isBodyweight))
      )
      .sort((a, b) => parseInt(a[0].slice(prefix.length), 10) - parseInt(b[0].slice(prefix.length), 10))
      .map(([, v]) => ({
        weight: v.weight || '0',
        reps: v.reps,
      }));
  }, [history, ex.id, isBodyweight]);

  const historicalPR = useMemo(
    () => getExerciseHistoricalPR(ex.name, sessions, history, ex.id),
    [ex.name, ex.id, sessions, history]
  );

  const targetMaxReps = useMemo(() => {
    const repsText = typeof item.reps === 'string' ? item.reps : '';
    const nums = repsText.match(/\d+/g)?.map(Number) || [10];
    return nums.length > 0 ? Math.max(...nums) : 10;
  }, [item.reps]);

  const { completedSetsForEx, firstPendingSetIndex } = useMemo(() => {
    let count = 0;
    let firstPending = -1;
    for (let s = 1; s <= item.sets; s++) {
      if (getWorkoutSetLog(logs, item, s, allWorkoutItems)?.done) {
        count++;
      } else if (firstPending === -1) {
        firstPending = s - 1;
      }
    }
    return { completedSetsForEx: count, firstPendingSetIndex: firstPending };
  }, [logs, item, allWorkoutItems]);

  const isAllSetsDone = completedSetsForEx === item.sets && item.sets > 0;

  const clearPendingSaveTimerRef = useRef<() => void>(() => {});
  const handleBeforeSwipeDelete = useCallback(() => {
    clearPendingSaveTimerRef.current();
  }, []);

  const {
    cardSurfaceRef,
    isCardSwipeArmed,
    isCardSwipingRef,
    isExiting,
    confirmDeleteMode,
    setConfirmDeleteMode,
    triggerSmoothDelete,
    requestCardDeleteConfirmation,
    handleCardPointerDown,
    handleCardPointerMove,
    handleCardPointerUp,
    handleCardPointerCancel,
  } = useCardSwipeToDelete({
    index,
    disableCardSwipeDelete,
    onDeleteExercise,
    onBeforeDelete: handleBeforeSwipeDelete,
  });

  const handleRequestDeleteLastSet = useCallback(() => {
    setConfirmDeleteMode('last_set');
  }, [setConfirmDeleteMode]);

  const {
    localLogs,
    setLocalLogs,
    autoSaveStatus,
    setAutoSaveStatus,
    clearPendingSaveTimer,
    handleInputChange,
    handleReplicateSet,
    handleReplicateFirstSetToAll,
    handleApplySuggestedWeight,
    canFillFromLastSession,
    handleFillFromLastSession,
    handleDeleteIndividualSet,
  } = useExerciseLocalLogs({
    item,
    allWorkoutItems,
    index,
    logs,
    isBodyweight,
    prevWorkingSets,
    targetMaxReps,
    onUpdateLog,
    onRemoveSet,
    onDeleteSet,
    onDeleteExercise,
    onRequestDeleteLastSet: handleRequestDeleteLastSet,
  });

  clearPendingSaveTimerRef.current = clearPendingSaveTimer;

  const handleAdjustRest = useCallback(
    (delta: number) => {
      if (onUpdateRest) {
        onUpdateRest(index, Math.max(15, item.rest + delta));
      }
    },
    [index, item.rest, onUpdateRest]
  );

  const firstSetWeight = useMemo(() => {
    for (let s = 1; s <= item.sets; s++) {
      const k = getWorkoutSetLogKey(item, s);
      const existing = getWorkoutSetLog(logs, item, s, allWorkoutItems);
      if (existing?.setType === 'warmup') continue;
      const w = localLogs[k]?.weight || existing?.weight;
      if (w) return w;
    }
    if (progression.currentWeight > 0) {
      return String(progression.currentWeight);
    }
    const fallbackKey = getWorkoutSetLogKey(item, 1);
    return (
      localLogs[fallbackKey]?.weight ||
      getWorkoutSetLog(logs, item, 1, allWorkoutItems)?.weight ||
      '60'
    );
  }, [allWorkoutItems, item, localLogs, logs, progression.currentWeight]);

  const handleToggleExpandSet = useCallback((logKey: string, expanded: boolean) => {
    setExpandedSets((prev) => ({ ...prev, [logKey]: expanded }));
  }, []);

  const handleCompleteSet = useCallback(
    (logKey: string, finalWeight: string, finalReps: string) => {
      clearPendingSaveTimer();
      setAutoSaveStatus('idle');

      const currWeight = localLogs[logKey]?.weight;
      const currReps = localLogs[logKey]?.reps;

      if (finalWeight !== currWeight || finalReps !== currReps) {
        setLocalLogs((prev) => ({
          ...prev,
          [logKey]: {
            weight: finalWeight,
            reps: finalReps,
          },
        }));
      }

      const matchNum = logKey.match(/(?:__|_)(\d+)$/);
      const parsedSetNum = matchNum ? parseInt(matchNum[1], 10) : 0;
      const existingSetLog =
        parsedSetNum > 0 ? getWorkoutSetLog(logs, item, parsedSetNum, allWorkoutItems) : logs[logKey];
      const willBeDone = !existingSetLog?.done;

      onUpdateLog(logKey, 'weight', finalWeight);
      onUpdateLog(logKey, 'reps', finalReps);

      // Só dispara fanfarra de PR, meta atingida ou vibração ao CONCLUIR a série (nunca ao desmarcar; aquecimentos não contam)
      if (willBeDone) {
        const isWarmupSet = existingSetLog?.setType === 'warmup';
        const numericWeight = parseDecimalNumber(finalWeight) || 0;
        const numericReps = parseInt(finalReps, 10) || 0;
        const checkFinalPR = isWarmupSet
          ? null
          : checkSetPR(ex.name, numericWeight, numericReps, historicalPR);

        const goalHit = checkAndRecordGoalAchievement(numericWeight, numericReps, isWarmupSet);

        if (checkFinalPR || goalHit) {
          soundManager.playPRCelebration();
        } else {
          soundManager.vibrateSetComplete();
        }
      }

      // Descanso automático ativado discretamente com o tempo de descanso do exercício
      onToggleSet(logKey, item.rest);
      setExpandedSets((prev) => ({ ...prev, [logKey]: false }));
    },
    [
      allWorkoutItems,
      checkAndRecordGoalAchievement,
      clearPendingSaveTimer,
      ex.name,
      historicalPR,
      item,
      localLogs,
      logs,
      onToggleSet,
      onUpdateLog,
      setAutoSaveStatus,
      setLocalLogs,
    ]
  );

  const handleRepeatAndCompleteSet = useCallback(
    (targetSetNum: number, sourceSetNum: number) => {
      const sourceKey = getWorkoutSetLogKey(item, sourceSetNum);
      const targetKey = getWorkoutSetLogKey(item, targetSetNum);
      const src = localLogs[sourceKey] || getWorkoutSetLog(logs, item, sourceSetNum, allWorkoutItems);
      if (!src || (!src.weight && !src.reps)) return;

      const nextWeight = src.weight || '0';
      const nextReps = src.reps || targetMaxReps.toString();
      handleCompleteSet(targetKey, nextWeight, nextReps);
    },
    [allWorkoutItems, handleCompleteSet, item, localLogs, logs, targetMaxReps]
  );

  const handleOpenDefaultPlateCalc = useCallback(() => {
    const targetSetIdx = firstPendingSetIndex >= 0 ? firstPendingSetIndex : 0;
    const targetKey = getWorkoutSetLogKey(item, targetSetIdx + 1);
    const currentW = parseDecimalNumber(localLogs[targetKey]?.weight || firstSetWeight) || 60;
    setPlateCalcState({
      isOpen: true,
      logKey: targetKey,
      initialWeightKg: currentW,
    });
  }, [firstPendingSetIndex, firstSetWeight, item, localLogs]);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl touch-pan-y transition-[background-color,border-color,color,transform,opacity] duration-300 ${
        isExiting
          ? 'opacity-0 scale-95 -translate-x-full max-h-0 my-0 py-0 overflow-hidden'
          : 'mb-3'
      }`}
    >
      {/* Camada vermelha revelada suavemente ao arrastar o card para a esquerda */}
      {!disableCardSwipeDelete && onDeleteExercise && (
        <div
          className="absolute inset-y-0 right-0 w-36 bg-gradient-to-l from-rose-600 via-rose-600 to-rose-700/95 flex items-center justify-center gap-2 text-white btn-solid-white-text font-black text-xs px-3 select-none cursor-pointer z-0 rounded-r-2xl transition-colors"
          onClick={requestCardDeleteConfirmation}
        >
          <Trash2
            className={`w-5 h-5 stroke-[2.5] transition-transform duration-200 ${
              isCardSwipeArmed ? 'scale-125 text-white' : 'scale-100 text-rose-200'
            }`}
          />
          <span className={isCardSwipeArmed ? 'font-black uppercase tracking-wider text-[11px]' : 'font-bold text-[11px]'}>
            {isCardSwipeArmed
              ? tr('Solte p/ Excluir', 'Release to Delete', 'Suelta p/ Eliminar')
              : t.common.delete}
          </span>
        </div>
      )}

      {/* Card do Exercício com translação de swipe suave */}
      <div
        ref={cardSurfaceRef}
        id={`exercise-card-${index}`}
        data-exercise-card-index={index}
        draggable={Boolean(isDragging)}
        onDragStart={(e) => onDragStartCard?.(index, e)}
        onDragOver={(e) => onDragOverCard?.(index, e)}
        onDrop={(e) => onDropCard?.(index, e)}
        onDragEnd={() => onDragEndCard?.()}
        onPointerDown={handleCardPointerDown}
        onPointerMove={handleCardPointerMove}
        onPointerUp={handleCardPointerUp}
        onPointerCancel={handleCardPointerCancel}
        onLostPointerCapture={handleCardPointerCancel}
        style={{
          ...(isExiting
            ? { transform: 'translateX(-120%)', opacity: 0 }
            : isDragging && dragOffsetY !== 0
              ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.025) rotate(-0.5deg)` }
              : undefined),
          transition:
            isCardSwipingRef.current || isDragging
              ? 'none'
              : 'transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.28s ease',
          zIndex: isDragging ? 50 : undefined,
        }}
        className={`relative z-10 active-workout-card bg-slate-900 border rounded-2xl overflow-hidden shadow-lg transition-colors scroll-mt-[calc(5rem+env(safe-area-inset-top))] ${
          isDragging ? 'card-dragging' : ''
        } ${isDropTarget ? 'card-drop-target' : ''} ${
          isHoldingDrag ? 'card-holding' : ''
        } ${
          item.supersetGroup ? 'border-l-[3px] border-l-violet-500' : ''
        } ${
          isAllSetsDone
            ? 'border-emerald-500/45 ring-1 ring-emerald-500/15'
            : 'border-slate-800 hover:border-slate-700/80'
        }`}
      >
        {/* 1. Header do Exercício */}
        <ExerciseCardHeader
          index={index}
          exercise={ex}
          muscleName={muscleName}
          setsCount={item.sets}
          completedSetsCount={completedSetsForEx}
          isAllSetsDone={isAllSetsDone}
          restSeconds={item.rest}
          onAdjustRest={handleAdjustRest}
          isCardCollapsed={isCardCollapsed}
          onToggleCardCollapsed={() => setIsCardCollapsed((prev) => !prev)}
          autoSaveStatus={autoSaveStatus}
          isDragging={isDragging}
          isHoldingDrag={isHoldingDrag}
          hideDragHandle={hideDragHandle}
          onPointerDownDragHandle={onPointerDownDragHandle}
          firstSetWeight={firstSetWeight}
          progression={progression}
          onApplySuggestedWeight={handleApplySuggestedWeight}
          onAddSet={onAddSet}
          onRemoveSet={onRemoveSet}
          onOpenSwap={onOpenSwap}
          onOpenWarmup={onOpenWarmup}
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          onMoveUp={onMoveUp}
          onMoveDown={onMoveDown}
          onDeleteExercise={onDeleteExercise}
          onOpenAnalytics={onOpenAnalytics}
          onOpenPlateCalculator={!isBodyweight ? handleOpenDefaultPlateCalc : undefined}
          onOpenGoalEditor={handleOpenGoalEditor}
          goalLabel={activeGoalLabel || undefined}
          supersetGroup={item.supersetGroup}
          canToggleSuperset={(allWorkoutItems?.length || 0) >= 2}
          onToggleSuperset={onToggleSuperset}
        />

        {/* 2. Lista de Séries */}
        {isCardCollapsed ? (
          <div className="px-3.5 py-2.5 bg-slate-950/50 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400">
              {isAllSetsDone
                ? tr(
                    `✓ Todas as ${item.sets} séries concluídas neste exercício.`,
                    `✓ All ${item.sets} sets completed for this exercise.`,
                    `✓ Todas las ${item.sets} series completadas en este ejercicio.`
                  )
                : tr(
                    `${completedSetsForEx} de ${item.sets} séries concluídas (${item.sets - completedSetsForEx} pendentes).`,
                    `${completedSetsForEx} of ${item.sets} sets completed (${item.sets - completedSetsForEx} pending).`,
                    `${completedSetsForEx} de ${item.sets} series completadas (${item.sets - completedSetsForEx} pendientes).`
                  )}
            </span>
            <button
              type="button"
              onClick={() => setIsCardCollapsed(false)}
              className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs flex items-center gap-1 cursor-pointer active:scale-95 touch-manipulation shrink-0"
            >
              <span>{tr('Expandir Séries', 'Expand Sets', 'Expandir Series')}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="p-2 sm:p-4 landscape:p-3 space-y-2 sm:space-y-3">
            {/* Barra Superior da Seção de Séries */}
            <ExerciseCardToolbar
              historicalPR={historicalPR}
              isEssential={isEssential}
              canFillFromLastSession={canFillFromLastSession}
              onFillFromLastSession={handleFillFromLastSession}
              weightStep={weightStep}
              onCycleWeightStep={handleCycleWeightStep}
              onSelectWeightStep={handleSelectWeightStep}
              setsCount={item.sets}
              onReplicateFirstSetToAll={handleReplicateFirstSetToAll}
              goalLabel={activeGoalLabel || undefined}
              goalAchieved={Boolean(goalAchievedNotice || activeGoal?.achievedAt)}
              onOpenGoalEditor={handleOpenGoalEditor}
              onOpenPlateCalculator={!isBodyweight ? handleOpenDefaultPlateCalc : undefined}
            />

            {/* Banner de Meta Atingida & Editor Inline de Meta */}
            <ExerciseGoalSection
              activeGoal={activeGoal}
              isBodyweight={isBodyweight}
              weightUnit={weightUnit}
              goalAchievedNotice={goalAchievedNotice}
              onDismissNotice={() => setGoalAchievedNotice(null)}
              onBumpGoal={handleBumpGoal}
              isEditingGoal={isEditingGoal}
              goalWeightDraft={goalWeightDraft}
              onGoalWeightDraftChange={setGoalWeightDraft}
              goalRepsDraft={goalRepsDraft}
              onGoalRepsDraftChange={setGoalRepsDraft}
              onCloseEditor={() => setIsEditingGoal(false)}
              onSaveGoal={handleSaveInlineGoal}
              onRemoveGoal={handleRemoveGoal}
            />

            {/* CARD ÚNICO UNIFICADO COM TODAS AS SÉRIES DO EXERCÍCIO */}
            <div className="set-table-container bg-[#080d19] border border-slate-800/80 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 sm:grid sm:grid-cols-12 sm:gap-1 px-2.5 sm:px-3 py-2 bg-[#0c1426] border-b border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 text-center select-none w-full max-w-full">
                <div className="sm:hidden w-8 shrink-0" title={tr('Tipo da série: toque no número p/ W/D/F', 'Set type: tap number for W/D/F', 'Tipo de serie: toca el número p/ W/D/F')}>#</div>
                <div className="hidden sm:block sm:col-span-3">{t.colPrev}</div>
                <div className="flex-1 sm:col-span-4">
                  {isBodyweight
                    ? tr(`Extra (+${weightUnit})`, `Extra (+${weightUnit})`, `Extra (+${weightUnit})`)
                    : `${t.colWeight.replace(/\s*\(kg\)/i, '')} (${weightUnit})`}
                </div>
                <div className="w-[96px] sm:w-auto sm:col-span-3 shrink-0">{t.colReps}</div>
                <div className="w-[48px] sm:w-auto sm:col-span-2 shrink-0">{t.colDone}</div>
              </div>

              <div className="divide-y divide-slate-800/60">
                {(() => {
                  let workingOrdinal = 0;
                  return Array.from({ length: item.sets }).map((_, sIdx) => {
                    const setNum = sIdx + 1;
                    const logKey = getWorkoutSetLogKey(item, setNum);
                    const setLog = getWorkoutSetLog(logs, item, setNum, allWorkoutItems) || { weight: '', reps: '', done: false };
                    const localLog = localLogs[logKey] || {
                      weight: setLog.weight || '',
                      reps: setLog.reps || '',
                    };

                    const isWarmupRow = setLog.setType === 'warmup';
                    const currentWorkingIdx = isWarmupRow ? -1 : workingOrdinal++;

                    const prevSetRecord = isWarmupRow
                      ? null
                      : prevWorkingSets[currentWorkingIdx]
                      ? {
                          weight: (Number(prevWorkingSets[currentWorkingIdx].weight) || 0).toString(),
                          reps: (Number(prevWorkingSets[currentWorkingIdx].reps) || 0).toString(),
                        }
                      : historyWorkingSets[currentWorkingIdx]
                      ? historyWorkingSets[currentWorkingIdx]
                      : null;

                    const hasHeaderProgression = Boolean(
                      progression &&
                        (progression.status === 'progress' ||
                          progression.status === 'deload' ||
                          progression.status === 'plateau' ||
                          (progression.status === 'maintain' && progression.lastSessionAllFailure))
                    );
                    const setAutoProgression = (() => {
                      if (hasHeaderProgression || isWarmupRow || currentWorkingIdx > 0) return null;
                      if (prevSetRecord) {
                        const pw = parseDecimalNumber(prevSetRecord.weight) || 0;
                        const pr = parseInt(prevSetRecord.reps, 10) || 0;
                        if (pw > 0 && pr >= targetMaxReps) {
                          const inc = pw >= 40 ? 2.5 : 2;
                          return {
                            suggestedKg: Math.round((pw + inc) * 10) / 10,
                            incrementKg: inc,
                          };
                        }
                      }
                      return null;
                    })();

                    const prevSetKey = sIdx > 0 ? getWorkoutSetLogKey(item, setNum - 1) : '';
                    const prevSessionSet =
                      sIdx > 0
                        ? localLogs[prevSetKey] || getWorkoutSetLog(logs, item, setNum - 1, allWorkoutItems)
                        : null;

                    return (
                      <SetRow
                        key={logKey}
                        setNum={setNum}
                        sIdx={sIdx}
                        exerciseId={ex.id}
                        exerciseName={ex.name}
                        logKey={logKey}
                        setLog={setLog}
                        localLog={localLog}
                        isExpanded={Boolean(expandedSets[logKey])}
                        onToggleExpand={handleToggleExpandSet}
                        prevSetRecord={prevSetRecord}
                        setAutoProgression={setAutoProgression}
                        historicalPR={historicalPR}
                        targetMaxReps={targetMaxReps}
                        prevSessionSet={prevSessionSet}
                        weightStep={weightStep}
                        isBodyweight={isBodyweight}
                        onInputChange={handleInputChange}
                        onChangeSetType={onUpdateSetType}
                        onOpenPlateCalculator={
                          !isBodyweight
                            ? (targetKey, currentW) =>
                                setPlateCalcState({
                                  isOpen: true,
                                  logKey: targetKey,
                                  initialWeightKg: currentW,
                                })
                            : undefined
                        }
                        onCompleteSet={handleCompleteSet}
                        onReplicateSet={handleReplicateSet}
                        onRepeatAndCompleteSet={handleRepeatAndCompleteSet}
                        onDeleteSet={handleDeleteIndividualSet}
                        simplifiedMode={isEssential}
                        isNextPendingSet={sIdx === firstPendingSetIndex}
                      />
                    );
                  });
                })()}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Calculadora Visual de Anilhas (carregada sob demanda) */}
      {plateCalcState.isOpen && (
        <React.Suspense fallback={null}>
          <PlateCalculatorModal
            isOpen={plateCalcState.isOpen}
            initialWeightKg={plateCalcState.initialWeightKg}
            exerciseName={ex.name}
            onClose={() => setPlateCalcState((prev) => ({ ...prev, isOpen: false }))}
            onApplyWeight={(appliedKg) => {
              const targetKey = plateCalcState.logKey || getWorkoutSetLogKey(item, 1);
              handleInputChange(targetKey, 'weight', String(appliedKg));
            }}
          />
        </React.Suspense>
      )}

      {/* Confirmação para evitar exclusão acidental de exercício no treino ativo */}
      {onDeleteExercise && (
        <ExerciseDeleteSheet
          mode={confirmDeleteMode}
          exerciseName={ex.name}
          onCancel={() => setConfirmDeleteMode(null)}
          onConfirm={() => {
            setConfirmDeleteMode(null);
            triggerSmoothDelete();
          }}
        />
      )}
    </div>
  );
}, areExerciseCardPropsEqual);
