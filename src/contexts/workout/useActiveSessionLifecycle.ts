/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback } from 'react';
import {
  SplitOption,
  PeriodizationStrategy,
  WorkoutItem,
  WorkoutLogs,
  MuscleGroup,
  GeneratedWorkoutRoutine,
  UserProfile,
  SetType,
  WorkoutSessionSummary,
} from '../../types/workout';
import {
  safeStorage,
  calculateVolumeLoad,
  getStartOfCurrentWeekMs,
  parseDecimalNumber,
} from '../../utils/storage';
import { soundManager } from '../../utils/audio';
import { recordDirtySyncItem, clearDirtySyncItem } from '../../utils/syncQueue';
import { MUSCLE_NAMES } from '../../data/muscleNames';
import { resolveExerciseMuscleKey } from '../../utils/sessionEditor';
import { resolveCompletedSetForSave } from '../../utils/sessionRebuilder';
import { isConditioningExercise } from '../../utils/conditioningFilter';
import {
  getWorkoutSetLogKey,
  getLegacySetLogKey,
  getWorkoutSetLog,
} from '../../utils/workoutLogKeys';
import { getWeightUnit, kgToDisplay } from '../../utils/weightUnit';
import { ToastOptions } from '../../types/toast';

interface UseActiveSessionLifecycleParams {
  uid: string | undefined;
  currentUserRef: React.MutableRefObject<UserProfile | null>;
  trRef: React.RefObject<(pt: string, en: string, es: string) => string>;
  split: SplitOption;
  activeRoutine: GeneratedWorkoutRoutine | null;
  history: WorkoutLogs;
  sessions: WorkoutSessionSummary[];
  addCompletedSession: (
    newSession: WorkoutSessionSummary,
    updatedHistory: WorkoutLogs,
    newWeeklyVolume: Record<MuscleGroup, number>
  ) => void;
  onShowToast: (msg: string, options?: ToastOptions) => void;

  routinesRef: React.MutableRefObject<GeneratedWorkoutRoutine[]>;
  setRoutines: React.Dispatch<React.SetStateAction<GeneratedWorkoutRoutine[]>>;
  activeRoutineIdRef: React.MutableRefObject<string | null>;
  setActiveRoutineId: React.Dispatch<React.SetStateAction<string | null>>;
  activeRoutineStartedAtRef: React.MutableRefObject<number | null>;
  setActiveRoutineStartedAt: React.Dispatch<React.SetStateAction<number | null>>;
  workoutItemsRef: React.MutableRefObject<WorkoutItem[]>;
  setWorkoutItems: React.Dispatch<React.SetStateAction<WorkoutItem[]>>;
  logsRef: React.MutableRefObject<WorkoutLogs>;
  setLogs: React.Dispatch<React.SetStateAction<WorkoutLogs>>;
  workoutNotesRef: React.MutableRefObject<string>;
  setWorkoutNotes: React.Dispatch<React.SetStateAction<string>>;
  setTimerResetKey: React.Dispatch<React.SetStateAction<number>>;
}

export function useActiveSessionLifecycle({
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
}: UseActiveSessionLifecycleParams) {
  const syncActiveRoutineItems = useCallback(
    (updatedItems: WorkoutItem[], nextPhase?: PeriodizationStrategy) => {
      const targetRoutineId = activeRoutineIdRef.current;
      if (!targetRoutineId) return;
      const nowIso = new Date().toISOString();
      const nextRoutines = routinesRef.current.map((r) => {
        if (r.id !== targetRoutineId) return r;
        const totalDurationSec = updatedItems.reduce(
          (acc, it) => acc + it.sets * (45 + (it.rest || 60)),
          0
        );
        const updatedRoutine: GeneratedWorkoutRoutine = {
          ...r,
          items: updatedItems,
          totalSets: updatedItems.reduce((acc, it) => acc + it.sets, 0),
          estimatedMinutes: Math.max(20, Math.round(totalDurationSec / 60)),
          ...(nextPhase ? { periodizationStrategy: nextPhase } : {}),
          version: (r.version || 1) + 1,
          updatedAt: nowIso,
        };
        return updatedRoutine;
      });
      const updatedRoutineForCloud = nextRoutines.find((r) => r.id === targetRoutineId) || null;
      routinesRef.current = nextRoutines;
      setRoutines(nextRoutines);
      if (uid) {
        safeStorage.set(`alex_u_${uid}_routines`, nextRoutines);
        const activeUser = currentUserRef.current;
        if (activeUser && !activeUser.isVisitor && updatedRoutineForCloud) {
          const syncedRoutineId = updatedRoutineForCloud.id;
          recordDirtySyncItem(uid, 'routines', syncedRoutineId);
          void import('../../services/firebase')
            .then(({ syncRoutineToCloud }) => syncRoutineToCloud(uid, updatedRoutineForCloud))
            .then((synced) => {
              if (synced) clearDirtySyncItem(uid, 'routines', syncedRoutineId);
            })
            .catch(() => {});
        }
      }
    },
    [uid, activeRoutineIdRef, routinesRef, setRoutines, currentUserRef]
  );

  const handleStartWorkout = useCallback(
    (routine: GeneratedWorkoutRoutine, onStartNav?: () => void) => {
      if (!uid) return;
      const now = Date.now();
      const clonedItems = (routine.items || []).map((it) => ({ ...it }));
      activeRoutineIdRef.current = routine.id;
      activeRoutineStartedAtRef.current = now;
      workoutItemsRef.current = clonedItems;
      logsRef.current = {};
      workoutNotesRef.current = '';
      setActiveRoutineId(routine.id);
      setActiveRoutineStartedAt(now);
      setWorkoutItems(clonedItems);
      setLogs({});
      setWorkoutNotes('');
      setTimerResetKey((prev) => prev + 1);
      safeStorage.set(`alex_u_${uid}_active_routine_id`, routine.id);
      safeStorage.set(`alex_u_${uid}_active_routine_started_at`, now);
      safeStorage.set(`alex_u_${uid}_workout`, clonedItems);
      safeStorage.set(`alex_u_${uid}_current_logs`, {});
      safeStorage.remove(`alex_u_${uid}_workout_notes`);
      onShowToast(
        trRef.current(
          `Treino ${routine.letter} iniciado! Bom treino!`,
          `Workout ${routine.letter} started! Have a great session!`,
          `¡Entreno ${routine.letter} iniciado! ¡Buen entrenamiento!`
        )
      );
      onStartNav?.();
    },
    [
      uid,
      onShowToast,
      activeRoutineIdRef,
      activeRoutineStartedAtRef,
      workoutItemsRef,
      logsRef,
      workoutNotesRef,
      setActiveRoutineId,
      setActiveRoutineStartedAt,
      setWorkoutItems,
      setLogs,
      setWorkoutNotes,
      setTimerResetKey,
      trRef,
    ]
  );

  const handleDiscardActiveWorkout = useCallback(
    (onCancelNav?: () => void) => {
      if (!uid) return;
      activeRoutineIdRef.current = null;
      activeRoutineStartedAtRef.current = null;
      workoutItemsRef.current = [];
      logsRef.current = {};
      workoutNotesRef.current = '';
      setActiveRoutineId(null);
      setActiveRoutineStartedAt(null);
      setWorkoutItems([]);
      setLogs({});
      setWorkoutNotes('');
      setTimerResetKey((prev) => prev + 1);
      safeStorage.remove(`alex_u_${uid}_active_routine_id`);
      safeStorage.remove(`alex_u_${uid}_active_routine_started_at`);
      safeStorage.remove(`alex_u_${uid}_workout`);
      safeStorage.remove(`alex_u_${uid}_current_logs`);
      safeStorage.remove(`alex_u_${uid}_workout_notes`);
      onShowToast(
        trRef.current(
          'Treino em andamento cancelado.',
          'Active workout discarded.',
          'Entrenamiento en curso cancelado.'
        )
      );
      onCancelNav?.();
    },
    [
      uid,
      onShowToast,
      activeRoutineIdRef,
      activeRoutineStartedAtRef,
      workoutItemsRef,
      logsRef,
      workoutNotesRef,
      setActiveRoutineId,
      setActiveRoutineStartedAt,
      setWorkoutItems,
      setLogs,
      setWorkoutNotes,
      setTimerResetKey,
      trRef,
    ]
  );

  const finishAndSaveSession = useCallback(
    (onFinishedNav?: () => void) => {
      if (!uid) return;
      const storedLogs = safeStorage.get<WorkoutLogs>(`alex_u_${uid}_current_logs`, {});
      const currentWorkoutItems = workoutItemsRef.current;
      const currentLogs = logsRef.current;

      const completedLogsByItemKey: WorkoutLogs = {};
      const historyPatchByExerciseKey: WorkoutLogs = {};
      const completedExerciseIds = new Set<string>();
      const sequentialCountByExerciseId = new Map<string, number>();

      currentWorkoutItems.forEach((item) => {
        for (let s = 1; s <= item.sets; s++) {
          const itemKey = getWorkoutSetLogKey(item, s);
          const liveLog = getWorkoutSetLog(currentLogs, item, s, currentWorkoutItems);
          const fallbackLog = getWorkoutSetLog(storedLogs, item, s, currentWorkoutItems);
          const resolved = liveLog !== undefined ? { ...liveLog } : fallbackLog ? { ...fallbackLog } : undefined;
          const completedSet = resolveCompletedSetForSave(resolved, item.reps);
          if (!completedSet) continue;

          completedLogsByItemKey[itemKey] = completedSet;
          const nextSeq = (sequentialCountByExerciseId.get(item.exercise.id) || 0) + 1;
          sequentialCountByExerciseId.set(item.exercise.id, nextSeq);
          completedExerciseIds.add(item.exercise.id);
          const histKey = getLegacySetLogKey(item.exercise.id, nextSeq);
          historyPatchByExerciseKey[histKey] = completedSet;
        }
      });

      const completedKeys = Object.keys(completedLogsByItemKey);
      if (completedKeys.length === 0) {
        soundManager.vibrate([80, 50, 80]);
        onShowToast(
          trRef.current(
            'Preencha ao menos uma série com carga e repetições antes de salvar a sessão.',
            'Fill in at least one set with weight and reps before saving the session.',
            'Completa al menos una serie con peso y repeticiones antes de guardar la sesión.'
          )
        );
        return;
      }

      const hasEffectiveWorkingSet = completedKeys.some(
        (k) => completedLogsByItemKey[k]?.setType !== 'warmup'
      );
      if (!hasEffectiveWorkingSet) {
        soundManager.vibrate([80, 50, 80]);
        onShowToast(
          trRef.current(
            'Conclua ao menos uma série efetiva (além do aquecimento) antes de salvar a sessão.',
            'Complete at least one working set (beyond warm-up) before saving the session.',
            'Completa al menos una serie efectiva (además del calentamiento) antes de guardar la sesión.'
          )
        );
        return;
      }

      const totalVolumeLoad = calculateVolumeLoad(completedLogsByItemKey);

      const completedExercisesSummary = currentWorkoutItems
        .map((item) => {
          const itemSets: { weight: number; reps: number; setType?: SetType }[] = [];
          for (let s = 1; s <= item.sets; s++) {
            const itemKey = getWorkoutSetLogKey(item, s);
            if (completedLogsByItemKey[itemKey]?.done) {
              const st = completedLogsByItemKey[itemKey].setType;
              itemSets.push({
                weight: parseDecimalNumber(completedLogsByItemKey[itemKey].weight) || 0,
                reps: parseInt(completedLogsByItemKey[itemKey].reps, 10) || 0,
                ...(st && st !== 'working' ? { setType: st } : {}),
              });
            }
          }
          return {
            exerciseId: item.exercise.id,
            name: item.exercise.name,
            muscleKey: item.muscleKey,
            muscleGroup: MUSCLE_NAMES[item.muscleKey],
            sets: itemSets,
          };
        })
        .filter((ex) => ex.sets.length > 0);

      const actualTotalSets = completedExercisesSummary.reduce(
        (acc, ex) => acc + ex.sets.filter((st) => st.setType !== 'warmup').length,
        0
      );

      const resolvedSplitName = activeRoutine
        ? `${activeRoutine.letter} — ${activeRoutine.name}`
        : split.toUpperCase();

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const startedAtMs = activeRoutineStartedAtRef.current;
      const computedDurationMinutes =
        typeof startedAtMs === 'number' && Number.isFinite(startedAtMs) && startedAtMs > 0 && nowMs >= startedAtMs
          ? Math.max(1, Math.min(1440, Math.round((nowMs - startedAtMs) / 60000)))
          : undefined;
      const resolvedNotes = (workoutNotesRef.current || '').trim();
      const newSession: WorkoutSessionSummary = {
        id: `session_${nowMs}`,
        date: nowIso,
        updatedAt: nowIso,
        splitName: resolvedSplitName,
        routineId: activeRoutine?.id || activeRoutineIdRef.current || undefined,
        durationMinutes: computedDurationMinutes,
        totalSets: actualTotalSets,
        totalVolumeLoadKg: totalVolumeLoad,
        notes: resolvedNotes || undefined,
        completedExercises: completedExercisesSummary,
      };

      const updatedHistory: WorkoutLogs = { ...history };
      completedExerciseIds.forEach((exId) => {
        const prefix = `${exId}_`;
        Object.keys(updatedHistory).forEach((k) => {
          if (k.startsWith(prefix) && /^\d+$/.test(k.slice(prefix.length))) {
            delete updatedHistory[k];
          }
        });
      });
      Object.assign(updatedHistory, historyPatchByExerciseKey);

      const startOfWeekMs = getStartOfCurrentWeekMs();
      const newWeeklyVolume: Record<MuscleGroup, number> = {} as Record<MuscleGroup, number>;
      [newSession, ...sessions].forEach((sess) => {
        const sessTs = new Date(sess.date).getTime();
        if (!Number.isFinite(sessTs) || sessTs < startOfWeekMs) return;
        sess.completedExercises?.forEach((ex) => {
          if (isConditioningExercise(ex)) return;
          const mKey = resolveExerciseMuscleKey(ex);
          if (mKey) {
            const workingSetsCount = (ex.sets || []).filter((st) => st.setType !== 'warmup').length;
            newWeeklyVolume[mKey] = (newWeeklyVolume[mKey] || 0) + workingSetsCount;
          }
        });
      });

      addCompletedSession(newSession, updatedHistory, newWeeklyVolume);

      activeRoutineIdRef.current = null;
      activeRoutineStartedAtRef.current = null;
      workoutItemsRef.current = [];
      logsRef.current = {};
      workoutNotesRef.current = '';
      setActiveRoutineId(null);
      setActiveRoutineStartedAt(null);
      setWorkoutItems([]);
      setLogs({});
      setWorkoutNotes('');
      setTimerResetKey((prev) => prev + 1);
      safeStorage.remove(`alex_u_${uid}_active_routine_id`);
      safeStorage.remove(`alex_u_${uid}_active_routine_started_at`);
      safeStorage.remove(`alex_u_${uid}_workout`);
      safeStorage.remove(`alex_u_${uid}_current_logs`);
      safeStorage.remove(`alex_u_${uid}_workout_notes`);

      soundManager.playCelebration();
      soundManager.vibrate([100, 60, 120, 60, 250]);
      const activeUnit = getWeightUnit();
      const displayVolume = Math.round(kgToDisplay(totalVolumeLoad, activeUnit)).toLocaleString();
      onShowToast(
        trRef.current(
          `🏆 Parabéns! Sessão Concluída — Volume: ${displayVolume} ${activeUnit}.`,
          `🏆 Congrats! Session Complete — Volume: ${displayVolume} ${activeUnit}.`,
          `🏆 ¡Felicidades! Sesión Completada — Volumen: ${displayVolume} ${activeUnit}.`
        )
      );

      onFinishedNav?.();
    },
    [
      uid,
      activeRoutine,
      split,
      history,
      sessions,
      addCompletedSession,
      onShowToast,
      workoutItemsRef,
      logsRef,
      activeRoutineStartedAtRef,
      workoutNotesRef,
      activeRoutineIdRef,
      setActiveRoutineId,
      setActiveRoutineStartedAt,
      setWorkoutItems,
      setLogs,
      setWorkoutNotes,
      setTimerResetKey,
      trRef,
    ]
  );

  return {
    syncActiveRoutineItems,
    handleStartWorkout,
    handleDiscardActiveWorkout,
    finishAndSaveSession,
  };
}
