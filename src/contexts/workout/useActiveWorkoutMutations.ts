/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useRef } from 'react';
import {
  PeriodizationStrategy,
  PERIODIZATION_PHASES,
  WorkoutItem,
  WorkoutLogs,
  Exercise,
  UserProfile,
  SetType,
} from '../../types/workout';
import { safeStorage } from '../../utils/storage';
import { soundManager } from '../../utils/audio';
import {
  getWorkoutSetLogKey,
  getLegacySetLogKey,
  findWorkoutItemIndexByLogKey,
} from '../../utils/workoutLogKeys';
import { ToastOptions } from '../../types/toast';

interface UseActiveWorkoutMutationsParams {
  uid: string | undefined;
  currentUserRef: React.MutableRefObject<UserProfile | null>;
  updateUser: (user: UserProfile) => void;
  trRef: React.RefObject<(pt: string, en: string, es: string) => string>;
  restSeconds: number;
  onShowToast: (msg: string, options?: ToastOptions) => void;
  syncActiveRoutineItems: (updatedItems: WorkoutItem[], nextPhase?: PeriodizationStrategy) => void;

  activeRoutineIdRef: React.MutableRefObject<string | null>;
  workoutItemsRef: React.MutableRefObject<WorkoutItem[]>;
  setWorkoutItems: React.Dispatch<React.SetStateAction<WorkoutItem[]>>;
  logsRef: React.MutableRefObject<WorkoutLogs>;
  setLogs: React.Dispatch<React.SetStateAction<WorkoutLogs>>;
  setPeriodizationStrategy: React.Dispatch<React.SetStateAction<PeriodizationStrategy>>;
  setTimerRestSeconds: React.Dispatch<React.SetStateAction<number>>;
  setTimerTriggerKey: React.Dispatch<React.SetStateAction<number>>;
}

export function useActiveWorkoutMutations({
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
}: UseActiveWorkoutMutationsParams) {
  const handleUpdateLog = useCallback((key: string, field: 'weight' | 'reps', val: string) => {
    const prev = logsRef.current;
    const matchIdx = findWorkoutItemIndexByLogKey(workoutItemsRef.current, key);
    const matchItem = matchIdx >= 0 ? workoutItemsRef.current[matchIdx] : undefined;
    const lastUnderscore = key.lastIndexOf('_');
    const setNum = lastUnderscore > 0 ? parseInt(key.slice(lastUnderscore + 1), 10) : NaN;
    const legacyKey =
      matchItem && Number.isFinite(setNum) ? getLegacySetLogKey(matchItem.exercise.id, setNum) : null;
    const hasDuplicateExercise = Boolean(
      matchItem &&
        workoutItemsRef.current.some((it, i) => i !== matchIdx && it.exercise.id === matchItem.exercise.id)
    );

    const current =
      prev[key] ??
      (legacyKey && !hasDuplicateExercise ? prev[legacyKey] : undefined) ??
      { weight: '', reps: '', done: false };
    const updated = { ...current, [field]: val };
    const next: WorkoutLogs = {
      ...prev,
      [key]: updated,
    };
    if (legacyKey && legacyKey !== key && !hasDuplicateExercise && legacyKey in next) {
      delete next[legacyKey];
    }
    logsRef.current = next;
    setLogs(next);
  }, [logsRef, workoutItemsRef, setLogs]);

  const handleUpdateSetType = useCallback((key: string, setType: SetType) => {
    const prev = logsRef.current;
    const matchIdx = findWorkoutItemIndexByLogKey(workoutItemsRef.current, key);
    const matchItem = matchIdx >= 0 ? workoutItemsRef.current[matchIdx] : undefined;
    const lastUnderscore = key.lastIndexOf('_');
    const setNum = lastUnderscore > 0 ? parseInt(key.slice(lastUnderscore + 1), 10) : NaN;
    const legacyKey =
      matchItem && Number.isFinite(setNum) ? getLegacySetLogKey(matchItem.exercise.id, setNum) : null;
    const hasDuplicateExercise = Boolean(
      matchItem &&
        workoutItemsRef.current.some((it, i) => i !== matchIdx && it.exercise.id === matchItem.exercise.id)
    );

    const current =
      prev[key] ??
      (legacyKey && !hasDuplicateExercise ? prev[legacyKey] : undefined) ??
      { weight: '', reps: '', done: false };

    const updated = { ...current, setType };
    const next: WorkoutLogs = {
      ...prev,
      [key]: updated,
    };
    if (legacyKey && legacyKey !== key && !hasDuplicateExercise && legacyKey in next) {
      delete next[legacyKey];
    }
    logsRef.current = next;
    setLogs(next);
  }, [logsRef, workoutItemsRef, setLogs]);

  const handleToggleSuperset = useCallback(
    (itemIndex: number) => {
      const prev = workoutItemsRef.current;
      const target = prev[itemIndex];
      if (!target || prev.length < 2) return;

      const copy = prev.map((it) => ({ ...it }));
      if (target.supersetGroup) {
        const groupId = target.supersetGroup;
        delete copy[itemIndex].supersetGroup;
        const remainingInGroup = copy.filter((it) => it.supersetGroup === groupId);
        if (remainingInGroup.length === 1) {
          const orphanIdx = copy.findIndex((it) => it.supersetGroup === groupId);
          if (orphanIdx >= 0) {
            delete copy[orphanIdx].supersetGroup;
          }
        }
        workoutItemsRef.current = copy;
        setWorkoutItems(copy);
        syncActiveRoutineItems(copy);
        onShowToast(
          trRef.current(
            `Exercício desvinculado da Supersérie ${groupId}.`,
            `Exercise unlinked from Superset ${groupId}.`,
            `Ejercicio desvinculado de la Superserie ${groupId}.`
          )
        );
        return;
      }

      const neighborIdx = itemIndex + 1 < copy.length ? itemIndex + 1 : itemIndex - 1;
      if (neighborIdx < 0) return;

      const usedGroups = new Set(copy.map((it) => it.supersetGroup).filter(Boolean));
      const existingNeighborGroup = copy[neighborIdx].supersetGroup;
      const groupLetter =
        existingNeighborGroup ||
        ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].find((l) => !usedGroups.has(l)) ||
        'S';

      copy[itemIndex].supersetGroup = groupLetter;
      copy[neighborIdx].supersetGroup = groupLetter;

      workoutItemsRef.current = copy;
      setWorkoutItems(copy);
      syncActiveRoutineItems(copy);
      onShowToast(
        trRef.current(
          `Supersérie ${groupLetter} vinculada com ${copy[neighborIdx].exercise.name}.`,
          `Superset ${groupLetter} linked with ${copy[neighborIdx].exercise.name}.`,
          `Superserie ${groupLetter} vinculada con ${copy[neighborIdx].exercise.name}.`
        )
      );
    },
    [syncActiveRoutineItems, onShowToast, workoutItemsRef, setWorkoutItems, trRef]
  );

  const handleToggleSet = useCallback(
    (key: string, restSec?: number) => {
      const prevLogs = logsRef.current;
      const matchIdx = findWorkoutItemIndexByLogKey(workoutItemsRef.current, key);
      const matchItem = matchIdx >= 0 ? workoutItemsRef.current[matchIdx] : undefined;
      const lastUnderscore = key.lastIndexOf('_');
      const setNum = lastUnderscore > 0 ? parseInt(key.slice(lastUnderscore + 1), 10) : NaN;
      const legacyKey =
        matchItem && Number.isFinite(setNum) ? getLegacySetLogKey(matchItem.exercise.id, setNum) : null;
      const hasDuplicateExercise = Boolean(
        matchItem &&
          workoutItemsRef.current.some((it, i) => i !== matchIdx && it.exercise.id === matchItem.exercise.id)
      );

      const resolvedCurrent =
        prevLogs[key] ??
        (legacyKey && !hasDuplicateExercise ? prevLogs[legacyKey] : undefined) ??
        { weight: '', reps: '', done: false };
      const nextDone = !resolvedCurrent.done;

      const nextEntry = {
        ...resolvedCurrent,
        done: nextDone,
        timestamp: Date.now(),
      };
      const nextLogs: WorkoutLogs = {
        ...prevLogs,
        [key]: nextEntry,
      };
      if (legacyKey && legacyKey !== key && !hasDuplicateExercise && legacyKey in nextLogs) {
        delete nextLogs[legacyKey];
      }
      logsRef.current = nextLogs;
      setLogs(nextLogs);

      if (nextDone) {
        const restDuration = restSec && restSec > 0 ? restSec : matchItem?.rest || restSeconds || 60;
        setTimerRestSeconds(restDuration);
        setTimerTriggerKey((prevKey) => prevKey + 1);
      }
    },
    [restSeconds, logsRef, workoutItemsRef, setLogs, setTimerRestSeconds, setTimerTriggerKey]
  );

  const lastAddSetAtRef = useRef<number>(0);

  const handleAddSet = useCallback(
    (itemIndex: number) => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - lastAddSetAtRef.current < 350) return;
      lastAddSetAtRef.current = now;

      const prev = workoutItemsRef.current;
      if (!prev[itemIndex] || prev[itemIndex].sets >= 20) return;
      const copy = [...prev];
      copy[itemIndex] = { ...copy[itemIndex], sets: copy[itemIndex].sets + 1 };
      workoutItemsRef.current = copy;
      setWorkoutItems(copy);
      syncActiveRoutineItems(copy);
      onShowToast(trRef.current('Série adicional adicionada.', 'Extra set added.', 'Serie adicional agregada.'));
    },
    [syncActiveRoutineItems, onShowToast, workoutItemsRef, setWorkoutItems, trRef]
  );

  const handleInjectWarmupSets = useCallback(
    (itemIndex: number, warmupSets: Array<{ weightKg: number; reps: number }>) => {
      const prev = workoutItemsRef.current;
      const target = prev[itemIndex];
      if (!target || warmupSets.length === 0) return;

      const maxAllowedToAdd = Math.max(0, 15 - target.sets);
      const setsToInsert = warmupSets.slice(0, maxAllowedToAdd);
      if (setsToInsert.length === 0) return;

      const insertCount = setsToInsert.length;
      const originalTotalSets = target.sets;
      const routineSnapshotId = activeRoutineIdRef.current;
      const targetItemId = target.id;
      const hasDuplicateExercise = prev.some(
        (it, i) => i !== itemIndex && it.exercise.id === target.exercise.id
      );

      const prevLogsSnapshot: WorkoutLogs = { ...logsRef.current };
      const nextLogs: WorkoutLogs = { ...prevLogsSnapshot };

      // Desloca séries existentes para baixo (de trás para frente para não sobrescrever)
      for (let s = originalTotalSets; s >= 1; s--) {
        const fromItemKey = getWorkoutSetLogKey(target, s);
        const legacyKey = getLegacySetLogKey(target.exercise.id, s);
        const existing =
          prevLogsSnapshot[fromItemKey] ?? (!hasDuplicateExercise ? prevLogsSnapshot[legacyKey] : undefined);
        const destKey = getWorkoutSetLogKey(target, s + insertCount);
        if (existing) {
          nextLogs[destKey] = { ...existing };
        } else {
          delete nextLogs[destKey];
        }
        if (!hasDuplicateExercise && legacyKey in nextLogs) {
          delete nextLogs[legacyKey];
        }
      }

      // Insere séries de aquecimento [W] no topo (1..insertCount)
      setsToInsert.forEach((ws, idx) => {
        const setNum = idx + 1;
        const key = getWorkoutSetLogKey(target, setNum);
        const safeKg = Number.isFinite(ws.weightKg) ? Math.max(0, ws.weightKg) : 0;
        const safeReps = Number.isFinite(ws.reps) ? Math.max(1, Math.round(ws.reps)) : 5;
        const roundedKg = Math.round(safeKg * 100) / 100;
        nextLogs[key] = {
          weight: roundedKg > 0 ? String(roundedKg) : '',
          reps: String(safeReps),
          done: false,
          setType: 'warmup',
        };
      });

      logsRef.current = nextLogs;
      setLogs(nextLogs);

      const copy = [...prev];
      copy[itemIndex] = { ...target, sets: originalTotalSets + insertCount };
      workoutItemsRef.current = copy;
      setWorkoutItems(copy);
      syncActiveRoutineItems(copy);
      soundManager.vibrate(20);

      let undoApplied = false;
      onShowToast(
        trRef.current(
          `${insertCount} ${insertCount === 1 ? 'série' : 'séries'} de aquecimento [W] adicionadas.`,
          `${insertCount} warm-up [W] ${insertCount === 1 ? 'set' : 'sets'} added.`,
          `${insertCount} ${insertCount === 1 ? 'serie' : 'series'} de calentamiento [W] añadidas.`
        ),
        {
          actionLabel: trRef.current('Desfazer', 'Undo', 'Deshacer'),
          durationMs: 5000,
          onAction: () => {
            if (undoApplied || activeRoutineIdRef.current !== routineSnapshotId) return;
            const currentItems = workoutItemsRef.current;
            const currentIdx = currentItems.findIndex((it) => it.id === targetItemId);
            if (currentIdx === -1) return;
            undoApplied = true;

            const currentTarget = currentItems[currentIdx];
            const restoredCount = Math.max(1, currentTarget.sets - insertCount);
            const revertedLogs: WorkoutLogs = { ...logsRef.current };

            for (let s = 1; s <= restoredCount; s++) {
              const fromKey = getWorkoutSetLogKey(currentTarget, s + insertCount);
              const toKey = getWorkoutSetLogKey(currentTarget, s);
              if (revertedLogs[fromKey]) {
                revertedLogs[toKey] = { ...revertedLogs[fromKey] };
              } else {
                delete revertedLogs[toKey];
              }
            }
            for (let s = restoredCount + 1; s <= currentTarget.sets; s++) {
              delete revertedLogs[getWorkoutSetLogKey(currentTarget, s)];
            }

            logsRef.current = revertedLogs;
            setLogs(revertedLogs);

            const restoredItems = [...currentItems];
            restoredItems[currentIdx] = { ...currentTarget, sets: restoredCount };
            workoutItemsRef.current = restoredItems;
            setWorkoutItems(restoredItems);
            syncActiveRoutineItems(restoredItems);
          },
        }
      );
    },
    [activeRoutineIdRef, syncActiveRoutineItems, onShowToast, workoutItemsRef, setWorkoutItems, logsRef, setLogs, trRef]
  );

  const handleRemoveSet = useCallback(
    (itemIndex: number) => {
      const prev = workoutItemsRef.current;
      const target = prev[itemIndex];
      if (!target || target.sets <= 1) return;

      const removedItemKey = getWorkoutSetLogKey(target, target.sets);
      const removedLegacyKey = getLegacySetLogKey(target.exercise.id, target.sets);
      const hasDuplicateExercise = prev.some((it, i) => i !== itemIndex && it.exercise.id === target.exercise.id);
      if (removedItemKey in logsRef.current || (!hasDuplicateExercise && removedLegacyKey in logsRef.current)) {
        const nextLogs = { ...logsRef.current };
        delete nextLogs[removedItemKey];
        if (!hasDuplicateExercise) {
          delete nextLogs[removedLegacyKey];
        }
        logsRef.current = nextLogs;
        setLogs(nextLogs);
      }

      const copy = [...prev];
      copy[itemIndex] = { ...target, sets: target.sets - 1 };
      workoutItemsRef.current = copy;
      setWorkoutItems(copy);
      syncActiveRoutineItems(copy);
    },
    [syncActiveRoutineItems, workoutItemsRef, setWorkoutItems, logsRef, setLogs]
  );

  const handleDeleteSet = useCallback(
    (itemIndex: number, targetSetNum: number) => {
      const prev = workoutItemsRef.current;
      const target = prev[itemIndex];
      if (!target || target.sets <= 1 || targetSetNum < 1 || targetSetNum > target.sets) return;
      const totalSets = target.sets;
      const hasDuplicateExercise = prev.some((it, i) => i !== itemIndex && it.exercise.id === target.exercise.id);
      const routineSnapshotId = activeRoutineIdRef.current;
      const targetItemId = target.id;

      const prevLogs = { ...logsRef.current };
      const deletedPrimaryKey = getWorkoutSetLogKey(target, targetSetNum);
      const deletedSetLog =
        prevLogs[deletedPrimaryKey] ??
        (!hasDuplicateExercise ? prevLogs[getLegacySetLogKey(target.exercise.id, targetSetNum)] : undefined);
      const deletedSetLogCopy = deletedSetLog ? { ...deletedSetLog } : undefined;

      const nextLogs: WorkoutLogs = { ...prevLogs };
      for (let s = targetSetNum; s < totalSets; s++) {
        const fromItemKey = getWorkoutSetLogKey(target, s + 1);
        const toItemKey = getWorkoutSetLogKey(target, s);
        const resolvedNext =
          prevLogs[fromItemKey] ??
          (!hasDuplicateExercise ? prevLogs[getLegacySetLogKey(target.exercise.id, s + 1)] : undefined);
        if (resolvedNext) {
          nextLogs[toItemKey] = { ...resolvedNext };
        } else {
          delete nextLogs[toItemKey];
        }
        if (!hasDuplicateExercise) {
          delete nextLogs[getLegacySetLogKey(target.exercise.id, s)];
        }
      }
      delete nextLogs[getWorkoutSetLogKey(target, totalSets)];
      if (!hasDuplicateExercise) {
        delete nextLogs[getLegacySetLogKey(target.exercise.id, totalSets)];
      }
      logsRef.current = nextLogs;
      setLogs(nextLogs);

      const copy = [...prev];
      copy[itemIndex] = { ...target, sets: totalSets - 1 };
      workoutItemsRef.current = copy;
      setWorkoutItems(copy);
      syncActiveRoutineItems(copy);
      soundManager.vibrate(25);
      let undoApplied = false;
      onShowToast(trRef.current('Série removida.', 'Set removed.', 'Serie eliminada.'), {
        actionLabel: trRef.current('Desfazer', 'Undo', 'Deshacer'),
        durationMs: 5000,
        onAction: () => {
          if (undoApplied || activeRoutineIdRef.current !== routineSnapshotId) return;
          const currentItems = workoutItemsRef.current;
          const currentIdx = currentItems.findIndex((it) => it.id === targetItemId);
          if (currentIdx === -1) return;
          undoApplied = true;

          const currentTarget = currentItems[currentIdx];
          const currentTotalSets = currentTarget.sets;
          const restorePos = Math.min(Math.max(1, targetSetNum), currentTotalSets + 1);

          const mergedLogs: WorkoutLogs = { ...logsRef.current };
          for (let s = currentTotalSets; s >= restorePos; s--) {
            const fromKey = getWorkoutSetLogKey(currentTarget, s);
            const toKey = getWorkoutSetLogKey(currentTarget, s + 1);
            if (mergedLogs[fromKey]) {
              mergedLogs[toKey] = { ...mergedLogs[fromKey] };
            } else {
              delete mergedLogs[toKey];
            }
          }
          const restoreKey = getWorkoutSetLogKey(currentTarget, restorePos);
          if (deletedSetLogCopy) {
            mergedLogs[restoreKey] = { ...deletedSetLogCopy };
          } else {
            delete mergedLogs[restoreKey];
          }

          const restoredItems = [...currentItems];
          restoredItems[currentIdx] = { ...currentTarget, sets: currentTotalSets + 1 };

          workoutItemsRef.current = restoredItems;
          setWorkoutItems(restoredItems);
          logsRef.current = mergedLogs;
          setLogs(mergedLogs);
          syncActiveRoutineItems(restoredItems);
          soundManager.vibrate(15);
        },
      });
    },
    [syncActiveRoutineItems, onShowToast, workoutItemsRef, setWorkoutItems, logsRef, setLogs, activeRoutineIdRef, trRef]
  );

  const handleMoveUp = useCallback(
    (index: number) => {
      const prev = workoutItemsRef.current;
      if (index <= 0 || index >= prev.length) return;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[index - 1];
      copy[index - 1] = temp;
      workoutItemsRef.current = copy;
      setWorkoutItems(copy);
      syncActiveRoutineItems(copy);
    },
    [syncActiveRoutineItems, workoutItemsRef, setWorkoutItems]
  );

  const handleMoveDown = useCallback(
    (index: number) => {
      const prev = workoutItemsRef.current;
      if (index < 0 || index >= prev.length - 1) return;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[index + 1];
      copy[index + 1] = temp;
      workoutItemsRef.current = copy;
      setWorkoutItems(copy);
      syncActiveRoutineItems(copy);
    },
    [syncActiveRoutineItems, workoutItemsRef, setWorkoutItems]
  );

  const handleReorderExercises = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      const prev = workoutItemsRef.current;
      if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) return;
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      workoutItemsRef.current = copy;
      setWorkoutItems(copy);
      syncActiveRoutineItems(copy);
      onShowToast(
        trRef.current(
          'Ordem dos exercícios atualizada!',
          'Exercise order updated!',
          '¡Orden de los ejercicios actualizado!'
        )
      );
    },
    [syncActiveRoutineItems, onShowToast, workoutItemsRef, setWorkoutItems, trRef]
  );

  const handleDeleteExercise = useCallback(
    (index: number) => {
      const prev = workoutItemsRef.current;
      if (index < 0 || index >= prev.length) return;
      const removed = prev[index];
      const routineSnapshotId = activeRoutineIdRef.current;
      const hasDuplicateExercise = prev.some((it, i) => i !== index && it.exercise.id === removed.exercise.id);
      const nextLogs = { ...logsRef.current };
      const removedLogs: WorkoutLogs = {};
      let logsChanged = false;
      for (let s = 1; s <= removed.sets; s++) {
        const k = getWorkoutSetLogKey(removed, s);
        if (k in nextLogs) {
          removedLogs[k] = { ...nextLogs[k] };
          delete nextLogs[k];
          logsChanged = true;
        }
        if (!hasDuplicateExercise) {
          const legacyKey = getLegacySetLogKey(removed.exercise.id, s);
          if (legacyKey in nextLogs) {
            removedLogs[legacyKey] = { ...nextLogs[legacyKey] };
            delete nextLogs[legacyKey];
            logsChanged = true;
          }
        }
      }
      if (logsChanged) {
        logsRef.current = nextLogs;
        setLogs(nextLogs);
      }
      let orphanedPartnerId: string | null = null;
      const removedSupersetGroup = removed.supersetGroup;
      let next = prev.filter((_, i) => i !== index);
      if (removedSupersetGroup) {
        const remainingSameGroup = next.filter((it) => it.supersetGroup === removedSupersetGroup);
        if (remainingSameGroup.length === 1) {
          orphanedPartnerId = remainingSameGroup[0].id;
          next = next.map((it) => {
            if (it.id !== orphanedPartnerId) return it;
            const cleaned = { ...it };
            delete cleaned.supersetGroup;
            return cleaned;
          });
        }
      }
      workoutItemsRef.current = next;
      setWorkoutItems(next);
      syncActiveRoutineItems(next);
      let undoApplied = false;
      onShowToast(
        trRef.current(
          `${removed.exercise.name} removido.`,
          `${removed.exercise.name} removed.`,
          `${removed.exercise.name} eliminado.`
        ),
        {
          actionLabel: trRef.current('Desfazer', 'Undo', 'Deshacer'),
          durationMs: 5000,
          onAction: () => {
            if (undoApplied || activeRoutineIdRef.current !== routineSnapshotId) return;
            const currentItems = workoutItemsRef.current;
            if (currentItems.some((it) => it.id === removed.id)) return;
            undoApplied = true;

            const restoredItems = currentItems.map((it) =>
              orphanedPartnerId && removedSupersetGroup && it.id === orphanedPartnerId && !it.supersetGroup
                ? { ...it, supersetGroup: removedSupersetGroup }
                : it
            );
            const insertAt = Math.min(index, restoredItems.length);
            restoredItems.splice(insertAt, 0, removed);

            const mergedLogs: WorkoutLogs = { ...logsRef.current, ...removedLogs };

            workoutItemsRef.current = restoredItems;
            setWorkoutItems(restoredItems);
            logsRef.current = mergedLogs;
            setLogs(mergedLogs);
            syncActiveRoutineItems(restoredItems);
            soundManager.vibrate(15);
          },
        }
      );
    },
    [syncActiveRoutineItems, onShowToast, workoutItemsRef, setWorkoutItems, logsRef, setLogs, activeRoutineIdRef, trRef]
  );

  const handleSelectSwapExercise = useCallback(
    (index: number, newExercise: Exercise) => {
      const prev = workoutItemsRef.current;
      if (!prev[index]) return;
      const target = prev[index];
      const hasDuplicateExercise = prev.some((it, i) => i !== index && it.exercise.id === target.exercise.id);
      const nextLogs = { ...logsRef.current };
      let logsChanged = false;
      for (let s = 1; s <= target.sets; s++) {
        const k = getWorkoutSetLogKey(target, s);
        if (k in nextLogs) {
          delete nextLogs[k];
          logsChanged = true;
        }
        if (!hasDuplicateExercise) {
          const legacyKey = getLegacySetLogKey(target.exercise.id, s);
          if (legacyKey in nextLogs) {
            delete nextLogs[legacyKey];
            logsChanged = true;
          }
        }
      }
      if (logsChanged) {
        logsRef.current = nextLogs;
        setLogs(nextLogs);
      }
      const copy = [...prev];
      copy[index] = { ...copy[index], exercise: newExercise, muscleKey: newExercise.muscleKey || copy[index].muscleKey };
      workoutItemsRef.current = copy;
      setWorkoutItems(copy);
      syncActiveRoutineItems(copy);
      onShowToast(
        trRef.current(
          `Substituído para ${newExercise.name}`,
          `Swapped to ${newExercise.name}`,
          `Reemplazado por ${newExercise.name}`
        )
      );
    },
    [syncActiveRoutineItems, onShowToast, workoutItemsRef, setWorkoutItems, logsRef, setLogs, trRef]
  );

  const handleAddCustomExercise = useCallback(
    (newItem: WorkoutItem) => {
      const next = [...workoutItemsRef.current, newItem];
      workoutItemsRef.current = next;
      setWorkoutItems(next);
      syncActiveRoutineItems(next);
      onShowToast(
        trRef.current(
          `Exercício "${newItem.exercise.name}" adicionado ao treino!`,
          `Exercise "${newItem.exercise.name}" added to workout!`,
          `¡Ejercicio "${newItem.exercise.name}" añadido al entreno!`
        )
      );
    },
    [syncActiveRoutineItems, onShowToast, workoutItemsRef, setWorkoutItems, trRef]
  );

  const handleUpdateRest = useCallback(
    (index: number, newRest: number) => {
      const prev = workoutItemsRef.current;
      if (!prev[index]) return;
      const safeRest = Number.isFinite(newRest) ? Math.min(600, Math.max(5, Math.round(newRest))) : 60;
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        rest: safeRest,
      };
      workoutItemsRef.current = updated;
      setWorkoutItems(updated);
      syncActiveRoutineItems(updated);
    },
    [syncActiveRoutineItems, workoutItemsRef, setWorkoutItems]
  );

  const handleSelectPeriodizationStrategy = useCallback(
    (phase: PeriodizationStrategy) => {
      const phaseCfg = PERIODIZATION_PHASES[phase] || PERIODIZATION_PHASES.hypertrophy;
      const prev = workoutItemsRef.current;
      const isRoutineScoped = Boolean(activeRoutineIdRef.current && prev.length > 0);

      if (isRoutineScoped) {
        const updated = prev.map((item) => ({
          ...item,
          reps: phaseCfg.repRange,
          rest: phaseCfg.restRecommended,
        }));
        workoutItemsRef.current = updated;
        setWorkoutItems(updated);
        setTimerRestSeconds(phaseCfg.restRecommended);
        syncActiveRoutineItems(updated, phase);
      } else {
        setPeriodizationStrategy(phase);
        if (uid) {
          safeStorage.set(`alex_u_${uid}_periodization_strategy`, phase);
        }
        const activeUser = currentUserRef.current;
        if (activeUser && activeUser.periodizationStrategy !== phase) {
          updateUser({ ...activeUser, periodizationStrategy: phase });
        }
      }

      const localizedPhaseLabel =
        phase === 'strength'
          ? trRef.current('Fase de Força Pura', 'Pure Strength Phase', 'Fase de Fuerza Pura')
          : phase === 'metabolic'
          ? trRef.current('Fase Metabólica', 'Metabolic Phase', 'Fase Metabólica')
          : trRef.current('Fase de Hipertrofia', 'Hypertrophy Phase', 'Fase de Hipertrofia');

      onShowToast(
        trRef.current(
          `Fase ajustada: ${localizedPhaseLabel} (${phaseCfg.repBadge} · ${phaseCfg.restRecommended}s descanso)`,
          `Phase updated: ${localizedPhaseLabel} (${phaseCfg.repBadge} · ${phaseCfg.restRecommended}s rest)`,
          `Fase actualizada: ${localizedPhaseLabel} (${phaseCfg.repBadge} · ${phaseCfg.restRecommended}s descanso)`
        )
      );
    },
    [
      uid,
      updateUser,
      syncActiveRoutineItems,
      onShowToast,
      workoutItemsRef,
      setWorkoutItems,
      activeRoutineIdRef,
      setTimerRestSeconds,
      setPeriodizationStrategy,
      currentUserRef,
      trRef,
    ]
  );

  return {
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
  };
}
