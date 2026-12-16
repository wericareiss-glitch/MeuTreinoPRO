/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { ChevronDown, Trophy, Copy, Trash2 } from 'lucide-react';
import { WorkoutItem, WorkoutLogs, WorkoutSessionSummary } from '../types/workout';
import { MUSCLE_NAMES } from '../data/exerciseDatabase';
import { safeStorage, parseDecimalNumber } from '../utils/storage';
import { authStorage } from '../utils/auth';
import { getOptimalProgressionSuggestion } from '../utils/progressiveOverload';
import { soundManager } from '../utils/audio';
import { getExerciseHistoricalPR, checkSetPR } from '../utils/prEngine';
import { useI18n } from '../utils/i18n';
import { SmartTermTooltip } from './SmartTermTooltip';
import { ActionSheet } from './common/ActionSheet';

import { ExerciseCardProps, LocalSetLog } from './exerciseCard/types';
import { ExerciseCardHeader } from './exerciseCard/ExerciseCardHeader';
import { SetRow } from './exerciseCard/SetRow';
import {
  getWorkoutSetLogKey,
  getLegacySetLogKey,
  getWorkoutSetLog,
} from '../utils/workoutLogKeys';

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
        a.done !== b.done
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
  const [expandedSets, setExpandedSets] = useState<Record<string, boolean>>({});
  const [isCardCollapsed, setIsCardCollapsed] = useState<boolean>(false);
  const [weightStep, setWeightStep] = useState<number>(() => {
    const saved = safeStorage.get<number>('meutreino_weight_step', 2.5);
    return saved === 1 || saved === 2.5 || saved === 5 ? saved : 2.5;
  });

  const handleSelectWeightStep = useCallback((step: 1 | 2.5 | 5) => {
    setWeightStep(step);
    safeStorage.set('meutreino_weight_step', step);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('meutreino:weight-step-changed', { detail: { step } }));
    }
    soundManager.vibrate(10);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStepChange = (e: Event) => {
      const next = (e as CustomEvent<{ step?: number }>).detail?.step;
      if (next === 1 || next === 2.5 || next === 5) {
        setWeightStep(next);
      }
    };
    window.addEventListener('meutreino:weight-step-changed', onStepChange);
    return () => window.removeEventListener('meutreino:weight-step-changed', onStepChange);
  }, []);

  // Swipe-to-delete horizontal do card de exercício inteiro com animação suave de saída
  const { t, language } = useI18n();
  const tr = useCallback(
    (ptText: string, enText: string, esText: string) =>
      language === 'en' ? enText : language === 'es' ? esText : ptText,
    [language]
  );
  const [cardSwipeOffset, setCardSwipeOffset] = useState<number>(0);
  const [isCardSwiping, setIsCardSwiping] = useState<boolean>(false);
  const [isExiting, setIsExiting] = useState<boolean>(false);
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<'card' | 'last_set' | null>(null);
  const cardPointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const cardSwipePointerIdRef = useRef<number | null>(null);
  const isDeletedRef = useRef<boolean>(false);
  const itemIdRef = useRef<string>(item.id);
  itemIdRef.current = item.id;

  const ex = item.exercise;
  const muscleName = t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey;

  // Estado local simplificado sem RPE e sem RIR (indexado por chave única do item)
  const [localLogs, setLocalLogs] = useState<Record<string, LocalSetLog>>(() => {
    const initial: Record<string, LocalSetLog> = {};
    for (let s = 1; s <= item.sets; s++) {
      const k = getWorkoutSetLogKey(item, s);
      const log = getWorkoutSetLog(logs, item, s, allWorkoutItems);
      initial[k] = {
        weight: log?.weight || '',
        reps: log?.reps || '',
      };
    }
    return initial;
  });

  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveBatchRef = useRef<Record<string, Partial<{ weight: string; reps: string; done: boolean }>>>({});

  // Se os logs externos foram zerados (treino encerrado/descartado), cancela lote pendente
  useEffect(() => {
    if (Object.keys(logs).length === 0) {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingSaveBatchRef.current = {};
      setAutoSaveStatus('idle');
    }
  }, [logs]);

  // Sincroniza estado local quando as logs dos props mudarem externamente (inclusive ao limpar/zerar)
  useEffect(() => {
    if (autoSaveStatus === 'saving') return;
    setLocalLogs((prev) => {
      const next: Record<string, LocalSetLog> = {};
      let changed = Object.keys(prev).length !== item.sets;
      for (let s = 1; s <= item.sets; s++) {
        const k = getWorkoutSetLogKey(item, s);
        const ext = getWorkoutSetLog(logs, item, s, allWorkoutItems);
        const expectedWeight = ext?.weight || '';
        const expectedReps = ext?.reps || '';
        next[k] = {
          weight: expectedWeight,
          reps: expectedReps,
        };
        if (
          !prev[k] ||
          prev[k].weight !== expectedWeight ||
          prev[k].reps !== expectedReps
        ) {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [logs, item, allWorkoutItems, autoSaveStatus]);

  const persistMultipleLogsToStorageDirectly = useCallback(
    (
      updates: Record<string, Partial<{ weight: string; reps: string; done: boolean }>>
    ) => {
      try {
        const activeUser = authStorage.getActiveUser();
        const storageKey = activeUser ? `alex_u_${activeUser.id}_current_logs` : 'alex_guest_current_logs';
        // Bug #26: Clona o snapshot retornado do storage antes de mutar (nunca muta referência do cache em memória)
        const stored = { ...safeStorage.get<WorkoutLogs>(storageKey, {}) };
        const now = Date.now();
        Object.entries(updates).forEach(([logKey, partial]) => {
          stored[logKey] = {
            ...(stored[logKey] || { done: false, weight: '', reps: '' }),
            ...partial,
            timestamp: now,
          };
        });
        safeStorage.set(storageKey, stored);
      } catch {
        // Storage safe fallback
      }
    },
    []
  );

  const savedStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRoutineIdRef = useRef<string | null>((() => {
    try {
      const activeUser = authStorage.getActiveUser();
      const activeRoutineKey = activeUser
        ? `alex_u_${activeUser.id}_active_routine_id`
        : 'alex_guest_active_routine_id';
      return safeStorage.get<string | null>(activeRoutineKey, null);
    } catch {
      return null;
    }
  })());

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (savedStatusTimerRef.current) {
        clearTimeout(savedStatusTimerRef.current);
        savedStatusTimerRef.current = null;
      }
      if (deleteTimerRef.current) {
        clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = null;
      }
      if (!isDeletedRef.current && Object.keys(pendingSaveBatchRef.current).length > 0) {
        const activeUser = authStorage.getActiveUser();
        const activeRoutineKey = activeUser
          ? `alex_u_${activeUser.id}_active_routine_id`
          : 'alex_guest_active_routine_id';
        const workoutKey = activeUser
          ? `alex_u_${activeUser.id}_workout`
          : 'alex_guest_workout';
        const currentActiveRoutineId = safeStorage.get<string | null>(activeRoutineKey, null);
        const activeItems = safeStorage.get<WorkoutItem[]>(workoutKey, []);
        const itemStillInWorkout =
          !itemIdRef.current || activeItems.some((it) => it.id === itemIdRef.current);
        // Only flush if the exact same routine is still active and this exercise was not removed
        if (currentActiveRoutineId && currentActiveRoutineId === mountedRoutineIdRef.current && itemStillInWorkout) {
          persistMultipleLogsToStorageDirectly(pendingSaveBatchRef.current);
        }
        pendingSaveBatchRef.current = {};
      }
    };
  }, [persistMultipleLogsToStorageDirectly]);

  const persistLogsToStorageDirectly = useCallback(
    (
      logKey: string,
      partial: Partial<{ weight: string; reps: string; done: boolean }>
    ) => {
      persistMultipleLogsToStorageDirectly({ [logKey]: partial });
    },
    [persistMultipleLogsToStorageDirectly]
  );

  const handleInputChange = useCallback(
    (logKey: string, field: 'weight' | 'reps', value: string) => {
      setLocalLogs((prev) => ({
        ...prev,
        [logKey]: {
          ...(prev[logKey] || { weight: '', reps: '' }),
          [field]: value,
        },
      }));

      onUpdateLog(logKey, field, value);
      setAutoSaveStatus('saving');

      // Acumula alterações rápidas (ex: carga + reps em sequência) no mesmo lote debounced
      pendingSaveBatchRef.current[logKey] = {
        ...(pendingSaveBatchRef.current[logKey] || {}),
        [field]: value,
      };

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const batch = { ...pendingSaveBatchRef.current };
        pendingSaveBatchRef.current = {};
        if (Object.keys(batch).length > 0) {
          persistMultipleLogsToStorageDirectly(batch);
        }
        setAutoSaveStatus('saved');
        if (savedStatusTimerRef.current) {
          clearTimeout(savedStatusTimerRef.current);
        }
        savedStatusTimerRef.current = setTimeout(() => {
          savedStatusTimerRef.current = null;
          setAutoSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
        }, 1500);
      }, 300);
    },
    [onUpdateLog, persistMultipleLogsToStorageDirectly]
  );

  const progression = useMemo(
    () => getOptimalProgressionSuggestion(ex, item.reps, history, logs, sessions),
    [ex, item.reps, history, logs, sessions]
  );

  const prevSessionExercise = useMemo(() => {
    for (const sess of sessions) {
      const match = (sess.completedExercises || []).find(
        (ce) =>
          (ce.exerciseId && ce.exerciseId === ex.id) ||
          (ce.name || '').toLowerCase() === ex.name.toLowerCase()
      );
      if (match && (match.sets || []).length > 0) {
        return match;
      }
    }
    return null;
  }, [sessions, ex.id, ex.name]);

  const historicalPR = useMemo(() => {
    return getExerciseHistoricalPR(ex.name, sessions, history, ex.id);
  }, [ex.name, ex.id, sessions, history]);

  const handleReplicateSet = useCallback(
    (targetSetNum: number, sourceSetNum: number) => {
      const sourceKey = getWorkoutSetLogKey(item, sourceSetNum);
      const targetKey = getWorkoutSetLogKey(item, targetSetNum);
      const src = localLogs[sourceKey] || getWorkoutSetLog(logs, item, sourceSetNum, allWorkoutItems);
      if (!src || !src.weight) return;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const pendingMerged: Record<string, Partial<{ weight: string; reps: string; done: boolean }>> = {
        ...pendingSaveBatchRef.current,
      };
      pendingSaveBatchRef.current = {};

      setLocalLogs((prev) => ({
        ...prev,
        [targetKey]: {
          weight: src.weight,
          reps: src.reps || prev[targetKey]?.reps || '',
        },
      }));
      onUpdateLog(targetKey, 'weight', src.weight);
      const storagePatch: Partial<{ weight: string; reps: string }> = { weight: src.weight };
      if (src.reps) {
        onUpdateLog(targetKey, 'reps', src.reps);
        storagePatch.reps = src.reps;
      }
      pendingMerged[targetKey] = { ...(pendingMerged[targetKey] || {}), ...storagePatch };
      persistMultipleLogsToStorageDirectly(pendingMerged);
      setAutoSaveStatus('idle');
      soundManager.vibrate(30);
    },
    [allWorkoutItems, item, localLogs, logs, onUpdateLog, persistMultipleLogsToStorageDirectly]
  );

  const handleReplicateFirstSetToAll = useCallback(() => {
    const firstKey = getWorkoutSetLogKey(item, 1);
    const first = localLogs[firstKey] || getWorkoutSetLog(logs, item, 1, allWorkoutItems);
    if (!first || !first.weight) return;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const storageBatch: Record<string, Partial<{ weight: string; reps: string; done: boolean }>> = {
      ...pendingSaveBatchRef.current,
    };
    pendingSaveBatchRef.current = {};

    const localUpdates: Record<string, LocalSetLog> = {};

    for (let s = 2; s <= item.sets; s++) {
      const k = getWorkoutSetLogKey(item, s);
      const existingSet = getWorkoutSetLog(logs, item, s, allWorkoutItems);
      if (!existingSet?.done) {
        onUpdateLog(k, 'weight', first.weight);
        const patch: Partial<{ weight: string; reps: string }> = { weight: first.weight };
        if (first.reps) {
          onUpdateLog(k, 'reps', first.reps);
          patch.reps = first.reps;
        }
        storageBatch[k] = patch;
        localUpdates[k] = {
          weight: first.weight,
          reps: first.reps || localLogs[k]?.reps || existingSet?.reps || '',
        };
      }
    }

    if (Object.keys(localUpdates).length > 0) {
      setLocalLogs((prev) => ({ ...prev, ...localUpdates }));
    }
    if (Object.keys(storageBatch).length > 0) {
      persistMultipleLogsToStorageDirectly(storageBatch);
    }
    setAutoSaveStatus('idle');
    soundManager.vibrate([40, 30, 40]);
  }, [allWorkoutItems, item, localLogs, logs, onUpdateLog, persistMultipleLogsToStorageDirectly]);

  const handleAdjustRest = useCallback(
    (delta: number) => {
      if (onUpdateRest) {
        onUpdateRest(index, Math.max(15, item.rest + delta));
      }
    },
    [index, item.rest, onUpdateRest]
  );

  const firstSetKey = getWorkoutSetLogKey(item, 1);
  const firstSetWeight =
    localLogs[firstSetKey]?.weight || getWorkoutSetLog(logs, item, 1, allWorkoutItems)?.weight || '60';

  const targetMaxReps = useMemo(() => {
    const repsText = typeof item.reps === 'string' ? item.reps : '';
    const nums = repsText.match(/\d+/g)?.map(Number) || [10];
    return nums.length > 0 ? Math.max(...nums) : 10;
  }, [item.reps]);

  const completedSetsForEx = useMemo(() => {
    let count = 0;
    for (let s = 1; s <= item.sets; s++) {
      if (getWorkoutSetLog(logs, item, s, allWorkoutItems)?.done) count++;
    }
    return count;
  }, [logs, item, allWorkoutItems]);

  const isAllSetsDone = completedSetsForEx === item.sets && item.sets > 0;

  const handleApplySuggestedWeight = useCallback(
    (suggestedWeight: number) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const storageBatch: Record<string, Partial<{ weight: string; reps: string; done: boolean }>> = {
        ...pendingSaveBatchRef.current,
      };
      pendingSaveBatchRef.current = {};

      const weightStr = suggestedWeight.toString();
      const localUpdates: Record<string, LocalSetLog> = {};

      for (let s = 1; s <= item.sets; s++) {
        const k = getWorkoutSetLogKey(item, s);
        const existingSet = getWorkoutSetLog(logs, item, s, allWorkoutItems);
        if (!existingSet?.done) {
          onUpdateLog(k, 'weight', weightStr);
          storageBatch[k] = { ...(storageBatch[k] || {}), weight: weightStr };
          localUpdates[k] = {
            weight: weightStr,
            reps: localLogs[k]?.reps || existingSet?.reps || '',
          };
        }
      }

      if (Object.keys(localUpdates).length > 0) {
        setLocalLogs((prev) => ({ ...prev, ...localUpdates }));
      }
      if (Object.keys(storageBatch).length > 0) {
        persistMultipleLogsToStorageDirectly(storageBatch);
      }
      setAutoSaveStatus('idle');
    },
    [allWorkoutItems, item, localLogs, logs, onUpdateLog, persistMultipleLogsToStorageDirectly]
  );

  const handleToggleExpandSet = useCallback((logKey: string, expanded: boolean) => {
    setExpandedSets((prev) => ({ ...prev, [logKey]: expanded }));
  }, []);

  const handleCompleteSet = useCallback(
    (logKey: string, finalWeight: string, finalReps: string) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const pendingMerged: Record<string, Partial<{ weight: string; reps: string; done: boolean }>> = {
        ...pendingSaveBatchRef.current,
      };
      pendingSaveBatchRef.current = {};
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
      pendingMerged[logKey] = {
        ...(pendingMerged[logKey] || {}),
        weight: finalWeight,
        reps: finalReps,
        done: willBeDone,
      };
      persistMultipleLogsToStorageDirectly(pendingMerged);

      // Só dispara fanfarra de PR ou vibração ao CONCLUIR a série (nunca ao desmarcar)
      if (willBeDone) {
        const checkFinalPR = checkSetPR(
          ex.name,
          parseDecimalNumber(finalWeight) || 0,
          parseInt(finalReps, 10) || 0,
          historicalPR
        );
        if (checkFinalPR) {
          soundManager.playPRCelebration();
        } else {
          soundManager.vibrateSetComplete();
        }
      }

      // Descanso automático ativado discretamente com o tempo de descanso do exercício
      onToggleSet(logKey, item.rest);
      setExpandedSets((prev) => ({ ...prev, [logKey]: false }));
    },
    [allWorkoutItems, ex.name, historicalPR, item, localLogs, logs, onToggleSet, onUpdateLog, persistMultipleLogsToStorageDirectly]
  );

  // Exclusão individual de uma série com reorganização sequencial consistente no estado global
  const handleDeleteIndividualSet = useCallback(
    (targetSetNum: number) => {
      if (item.sets <= 1) {
        if (onDeleteExercise) {
          setConfirmDeleteMode('last_set');
        }
        return;
      }

      // Cancela qualquer gravação debounced pendente para não ressuscitar a série excluída após 300ms
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingSaveBatchRef.current = {};
      setAutoSaveStatus('idle');

      // Reorganiza estado local deslocando séries posteriores para baixo
      setLocalLogs((prev) => {
        const next: Record<string, LocalSetLog> = {};
        for (let s = 1; s <= item.sets; s++) {
          const currentKey = getWorkoutSetLogKey(item, s);
          if (s < targetSetNum) {
            if (prev[currentKey]) next[currentKey] = prev[currentKey];
          } else if (s > targetSetNum) {
            const shiftedKey = getWorkoutSetLogKey(item, s - 1);
            if (prev[currentKey]) next[shiftedKey] = prev[currentKey];
          }
        }
        return next;
      });

      if (onDeleteSet) {
        onDeleteSet(targetSetNum);
        return;
      }

      soundManager.vibrate(30);
      onRemoveSet(index);
    },
    [index, item, onDeleteExercise, onDeleteSet, onRemoveSet]
  );

  // Gestos de arrastar para a esquerda para excluir o card inteiro com animação suave
  const triggerSmoothDelete = useCallback(() => {
    if (!onDeleteExercise || isExiting) return;
    isDeletedRef.current = true;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingSaveBatchRef.current = {};
    setIsExiting(true);
    soundManager.vibrate(35);
    if (deleteTimerRef.current) {
      clearTimeout(deleteTimerRef.current);
    }
    deleteTimerRef.current = setTimeout(() => {
      deleteTimerRef.current = null;
      onDeleteExercise(index);
    }, 320);
  }, [index, isExiting, onDeleteExercise]);

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disableCardSwipeDelete || !onDeleteExercise) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('input, button, select, a, [data-set-row], .drag-handle-touch, .set-table-container, .set-row')) {
      return;
    }
    cardPointerStartRef.current = { x: e.clientX, y: e.clientY };
    cardSwipePointerIdRef.current = null;
    setIsCardSwiping(false);
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cardPointerStartRef.current || isExiting) return;
    const diffX = e.clientX - cardPointerStartRef.current.x;
    const diffY = e.clientY - cardPointerStartRef.current.y;

    // Alta precisão para não ativar acidentalmente ao rolar a página verticalmente
    if (isCardSwiping || (diffX < -25 && Math.abs(diffX) > Math.abs(diffY) * 1.8)) {
      if (cardSwipePointerIdRef.current === null) {
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          cardSwipePointerIdRef.current = e.pointerId;
        } catch {
          // Ignore environments without pointer capture
        }
      }
      setIsCardSwiping(true);
      setCardSwipeOffset(Math.max(-140, Math.min(0, diffX)));
    } else if (!isCardSwiping && Math.abs(diffY) > 12) {
      cardPointerStartRef.current = null;
    }
  };

  const requestCardDeleteConfirmation = useCallback(() => {
    cardPointerStartRef.current = null;
    cardSwipePointerIdRef.current = null;
    setIsCardSwiping(false);
    setCardSwipeOffset(0);
    if (!onDeleteExercise || isExiting) return;
    soundManager.vibrate(20);
    setConfirmDeleteMode('card');
  }, [isExiting, onDeleteExercise]);

  const releaseCardPointerCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardSwipePointerIdRef.current !== null) {
      try {
        if (e.currentTarget.hasPointerCapture?.(cardSwipePointerIdRef.current)) {
          e.currentTarget.releasePointerCapture(cardSwipePointerIdRef.current);
        }
      } catch {
        // Ignore release errors
      }
      cardSwipePointerIdRef.current = null;
    }
  };

  const handleCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    releaseCardPointerCapture(e);
    if (cardPointerStartRef.current && isCardSwiping && !isExiting) {
      if (cardSwipeOffset <= -85) {
        requestCardDeleteConfirmation();
        return;
      }
    }
    cardPointerStartRef.current = null;
    setIsCardSwiping(false);
    setCardSwipeOffset(0);
  };

  const handleCardPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    releaseCardPointerCapture(e);
    cardPointerStartRef.current = null;
    setIsCardSwiping(false);
    setCardSwipeOffset(0);
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl touch-pan-y transition-all duration-300 ${
        isExiting
          ? 'opacity-0 scale-95 -translate-x-full max-h-0 my-0 py-0 overflow-hidden'
          : 'mb-3'
      }`}
    >
      {/* Camada vermelha revelada suavemente ao arrastar o card para a esquerda */}
      {!disableCardSwipeDelete && onDeleteExercise && (
        <div
          className="absolute inset-y-0 right-0 w-36 bg-gradient-to-l from-rose-600 via-rose-600 to-rose-700/95 flex items-center justify-center gap-2 text-white btn-solid-white-text font-black text-xs px-3 select-none cursor-pointer z-0 rounded-r-2xl transition-all"
          onClick={requestCardDeleteConfirmation}
        >
          <Trash2
            className={`w-5 h-5 stroke-[2.5] transition-transform duration-200 ${
              cardSwipeOffset <= -85 ? 'scale-125 text-white animate-bounce' : 'scale-100 text-rose-200'
            }`}
          />
          <span className={cardSwipeOffset <= -85 ? 'font-black uppercase tracking-wider text-[11px]' : 'font-bold text-[11px]'}>
            {cardSwipeOffset <= -85
              ? tr('Solte p/ Excluir', 'Release to Delete', 'Suelta p/ Eliminar')
              : t.common.delete}
          </span>
        </div>
      )}

      {/* Card do Exercício com translação de swipe suave */}
      <div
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
          transform: isExiting
            ? 'translateX(-120%)'
            : isDragging
            ? `translate3d(0, ${dragOffsetY}px, 0) scale(1.025) rotate(-0.5deg)`
            : `translateX(${cardSwipeOffset}px)`,
          transition: isCardSwiping || isDragging
            ? 'none'
            : 'transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.28s ease',
          opacity: isExiting ? 0 : 1,
          zIndex: isDragging ? 50 : undefined,
        }}
        className={`relative z-10 active-workout-card bg-slate-900 border rounded-2xl overflow-hidden shadow-lg transition-all scroll-mt-20 ${
          isDragging ? 'card-dragging' : ''
        } ${isDropTarget ? 'card-drop-target' : ''} ${
          isHoldingDrag ? 'card-holding' : ''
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
              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold text-xs flex items-center gap-1 cursor-pointer active:scale-95"
            >
              <span>{tr('Expandir Séries', 'Expand Sets', 'Expandir Series')}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="p-2.5 sm:p-4 landscape:p-3 space-y-2.5 sm:space-y-3">
            {/* Barra Superior da Seção de Séries: PR Histórico, Passo de Carga & Replicar #1 */}
            <div className="flex items-center justify-between gap-2 px-0.5 text-xs flex-wrap">
              <div className="flex items-center gap-1.5 text-slate-400 text-[11px] min-w-0">
                <Trophy className="w-3.5 h-3.5 text-amber-400/90 shrink-0" />
                {historicalPR.maxWeight > 0 ? (
                  <span className="inline-flex items-center gap-1 truncate tabular-nums">
                    <SmartTermTooltip term="PR" align="left">
                      <span>PR</span>
                    </SmartTermTooltip>
                    <strong className="text-slate-200 font-mono">{historicalPR.maxWeight}kg</strong>
                    {historicalPR.best1RM > 0 && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <SmartTermTooltip term="1RM" align="left" showIcon={false}>
                          <span className="text-slate-400 font-mono">1RM ~{historicalPR.best1RM}kg</span>
                        </SmartTermTooltip>
                      </>
                    )}
                  </span>
                ) : (
                  <span className="text-slate-500 truncate">
                    {tr('Sem histórico anterior', 'No previous history', 'Sin historial previo')}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Seletor de incremento de carga (±1 / ±2.5 / ±5 kg) */}
                <div
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#080d19] border border-slate-800"
                  role="group"
                  aria-label={tr('Incremento de carga', 'Weight increment', 'Incremento de carga')}
                >
                  {([1, 2.5, 5] as const).map((step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => handleSelectWeightStep(step)}
                      className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-bold transition-colors cursor-pointer ${
                        weightStep === step
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ±{step}
                    </button>
                  ))}
                </div>

                {item.sets > 1 && (
                  <button
                    type="button"
                    onClick={handleReplicateFirstSetToAll}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 px-2 py-1 rounded-lg transition-colors cursor-pointer active:scale-95 whitespace-nowrap"
                    title={tr(
                      'Preenche todas as séries pendentes com o peso e reps da Série #1',
                      'Fills all pending sets with Set #1 weight and reps',
                      'Rellena todas las series pendientes con el peso y reps de la Serie #1'
                    )}
                  >
                    <Copy className="w-3 h-3 text-slate-400" />
                    <span>{tr('Copiar #1', 'Copy #1', 'Copiar #1')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* CARD ÚNICO UNIFICADO COM TODAS AS SÉRIES DO EXERCÍCIO */}
            <div className="set-table-container bg-[#080d19] border border-slate-800/80 rounded-xl overflow-hidden">
              {/* Cabeçalho Único da Tabela de Séries */}
              <div className="flex items-center justify-between gap-1.5 sm:grid sm:grid-cols-12 sm:gap-1 px-2.5 sm:px-3 py-2 bg-[#0c1426] border-b border-slate-800 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500 text-center select-none w-full max-w-full">
                <div className="hidden sm:block sm:col-span-3">{t.colPrev}</div>
                <div className="flex-1 sm:col-span-4">
                  {t.colWeight.toLowerCase().includes('kg') ? t.colWeight : `${t.colWeight} (kg)`}
                </div>
                <div className="w-[116px] sm:w-auto sm:col-span-3">{t.colReps}</div>
                <div className="w-[42px] sm:w-auto sm:col-span-2">{t.colDone}</div>
              </div>

              {/* Linhas das Séries */}
              <div className="divide-y divide-slate-800/60">
                {Array.from({ length: item.sets }).map((_, sIdx) => {
                  const setNum = sIdx + 1;
                  const logKey = getWorkoutSetLogKey(item, setNum);
                  const historyKey = getLegacySetLogKey(ex.id, setNum);
                  const setLog = getWorkoutSetLog(logs, item, setNum, allWorkoutItems) || { weight: '', reps: '', done: false };
                  const localLog = localLogs[logKey] || {
                    weight: setLog.weight || '',
                    reps: setLog.reps || '',
                  };

                  const prevSetRecord = prevSessionExercise?.sets?.[sIdx]
                    ? {
                        weight: (Number(prevSessionExercise.sets[sIdx].weight) || 0).toString(),
                        reps: (Number(prevSessionExercise.sets[sIdx].reps) || 0).toString(),
                      }
                    : history[historyKey]?.weight && history[historyKey]?.reps
                    ? {
                        weight: history[historyKey].weight,
                        reps: history[historyKey].reps,
                      }
                    : null;

                  // Evita duplicar banner de sugestão quando o cabeçalho do exercício já exibe sobrecarga preditiva
                  const hasHeaderProgression = Boolean(progression && progression.status === 'progress' && progression.suggestedWeight > 0);
                  const setAutoProgression = (() => {
                    if (hasHeaderProgression || sIdx > 0) return null;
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
                      onInputChange={handleInputChange}
                      onCompleteSet={handleCompleteSet}
                      onReplicateSet={handleReplicateSet}
                      onDeleteSet={handleDeleteIndividualSet}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Confirmação para evitar exclusão acidental de exercício no treino ativo */}
      {onDeleteExercise && (
        <ActionSheet
          isOpen={confirmDeleteMode !== null}
          onClose={() => setConfirmDeleteMode(null)}
          title={t.active.confirmDeleteExerciseTitle}
          subtitle={ex.name}
          icon={<Trash2 className="w-5 h-5 text-rose-400" />}
          closeLabel={t.common.close}
        >
          <div className="p-2 sm:p-3 space-y-4">
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30">
              <p className="text-xs sm:text-sm font-medium text-theme-body leading-relaxed">
                {confirmDeleteMode === 'last_set'
                  ? t.active.confirmDeleteExerciseLastSetDesc.replace('{name}', ex.name)
                  : t.active.confirmDeleteExerciseDesc.replace('{name}', ex.name)}
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteMode(null)}
                className="flex-1 py-3 rounded-xl text-xs font-bold bg-theme-surface-secondary hover:bg-black/5 dark:hover:bg-white/10 border border-theme-subtle text-theme-heading transition-colors cursor-pointer active:scale-[0.99]"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteMode(null);
                  triggerSmoothDelete();
                }}
                className="flex-1 py-3 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer shadow-lg shadow-rose-600/25 flex items-center justify-center gap-1.5 active:scale-[0.99]"
              >
                <Trash2 className="w-4 h-4" />
                <span>{t.active.confirmDeleteExerciseBtn}</span>
              </button>
            </div>
          </div>
        </ActionSheet>
      )}
    </div>
  );
}, areExerciseCardPropsEqual);
