/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import {
  GeneratedWorkoutRoutine,
  PeriodizationStrategy,
  PERIODIZATION_PHASES,
  UserProfile,
  WorkoutItem,
} from '../../types/workout';
import { safeStorage } from '../../utils/storage';
import { authStorage } from '../../utils/auth';

interface UseWorkoutNotesAndPhaseParams {
  routine: GeneratedWorkoutRoutine;
  workoutItems: WorkoutItem[];
  periodizationStrategy?: PeriodizationStrategy;
  userFocus?: UserProfile['focus'];
  onSelectPeriodizationStrategy?: (phase: PeriodizationStrategy) => void;
  workoutNotes: string;
  onUpdateWorkoutNotes: (notes: string) => void;
  onFinishSession: () => void;
  onDiscardSession: () => void;
}

export function useWorkoutNotesAndPhase({
  routine,
  workoutItems,
  periodizationStrategy,
  userFocus,
  onSelectPeriodizationStrategy,
  workoutNotes,
  onUpdateWorkoutNotes,
  onFinishSession,
  onDiscardSession,
}: UseWorkoutNotesAndPhaseParams) {
  // Periodização ativa
  const inferPhaseFromWorkout = useCallback((): PeriodizationStrategy => {
    if (routine.periodizationStrategy && PERIODIZATION_PHASES[routine.periodizationStrategy]) {
      return routine.periodizationStrategy;
    }

    const activeUid = authStorage.getActiveUserId();
    const scopedKey = activeUid
      ? `meutreino_periodization_${activeUid}_${routine.id}`
      : `meutreino_periodization_${routine.id}`;
    const storedPhase =
      safeStorage.get<PeriodizationStrategy | null>(scopedKey, null) ??
      safeStorage.get<PeriodizationStrategy | null>(`meutreino_periodization_${routine.id}`, null);
    if (storedPhase && PERIODIZATION_PHASES[storedPhase]) {
      return storedPhase;
    }

    if (periodizationStrategy && PERIODIZATION_PHASES[periodizationStrategy]) {
      return periodizationStrategy;
    }

    if (workoutItems.length > 0) {
      let totalAvgReps = 0;
      let validCount = 0;
      workoutItems.forEach((it) => {
        const matches = (it.reps || '').match(/\d+/g);
        if (matches && matches.length > 0) {
          const nums = matches.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n));
          if (nums.length > 0) {
            const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
            totalAvgReps += avg;
            validCount++;
          }
        }
      });
      if (validCount > 0) {
        const meanReps = totalAvgReps / validCount;
        if (meanReps <= 6) return 'strength';
        if (meanReps >= 14.5) return 'metabolic';
        return 'hypertrophy';
      }
    }

    if (userFocus === 'strength') return 'strength';
    return 'hypertrophy';
  }, [periodizationStrategy, routine.id, routine.periodizationStrategy, workoutItems, userFocus]);

  const [activePhase, setActivePhase] = useState<PeriodizationStrategy>(() => inferPhaseFromWorkout());
  const prevRoutineIdRef = useRef<string>(routine.id);
  const prevPeriodizationPropRef = useRef<PeriodizationStrategy | undefined>(periodizationStrategy);

  useEffect(() => {
    if (prevRoutineIdRef.current !== routine.id) {
      prevRoutineIdRef.current = routine.id;
      prevPeriodizationPropRef.current = periodizationStrategy;
      setActivePhase(inferPhaseFromWorkout());
      return;
    }
    if (periodizationStrategy && periodizationStrategy !== prevPeriodizationPropRef.current) {
      prevPeriodizationPropRef.current = periodizationStrategy;
      setActivePhase(periodizationStrategy);
    }
  }, [routine.id, periodizationStrategy, inferPhaseFromWorkout]);

  const handleSelectPhase = useCallback(
    (phase: PeriodizationStrategy) => {
      setActivePhase(phase);
      const activeUid = authStorage.getActiveUserId();
      const scopedKey = activeUid
        ? `meutreino_periodization_${activeUid}_${routine.id}`
        : `meutreino_periodization_${routine.id}`;
      safeStorage.set(scopedKey, phase);
      onSelectPeriodizationStrategy?.(phase);
    },
    [routine.id, onSelectPeriodizationStrategy]
  );

  // Debounced auto-save para as anotações do treino
  const [localNotes, setLocalNotes] = useState(workoutNotes);
  const [notesSaveStatus, setNotesSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const notesDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notesSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestNotesRef = useRef(workoutNotes);
  const skipUnmountNotesFlushRef = useRef(false);

  useEffect(() => {
    latestNotesRef.current = localNotes;
  }, [localNotes]);

  useEffect(() => {
    if (notesSaveStatus !== 'saving') {
      setLocalNotes(workoutNotes);
      latestNotesRef.current = workoutNotes;
    }
  }, [workoutNotes, notesSaveStatus]);

  useEffect(() => {
    return () => {
      if (notesSavedTimerRef.current) {
        clearTimeout(notesSavedTimerRef.current);
        notesSavedTimerRef.current = null;
      }
      if (notesDebounceTimerRef.current) {
        clearTimeout(notesDebounceTimerRef.current);
        notesDebounceTimerRef.current = null;
        if (!skipUnmountNotesFlushRef.current) {
          onUpdateWorkoutNotes(latestNotesRef.current);
        }
      }
    };
  }, [onUpdateWorkoutNotes]);

  const handleFinishSessionSafely = useCallback(() => {
    if (notesDebounceTimerRef.current) {
      clearTimeout(notesDebounceTimerRef.current);
      notesDebounceTimerRef.current = null;
      onUpdateWorkoutNotes(latestNotesRef.current);
    }
    skipUnmountNotesFlushRef.current = true;
    onFinishSession();
  }, [onFinishSession, onUpdateWorkoutNotes]);

  const handleDiscardSessionSafely = useCallback(() => {
    if (notesDebounceTimerRef.current) {
      clearTimeout(notesDebounceTimerRef.current);
      notesDebounceTimerRef.current = null;
    }
    skipUnmountNotesFlushRef.current = true;
    onDiscardSession();
  }, [onDiscardSession]);

  const scheduleNotesSavedReset = useCallback(() => {
    if (notesSavedTimerRef.current) {
      clearTimeout(notesSavedTimerRef.current);
    }
    notesSavedTimerRef.current = setTimeout(() => {
      notesSavedTimerRef.current = null;
      setNotesSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
    }, 1500);
  }, []);

  const handleNotesChange = useCallback(
    (val: string) => {
      skipUnmountNotesFlushRef.current = false;
      setLocalNotes(val);
      latestNotesRef.current = val;
      setNotesSaveStatus('saving');

      if (notesDebounceTimerRef.current) {
        clearTimeout(notesDebounceTimerRef.current);
      }

      notesDebounceTimerRef.current = setTimeout(() => {
        onUpdateWorkoutNotes(val);
        setNotesSaveStatus('saved');
        notesDebounceTimerRef.current = null;
        scheduleNotesSavedReset();
      }, 450);
    },
    [onUpdateWorkoutNotes, scheduleNotesSavedReset]
  );

  const handleNotesBlur = useCallback(() => {
    if (notesDebounceTimerRef.current) {
      clearTimeout(notesDebounceTimerRef.current);
      notesDebounceTimerRef.current = null;
      onUpdateWorkoutNotes(latestNotesRef.current);
      setNotesSaveStatus('saved');
      scheduleNotesSavedReset();
    }
  }, [onUpdateWorkoutNotes, scheduleNotesSavedReset]);

  return {
    activePhase,
    handleSelectPhase,
    localNotes,
    notesSaveStatus,
    handleNotesChange,
    handleNotesBlur,
    handleFinishSessionSafely,
    handleDiscardSessionSafely,
  };
}
