/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { ChevronDown, Trash2, Target, Check, X, ArrowUpRight } from 'lucide-react';
import { WorkoutItem, WorkoutLogs, WorkoutSessionSummary } from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { safeStorage, parseDecimalNumber } from '../utils/storage';
import { getOptimalProgressionSuggestion } from '../utils/progressiveOverload';
import { soundManager } from '../utils/audio';
import { getExerciseHistoricalPR, checkSetPR } from '../utils/prEngine';
import {
  getExerciseGoal,
  saveExerciseGoal,
  deleteExerciseGoal,
  evaluateSetAgainstGoal,
  formatExerciseGoalLabel,
  EXERCISE_GOALS_UPDATED_EVENT,
} from '../utils/exerciseGoals';
import { useOptionalAuth } from '../contexts/AuthContext';
import { useI18n } from '../utils/i18n';
import { useExperienceMode } from '../utils/experienceMode';
import {
  displayToKg,
  formatWeightValue,
  getDefaultWeightStep,
  getWeightStepOptions,
  kgToDisplay,
  useWeightUnit,
} from '../utils/weightUnit';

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
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp } from '../utils/mobileInput';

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
  const auth = useOptionalAuth();
  const currentUser = auth?.currentUser ?? null;
  const saveUserExerciseGoal = useCallback(
    (goal: Parameters<typeof saveExerciseGoal>[0]) => {
      if (auth) {
        auth.saveUserExerciseGoal(goal);
      } else {
        saveExerciseGoal(goal, currentUser?.id);
      }
    },
    [auth, currentUser?.id]
  );
  const removeUserExerciseGoal = useCallback(
    (exerciseName: string) => {
      if (auth) {
        auth.removeUserExerciseGoal(exerciseName);
      } else {
        deleteExerciseGoal(exerciseName, currentUser?.id);
      }
    },
    [auth, currentUser?.id]
  );
  const [expandedSets, setExpandedSets] = useState<Record<string, boolean>>({});
  const [isCardCollapsed, setIsCardCollapsed] = useState<boolean>(false);
  const [goalRevision, setGoalRevision] = useState(0);
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [goalWeightDraft, setGoalWeightDraft] = useState('');
  const [goalRepsDraft, setGoalRepsDraft] = useState('');
  const [goalAchievedNotice, setGoalAchievedNotice] = useState<{
    detailLabel: string;
    goalLabel: string;
  } | null>(null);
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

  // Swipe-to-delete horizontal do card de exercício inteiro com animação suave de saída
  const { t, language } = useI18n();
  const tr = useCallback(
    (ptText: string, enText: string, esText: string) =>
      language === 'en' ? enText : language === 'es' ? esText : ptText,
    [language]
  );
  const [isCardSwipeArmed, setIsCardSwipeArmed] = useState<boolean>(false);
  const [isExiting, setIsExiting] = useState<boolean>(false);
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<'card' | 'last_set' | null>(null);
  const cardSurfaceRef = useRef<HTMLDivElement | null>(null);
  const cardSwipeOffsetRef = useRef<number>(0);
  const isCardSwipingRef = useRef<boolean>(false);
  const cardPointerStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const cardSwipePointerIdRef = useRef<number | null>(null);
  const isDeletedRef = useRef<boolean>(false);
  const itemIdRef = useRef<string>(item.id);
  itemIdRef.current = item.id;

  const ex = item.exercise;
  const isBodyweight = useMemo(() => isBodyweightExercise(ex), [ex]);
  const muscleName = t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onGoalsUpdated = () => setGoalRevision((n) => n + 1);
    window.addEventListener(EXERCISE_GOALS_UPDATED_EVENT, onGoalsUpdated);
    return () => window.removeEventListener(EXERCISE_GOALS_UPDATED_EVENT, onGoalsUpdated);
  }, []);

  const activeGoal = useMemo(
    () => getExerciseGoal(ex.name, currentUser?.id, currentUser?.exerciseGoals),
    [ex.name, currentUser?.id, currentUser?.exerciseGoals, goalRevision]
  );
  const activeGoalLabel = useMemo(
    () => formatExerciseGoalLabel(activeGoal, weightUnit),
    [activeGoal, weightUnit]
  );

  const handleOpenGoalEditor = useCallback(() => {
    setGoalWeightDraft(
      activeGoal?.targetWeightKg ? formatWeightValue(activeGoal.targetWeightKg, weightUnit, 1) : ''
    );
    setGoalRepsDraft(activeGoal?.targetReps ? String(activeGoal.targetReps) : '');
    setIsEditingGoal(true);
    setIsCardCollapsed(false);
  }, [activeGoal, weightUnit]);

  const handleSaveInlineGoal = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const parsedW = parseDecimalNumber(goalWeightDraft);
      const parsedR = parseInt(goalRepsDraft, 10);
      const cleanW =
        Number.isFinite(parsedW) && parsedW > 0
          ? Math.round(displayToKg(parsedW, weightUnit) * 10) / 10
          : undefined;
      const cleanR = Number.isFinite(parsedR) && parsedR > 0 ? Math.round(parsedR) : undefined;
      if (!cleanW && !cleanR) {
        removeUserExerciseGoal(ex.name);
        setGoalAchievedNotice(null);
      } else {
        saveUserExerciseGoal({
          exerciseName: ex.name,
          targetWeightKg: cleanW,
          targetReps: cleanR,
        });
        setGoalAchievedNotice(null);
      }
      setIsEditingGoal(false);
    },
    [ex.name, goalRepsDraft, goalWeightDraft, removeUserExerciseGoal, saveUserExerciseGoal, weightUnit]
  );

  const handleBumpGoal = useCallback(() => {
    if (!activeGoal) return;
    const bumpKgValue = (kgVal: number) =>
      weightUnit === 'lb'
        ? Math.round(displayToKg(kgToDisplay(kgVal, 'lb') + weightStep, 'lb') * 10) / 10
        : Math.round((kgVal + weightStep) * 10) / 10;
    const nextGoal = {
      exerciseName: ex.name,
      ...(activeGoal.targetWeightKg
        ? { targetWeightKg: bumpKgValue(activeGoal.targetWeightKg) }
        : {}),
      ...(activeGoal.targetReps
        ? { targetReps: activeGoal.targetWeightKg ? activeGoal.targetReps : activeGoal.targetReps + 1 }
        : {}),
      ...(activeGoal.target1RMKg && !activeGoal.targetWeightKg && !activeGoal.targetReps
        ? { target1RMKg: bumpKgValue(activeGoal.target1RMKg) }
        : {}),
    };
    saveUserExerciseGoal(nextGoal);
    setGoalAchievedNotice(null);
    soundManager.vibrate(15);
  }, [activeGoal, ex.name, saveUserExerciseGoal, weightStep, weightUnit]);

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
    let sourceSetNum = 1;
    for (let s = 1; s <= item.sets; s++) {
      const existing = getWorkoutSetLog(logs, item, s, allWorkoutItems);
      if (existing?.setType !== 'warmup') {
        sourceSetNum = s;
        break;
      }
    }
    const sourceKey = getWorkoutSetLogKey(item, sourceSetNum);
    const first = localLogs[sourceKey] || getWorkoutSetLog(logs, item, sourceSetNum, allWorkoutItems);
    if (!first || (!first.weight && !first.reps)) return;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const localUpdates: Record<string, LocalSetLog> = {};
    const firstWeight = first.weight || (isBodyweight ? '0' : '');

    for (let s = sourceSetNum + 1; s <= item.sets; s++) {
      const k = getWorkoutSetLogKey(item, s);
      const existingSet = getWorkoutSetLog(logs, item, s, allWorkoutItems);
      if (!existingSet?.done && existingSet?.setType !== 'warmup') {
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
        if (!existingSet?.done && existingSet?.setType !== 'warmup') {
          onUpdateLog(k, 'weight', weightStr);
          localUpdates[k] = {
            weight: weightStr,
            reps: localLogs[k]?.reps || existingSet?.reps || '',
          };
        }
      }

      if (Object.keys(localUpdates).length > 0) {
        setLocalLogs((prev) => ({ ...prev, ...localUpdates }));
        soundManager.vibrate(20);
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

      // Só dispara fanfarra de PR, meta atingida ou vibração ao CONCLUIR a série (nunca ao desmarcar; aquecimentos não contam)
      if (willBeDone) {
        const isWarmupSet = existingSetLog?.setType === 'warmup';
        const numericWeight = parseDecimalNumber(finalWeight) || 0;
        const numericReps = parseInt(finalReps, 10) || 0;
        const checkFinalPR = isWarmupSet
          ? null
          : checkSetPR(ex.name, numericWeight, numericReps, historicalPR);

        const goalEval = evaluateSetAgainstGoal(activeGoal, numericWeight, numericReps, {
          isWarmup: isWarmupSet,
          isBodyweight,
          unit: weightUnit,
        });

        if (goalEval?.achieved && activeGoal) {
          setGoalAchievedNotice({
            detailLabel: goalEval.detailLabel,
            goalLabel: formatExerciseGoalLabel(activeGoal, weightUnit),
          });
          if (!activeGoal.achievedAt) {
            saveUserExerciseGoal({
              ...activeGoal,
              achievedAt: new Date().toISOString(),
            });
          }
        }

        if (checkFinalPR || goalEval?.achieved) {
          soundManager.playPRCelebration();
        } else {
          soundManager.vibrateSetComplete();
        }
      }

      // Descanso automático ativado discretamente com o tempo de descanso do exercício
      onToggleSet(logKey, item.rest);
      setExpandedSets((prev) => ({ ...prev, [logKey]: false }));
    },
    [activeGoal, allWorkoutItems, ex.name, historicalPR, isBodyweight, item, localLogs, logs, onToggleSet, onUpdateLog, saveUserExerciseGoal, weightUnit]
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

  const applyCardSwipe = useCallback((offsetPx: number, swiping: boolean) => {
    cardSwipeOffsetRef.current = offsetPx;
    isCardSwipingRef.current = swiping;
    const armed = offsetPx <= -85;
    setIsCardSwipeArmed((prev) => (prev === armed ? prev : armed));
    const el = cardSurfaceRef.current;
    if (!el) return;
    el.style.transition = swiping
      ? 'none'
      : 'transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.28s ease';
    el.style.willChange = swiping ? 'transform' : '';
    el.style.transform = offsetPx !== 0 ? `translate3d(${offsetPx}px, 0, 0)` : '';
  }, []);

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disableCardSwipeDelete || !onDeleteExercise) {
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    if (cardPointerStartRef.current !== null && cardPointerStartRef.current.pointerId !== e.pointerId) {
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
    cardPointerStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
    cardSwipePointerIdRef.current = null;
    isCardSwipingRef.current = false;
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cardPointerStartRef.current || cardPointerStartRef.current.pointerId !== e.pointerId || isExiting) return;
    const diffX = e.clientX - cardPointerStartRef.current.x;
    const diffY = e.clientY - cardPointerStartRef.current.y;

    // Alta precisão para não ativar acidentalmente ao rolar a página verticalmente
    if (isCardSwipingRef.current || (diffX < -25 && Math.abs(diffX) > Math.abs(diffY) * 1.8)) {
      if (cardSwipePointerIdRef.current === null) {
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          cardSwipePointerIdRef.current = e.pointerId;
        } catch {
          // Ignore environments without pointer capture
        }
      }
      applyCardSwipe(Math.max(-140, Math.min(0, diffX)), true);
    } else if (!isCardSwipingRef.current && Math.abs(diffY) > 12) {
      cardPointerStartRef.current = null;
    }
  };

  const requestCardDeleteConfirmation = useCallback(() => {
    cardPointerStartRef.current = null;
    cardSwipePointerIdRef.current = null;
    applyCardSwipe(0, false);
    if (!onDeleteExercise || isExiting) return;
    soundManager.vibrate(20);
    setConfirmDeleteMode('card');
  }, [applyCardSwipe, isExiting, onDeleteExercise]);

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
    if (cardPointerStartRef.current && cardPointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    releaseCardPointerCapture(e);
    if (cardPointerStartRef.current && isCardSwipingRef.current && !isExiting) {
      if (cardSwipeOffsetRef.current <= -85) {
        requestCardDeleteConfirmation();
        return;
      }
    }
    cardPointerStartRef.current = null;
    applyCardSwipe(0, false);
  };

  const handleCardPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardPointerStartRef.current && cardPointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    releaseCardPointerCapture(e);
    cardPointerStartRef.current = null;
    applyCardSwipe(0, false);
  };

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
            {/* Barra Superior da Seção de Séries: PR Histórico, Meta, Passo de Carga & Replicar #1 */}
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

            {/* Aviso discreto visual quando o usuário atinge a meta no treino ativo */}
            {goalAchievedNotice && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs animate-fadeIn"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Target className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-200 font-semibold truncate">
                    {tr('Meta atingida', 'Goal hit', 'Meta lograda')}
                    <span className="text-emerald-400/70 mx-1.5" aria-hidden="true">·</span>
                    <strong className="font-mono text-emerald-300 tabular-nums">{goalAchievedNotice.detailLabel}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleBumpGoal}
                    className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-bold text-xs sm:text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap active:scale-95 touch-manipulation"
                    title={tr('Aumentar meta para o próximo objetivo', 'Raise goal for next milestone', 'Subir meta al próximo objetivo')}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    <span>{tr('Subir meta', 'Raise goal', 'Subir meta')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGoalAchievedNotice(null)}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] rounded-xl sm:rounded-lg text-emerald-300/70 hover:text-emerald-200 hover:bg-emerald-500/15 flex items-center justify-center cursor-pointer active:scale-95 touch-manipulation"
                    aria-label={t.common.close}
                  >
                    <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Editor compacto inline de Meta do Exercício */}
            {isEditingGoal && (
              <form
                onSubmit={handleSaveInlineGoal}
                className="p-2.5 sm:p-3 rounded-xl bg-[#0c1426] border border-emerald-500/30 space-y-2 animate-fadeIn"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{tr('Meta deste exercício', 'Goal for this exercise', 'Meta de este ejercicio')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingGoal(false)}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] -mr-1.5 flex items-center justify-center rounded-xl sm:rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 cursor-pointer active:scale-95 touch-manipulation"
                    aria-label={t.common.close}
                  >
                    <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isBodyweight && (
                    <input
                      type="text"
                      inputMode="decimal"
                      enterKeyHint="next"
                      value={goalWeightDraft}
                      onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                      onMouseUp={preserveFocusSelectionOnMouseUp}
                      onChange={(e) => setGoalWeightDraft(e.target.value)}
                      placeholder={tr(`Carga (${weightUnit})`, `Load (${weightUnit})`, `Carga (${weightUnit})`)}
                      className="flex-1 min-w-[96px] min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl sm:rounded-lg px-2.5 py-1.5 text-[16px] sm:text-xs font-mono tabular-nums font-bold text-white focus:outline-none focus:border-emerald-500"
                    />
                  )}
                  <input
                    type="number"
                    inputMode="numeric"
                    enterKeyHint="done"
                    min="1"
                    max="200"
                    value={goalRepsDraft}
                    onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                    onMouseUp={preserveFocusSelectionOnMouseUp}
                    onChange={(e) => setGoalRepsDraft(e.target.value)}
                    placeholder={
                      isBodyweight
                        ? tr('Reps alvo', 'Target reps', 'Reps objetivo')
                        : tr('Reps (opc.)', 'Reps (opt.)', 'Reps (opc.)')
                    }
                    className="flex-1 min-w-[90px] min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl sm:rounded-lg px-2.5 py-1.5 text-[16px] sm:text-xs font-mono tabular-nums font-bold text-white focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeGoal && (
                      <button
                        type="button"
                        onClick={() => {
                          removeUserExerciseGoal(ex.name);
                          setGoalAchievedNotice(null);
                          setIsEditingGoal(false);
                        }}
                        className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] px-2.5 rounded-xl sm:rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 text-xs font-bold flex items-center justify-center cursor-pointer active:scale-95 touch-manipulation"
                        title={tr('Remover meta', 'Remove goal', 'Eliminar meta')}
                        aria-label={tr('Remover meta', 'Remove goal', 'Eliminar meta')}
                      >
                        <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                    )}
                    <button
                      type="submit"
                      className="min-h-[44px] sm:min-h-[40px] px-3.5 sm:px-3 rounded-xl sm:rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95 touch-manipulation"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>{t.common.save}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* CARD ÚNICO UNIFICADO COM TODAS AS SÉRIES DO EXERCÍCIO */}
            <div className="set-table-container bg-[#080d19] border border-slate-800/80 rounded-xl overflow-hidden">
              {/* Cabeçalho Único da Tabela de Séries */}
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

                  // Evita duplicar banner de sugestão quando o cabeçalho do exercício já exibe sobrecarga/deload/platô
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
