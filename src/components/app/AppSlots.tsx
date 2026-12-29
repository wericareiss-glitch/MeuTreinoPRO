/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { ArrowRight, Zap } from 'lucide-react';
import {
  GeneratedWorkoutRoutine,
  MuscleGroup,
  PeriodizationStrategy,
  UserProfile,
  WorkoutLogs,
  WorkoutSessionSummary,
} from '../../types/workout';
import { TabType } from '../../types/navigation';
import { useWorkoutActions, useWorkoutLive } from '../../contexts/WorkoutContext';
import { Header } from '../Header';
import { NavigationTabs } from '../NavigationTabs';

const HomeView = React.lazy(() =>
  import('../HomeView').then((m) => ({ default: m.HomeView }))
);

const ActiveWorkoutView = React.lazy(() =>
  import('../ActiveWorkoutView').then((m) => ({ default: m.ActiveWorkoutView }))
);

const RestTimerDock = React.lazy(() =>
  import('../RestTimerDock').then((m) => ({ default: m.RestTimerDock }))
);

const HomeViewFallback: React.FC = () => (
  <div className="space-y-4 w-full max-w-4xl mx-auto animate-pulse" aria-hidden="true">
    <div className="h-36 rounded-3xl bg-[#101828]/80 border border-[#1e2c45]/70" />
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      <div className="h-24 rounded-2xl bg-[#101828]/80 border border-[#1e2c45]/70" />
      <div className="h-24 rounded-2xl bg-[#101828]/80 border border-[#1e2c45]/70" />
      <div className="h-24 rounded-2xl bg-[#101828]/80 border border-[#1e2c45]/70 hidden sm:block" />
    </div>
    <div className="h-44 rounded-3xl bg-[#101828]/80 border border-[#1e2c45]/70" />
  </div>
);

// Slots isolados para estado de alta frequência do treino ativo (evitam re-renders no AppContent e modais)
export const HeaderSlot: React.FC<{
  user: UserProfile | null;
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onOpenProfile: () => void;
  onOpenHistory: () => void;
  onOpenAnalytics: () => void;
  onOpenMeasurements: () => void;
  onOpenVolumeBudget: () => void;
  onShare: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  hasActiveWorkout: boolean;
}> = React.memo((props) => {
  const { totalSetsInWorkout, totalCompletedSetsInWorkout } = useWorkoutLive();
  return (
    <Header
      {...props}
      activeSetsCount={totalSetsInWorkout}
      completedSetsCount={totalCompletedSetsInWorkout}
    />
  );
});

export const NavigationTabsSlot: React.FC<{
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onLogout: () => void;
  sessionsCount: number;
  hasActiveWorkout: boolean;
}> = React.memo((props) => {
  const { totalSetsInWorkout, totalCompletedSetsInWorkout } = useWorkoutLive();
  return (
    <NavigationTabs
      {...props}
      activeSetsCount={totalSetsInWorkout}
      completedSetsCount={totalCompletedSetsInWorkout}
    />
  );
});

export const ActiveWorkoutBannerSlot: React.FC<{
  routineName: string;
  bannerTitle: string;
  microcycleOf: string;
  bannerSetsLabel: string;
  resumeLabel: string;
  onResume: () => void;
}> = React.memo(({ routineName, bannerTitle, microcycleOf, bannerSetsLabel, resumeLabel, onResume }) => {
  const { totalSetsInWorkout, totalCompletedSetsInWorkout } = useWorkoutLive();
  return (
    <div className="mb-5 px-4 py-3 rounded-2xl bg-[#11192c] border border-amber-400/35 shadow-lg flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
          <Zap className="w-4 h-4 fill-amber-400" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold text-white truncate">
            <span className="truncate">{routineName}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5 flex-wrap">
            <span className="text-amber-300 font-medium">{bannerTitle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">
              {totalCompletedSetsInWorkout} {microcycleOf} {totalSetsInWorkout} {bannerSetsLabel}
            </span>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onResume}
        className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-[0.98] transition-[background-color,border-color,color,transform,opacity] whitespace-nowrap touch-manipulation"
      >
        <span>{resumeLabel}</span>
        <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
      </button>
    </div>
  );
});

export const HomeViewSlot: React.FC<{
  user: UserProfile | null;
  sessions: WorkoutSessionSummary[];
  routines: GeneratedWorkoutRoutine[];
  completedSetsByMuscle: Record<MuscleGroup, number>;
  activeRoutineName?: string;
  onOpenVolumeBudget: () => void;
  onStartRoutine: (routine: GeneratedWorkoutRoutine) => void;
  onGoToWorkout: () => void;
  onViewSummary: (sess: WorkoutSessionSummary) => void;
  onEditSession: (sess: WorkoutSessionSummary) => void;
  onOpenAnalytics: () => void;
  onOpenMeasurements: () => void;
}> = React.memo((props) => {
  const {
    activeWorkoutMuscles,
    totalSetsInWorkout,
    totalCompletedSetsInWorkout,
    workoutItems,
    logs,
  } = useWorkoutLive();
  const { handleAdjustRoutineItemSets } = useWorkoutActions();
  return (
    <React.Suspense fallback={<HomeViewFallback />}>
      <HomeView
        {...props}
        activeWorkoutMuscles={activeWorkoutMuscles}
        totalSetsInWorkout={totalSetsInWorkout}
        totalCompletedSetsInWorkout={totalCompletedSetsInWorkout}
        activeWorkoutItems={workoutItems}
        activeWorkoutLogs={logs}
        onAdjustRoutineItemSets={handleAdjustRoutineItemSets}
      />
    </React.Suspense>
  );
});

export const ActiveWorkoutTabSlot: React.FC<{
  routine: GeneratedWorkoutRoutine;
  history: WorkoutLogs;
  sessions: WorkoutSessionSummary[];
  periodizationStrategy: PeriodizationStrategy;
  userFocus?: UserProfile['focus'];
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenAnalytics: (exerciseName?: string) => void;
  onFinishSession: () => void;
  onDiscardSession: () => void;
  onBackToList: () => void;
}> = React.memo(({
  routine,
  history,
  sessions,
  periodizationStrategy,
  userFocus,
  isMuted,
  onToggleMute,
  onOpenAnalytics,
  onFinishSession,
  onDiscardSession,
  onBackToList,
}) => {
  const { workoutItems, logs, workoutNotes, activeRoutineStartedAt } = useWorkoutLive();
  const {
    setWorkoutNotes,
    setIsAddExerciseOpen,
    setWarmupData,
    setSwapData,
    handleMoveUp,
    handleMoveDown,
    handleReorderExercises,
    handleDeleteExercise,
    handleUpdateLog,
    handleUpdateSetType,
    handleToggleSuperset,
    handleToggleSet,
    handleUpdateRest,
    handleAddSet,
    handleRemoveSet,
    handleDeleteSet,
    handleSelectPeriodizationStrategy,
  } = useWorkoutActions();

  const workoutItemsRef = useRef(workoutItems);
  useEffect(() => {
    workoutItemsRef.current = workoutItems;
  }, [workoutItems]);

  const fallbackStartedAtRef = useRef<number>(Date.now());
  useEffect(() => {
    fallbackStartedAtRef.current = activeRoutineStartedAt || Date.now();
  }, [routine.id, activeRoutineStartedAt]);

  // Callbacks estáveis evitam invalidar React.memo em WorkoutHeaderBar, WorkoutToolbar e MemoizedWorkoutItemRow a cada digitação de carga/reps
  const handleOpenAddExercise = useCallback(() => {
    setIsAddExerciseOpen(true);
  }, [setIsAddExerciseOpen]);

  const handleOpenWarmup = useCallback(
    (name: string, weight: string, itemIndex?: number) => {
      const items = workoutItemsRef.current;
      const resolvedIdx =
        typeof itemIndex === 'number'
          ? itemIndex
          : items.findIndex((it) => it.exercise.name === name);
      setWarmupData({
        isOpen: true,
        name,
        weight,
        itemIndex: resolvedIdx >= 0 ? resolvedIdx : undefined,
      });
    },
    [setWarmupData]
  );

  const handleOpenSwap = useCallback(
    (idx: number) => {
      const target = workoutItemsRef.current[idx];
      if (!target) return;
      setSwapData({
        isOpen: true,
        index: idx,
        currentExerciseId: target.exercise.id,
        muscleKey: target.muscleKey,
      });
    },
    [setSwapData]
  );

  return (
    <ActiveWorkoutView
      routine={routine}
      workoutItems={workoutItems}
      logs={logs}
      history={history}
      sessions={sessions}
      onOpenAnalytics={onOpenAnalytics}
      startedAt={activeRoutineStartedAt || fallbackStartedAtRef.current}
      workoutNotes={workoutNotes}
      onUpdateWorkoutNotes={setWorkoutNotes}
      onOpenAddExercise={handleOpenAddExercise}
      onMoveUp={handleMoveUp}
      onMoveDown={handleMoveDown}
      onReorderExercises={handleReorderExercises}
      onDeleteExercise={handleDeleteExercise}
      onUpdateLog={handleUpdateLog}
      onUpdateSetType={handleUpdateSetType}
      onToggleSuperset={handleToggleSuperset}
      onToggleSet={handleToggleSet}
      onUpdateRest={handleUpdateRest}
      onOpenWarmup={handleOpenWarmup}
      onOpenSwap={handleOpenSwap}
      onAddSet={handleAddSet}
      onRemoveSet={handleRemoveSet}
      onDeleteSet={handleDeleteSet}
      periodizationStrategy={routine.periodizationStrategy || periodizationStrategy}
      userFocus={userFocus}
      onSelectPeriodizationStrategy={handleSelectPeriodizationStrategy}
      isMuted={isMuted}
      onToggleMute={onToggleMute}
      onFinishSession={onFinishSession}
      onDiscardSession={onDiscardSession}
      onBackToList={onBackToList}
    />
  );
});

export const RestTimerSlot: React.FC<{
  timerResetKey: number;
  isMuted: boolean;
  onToggleMute: () => void;
  hasBottomNav: boolean;
  hasActiveWorkout: boolean;
}> = React.memo(({ timerResetKey, isMuted, onToggleMute, hasBottomNav, hasActiveWorkout }) => {
  const { timerRestSeconds, timerTriggerKey, timerResetKey: workoutTimerResetKey, activeExerciseName } = useWorkoutLive();
  // Só carrega o chunk do RestTimerDock quando há treino ativo ou disparo de descanso
  if (!hasActiveWorkout && timerTriggerKey === 0) {
    return null;
  }
  return (
    <React.Suspense fallback={null}>
      <RestTimerDock
        initialSeconds={timerRestSeconds}
        triggerKey={timerTriggerKey}
        resetKey={timerResetKey + workoutTimerResetKey}
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        activeExerciseName={activeExerciseName}
        hasBottomNav={hasBottomNav}
      />
    </React.Suspense>
  );
});
