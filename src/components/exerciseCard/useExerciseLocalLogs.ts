/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { WorkoutItem, WorkoutLogs } from '../../types/workout';
import { soundManager } from '../../utils/audio';
import { getWorkoutSetLogKey, getWorkoutSetLog } from '../../utils/workoutLogKeys';
import { LocalSetLog } from './types';

interface UseExerciseLocalLogsParams {
  item: WorkoutItem;
  allWorkoutItems?: WorkoutItem[];
  index: number;
  logs: WorkoutLogs;
  isBodyweight: boolean;
  prevWorkingSets: { weight: number; reps: number }[];
  targetMaxReps: number;
  onUpdateLog: (logKey: string, field: 'weight' | 'reps', value: string) => void;
  onRemoveSet: (index: number) => void;
  onDeleteSet?: (setNum: number) => void;
  onDeleteExercise?: (index: number) => void;
  onRequestDeleteLastSet: () => void;
}

export function useExerciseLocalLogs({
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
  onRequestDeleteLastSet,
}: UseExerciseLocalLogsParams) {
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
  const savedStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingSaveTimer = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (Object.keys(logs).length === 0) {
      clearPendingSaveTimer();
      setAutoSaveStatus('idle');
    }
  }, [logs, clearPendingSaveTimer]);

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

      clearPendingSaveTimer();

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
    [clearPendingSaveTimer, onUpdateLog]
  );

  const handleReplicateSet = useCallback(
    (targetSetNum: number, sourceSetNum: number) => {
      const sourceKey = getWorkoutSetLogKey(item, sourceSetNum);
      const targetKey = getWorkoutSetLogKey(item, targetSetNum);
      const src = localLogs[sourceKey] || getWorkoutSetLog(logs, item, sourceSetNum, allWorkoutItems);
      if (!src || (!src.weight && !src.reps)) return;

      clearPendingSaveTimer();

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
    [allWorkoutItems, clearPendingSaveTimer, isBodyweight, item, localLogs, logs, onUpdateLog]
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

    clearPendingSaveTimer();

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
  }, [allWorkoutItems, clearPendingSaveTimer, isBodyweight, item, localLogs, logs, onUpdateLog]);

  const handleApplySuggestedWeight = useCallback(
    (suggestedWeight: number) => {
      clearPendingSaveTimer();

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
    [allWorkoutItems, clearPendingSaveTimer, item, localLogs, logs, onUpdateLog]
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
    clearPendingSaveTimer();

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
  }, [allWorkoutItems, clearPendingSaveTimer, item, logs, onUpdateLog, prevWorkingSets, targetMaxReps]);

  const handleDeleteIndividualSet = useCallback(
    (targetSetNum: number) => {
      if (item.sets <= 1) {
        if (onDeleteExercise) {
          onRequestDeleteLastSet();
        }
        return;
      }

      clearPendingSaveTimer();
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
    [clearPendingSaveTimer, index, item, onDeleteExercise, onDeleteSet, onRemoveSet, onRequestDeleteLastSet]
  );

  return {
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
  };
}
