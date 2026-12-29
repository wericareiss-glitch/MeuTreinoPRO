/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef } from 'react';
import {
  SplitOption,
  StrategyOption,
  PeriodizationStrategy,
  LevelOption,
  EquipmentRequirement,
  WorkoutItem,
  WorkoutLogs,
  GeneratedWorkoutRoutine,
  UserProfile,
} from '../../types/workout';
import { safeStorage } from '../../utils/storage';
import { soundManager } from '../../utils/audio';
import { duplicateWorkoutRoutine, insertDuplicatedRoutine } from '../../utils/routineDuplication';
import {
  recordDeletedTombstone,
  clearDeletedTombstone,
  recordDirtySyncItem,
  recordDirtySyncItems,
  clearDirtySyncItem,
  clearDirtySyncItems,
} from '../../utils/syncQueue';
import { getWorkoutSetLogKey, getLegacySetLogKey } from '../../utils/workoutLogKeys';
import { ToastOptions } from '../../types/toast';

interface UseRoutineManagerParams {
  uid: string | undefined;
  currentUserRef: React.MutableRefObject<UserProfile | null>;
  trRef: React.RefObject<(pt: string, en: string, es: string) => string>;
  split: SplitOption;
  strategy: StrategyOption;
  periodizationStrategy: PeriodizationStrategy;
  weeklyBudget: number;
  level: LevelOption;
  equip: EquipmentRequirement;
  restSeconds: number;
  handleStartWorkout: (routine: GeneratedWorkoutRoutine, onStartNav?: () => void) => void;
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
  setEditingRoutine: React.Dispatch<React.SetStateAction<GeneratedWorkoutRoutine | null>>;
  setIsManualWorkoutOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useRoutineManager({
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
}: UseRoutineManagerParams) {
  const handleReorderRoutines = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      const prev = routinesRef.current;
      if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) return;
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      const nowIso = new Date().toISOString();
      const stamped = copy.map((r, idx) => {
        const orderChanged = r.order !== idx;
        return {
          ...r,
          order: idx,
          version: orderChanged ? (r.version || 1) + 1 : r.version || 1,
          updatedAt: orderChanged ? nowIso : r.updatedAt || nowIso,
        };
      });
      routinesRef.current = stamped;
      setRoutines(stamped);
      if (uid) {
        safeStorage.set(`alex_u_${uid}_routines`, stamped);
        const activeUser = currentUserRef.current;
        if (activeUser && !activeUser.isVisitor) {
          const stampedIds = stamped.map((r) => r.id);
          recordDirtySyncItems(uid, 'routines', stampedIds);
          void import('../../services/firebase')
            .then(({ syncRoutinesToCloud }) => syncRoutinesToCloud(uid, stamped))
            .then((synced) => {
              if (synced) clearDirtySyncItems(uid, 'routines', stampedIds);
            })
            .catch(() => {});
        }
      }
      onShowToast(
        trRef.current(
          'Ordem dos treinos atualizada!',
          'Workout order updated!',
          '¡Orden de los entrenamientos actualizado!'
        )
      );
    },
    [uid, onShowToast, routinesRef, setRoutines, currentUserRef, trRef]
  );

  const handleGenerateWeeklyRoutines = useCallback(
    (
      forcedSplit?: SplitOption,
      overrideUser?: UserProfile,
      options?: {
        replaceExisting?: boolean;
        autoStartFirst?: boolean;
        onStartNav?: () => void;
      }
    ) => {
      const targetUser = overrideUser || currentUserRef.current;
      if (!targetUser) return;
      const splitToUse: SplitOption = forcedSplit || split || targetUser.preferredSplit || 'upper_lower';
      const budgetToUse = overrideUser?.weeklyBudget ?? weeklyBudget;
      const levelToUse = overrideUser?.level ?? level;
      const equipToUse = overrideUser?.equip ?? equip;
      const restToUse = overrideUser?.restSeconds ?? restSeconds;
      const periodizationToUse = overrideUser?.periodizationStrategy ?? periodizationStrategy;
      const replaceExisting = Boolean(options?.replaceExisting);

      void import('../../utils/routineGenerator')
        .then(({ generateWeeklyRoutines }) => {
          const latestUser = currentUserRef.current;
          if (latestUser?.id !== targetUser.id) return;
          const newRoutines = generateWeeklyRoutines({
            user: targetUser,
            split: splitToUse,
            strategy,
            manualWeeklySets: budgetToUse,
            level: levelToUse,
            equip: equipToUse,
            restSeconds: restToUse,
            customMuscleBudgets: targetUser.muscleBudgets,
            periodizationStrategy: periodizationToUse,
          });

          const existingRoutines = replaceExisting ? [] : [...routinesRef.current];
          const replacedRoutineIds = replaceExisting ? routinesRef.current.map((r) => r.id) : [];

          const nextVersion = existingRoutines.reduce((maxV, r) => Math.max(maxV, r.version || 1), 0) + 1;
          const nowTs = Date.now();
          const nowIso = new Date(nowTs).toISOString();
          const hasExisting = existingRoutines.length > 0;
          const baseOrder = existingRoutines.length;

          const stampedNewRoutines: GeneratedWorkoutRoutine[] = newRoutines.map((r, idx) => ({
            ...r,
            id: `routine_${r.letter.toLowerCase()}_v${nextVersion}_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            name: hasExisting ? `${r.name} • v${nextVersion}` : r.name,
            order: baseOrder + idx,
            version: nextVersion,
            createdAt: new Date(nowTs + idx).toISOString(),
            updatedAt: nowIso,
          }));

          const updated = [...existingRoutines, ...stampedNewRoutines];
          routinesRef.current = updated;
          setRoutines(updated);
          safeStorage.set(`alex_u_${targetUser.id}_routines`, updated);
          if (!targetUser.isVisitor) {
            for (const oldId of replacedRoutineIds) {
              recordDeletedTombstone(targetUser.id, 'routines', oldId);
            }
            const updatedIds = stampedNewRoutines.map((r) => r.id);
            recordDirtySyncItems(targetUser.id, 'routines', updatedIds);
            void import('../../services/firebase')
              .then(({ syncRoutinesToCloud }) => syncRoutinesToCloud(targetUser.id, updated))
              .then((synced) => {
                if (synced) clearDirtySyncItems(targetUser.id, 'routines', updatedIds);
              })
              .catch(() => {});
          }
          if (options?.autoStartFirst && stampedNewRoutines[0]) {
            handleStartWorkout(stampedNewRoutines[0], options.onStartNav);
          }
          onShowToast(
            replaceExisting
              ? trRef.current(
                  `${newRoutines.length} treinos gerados para o seu perfil (${budgetToUse} séries/sem)!`,
                  `${newRoutines.length} workouts generated for your profile (${budgetToUse} sets/wk)!`,
                  `${newRoutines.length} entrenos generados para tu perfil (${budgetToUse} series/sem)!`
                )
              : trRef.current(
                  `+${newRoutines.length} novos treinos acumulados na sua lista (${budgetToUse} séries/sem)!`,
                  `+${newRoutines.length} new workouts added to your list (${budgetToUse} sets/wk)!`,
                  `+${newRoutines.length} nuevos entrenos añadidos a tu lista (${budgetToUse} series/sem)!`
                )
          );
        })
        .catch(() => {
          onShowToast(
            trRef.current(
              'Não foi possível gerar os treinos agora. Tente novamente.',
              'Could not generate workouts right now. Please try again.',
              'No se pudieron generar los entrenos ahora. Inténtalo de nuevo.'
            )
          );
        });
    },
    [
      split,
      strategy,
      weeklyBudget,
      level,
      equip,
      restSeconds,
      periodizationStrategy,
      handleStartWorkout,
      onShowToast,
      currentUserRef,
      routinesRef,
      setRoutines,
      trRef,
    ]
  );

  const handleGenerateQuickWorkout = useCallback(() => {
    const targetUser = currentUserRef.current;
    if (!targetUser) return;

    void import('../../utils/routineGenerator')
      .then(({ generateQuickWorkoutRoutine }) => {
        const latestUser = currentUserRef.current;
        if (latestUser?.id !== targetUser.id) return;
        const quickRoutine = generateQuickWorkoutRoutine({
          user: targetUser,
          equip,
          restSeconds,
          periodizationStrategy,
        });

        const existingRoutines = [...routinesRef.current];

        const nextVersion = existingRoutines.reduce((maxV, r) => Math.max(maxV, r.version || 1), 0) + 1;
        const nowTs = Date.now();
        const nowIso = new Date(nowTs).toISOString();
        const stampedQuick: GeneratedWorkoutRoutine = {
          ...quickRoutine,
          id: `quick_routine_v${nextVersion}_${nowTs}_${Math.random().toString(36).slice(2, 6)}`,
          name: `${quickRoutine.name} #${nextVersion}`,
          order: existingRoutines.length,
          version: nextVersion,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        const updated = [...existingRoutines, stampedQuick];
        routinesRef.current = updated;
        setRoutines(updated);
        safeStorage.set(`alex_u_${targetUser.id}_routines`, updated);
        if (!targetUser.isVisitor) {
          recordDirtySyncItem(targetUser.id, 'routines', stampedQuick.id);
          void import('../../services/firebase')
            .then(({ syncRoutinesToCloud }) => syncRoutinesToCloud(targetUser.id, updated))
            .then((synced) => {
              if (synced) clearDirtySyncItem(targetUser.id, 'routines', stampedQuick.id);
            })
            .catch(() => {});
        }
        onShowToast(
          trRef.current(
            '⚡ Treino Rápido acumulado na sua lista de treinos!',
            '⚡ Quick Workout added to your workout list!',
            '⚡ ¡Entreno Rápido añadido a tu lista de entrenamientos!'
          )
        );
      })
      .catch(() => {
        onShowToast(
          trRef.current(
            'Não foi possível gerar o treino rápido agora. Tente novamente.',
            'Could not generate quick workout right now. Please try again.',
            'No se pudo generar el entreno rápido ahora. Inténtalo de nuevo.'
          )
        );
      });
  }, [equip, restSeconds, periodizationStrategy, onShowToast, currentUserRef, routinesRef, setRoutines, trRef]);

  const handleSaveManualRoutine = useCallback(
    (routine: GeneratedWorkoutRoutine) => {
      const nowIso = new Date().toISOString();
      const baseList = [...routinesRef.current];
      const existingIdx = baseList.findIndex((r) => r.id === routine.id);
      let updated: GeneratedWorkoutRoutine[];
      let savedRoutine: GeneratedWorkoutRoutine;

      if (existingIdx >= 0) {
        updated = [...baseList];
        const nextVersion = Math.max((baseList[existingIdx].version || 1) + 1, routine.version || 1);
        savedRoutine = {
          ...routine,
          order: routine.order ?? baseList[existingIdx].order ?? existingIdx,
          version: nextVersion,
          createdAt: routine.createdAt || baseList[existingIdx].createdAt || nowIso,
          updatedAt: nowIso,
        };
        updated[existingIdx] = savedRoutine;
      } else {
        const nextVersion = baseList.reduce((maxV, r) => Math.max(maxV, r.version || 1), 0) + 1;
        const nowTs = Date.now();
        savedRoutine = {
          ...routine,
          id: routine.id ? `${routine.id}_v${nextVersion}` : `custom_routine_${nowTs}_v${nextVersion}`,
          order: baseList.length,
          version: nextVersion,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        updated = [...baseList, savedRoutine];
      }

      routinesRef.current = updated;
      setRoutines(updated);
      if (uid) {
        safeStorage.set(`alex_u_${uid}_routines`, updated);
        const activeUser = currentUserRef.current;
        if (activeUser && !activeUser.isVisitor) {
          recordDirtySyncItem(uid, 'routines', savedRoutine.id);
          void import('../../services/firebase')
            .then(({ syncRoutineToCloud }) => syncRoutineToCloud(uid, savedRoutine))
            .then((synced) => {
              if (synced) clearDirtySyncItem(uid, 'routines', savedRoutine.id);
            })
            .catch(() => {});
        }
      }

      if (activeRoutineIdRef.current && routine.id === activeRoutineIdRef.current) {
        const validKeys = new Set<string>();
        const exerciseCounts = new Map<string, number>();
        routine.items.forEach((it) => {
          exerciseCounts.set(it.exercise.id, (exerciseCounts.get(it.exercise.id) || 0) + 1);
        });
        routine.items.forEach((it) => {
          const hasDup = (exerciseCounts.get(it.exercise.id) || 0) > 1;
          for (let s = 1; s <= it.sets; s++) {
            validKeys.add(getWorkoutSetLogKey(it, s));
            if (!hasDup) {
              validKeys.add(getLegacySetLogKey(it.exercise.id, s));
            }
          }
        });

        const currentLogs = logsRef.current;
        const prunedLogs: WorkoutLogs = {};
        let logsChanged = false;
        Object.entries(currentLogs).forEach(([k, v]) => {
          if (validKeys.has(k)) {
            prunedLogs[k] = v;
          } else {
            logsChanged = true;
          }
        });

        workoutItemsRef.current = routine.items;
        setWorkoutItems(routine.items);
        if (logsChanged) {
          logsRef.current = prunedLogs;
          setLogs(prunedLogs);
        }
        if (uid) {
          safeStorage.set(`alex_u_${uid}_workout`, routine.items);
          if (logsChanged) {
            safeStorage.set(`alex_u_${uid}_current_logs`, prunedLogs);
          }
        }
      }

      onShowToast(
        trRef.current(
          `Treino "${routine.name}" salvo e acumulado na sua lista!`,
          `Workout "${routine.name}" saved to your list!`,
          `¡Entreno "${routine.name}" guardado en tu lista!`
        )
      );
    },
    [
      uid,
      onShowToast,
      routinesRef,
      setRoutines,
      currentUserRef,
      activeRoutineIdRef,
      logsRef,
      setLogs,
      workoutItemsRef,
      setWorkoutItems,
      trRef,
    ]
  );

  const pendingRoutineDeletesRef = useRef<
    Map<string, { timer: ReturnType<typeof setTimeout>; flush: () => void }>
  >(new Map());

  useEffect(() => {
    const flushPendingDeletes = () => {
      pendingRoutineDeletesRef.current.forEach((entry) => {
        clearTimeout(entry.timer);
        entry.flush();
      });
      pendingRoutineDeletesRef.current.clear();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', flushPendingDeletes);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', flushPendingDeletes);
      }
      flushPendingDeletes();
    };
  }, [uid]);

  const handleDeleteRoutine = useCallback(
    (routineId: string) => {
      const currentList = routinesRef.current;
      const deletedIndex = currentList.findIndex((r) => r.id === routineId);
      if (deletedIndex === -1) return;
      const deletedRoutine = currentList[deletedIndex];
      const deleteUid = uid;
      const activeUser = currentUserRef.current;
      const isCloudEligible = Boolean(deleteUid && activeUser && !activeUser.isVisitor);

      const wasActive = activeRoutineIdRef.current === routineId;
      const prevStartedAt = activeRoutineStartedAtRef.current;
      const prevWorkoutItems = wasActive ? [...workoutItemsRef.current] : [];
      const prevLogs = wasActive ? { ...logsRef.current } : {};
      const prevNotes = wasActive ? workoutNotesRef.current : '';

      const updated = currentList.filter((r) => r.id !== routineId);
      routinesRef.current = updated;
      setRoutines(updated);
      if (deleteUid) {
        safeStorage.set(`alex_u_${deleteUid}_routines`, updated);
        recordDeletedTombstone(deleteUid, 'routines', routineId);
      }

      const existingPending = pendingRoutineDeletesRef.current.get(routineId);
      if (existingPending) {
        clearTimeout(existingPending.timer);
        pendingRoutineDeletesRef.current.delete(routineId);
      }

      if (isCloudEligible && deleteUid) {
        const flushCloudDelete = () => {
          pendingRoutineDeletesRef.current.delete(routineId);
          void import('../../services/firebase')
            .then(({ deleteRoutineFromCloud }) => deleteRoutineFromCloud(deleteUid, routineId))
            .catch(() => {});
        };
        const timer = setTimeout(flushCloudDelete, 5500);
        pendingRoutineDeletesRef.current.set(routineId, { timer, flush: flushCloudDelete });
      }

      if (wasActive) {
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
        if (deleteUid) {
          safeStorage.remove(`alex_u_${deleteUid}_active_routine_id`);
          safeStorage.remove(`alex_u_${deleteUid}_active_routine_started_at`);
          safeStorage.remove(`alex_u_${deleteUid}_workout`);
          safeStorage.remove(`alex_u_${deleteUid}_current_logs`);
          safeStorage.remove(`alex_u_${deleteUid}_workout_notes`);
        }
      }

      let undoApplied = false;
      onShowToast(
        trRef.current(
          `Treino "${deletedRoutine.name}" removido.`,
          `Workout "${deletedRoutine.name}" removed.`,
          `Entreno "${deletedRoutine.name}" eliminado.`
        ),
        {
          actionLabel: trRef.current('Desfazer', 'Undo', 'Deshacer'),
          durationMs: 5000,
          onAction: () => {
            const latestUser = currentUserRef.current;
            if (undoApplied || latestUser?.id !== deleteUid) return;
            undoApplied = true;

            const pending = pendingRoutineDeletesRef.current.get(routineId);
            if (pending) {
              clearTimeout(pending.timer);
              pendingRoutineDeletesRef.current.delete(routineId);
            }

            if (deleteUid) {
              clearDeletedTombstone(deleteUid, 'routines', routineId);
            }

            const latestList = routinesRef.current;
            if (!latestList.some((r) => r.id === routineId)) {
              const restoredList = [...latestList];
              const insertAt = Math.min(deletedIndex, restoredList.length);
              const restoredRoutine: GeneratedWorkoutRoutine = {
                ...deletedRoutine,
                updatedAt: new Date().toISOString(),
              };
              restoredList.splice(insertAt, 0, restoredRoutine);
              routinesRef.current = restoredList;
              setRoutines(restoredList);
              if (deleteUid) {
                safeStorage.set(`alex_u_${deleteUid}_routines`, restoredList);
                if (isCloudEligible) {
                  recordDirtySyncItem(deleteUid, 'routines', restoredRoutine.id);
                  void import('../../services/firebase')
                    .then(({ syncRoutineToCloud }) => syncRoutineToCloud(deleteUid, restoredRoutine))
                    .then((synced) => {
                      if (synced) clearDirtySyncItem(deleteUid, 'routines', restoredRoutine.id);
                    })
                    .catch(() => {});
                }
              }
            }

            if (wasActive && !activeRoutineIdRef.current) {
              activeRoutineIdRef.current = routineId;
              activeRoutineStartedAtRef.current = prevStartedAt;
              workoutItemsRef.current = prevWorkoutItems;
              logsRef.current = prevLogs;
              workoutNotesRef.current = prevNotes;
              setActiveRoutineId(routineId);
              setActiveRoutineStartedAt(prevStartedAt);
              setWorkoutItems(prevWorkoutItems);
              setLogs(prevLogs);
              setWorkoutNotes(prevNotes);
              if (deleteUid) {
                safeStorage.set(`alex_u_${deleteUid}_active_routine_id`, routineId);
                if (prevStartedAt !== null) {
                  safeStorage.set(`alex_u_${deleteUid}_active_routine_started_at`, prevStartedAt);
                }
                safeStorage.set(`alex_u_${deleteUid}_workout`, prevWorkoutItems);
                safeStorage.set(`alex_u_${deleteUid}_current_logs`, prevLogs);
                if (prevNotes) {
                  safeStorage.set(`alex_u_${deleteUid}_workout_notes`, prevNotes);
                }
              }
            }

            onShowToast(
              trRef.current(
                `Treino "${deletedRoutine.name}" restaurado!`,
                `Workout "${deletedRoutine.name}" restored!`,
                `¡Entreno "${deletedRoutine.name}" restaurado!`
              )
            );
          },
        }
      );
    },
    [
      uid,
      onShowToast,
      routinesRef,
      setRoutines,
      currentUserRef,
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
      trRef,
    ]
  );

  const handleOpenCreateManualRoutine = useCallback(() => {
    setEditingRoutine(null);
    setIsManualWorkoutOpen(true);
  }, [setEditingRoutine, setIsManualWorkoutOpen]);

  const handleEditRoutine = useCallback(
    (routine: GeneratedWorkoutRoutine) => {
      setEditingRoutine(routine);
      setIsManualWorkoutOpen(true);
    },
    [setEditingRoutine, setIsManualWorkoutOpen]
  );

  const handleDuplicateRoutine = useCallback(
    (routine: GeneratedWorkoutRoutine): GeneratedWorkoutRoutine => {
      const prev = routinesRef.current;
      const nowIso = new Date().toISOString();
      const duplicated = duplicateWorkoutRoutine(routine, prev);
      const updated = insertDuplicatedRoutine(prev, routine.id, duplicated).map((r, idx) => ({
        ...r,
        order: idx,
        updatedAt: r.id === duplicated.id || r.order !== idx ? nowIso : r.updatedAt,
      }));
      routinesRef.current = updated;
      setRoutines(updated);
      if (uid) {
        safeStorage.set(`alex_u_${uid}_routines`, updated);
        const activeUser = currentUserRef.current;
        if (activeUser && !activeUser.isVisitor) {
          const updatedIds = updated.map((r) => r.id);
          recordDirtySyncItems(uid, 'routines', updatedIds);
          void import('../../services/firebase')
            .then(({ syncRoutinesToCloud }) => syncRoutinesToCloud(uid, updated))
            .then((synced) => {
              if (synced) clearDirtySyncItems(uid, 'routines', updatedIds);
            })
            .catch(() => {});
        }
      }
      soundManager.vibrate(15);
      onShowToast(
        trRef.current(
          `Treino "${duplicated.name}" duplicado com sucesso!`,
          `Workout "${duplicated.name}" duplicated successfully!`,
          `¡Entreno "${duplicated.name}" duplicado con éxito!`
        )
      );
      return duplicated;
    },
    [uid, onShowToast, routinesRef, setRoutines, currentUserRef, trRef]
  );

  return {
    handleReorderRoutines,
    handleGenerateWeeklyRoutines,
    handleGenerateQuickWorkout,
    handleSaveManualRoutine,
    handleDeleteRoutine,
    handleOpenCreateManualRoutine,
    handleEditRoutine,
    handleDuplicateRoutine,
  };
}
