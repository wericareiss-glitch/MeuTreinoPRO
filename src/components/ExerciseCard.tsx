/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { WorkoutItem, WorkoutLogs, WorkoutSessionSummary } from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { safeStorage, parseDecimalNumber } from '../utils/storage';
import { getOptimalProgressionSuggestion } from '../utils/progressiveOverload';
import { soundManager } from '../utils/audio';
import { getExerciseHistoricalPR, checkSetPR } from '../utils/prEngine';
import { useI18n } from '../utils/i18n';
import { useExperienceMode } from '../utils/experienceMode';

import { ExerciseCardProps, LocalSetLog } from './exerciseCard/types';
import { ExerciseCardHeader } from './exerciseCard/ExerciseCardHeader';
import { ExerciseCardToolbar } from './exerciseCard/ExerciseCardToolbar';
import { ExerciseDeleteSheet } from './exerciseCard/ExerciseDeleteSheet';
import { SetRow } from './exerciseCard/SetRow';
import { PlateCalculatorModal } from './PlateCalculatorModal';
import {
  getWorkoutSetLogKey,
  getLegacySetLogKey,
  getWorkoutSetLog,
} from '../utils/workoutLogKeys';
import { isBodyweightExercise } from '../utils/sessionRebuilder';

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
        a.setType !== b.setType ||
        a.rir !== b.rir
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
  onUpdateSetRir,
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
  const [expandedSets, setExpandedSets] = useState<Record<string, boolean>>({});
  const [isCardCollapsed, setIsCardCollapsed] = useState<boolean>(false);
  const [plateCalcState, setPlateCalcState] = useState<{
    isOpen: boolean;
    logKey: string | null;
    initialWeightKg: number;
  }>({ isOpen: false, logKey: null, initialWeightKg: 60 });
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

  const handleCycleWeightStep = useCallback(() => {
    const nextStep: 1 | 2.5 | 5 = weightStep === 1 ? 2.5 : weightStep === 2.5 ? 5 : 1;
    handleSelectWeightStep(nextStep);
  }, [weightStep, handleSelectWeightStep]);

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
  const isBodyweight = useMemo(() => isBodyweightExercise(ex), [ex]);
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

  // Se os logs externos foram zerados (treino encerrado/descartado), reseta status visual
  useEffect(() => {
    if (Object.keys(logs).length === 0) {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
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

  const savedStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    };
  }, []);

  const handleInputChange = useCallback(
    (logKey: string, field: 'weight' | 'reps', value: string) => {
      setLocalLogs((prev) => ({
        ...prev,
        [logKey]: {
          ...(prev[logKey] || { weight: '', reps: '' }),
          [field]: value,
        },
      }));

      // A persistência real debounced + flush em pagehide é centralizada no WorkoutContext
      onUpdateLog(logKey, field, value);
      setAutoSaveStatus('saving');

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        setAutoSaveStatus('saved');
        if (savedStatusTimerRef.current) {
          clearTimeout(savedStatusTimerRef.current);
        }
        savedStatusTimerRef.current = setTimeout(() => {
          savedStatusTimerRef.current = null;
          setAutoSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
        }, 1500);
      }, 350);
    },
    [onUpdateLog]
  );

  const progression = useMemo(
    () => getOptimalProgressionSuggestion(ex, item.reps, history, logs, sessions),
    [ex, item.reps, history, logs, sessions]
  );

  const prevWorkingSets = useMemo(() => {
    for (const sess of sessions) {
      const match = (sess.completedExercises || []).find(
        (ce) =>
          (ce.exerciseId && ce.exerciseId === ex.id) ||
          (ce.name || '').toLowerCase() === ex.name.toLowerCase()
      );
      if (match && (match.sets || []).length > 0) {
        const nonWarmup = match.sets.filter((st) => st.setType !== 'warmup');
        if (nonWarmup.length > 0) {
          return nonWarmup;
        }
      }
    }
    return [] as { weight: number; reps: number }[];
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

  const historicalPR = useMemo(() => {
    return getExerciseHistoricalPR(ex.name, sessions, history, ex.id);
  }, [ex.name, ex.id, sessions, history]);

  const handleReplicateSet = useCallback(
    (targetSetNum: number, sourceSetNum: number) => {
      const sourceKey = getWorkoutSetLogKey(item, sourceSetNum);
      const targetKey = getWorkoutSetLogKey(item, targetSetNum);
      const src = localLogs[sourceKey] || getWorkoutSetLog(logs, item, sourceSetNum, allWorkoutItems);
      if (!src || (!src.weight && !src.reps)) return;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const nextWeight = src.weight || (isBodyweight ? '0' : '');
      setLocalLogs((prev) => ({
        ...prev,
        [targetKey]: {
          weight: nextWeight,
          reps: src.reps || prev[targetKey]?.reps || '',
        },
      }));
      onUpdateLog(targetKey, 'weight', nextWeight);
      if (src.reps) {
        onUpdateLog(targetKey, 'reps', src.reps);
      }
      setAutoSaveStatus('idle');
      soundManager.vibrate(30);
    },
    [allWorkoutItems, isBodyweight, item, localLogs, logs, onUpdateLog]
  );

  const handleReplicateFirstSetToAll = useCallback(() => {
    const firstKey = getWorkoutSetLogKey(item, 1);
    const first = localLogs[firstKey] || getWorkoutSetLog(logs, item, 1, allWorkoutItems);
    if (!first || (!first.weight && !first.reps)) return;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const localUpdates: Record<string, LocalSetLog> = {};
    const firstWeight = first.weight || (isBodyweight ? '0' : '');

    for (let s = 2; s <= item.sets; s++) {
      const k = getWorkoutSetLogKey(item, s);
      const existingSet = getWorkoutSetLog(logs, item, s, allWorkoutItems);
      if (!existingSet?.done) {
        onUpdateLog(k, 'weight', firstWeight);
        if (first.reps) {
          onUpdateLog(k, 'reps', first.reps);
        }
        localUpdates[k] = {
          weight: firstWeight,
          reps: first.reps || localLogs[k]?.reps || existingSet?.reps || '',
        };
      }
    }

    if (Object.keys(localUpdates).length > 0) {
      setLocalLogs((prev) => ({ ...prev, ...localUpdates }));
    }
    setAutoSaveStatus('idle');
    soundManager.vibrate([40, 30, 40]);
  }, [allWorkoutItems, isBodyweight, item, localLogs, logs, onUpdateLog]);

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

  const handleApplySuggestedWeight = useCallback(
    (suggestedWeight: number) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const weightStr = suggestedWeight.toString();
      const localUpdates: Record<string, LocalSetLog> = {};

      for (let s = 1; s <= item.sets; s++) {
        const k = getWorkoutSetLogKey(item, s);
        const existingSet = getWorkoutSetLog(logs, item, s, allWorkoutItems);
        if (!existingSet?.done) {
          onUpdateLog(k, 'weight', weightStr);
          localUpdates[k] = {
            weight: weightStr,
            reps: localLogs[k]?.reps || existingSet?.reps || '',
          };
        }
      }

      if (Object.keys(localUpdates).length > 0) {
        setLocalLogs((prev) => ({ ...prev, ...localUpdates }));
      }
      setAutoSaveStatus('idle');
    },
    [allWorkoutItems, item, localLogs, logs, onUpdateLog]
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

      // Só dispara fanfarra de PR ou vibração ao CONCLUIR a série (nunca ao desmarcar; aquecimentos não contam como PR)
      if (willBeDone) {
        const isWarmupSet = existingSetLog?.setType === 'warmup';
        const checkFinalPR = isWarmupSet
          ? null
          : checkSetPR(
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
    [allWorkoutItems, ex.name, historicalPR, item, localLogs, logs, onToggleSet, onUpdateLog]
  );

  const handleRepeatAndCompleteSet = useCallback(
    (targetSetNum: number, sourceSetNum: number) => {
      const sourceKey = getWorkoutSetLogKey(item, sourceSetNum);
      const targetKey = getWorkoutSetLogKey(item, targetSetNum);
      const src = localLogs[sourceKey] || getWorkoutSetLog(logs, item, sourceSetNum, allWorkoutItems);
      if (!src || (!src.weight && !src.reps)) return;

      const nextWeight = src.weight || (isBodyweight ? '0' : '0');
      const nextReps = src.reps || targetMaxReps.toString();
      handleCompleteSet(targetKey, nextWeight, nextReps);
    },
    [allWorkoutItems, handleCompleteSet, isBodyweight, item, localLogs, logs, targetMaxReps]
  );

  const canFillFromLastSession = useMemo(() => {
    if (prevWorkingSets.length === 0) {
      return false;
    }
    let workingIdx = 0;
    for (let s = 1; s <= item.sets; s++) {
      const existing = getWorkoutSetLog(logs, item, s, allWorkoutItems);
      if (existing?.setType === 'warmup') continue;
      const prevRec = prevWorkingSets[workingIdx];
      workingIdx++;
      if (!prevRec) continue;
      const k = getWorkoutSetLogKey(item, s);
      const local = localLogs[k];
      const currW = local?.weight ?? existing?.weight ?? '';
      const currR = local?.reps ?? existing?.reps ?? '';
      if (!existing?.done && (!currW || !currR)) {
        return true;
      }
    }
    return false;
  }, [allWorkoutItems, item, localLogs, logs, prevWorkingSets]);

  const handleFillFromLastSession = useCallback(() => {
    if (prevWorkingSets.length === 0) {
      return;
    }
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const localUpdates: Record<string, LocalSetLog> = {};
    let workingIdx = 0;
    for (let s = 1; s <= item.sets; s++) {
      const existing = getWorkoutSetLog(logs, item, s, allWorkoutItems);
      if (existing?.setType === 'warmup') continue;
      const prevRec = prevWorkingSets[workingIdx];
      workingIdx++;
      if (!prevRec || existing?.done) continue;

      const k = getWorkoutSetLogKey(item, s);
      const nextWeight = String(Number(prevRec.weight) || 0);
      const nextReps = String(Number(prevRec.reps) || targetMaxReps);
      onUpdateLog(k, 'weight', nextWeight);
      onUpdateLog(k, 'reps', nextReps);
      localUpdates[k] = { weight: nextWeight, reps: nextReps };
    }

    if (Object.keys(localUpdates).length > 0) {
      setLocalLogs((prev) => ({ ...prev, ...localUpdates }));
      setAutoSaveStatus('idle');
      soundManager.vibrate([25, 25, 25]);
    }
  }, [allWorkoutItems, item, logs, onUpdateLog, prevWorkingSets, targetMaxReps]);

  // Exclusão individual de uma série com reorganização sequencial consistente no estado global
  const handleDeleteIndividualSet = useCallback(
    (targetSetNum: number) => {
      if (item.sets <= 1) {
        if (onDeleteExercise) {
          setConfirmDeleteMode('last_set');
        }
        return;
      }

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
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
    // Evita conflito com gesto nativo "Voltar" nas bordas laterais do Android / iOS
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 0;
    if (e.clientX < 24 || (viewportW > 0 && e.clientX > viewportW - 24)) {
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
              cardSwipeOffset <= -85 ? 'scale-125 text-white' : 'scale-100 text-rose-200'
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
          onOpenPlateCalculator={
            !isBodyweight
              ? () => {
                  const targetSetIdx = firstPendingSetIndex >= 0 ? firstPendingSetIndex : 0;
                  const targetKey = getWorkoutSetLogKey(item, targetSetIdx + 1);
                  const currentW =
                    parseDecimalNumber(localLogs[targetKey]?.weight || firstSetWeight) || 60;
                  setPlateCalcState({
                    isOpen: true,
                    logKey: targetKey,
                    initialWeightKg: currentW,
                  });
                }
              : undefined
          }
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
              className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs flex items-center gap-1 cursor-pointer active:scale-95 touch-manipulation"
            >
              <span>{tr('Expandir Séries', 'Expand Sets', 'Expandir Series')}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="p-2 sm:p-4 landscape:p-3 space-y-2 sm:space-y-3">
            {/* Barra Superior da Seção de Séries: PR Histórico, Passo de Carga & Replicar #1 */}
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
              onOpenPlateCalculator={
                !isBodyweight
                  ? () => {
                      const targetSetIdx = firstPendingSetIndex >= 0 ? firstPendingSetIndex : 0;
                      const targetKey = getWorkoutSetLogKey(item, targetSetIdx + 1);
                      const currentW =
                        parseDecimalNumber(localLogs[targetKey]?.weight || firstSetWeight) || 60;
                      setPlateCalcState({
                        isOpen: true,
                        logKey: targetKey,
                        initialWeightKg: currentW,
                      });
                    }
                  : undefined
              }
            />

            {/* CARD ÚNICO UNIFICADO COM TODAS AS SÉRIES DO EXERCÍCIO */}
            <div className="set-table-container bg-[#080d19] border border-slate-800/80 rounded-xl overflow-hidden">
              {/* Cabeçalho Único da Tabela de Séries */}
              <div className="flex items-center justify-between gap-2 sm:grid sm:grid-cols-12 sm:gap-1 px-2.5 sm:px-3 py-2 bg-[#0c1426] border-b border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 text-center select-none w-full max-w-full">
                <div className="sm:hidden w-7 shrink-0" title={tr('Tipo da série: toque no número p/ W/D/F', 'Set type: tap number for W/D/F', 'Tipo de serie: toca el número p/ W/D/F')}>#</div>
                <div className="hidden sm:block sm:col-span-3">{t.colPrev}</div>
                <div className="flex-1 sm:col-span-4">
                  {isBodyweight
                    ? tr('Extra (+kg)', 'Extra (+kg)', 'Extra (+kg)')
                    : t.colWeight.toLowerCase().includes('kg')
                    ? t.colWeight
                    : `${t.colWeight} (kg)`}
                </div>
                <div className="w-[96px] sm:w-auto sm:col-span-3 shrink-0">{t.colReps}</div>
                <div className="w-[48px] sm:w-auto sm:col-span-2 shrink-0">{t.colDone}</div>
              </div>

              {/* Linhas das Séries */}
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

                  // Evita duplicar banner ou contrariar a decisão do motor (ex.: consolidação por RIR 0)
                  const hasHeaderProgression = Boolean(progression && progression.status === 'progress' && progression.suggestedWeight > 0);
                  const hasEngineDecision = Boolean(progression && progression.status !== 'baseline');
                  const setAutoProgression = (() => {
                    if (hasHeaderProgression || hasEngineDecision || isWarmupRow || currentWorkingIdx > 0) return null;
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
                      onChangeSetRir={onUpdateSetRir}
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

      {/* Calculadora Visual de Anilhas */}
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
