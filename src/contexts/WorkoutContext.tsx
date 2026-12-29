/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useCallback, useMemo, useRef } from 'react';
import {
  SplitOption,
  StrategyOption,
  PeriodizationStrategy,
  LevelOption,
  EquipmentRequirement,
  WorkoutItem,
  WorkoutLogs,
  MuscleGroup,
  Exercise,
  GeneratedWorkoutRoutine,
  UserProfile,
  SetType,
} from '../types/workout';
import { safeStorage, getStartOfCurrentWeekMs } from '../utils/storage';
import { resolveExerciseMuscleKey } from '../utils/sessionEditor';
import { isConditioningExercise } from '../utils/conditioningFilter';
import { getWorkoutSetLog } from '../utils/workoutLogKeys';
import { useAuth } from './AuthContext';
import { useHistoryData, useHistoryActions } from './HistoryContext';
import { useI18n } from '../utils/i18n';
import { ToastOptions } from '../types/toast';
import { useWorkoutPersistence } from './workout/useWorkoutPersistence';
import { useActiveSessionLifecycle } from './workout/useActiveSessionLifecycle';
import { useActiveWorkoutMutations } from './workout/useActiveWorkoutMutations';
import { useRoutineManager } from './workout/useRoutineManager';

export interface WorkoutStateContextType {
  // Config
  split: SplitOption;
  strategy: StrategyOption;
  periodizationStrategy: PeriodizationStrategy;
  weeklyBudget: number;
  level: LevelOption;
  equip: EquipmentRequirement;
  restSeconds: number;
  exercisesPerMuscle: 1;

  // Routines list
  routines: GeneratedWorkoutRoutine[];
  editingRoutine: GeneratedWorkoutRoutine | null;
  isManualWorkoutOpen: boolean;

  // Active workout identity & modals
  activeRoutineId: string | null;
  activeRoutine: GeneratedWorkoutRoutine | null;
  isAddExerciseOpen: boolean;
  warmupData: { isOpen: boolean; name: string; weight: string; itemIndex?: number };
  swapData: { isOpen: boolean; index: number | null; currentExerciseId: string; muscleKey: string };

  // Audio preference & weekly KPI
  isMuted: boolean;
  completedSetsByMuscle: Record<MuscleGroup, number>;
}

export interface WorkoutLiveContextType {
  activeRoutineStartedAt: number | null;
  workoutItems: WorkoutItem[];
  logs: WorkoutLogs;
  workoutNotes: string;
  timerTriggerKey: number;
  timerResetKey: number;
  timerRestSeconds: number;
  activeExerciseName: string | undefined;
  totalSetsInWorkout: number;
  totalCompletedSetsInWorkout: number;
  activeWorkoutMuscles: MuscleGroup[];
}

export interface WorkoutLiveSnapshot {
  activeRoutineStartedAt: number | null;
  workoutItems: WorkoutItem[];
  logs: WorkoutLogs;
  workoutNotes: string;
}

export interface WorkoutActionsContextType {
  setSplit: (s: SplitOption) => void;
  setStrategy: (s: StrategyOption) => void;
  setPeriodizationStrategy: (p: PeriodizationStrategy) => void;
  setWeeklyBudget: (b: number) => void;
  setLevel: (l: LevelOption) => void;
  setEquip: (e: EquipmentRequirement) => void;
  setRestSeconds: (s: number) => void;
  setRoutines: React.Dispatch<React.SetStateAction<GeneratedWorkoutRoutine[]>>;
  setEditingRoutine: (r: GeneratedWorkoutRoutine | null) => void;
  setIsManualWorkoutOpen: (open: boolean) => void;
  setWorkoutItems: React.Dispatch<React.SetStateAction<WorkoutItem[]>>;
  setWorkoutNotes: (notes: string) => void;
  setIsAddExerciseOpen: (open: boolean) => void;
  setWarmupData: React.Dispatch<React.SetStateAction<{ isOpen: boolean; name: string; weight: string; itemIndex?: number }>>;
  setSwapData: React.Dispatch<React.SetStateAction<{ isOpen: boolean; index: number | null; currentExerciseId: string; muscleKey: string }>>;
  setIsMuted: (m: boolean) => void;
  getLiveWorkoutSnapshot: () => WorkoutLiveSnapshot;

  // Handlers
  handleStartWorkout: (routine: GeneratedWorkoutRoutine, onStartNav?: () => void) => void;
  handleDiscardActiveWorkout: (onCancelNav?: () => void) => void;
  finishAndSaveSession: (onFinishedNav?: () => void) => void;
  handleUpdateLog: (key: string, field: 'weight' | 'reps', val: string) => void;
  handleUpdateSetType: (key: string, setType: SetType) => void;
  handleToggleSuperset: (itemIndex: number) => void;
  handleToggleSet: (key: string, restSec: number) => void;
  handleAddSet: (itemIndex: number) => void;
  handleInjectWarmupSets: (itemIndex: number, warmupSets: Array<{ weightKg: number; reps: number }>) => void;
  handleRemoveSet: (itemIndex: number) => void;
  handleDeleteSet: (itemIndex: number, targetSetNum: number) => void;
  handleMoveUp: (index: number) => void;
  handleMoveDown: (index: number) => void;
  handleReorderExercises: (fromIndex: number, toIndex: number) => void;
  handleReorderRoutines: (fromIndex: number, toIndex: number) => void;
  handleDeleteExercise: (index: number) => void;
  handleSelectSwapExercise: (index: number, newExercise: Exercise) => void;
  handleAddCustomExercise: (newItem: WorkoutItem) => void;
  handleUpdateRest: (index: number, newRest: number) => void;
  handleSelectPeriodizationStrategy: (phase: PeriodizationStrategy) => void;
  handleGenerateWeeklyRoutines: (
    forcedSplit?: SplitOption,
    overrideUser?: UserProfile,
    options?: {
      replaceExisting?: boolean;
      autoStartFirst?: boolean;
      onStartNav?: () => void;
    }
  ) => void;
  handleGenerateQuickWorkout: () => void;
  handleSaveManualRoutine: (routine: GeneratedWorkoutRoutine) => void;
  handleDuplicateRoutine: (routine: GeneratedWorkoutRoutine) => GeneratedWorkoutRoutine;
  handleDeleteRoutine: (routineId: string) => void;
  handleAdjustRoutineItemSets: (routineId: string, itemId: string, delta: number) => void;
  handleOpenCreateManualRoutine: () => void;
  handleEditRoutine: (routine: GeneratedWorkoutRoutine) => void;
}

export type WorkoutContextType = WorkoutStateContextType & WorkoutLiveContextType & WorkoutActionsContextType;

const WorkoutStateContext = createContext<WorkoutStateContextType | undefined>(undefined);
const WorkoutLiveContext = createContext<WorkoutLiveContextType | undefined>(undefined);
const WorkoutActionsContext = createContext<WorkoutActionsContextType | undefined>(undefined);

export const WorkoutProvider: React.FC<{
  children: React.ReactNode;
  onShowToast: (msg: string, options?: ToastOptions) => void;
}> = ({ children, onShowToast }) => {
  const { currentUser, updateUser } = useAuth();
  const { sessions, history } = useHistoryData();
  const { addCompletedSession } = useHistoryActions();
  const uid = currentUser?.id;
  const [hydratedUid, setHydratedUid] = useState<string | null>(null);
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const { tr } = useI18n();
  const trRef = useRef(tr);
  trRef.current = tr;

  // Config state
  const [split, setSplit] = useState<SplitOption>(() =>
    uid ? safeStorage.get(`alex_u_${uid}_split`, currentUser?.preferredSplit || 'upper_lower') : 'upper_lower'
  );
  const [strategy, setStrategy] = useState<StrategyOption>(() =>
    uid ? safeStorage.get<StrategyOption>(`alex_u_${uid}_strategy`, 'synergy') : 'synergy'
  );
  const [periodizationStrategy, setPeriodizationStrategy] = useState<PeriodizationStrategy>(() =>
    uid
      ? safeStorage.get<PeriodizationStrategy>(
          `alex_u_${uid}_periodization_strategy`,
          currentUser?.periodizationStrategy || (currentUser?.focus === 'strength' ? 'strength' : 'hypertrophy')
        )
      : 'hypertrophy'
  );
  const exercisesPerMuscle = 1 as const;
  const [weeklyBudget, setWeeklyBudget] = useState<number>(() =>
    uid ? safeStorage.get(`alex_u_${uid}_weekly_budget`, currentUser?.weeklyBudget || 90) : 90
  );
  const [level, setLevel] = useState<LevelOption>(() =>
    uid
      ? safeStorage.get<LevelOption>(`alex_u_${uid}_level`, currentUser?.level || 'intermediate')
      : currentUser?.level || 'intermediate'
  );
  const [equip, setEquip] = useState<EquipmentRequirement>(() =>
    uid
      ? safeStorage.get<EquipmentRequirement>(`alex_u_${uid}_equip`, currentUser?.equip || 'full_gym')
      : currentUser?.equip || 'full_gym'
  );
  const [restSeconds, setRestSeconds] = useState<number>(() =>
    uid ? safeStorage.get<number>(`alex_u_${uid}_rest_seconds`, currentUser?.restSeconds || 60) : currentUser?.restSeconds || 60
  );

  // Routines & active session state
  const [routines, setRoutines] = useState<GeneratedWorkoutRoutine[]>(() =>
    uid ? safeStorage.get(`alex_u_${uid}_routines`, []) : []
  );
  const [activeRoutineId, setActiveRoutineId] = useState<string | null>(() =>
    uid ? safeStorage.get(`alex_u_${uid}_active_routine_id`, null) : null
  );
  const [activeRoutineStartedAt, setActiveRoutineStartedAt] = useState<number | null>(() =>
    uid ? safeStorage.get(`alex_u_${uid}_active_routine_started_at`, null) : null
  );
  const [workoutItems, setWorkoutItems] = useState<WorkoutItem[]>(() =>
    uid ? safeStorage.get(`alex_u_${uid}_workout`, []) : []
  );
  const [logs, setLogs] = useState<WorkoutLogs>(() =>
    uid ? safeStorage.get(`alex_u_${uid}_current_logs`, {}) : {}
  );
  const [workoutNotes, setWorkoutNotes] = useState<string>(() =>
    uid ? safeStorage.get(`alex_u_${uid}_workout_notes`, '') : ''
  );

  // Floating Rest Timer & Audio
  const [isMuted, setIsMuted] = useState<boolean>(() => safeStorage.get('alex_muted', false));
  const [timerTriggerKey, setTimerTriggerKey] = useState(0);
  const [timerResetKey, setTimerResetKey] = useState(0);
  const [timerRestSeconds, setTimerRestSeconds] = useState<number>(() => restSeconds || 60);

  // Refs para ler estado mais recente sem disparar efeitos colaterais dentro de updaters do React
  const routinesRef = useRef(routines);
  routinesRef.current = routines;
  const workoutItemsRef = useRef(workoutItems);
  workoutItemsRef.current = workoutItems;
  const logsRef = useRef(logs);
  logsRef.current = logs;
  const workoutNotesRef = useRef(workoutNotes);
  workoutNotesRef.current = workoutNotes;
  const activeRoutineIdRef = useRef(activeRoutineId);
  activeRoutineIdRef.current = activeRoutineId;
  const activeRoutineStartedAtRef = useRef(activeRoutineStartedAt);
  activeRoutineStartedAtRef.current = activeRoutineStartedAt;

  const handleSetWorkoutNotes = useCallback((notes: string) => {
    workoutNotesRef.current = notes;
    setWorkoutNotes(notes);
  }, []);

  // Modals inside workout scope
  const [isAddExerciseOpen, setIsAddExerciseOpen] = useState(false);
  const [warmupData, setWarmupData] = useState<{
    isOpen: boolean;
    name: string;
    weight: string;
    itemIndex?: number;
  }>({
    isOpen: false,
    name: '',
    weight: '60',
  });
  const [swapData, setSwapData] = useState<{
    isOpen: boolean;
    index: number | null;
    currentExerciseId: string;
    muscleKey: string;
  }>({
    isOpen: false,
    index: null,
    currentExerciseId: '',
    muscleKey: '',
  });
  const [editingRoutine, setEditingRoutine] = useState<GeneratedWorkoutRoutine | null>(null);
  const [isManualWorkoutOpen, setIsManualWorkoutOpen] = useState(false);

  // 1. Hydration, profile sync, cloud/IDB listeners, and debounced persistence
  useWorkoutPersistence({
    uid,
    currentUser,
    currentUserRef,
    hydratedUid,
    setHydratedUid,
    split,
    setSplit,
    strategy,
    setStrategy,
    periodizationStrategy,
    setPeriodizationStrategy,
    exercisesPerMuscle,
    weeklyBudget,
    setWeeklyBudget,
    level,
    setLevel,
    equip,
    setEquip,
    restSeconds,
    setRestSeconds,
    setTimerRestSeconds,
    routines,
    setRoutines,
    routinesRef,
    setActiveRoutineId,
    activeRoutineIdRef,
    setActiveRoutineStartedAt,
    activeRoutineStartedAtRef,
    workoutItems,
    setWorkoutItems,
    workoutItemsRef,
    logs,
    setLogs,
    logsRef,
    workoutNotes,
    setWorkoutNotes,
    workoutNotesRef,
    isMuted,
    setIsMuted,
    setIsAddExerciseOpen,
    setWarmupData,
    setSwapData,
    setEditingRoutine,
    setIsManualWorkoutOpen,
  });

  // Derived active routine & live KPIs
  const activeRoutine = useMemo(
    () => (activeRoutineId ? routines.find((r) => r.id === activeRoutineId) || null : null),
    [routines, activeRoutineId]
  );

  const activeWorkoutMuscles = useMemo(
    () => Array.from(new Set(workoutItems.map((item) => item.muscleKey))) as MuscleGroup[],
    [workoutItems]
  );

  const completedSetsByMuscle = useMemo(() => {
    const startOfWeekMs = getStartOfCurrentWeekMs();
    const counts: Record<MuscleGroup, number> = {} as Record<MuscleGroup, number>;

    const thisWeekSessions = sessions.filter((s) => new Date(s.date).getTime() >= startOfWeekMs);
    thisWeekSessions.forEach((sess) => {
      sess.completedExercises?.forEach((ex) => {
        if (isConditioningExercise(ex)) return;
        const mKey = resolveExerciseMuscleKey(ex);
        if (mKey) {
          const workingSetsCount = (ex.sets || []).filter((st) => st.setType !== 'warmup').length;
          counts[mKey] = (counts[mKey] || 0) + workingSetsCount;
        }
      });
    });

    workoutItems.forEach((item) => {
      for (let s = 1; s <= item.sets; s++) {
        const setLog = getWorkoutSetLog(logs, item, s, workoutItems);
        if (setLog?.done && setLog.setType !== 'warmup') {
          counts[item.muscleKey] = (counts[item.muscleKey] || 0) + 1;
        }
      }
    });

    return counts;
  }, [sessions, workoutItems, logs]);

  const totalSetsInWorkout = useMemo(
    () => workoutItems.reduce((acc, item) => acc + item.sets, 0),
    [workoutItems]
  );

  const totalCompletedSetsInWorkout = useMemo(() => {
    let count = 0;
    workoutItems.forEach((item) => {
      for (let s = 1; s <= item.sets; s++) {
        if (getWorkoutSetLog(logs, item, s, workoutItems)?.done) count++;
      }
    });
    return count;
  }, [workoutItems, logs]);

  const activeExerciseName = useMemo(() => {
    if (!activeRoutine) return undefined;
    const pendingItem =
      workoutItems.find((it) => {
        for (let s = 1; s <= it.sets; s++) {
          if (!getWorkoutSetLog(logs, it, s, workoutItems)?.done) return true;
        }
        return false;
      }) || workoutItems[0];
    return pendingItem?.exercise.name || activeRoutine.name;
  }, [activeRoutine, workoutItems, logs]);

  // 2. Active session lifecycle (start, discard, finish & save, routine sync)
  const {
    syncActiveRoutineItems,
    handleStartWorkout,
    handleDiscardActiveWorkout,
    finishAndSaveSession,
  } = useActiveSessionLifecycle({
    uid,
    currentUserRef,
    trRef,
    split,
    activeRoutine,
    history,
    sessions,
    addCompletedSession,
    onShowToast,
    routinesRef,
    setRoutines,
    activeRoutineIdRef,
    setActiveRoutineId,
    activeRoutineStartedAtRef,
    setActiveRoutineStartedAt,
    workoutItemsRef,
    setWorkoutItems,
    logsRef,
    setLogs,
    workoutNotesRef,
    setWorkoutNotes,
    setTimerResetKey,
  });

  // 3. Active workout mutations (sets, logs, supersets, reorder, swap, rest, periodization)
  const {
    handleUpdateLog,
    handleUpdateSetType,
    handleToggleSuperset,
    handleToggleSet,
    handleAddSet,
    handleInjectWarmupSets,
    handleRemoveSet,
    handleDeleteSet,
    handleMoveUp,
    handleMoveDown,
    handleReorderExercises,
    handleDeleteExercise,
    handleSelectSwapExercise,
    handleAddCustomExercise,
    handleUpdateRest,
    handleSelectPeriodizationStrategy,
  } = useActiveWorkoutMutations({
    uid,
    currentUserRef,
    updateUser,
    trRef,
    restSeconds,
    onShowToast,
    syncActiveRoutineItems,
    activeRoutineIdRef,
    workoutItemsRef,
    setWorkoutItems,
    logsRef,
    setLogs,
    setPeriodizationStrategy,
    setTimerRestSeconds,
    setTimerTriggerKey,
  });

  // 4. Routine manager (weekly generation, quick workout, manual save, duplicate, reorder, delete)
  const {
    handleReorderRoutines,
    handleGenerateWeeklyRoutines,
    handleGenerateQuickWorkout,
    handleSaveManualRoutine,
    handleDeleteRoutine,
    handleOpenCreateManualRoutine,
    handleEditRoutine,
    handleDuplicateRoutine,
  } = useRoutineManager({
    uid,
    currentUserRef,
    trRef,
    split,
    strategy,
    periodizationStrategy,
    weeklyBudget,
    level,
    equip,
    restSeconds,
    handleStartWorkout,
    onShowToast,
    routinesRef,
    setRoutines,
    activeRoutineIdRef,
    setActiveRoutineId,
    activeRoutineStartedAtRef,
    setActiveRoutineStartedAt,
    workoutItemsRef,
    setWorkoutItems,
    logsRef,
    setLogs,
    workoutNotesRef,
    setWorkoutNotes,
    setTimerResetKey,
    setEditingRoutine,
    setIsManualWorkoutOpen,
  });

  const handleAdjustRoutineItemSets = useCallback(
    (routineId: string, itemId: string, delta: number) => {
      if (!delta) return;
      const nowIso = new Date().toISOString();
      const prevRoutines = routinesRef.current;
      let anyChanged = false;
      let updatedActiveItems: WorkoutItem[] | null = null;
      let activeReducedTarget: { item: WorkoutItem; oldSets: number; newSets: number } | null = null;

      const nextRoutines = prevRoutines.map((routine) => {
        if (routine.id !== routineId) return routine;
        let routineChanged = false;
        const nextItems = routine.items.map((item) => {
          if (item.id !== itemId) return item;
          const clampedSets = Math.max(1, Math.min(10, item.sets + delta));
          if (clampedSets === item.sets) return item;
          routineChanged = true;
          anyChanged = true;
          if (routine.id === activeRoutineIdRef.current && clampedSets < item.sets) {
            activeReducedTarget = { item, oldSets: item.sets, newSets: clampedSets };
          }
          return { ...item, sets: clampedSets };
        });
        if (!routineChanged) return routine;

        const nextTotalSets = nextItems.reduce((sum, it) => sum + it.sets, 0);
        const nextEstimatedMinutes = Math.max(
          15,
          Math.round(nextItems.reduce((sum, it) => sum + it.sets * ((it.rest || 75) + 45), 0) / 60)
        );
        if (routine.id === activeRoutineIdRef.current) {
          updatedActiveItems = nextItems;
        }
        return {
          ...routine,
          items: nextItems,
          totalSets: nextTotalSets,
          estimatedMinutes: nextEstimatedMinutes,
          updatedAt: nowIso,
        };
      });

      if (!anyChanged) return;
      routinesRef.current = nextRoutines;
      setRoutines(nextRoutines);

      if (updatedActiveItems) {
        if (activeReducedTarget) {
          const { item, oldSets, newSets } = activeReducedTarget as {
            item: WorkoutItem;
            oldSets: number;
            newSets: number;
          };
          const hasDuplicateExercise = (updatedActiveItems as WorkoutItem[]).some(
            (it) => it.id !== item.id && it.exercise.id === item.exercise.id
          );
          const nextLogs = { ...logsRef.current };
          let logsDirty = false;
          for (let s = newSets + 1; s <= oldSets; s++) {
            const primaryKey = `${item.id}__${s}`;
            const legacyKey = `${item.exercise.id}_${s}`;
            if (primaryKey in nextLogs) {
              delete nextLogs[primaryKey];
              logsDirty = true;
            }
            if (!hasDuplicateExercise && legacyKey in nextLogs) {
              delete nextLogs[legacyKey];
              logsDirty = true;
            }
          }
          if (logsDirty) {
            logsRef.current = nextLogs;
            setLogs(nextLogs);
          }
        }
        workoutItemsRef.current = updatedActiveItems;
        setWorkoutItems(updatedActiveItems);
      }
    },
    []
  );

  const getLiveWorkoutSnapshot = useCallback<() => WorkoutLiveSnapshot>(
    () => ({
      activeRoutineStartedAt: activeRoutineStartedAtRef.current,
      workoutItems: workoutItemsRef.current,
      logs: logsRef.current,
      workoutNotes: workoutNotesRef.current,
    }),
    []
  );

  const stateValue = useMemo<WorkoutStateContextType>(
    () => ({
      split,
      strategy,
      periodizationStrategy,
      weeklyBudget,
      level,
      equip,
      restSeconds,
      exercisesPerMuscle,
      routines,
      editingRoutine,
      isManualWorkoutOpen,
      activeRoutineId,
      activeRoutine,
      isAddExerciseOpen,
      warmupData,
      swapData,
      isMuted,
      completedSetsByMuscle,
    }),
    [
      split,
      strategy,
      periodizationStrategy,
      weeklyBudget,
      level,
      equip,
      restSeconds,
      exercisesPerMuscle,
      routines,
      editingRoutine,
      isManualWorkoutOpen,
      activeRoutineId,
      activeRoutine,
      isAddExerciseOpen,
      warmupData,
      swapData,
      isMuted,
      completedSetsByMuscle,
    ]
  );

  const liveValue = useMemo<WorkoutLiveContextType>(
    () => ({
      activeRoutineStartedAt,
      workoutItems,
      logs,
      workoutNotes,
      timerTriggerKey,
      timerResetKey,
      timerRestSeconds,
      activeExerciseName,
      totalSetsInWorkout,
      totalCompletedSetsInWorkout,
      activeWorkoutMuscles,
    }),
    [
      activeRoutineStartedAt,
      workoutItems,
      logs,
      workoutNotes,
      timerTriggerKey,
      timerResetKey,
      timerRestSeconds,
      activeExerciseName,
      totalSetsInWorkout,
      totalCompletedSetsInWorkout,
      activeWorkoutMuscles,
    ]
  );

  const actionsValue = useMemo<WorkoutActionsContextType>(
    () => ({
      setSplit,
      setStrategy,
      setPeriodizationStrategy,
      setWeeklyBudget,
      setLevel,
      setEquip,
      setRestSeconds,
      setRoutines,
      setEditingRoutine,
      setIsManualWorkoutOpen,
      setWorkoutItems,
      setWorkoutNotes: handleSetWorkoutNotes,
      setIsAddExerciseOpen,
      setWarmupData,
      setSwapData,
      setIsMuted,
      getLiveWorkoutSnapshot,
      handleStartWorkout,
      handleDiscardActiveWorkout,
      finishAndSaveSession,
      handleUpdateLog,
      handleUpdateSetType,
      handleToggleSuperset,
      handleToggleSet,
      handleAddSet,
      handleInjectWarmupSets,
      handleRemoveSet,
      handleDeleteSet,
      handleMoveUp,
      handleMoveDown,
      handleReorderExercises,
      handleReorderRoutines,
      handleDeleteExercise,
      handleSelectSwapExercise,
      handleAddCustomExercise,
      handleUpdateRest,
      handleSelectPeriodizationStrategy,
      handleGenerateWeeklyRoutines,
      handleGenerateQuickWorkout,
      handleSaveManualRoutine,
      handleDuplicateRoutine,
      handleDeleteRoutine,
      handleAdjustRoutineItemSets,
      handleOpenCreateManualRoutine,
      handleEditRoutine,
    }),
    [
      handleSetWorkoutNotes,
      getLiveWorkoutSnapshot,
      handleStartWorkout,
      handleDiscardActiveWorkout,
      finishAndSaveSession,
      handleUpdateLog,
      handleUpdateSetType,
      handleToggleSuperset,
      handleToggleSet,
      handleAddSet,
      handleInjectWarmupSets,
      handleRemoveSet,
      handleDeleteSet,
      handleMoveUp,
      handleMoveDown,
      handleReorderExercises,
      handleReorderRoutines,
      handleDeleteExercise,
      handleSelectSwapExercise,
      handleAddCustomExercise,
      handleUpdateRest,
      handleSelectPeriodizationStrategy,
      handleGenerateWeeklyRoutines,
      handleGenerateQuickWorkout,
      handleSaveManualRoutine,
      handleDuplicateRoutine,
      handleDeleteRoutine,
      handleAdjustRoutineItemSets,
      handleOpenCreateManualRoutine,
      handleEditRoutine,
    ]
  );

  return (
    <WorkoutActionsContext.Provider value={actionsValue}>
      <WorkoutStateContext.Provider value={stateValue}>
        <WorkoutLiveContext.Provider value={liveValue}>
          {children}
        </WorkoutLiveContext.Provider>
      </WorkoutStateContext.Provider>
    </WorkoutActionsContext.Provider>
  );
};

export const useWorkoutState = (): WorkoutStateContextType => {
  const context = useContext(WorkoutStateContext);
  if (!context) {
    throw new Error('useWorkoutState deve ser usado dentro de um WorkoutProvider');
  }
  return context;
};

export const useWorkoutLive = (): WorkoutLiveContextType => {
  const context = useContext(WorkoutLiveContext);
  if (!context) {
    throw new Error('useWorkoutLive deve ser usado dentro de um WorkoutProvider');
  }
  return context;
};

export const useWorkoutActions = (): WorkoutActionsContextType => {
  const context = useContext(WorkoutActionsContext);
  if (!context) {
    throw new Error('useWorkoutActions deve ser usado dentro de um WorkoutProvider');
  }
  return context;
};

export const useWorkout = (): WorkoutContextType => {
  const state = useContext(WorkoutStateContext);
  const live = useContext(WorkoutLiveContext);
  const actions = useContext(WorkoutActionsContext);
  if (!state || !live || !actions) {
    throw new Error('useWorkout deve ser usado dentro de um WorkoutProvider');
  }
  return useMemo(() => ({ ...state, ...live, ...actions }), [state, live, actions]);
};
