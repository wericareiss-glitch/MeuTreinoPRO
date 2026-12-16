/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, Suspense, useMemo, useCallback } from 'react';
import {
  PeriodizationStrategy,
  PERIODIZATION_PHASES,
} from '../types/workout';
import { wakeLockManager } from '../utils/wakeLock';
import { generateJointWarmupRoutine } from '../utils/jointMobilityEngine';
import { safeStorage, parseDecimalNumber } from '../utils/storage';
import { authStorage } from '../utils/auth';
import { soundManager } from '../utils/audio';
import { useI18n } from '../utils/i18n';
import {
  getWorkoutSetLog,
  getLegacySetLogKey,
  findWorkoutItemIndexByLogKey,
} from '../utils/workoutLogKeys';
import { 
  ActiveWorkoutViewProps,
  MemoizedWorkoutItemRow,
  WorkoutHeaderBar,
  WorkoutToolbar,
  WorkoutFooterActions,
  ActiveExerciseNav,
  FocusExercisePager,
  ActiveWorkoutViewMode,
  findFirstIncompleteExerciseIndex,
  findNextIncompleteExerciseIndex,
} from './activeWorkout';

const JointMobilityModal = React.lazy(() =>
  import('./JointMobilityModal').then((m) => ({ default: m.JointMobilityModal }))
);

export const ActiveWorkoutView: React.FC<ActiveWorkoutViewProps> = ({
  routine,
  workoutItems,
  logs,
  history,
  sessions = [],
  startedAt,
  workoutNotes,
  onUpdateWorkoutNotes,
  periodizationStrategy,
  userFocus,
  onSelectPeriodizationStrategy,
  onOpenAddExercise,
  onMoveUp,
  onMoveDown,
  onReorderExercises,
  onDeleteExercise,
  onUpdateLog,
  onToggleSet,
  onUpdateRest,
  onOpenWarmup,
  onOpenSwap,
  onAddSet,
  onRemoveSet,
  onDeleteSet,
  onOpenAnalytics,
  onFinishSession,
  onDiscardSession,
  onBackToList,
}) => {
  const { language } = useI18n();
  const [isMobilityOpen, setIsMobilityOpen] = useState(false);
  const [holdingIdx, setHoldingIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const focusSwipeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Modo de visualização (1 por vez vs Lista) + Exercício em foco para reduzir scroll
  const [viewMode, setViewMode] = useState<ActiveWorkoutViewMode>(() => {
    const saved = safeStorage.get<string>('meutreino_active_view_mode', 'focus');
    return saved === 'list' ? 'list' : 'focus';
  });
  const [focusedExerciseIdx, setFocusedExerciseIdx] = useState<number>(() =>
    findFirstIncompleteExerciseIndex(workoutItems, logs)
  );
  const exerciseNavRef = useRef<HTMLDivElement | null>(null);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevItemsLengthRef = useRef<number>(workoutItems.length);
  const prevItemIdsRef = useRef<string[]>(workoutItems.map((it) => it.id));

  // Refs para evitar closures obsoletas dentro de MemoizedWorkoutItemRow
  const latestLogsRef = useRef(logs);
  const latestItemsRef = useRef(workoutItems);
  const latestViewModeRef = useRef(viewMode);
  const latestOnToggleSetRef = useRef(onToggleSet);
  const latestOnMoveUpRef = useRef(onMoveUp);
  const latestOnMoveDownRef = useRef(onMoveDown);

  useEffect(() => {
    latestLogsRef.current = logs;
  }, [logs]);

  useEffect(() => {
    latestItemsRef.current = workoutItems;
  }, [workoutItems]);

  useEffect(() => {
    latestViewModeRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    latestOnToggleSetRef.current = onToggleSet;
  }, [onToggleSet]);

  useEffect(() => {
    latestOnMoveUpRef.current = onMoveUp;
  }, [onMoveUp]);

  useEffect(() => {
    latestOnMoveDownRef.current = onMoveDown;
  }, [onMoveDown]);

  const activeDragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
      if (activeDragCleanupRef.current) {
        activeDragCleanupRef.current();
        activeDragCleanupRef.current = null;
      }
    };
  }, []);

  // Reseta o índice em foco ao trocar para uma rotina diferente (Bug #20)
  useEffect(() => {
    setFocusedExerciseIdx(findFirstIncompleteExerciseIndex(latestItemsRef.current, latestLogsRef.current));
    prevItemsLengthRef.current = latestItemsRef.current.length;
    prevItemIdsRef.current = latestItemsRef.current.map((it) => it.id);
  }, [routine.id]);

  useEffect(() => {
    const prevLen = prevItemsLengthRef.current;
    const prevIds = prevItemIdsRef.current;
    const currentIds = workoutItems.map((it) => it.id);
    prevItemsLengthRef.current = workoutItems.length;
    prevItemIdsRef.current = currentIds;

    if (workoutItems.length === 0) {
      setFocusedExerciseIdx(0);
      return;
    }

    if (workoutItems.length > prevLen) {
      // Foca exatamente no exercício adicionado ou restaurado via Desfazer (evita saltar para o final)
      const prevIdSet = new Set(prevIds);
      const insertedIdx = workoutItems.findIndex((it) => !prevIdSet.has(it.id));
      setFocusedExerciseIdx(insertedIdx >= 0 ? insertedIdx : workoutItems.length - 1);
      return;
    }

    setFocusedExerciseIdx((curr) => Math.max(0, Math.min(curr, workoutItems.length - 1)));
  }, [workoutItems]);

  const handleChangeViewMode = useCallback((mode: ActiveWorkoutViewMode) => {
    setViewMode(mode);
    safeStorage.set('meutreino_active_view_mode', mode);
  }, []);

  const scrollToExerciseCard = useCallback((idx: number) => {
    requestAnimationFrame(() => {
      const target = document.querySelector(`[data-exercise-card-index="${idx}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }, []);

  const handleSelectExercise = useCallback(
    (idx: number) => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      setFocusedExerciseIdx(idx);
      if (latestViewModeRef.current === 'list') {
        scrollToExerciseCard(idx);
      }
    },
    [scrollToExerciseCard]
  );

  const handleMoveUpWithFocus = useCallback((idx: number) => {
    latestOnMoveUpRef.current(idx);
    setFocusedExerciseIdx((curr) => {
      if (curr === idx && idx > 0) return idx - 1;
      if (curr === idx - 1) return idx;
      return curr;
    });
  }, []);

  const handleMoveDownWithFocus = useCallback((idx: number) => {
    latestOnMoveDownRef.current(idx);
    setFocusedExerciseIdx((curr) => {
      if (curr === idx && idx < latestItemsRef.current.length - 1) return idx + 1;
      if (curr === idx + 1) return idx;
      return curr;
    });
  }, []);

  const handleToggleSetWithAutoFocus = useCallback(
    (logKey: string, restSec: number) => {
      const currentLogs = latestLogsRef.current;
      const items = latestItemsRef.current;
      const itemIdx = findWorkoutItemIndexByLogKey(items, logKey);
      const lastUnderscore = logKey.lastIndexOf('_');
      const setNum = lastUnderscore > 0 ? parseInt(logKey.slice(lastUnderscore + 1), 10) : NaN;
      const wasDone =
        itemIdx >= 0 && Number.isFinite(setNum)
          ? Boolean(getWorkoutSetLog(currentLogs, items[itemIdx], setNum, items)?.done)
          : Boolean(currentLogs[logKey]?.done);

      latestOnToggleSetRef.current(logKey, restSec);

      if (wasDone) {
        if (autoAdvanceTimerRef.current) {
          clearTimeout(autoAdvanceTimerRef.current);
          autoAdvanceTimerRef.current = null;
        }
        return;
      }

      // Verifica se o exercício correspondente acabou de ser 100% concluído (suporta exercícios duplicados)
      if (itemIdx < 0) return;

      const targetItem = items[itemIdx];
      let doneAfterToggle = 0;
      const simulatedLogs = {
        ...currentLogs,
        [logKey]: { ...(currentLogs[logKey] || { weight: '', reps: '' }), done: true },
      };

      for (let s = 1; s <= targetItem.sets; s++) {
        if (getWorkoutSetLog(simulatedLogs, targetItem, s, items)?.done) {
          doneAfterToggle++;
        }
      }

      if (targetItem.sets > 0 && doneAfterToggle >= targetItem.sets) {
        const nextIncompleteIdx = findNextIncompleteExerciseIndex(items, simulatedLogs, itemIdx);
        if (nextIncompleteIdx !== -1 && nextIncompleteIdx !== itemIdx) {
          if (autoAdvanceTimerRef.current) {
            clearTimeout(autoAdvanceTimerRef.current);
          }
          autoAdvanceTimerRef.current = setTimeout(() => {
            setFocusedExerciseIdx(nextIncompleteIdx);
            if (latestViewModeRef.current === 'list') {
              scrollToExerciseCard(nextIncompleteIdx);
            } else {
              exerciseNavRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
          }, 420);
        }
      }
    },
    [scrollToExerciseCard]
  );

  const performReorder = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
      if (onReorderExercises) {
        onReorderExercises(fromIdx, toIdx);
      } else if (toIdx < fromIdx) {
        for (let i = fromIdx; i > toIdx; i--) onMoveUp(i);
      } else {
        for (let i = fromIdx; i < toIdx; i++) onMoveDown(i);
      }
      soundManager.vibrate(25);
    },
    [onReorderExercises, onMoveUp, onMoveDown]
  );

  // HTML5 Drag & Drop Handlers
  const handleDragStartCard = useCallback((idx: number, e: React.DragEvent<HTMLDivElement>) => {
    setDraggingIdx(idx);
    setDragOffsetY(0);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
  }, []);

  const handleDragOverCard = useCallback((idx: number, e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropTargetIdx(idx);
  }, []);

  const handleDropCard = useCallback(
    (targetIdx: number, e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const fromIdx = draggingIdx !== null ? draggingIdx : parseInt(e.dataTransfer.getData('text/plain'), 10);
      if (!isNaN(fromIdx) && fromIdx !== targetIdx) {
        performReorder(fromIdx, targetIdx);
      }
      setHoldingIdx(null);
      setDraggingIdx(null);
      setDragOffsetY(0);
      setDropTargetIdx(null);
    },
    [draggingIdx, performReorder]
  );

  const handleDragEndCard = useCallback(() => {
    setHoldingIdx(null);
    setDraggingIdx(null);
    setDragOffsetY(0);
    setDropTargetIdx(null);
  }, []);

  // Pointer Long Press on Drag Handle (180ms hold delay para resposta ágil, imediata e suave)
  const HOLD_TO_DRAG_DELAY_MS = 180;
  const HOLD_MOVE_TOLERANCE_PX = 16;

  const handlePointerDownDragHandle = useCallback(
    (startIdx: number, e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      let dragUnlocked = false;
      let latestTarget = startIdx;

      soundManager.vibrate(15);
      setHoldingIdx(startIdx);
      setDragOffsetY(0);

      const holdTimer = window.setTimeout(() => {
        dragUnlocked = true;
        setHoldingIdx(null);
        setDraggingIdx(startIdx);
        setDropTargetIdx(startIdx);
        soundManager.vibrate([25, 35]);
      }, HOLD_TO_DRAG_DELAY_MS);

      const cleanupListeners = () => {
        window.clearTimeout(holdTimer);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerUp);
        if (activeDragCleanupRef.current === cleanupListeners) {
          activeDragCleanupRef.current = null;
        }
      };

      // Limpa eventual listener anterior antes de registrar novo gesto
      if (activeDragCleanupRef.current) {
        activeDragCleanupRef.current();
      }
      activeDragCleanupRef.current = cleanupListeners;

      const handlePointerMove = (moveEvt: PointerEvent) => {
        if (!dragUnlocked) {
          const dist = Math.hypot(moveEvt.clientX - startX, moveEvt.clientY - startY);
          if (dist > HOLD_MOVE_TOLERANCE_PX) {
            cleanupListeners();
            setHoldingIdx(null);
            setDragOffsetY(0);
          }
          return;
        }

        if (moveEvt.cancelable) {
          moveEvt.preventDefault();
        }

        // Calcula deslocamento Y dinâmico para mover visualmente o card com o ponteiro
        const deltaY = moveEvt.clientY - startY;
        setDragOffsetY(deltaY);

        const viewportH = window.innerHeight;
        if (moveEvt.clientY < 90) {
          window.scrollBy({ top: -14, behavior: 'auto' });
        } else if (moveEvt.clientY > viewportH - 90) {
          window.scrollBy({ top: 14, behavior: 'auto' });
        }

        const elUnder = document.elementFromPoint(moveEvt.clientX, moveEvt.clientY);
        const cardEl = elUnder?.closest('[data-exercise-card-index]') as HTMLElement | null;
        if (cardEl) {
          const overIdx = parseInt(cardEl.getAttribute('data-exercise-card-index') || '', 10);
          if (!isNaN(overIdx) && overIdx !== latestTarget) {
            latestTarget = overIdx;
            setDropTargetIdx(overIdx);
            soundManager.vibrate(10);
          }
        }
      };

      const handlePointerUp = () => {
        cleanupListeners();
        setHoldingIdx(null);
        setDragOffsetY(0);
        if (dragUnlocked && latestTarget !== startIdx) {
          performReorder(startIdx, latestTarget);
        }
        setDraggingIdx(null);
        setDropTargetIdx(null);
      };

      window.addEventListener('pointermove', handlePointerMove, { passive: false });
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);
    },
    [performReorder]
  );

  // Periodização ativa
  const inferPhaseFromWorkout = useCallback((): PeriodizationStrategy => {
    if (periodizationStrategy) return periodizationStrategy;
    if (routine.periodizationStrategy) return routine.periodizationStrategy;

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

  // Rotina de aquecimento articular dinâmica
  const mobilityRoutine = useMemo(() => {
    return generateJointWarmupRoutine(workoutItems, routine.name, language);
  }, [workoutItems, routine.name, language]);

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

  const scheduleNotesSavedReset = () => {
    if (notesSavedTimerRef.current) {
      clearTimeout(notesSavedTimerRef.current);
    }
    notesSavedTimerRef.current = setTimeout(() => {
      notesSavedTimerRef.current = null;
      setNotesSaveStatus((curr) => (curr === 'saved' ? 'idle' : curr));
    }, 1500);
  };

  const handleNotesChange = (val: string) => {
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
  };

  const handleNotesBlur = () => {
    if (notesDebounceTimerRef.current) {
      clearTimeout(notesDebounceTimerRef.current);
      notesDebounceTimerRef.current = null;
      onUpdateWorkoutNotes(localNotes);
      setNotesSaveStatus('saved');
      scheduleNotesSavedReset();
    }
  };

  // Cronômetro do treino ativo (nunca negativo mesmo com clock skew, e atualiza imediatamente ao trocar rotina)
  const [elapsedSecs, setElapsedSecs] = useState<number>(() => {
    return Math.max(0, Math.floor((Date.now() - (startedAt || Date.now())) / 1000));
  });

  useEffect(() => {
    const updateElapsed = () => {
      setElapsedSecs(Math.max(0, Math.floor((Date.now() - (startedAt || Date.now())) / 1000)));
    };

    updateElapsed();
    const interval = setInterval(updateElapsed, 1000);
    document.addEventListener('visibilitychange', updateElapsed);
    window.addEventListener('focus', updateElapsed);
    window.addEventListener('pageshow', updateElapsed);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', updateElapsed);
      window.removeEventListener('focus', updateElapsed);
      window.removeEventListener('pageshow', updateElapsed);
    };
  }, [startedAt, routine.id]);

  // Screen Wake Lock API & Keep-Alive (usando token dedicado para não conflitar com RestTimerDock)
  useEffect(() => {
    wakeLockManager.request('active_workout').catch(() => {});
    const unbind = wakeLockManager.bindVisibilityListener();
    return () => {
      unbind();
      wakeLockManager.release('active_workout').catch(() => {});
    };
  }, []);

  const formatElapsed = useCallback((totalSecs: number) => {
    const safeSecs = Math.max(0, totalSecs);
    const hrs = Math.floor(safeSecs / 3600);
    const mins = Math.floor((safeSecs % 3600) / 60);
    const secs = safeSecs % 60;
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }, []);

  // Contagem de séries totais e concluídas
  let totalSets = 0;
  let completedSets = 0;

  workoutItems.forEach((item) => {
    totalSets += item.sets;
    for (let s = 1; s <= item.sets; s++) {
      if (getWorkoutSetLog(logs, item, s, workoutItems)?.done) {
        completedSets++;
      }
    }
  });

  // Contagem de séries que superaram carga/volume anterior
  const beatenSetsCount = useMemo(() => {
    let count = 0;
    workoutItems.forEach((item) => {
      let prevEx: { sets: { weight: number; reps: number }[] } | undefined;
      for (const sess of sessions) {
        const found = (sess.completedExercises || []).find(
          (ce) =>
            (ce.exerciseId && ce.exerciseId === item.exercise.id) ||
            (ce.name || '').toLowerCase() === item.exercise.name.toLowerCase()
        );
        if (found && Array.isArray(found.sets) && found.sets.length > 0) {
          prevEx = found;
          break;
        }
      }

      for (let s = 1; s <= item.sets; s++) {
        const log = getWorkoutSetLog(logs, item, s, workoutItems);
        const hist = history[getLegacySetLogKey(item.exercise.id, s)];

        const currW = parseDecimalNumber(log?.weight);
        const currR = parseInt(log?.reps || '0', 10) || 0;
        const currVol = currW * currR;

        let histW = 0;
        let histR = 0;
        if (prevEx && prevEx.sets[s - 1]) {
          histW = prevEx.sets[s - 1].weight || 0;
          histR = prevEx.sets[s - 1].reps || 0;
        } else if (hist) {
          histW = parseDecimalNumber(hist.weight);
          histR = parseInt(hist.reps || '0', 10) || 0;
        }
        const histVol = histW * histR;

        if (histW > 0 && histR > 0 && (log?.done || (currW > 0 && currR > 0))) {
          if (currW > histW || currVol > histVol || (currW === histW && currR > histR)) {
            count++;
          }
        }
      }
    });
    return count;
  }, [workoutItems, logs, history, sessions]);

  const progressPercent = totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;

  return (
    <div className="space-y-4 animate-fadeIn pb-[max(8rem,calc(6.5rem+env(safe-area-inset-bottom)))] sm:pb-32 w-full max-w-4xl mx-auto min-w-0 touch-pan-y">
      {/* 1. Header do Treino Ativo */}
      <WorkoutHeaderBar
        routine={routine}
        onBackToList={onBackToList}
        elapsedSecs={elapsedSecs}
        completedSets={completedSets}
        totalSets={totalSets}
        progressPercent={progressPercent}
        formatElapsed={formatElapsed}
        localNotes={localNotes}
        notesSaveStatus={notesSaveStatus}
        onNotesChange={handleNotesChange}
        onNotesBlur={handleNotesBlur}
        beatenSetsCount={beatenSetsCount}
        onOpenMobility={() => setIsMobilityOpen(true)}
        mobilityTotalExercises={mobilityRoutine.totalExercises}
        mobilityTotalMinutes={mobilityRoutine.totalDurationMinutes}
        onFinishSession={handleFinishSessionSafely}
      />

      {/* 2. Barra de Ações Rápidas */}
      <WorkoutToolbar
        workoutItemsCount={workoutItems.length}
        activePhase={activePhase}
        onSelectPeriodizationStrategy={onSelectPeriodizationStrategy ? handleSelectPhase : undefined}
        onOpenMobility={() => setIsMobilityOpen(true)}
        onOpenAddExercise={onOpenAddExercise}
      />

      {/* 2.5 Navegação Horizontal Rápida + Seletor 1 por vez / Lista */}
      {workoutItems.length > 0 && (
        <div ref={exerciseNavRef} className="scroll-mt-16">
          <ActiveExerciseNav
            workoutItems={workoutItems}
            logs={logs}
            focusedIndex={focusedExerciseIdx}
            viewMode={viewMode}
            onSelectExercise={handleSelectExercise}
            onChangeViewMode={handleChangeViewMode}
          />
        </div>
      )}

      {/* 3. Exercícios Ativos (Modo Foco: 1 por vez | Modo Lista: todos) */}
      {viewMode === 'focus' && workoutItems.length > 0 ? (() => {
        const safeIdx = Math.max(0, Math.min(focusedExerciseIdx, workoutItems.length - 1));
        const focusedItem = workoutItems[safeIdx];
        return (
          <div
            className="space-y-3"
            onTouchStart={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest('input, button, select, [data-set-row]')) {
                focusSwipeStartRef.current = null;
                return;
              }
              const touch = e.touches[0];
              if (touch) {
                focusSwipeStartRef.current = { x: touch.clientX, y: touch.clientY };
              }
            }}
            onTouchEnd={(e) => {
              if (!focusSwipeStartRef.current) return;
              const touch = e.changedTouches[0];
              if (!touch) {
                focusSwipeStartRef.current = null;
                return;
              }
              const dx = touch.clientX - focusSwipeStartRef.current.x;
              const dy = touch.clientY - focusSwipeStartRef.current.y;
              focusSwipeStartRef.current = null;
              if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) {
                if (dx < 0 && safeIdx < workoutItems.length - 1) {
                  soundManager.vibrate(12);
                  handleSelectExercise(safeIdx + 1);
                } else if (dx > 0 && safeIdx > 0) {
                  soundManager.vibrate(12);
                  handleSelectExercise(safeIdx - 1);
                }
              }
            }}
          >
            <MemoizedWorkoutItemRow
              key={focusedItem.id}
              item={focusedItem}
              allWorkoutItems={workoutItems}
              index={safeIdx}
              totalItems={workoutItems.length}
              logs={logs}
              history={history}
              sessions={sessions}
              isDragging={draggingIdx === safeIdx}
              dragOffsetY={draggingIdx === safeIdx ? dragOffsetY : 0}
              isHoldingDrag={holdingIdx === safeIdx}
              isDropTarget={dropTargetIdx === safeIdx && draggingIdx !== safeIdx}
              hideDragHandle={true}
              disableCardSwipeDelete={true}
              onMoveUp={handleMoveUpWithFocus}
              onMoveDown={handleMoveDownWithFocus}
              onDeleteExercise={onDeleteExercise}
              onUpdateLog={onUpdateLog}
              onToggleSet={handleToggleSetWithAutoFocus}
              onUpdateRest={onUpdateRest}
              onOpenWarmup={onOpenWarmup}
              onOpenSwap={onOpenSwap}
              onAddSet={onAddSet}
              onRemoveSet={onRemoveSet}
              onDeleteSet={onDeleteSet}
              onOpenAnalytics={onOpenAnalytics}
              onDragStartCard={handleDragStartCard}
              onDragOverCard={handleDragOverCard}
              onDropCard={handleDropCard}
              onDragEndCard={handleDragEndCard}
              onPointerDownDragHandle={handlePointerDownDragHandle}
            />

            <FocusExercisePager
              workoutItems={workoutItems}
              logs={logs}
              focusedIndex={safeIdx}
              onSelectExercise={handleSelectExercise}
            />
          </div>
        );
      })() : (
        <div className="space-y-3">
          {workoutItems.map((item, index) => (
            <MemoizedWorkoutItemRow
              key={item.id}
              item={item}
              allWorkoutItems={workoutItems}
              index={index}
              totalItems={workoutItems.length}
              logs={logs}
              history={history}
              sessions={sessions}
              isDragging={draggingIdx === index}
              dragOffsetY={draggingIdx === index ? dragOffsetY : 0}
              isHoldingDrag={holdingIdx === index}
              isDropTarget={dropTargetIdx === index && draggingIdx !== index}
              onMoveUp={handleMoveUpWithFocus}
              onMoveDown={handleMoveDownWithFocus}
              onDeleteExercise={onDeleteExercise}
              onUpdateLog={onUpdateLog}
              onToggleSet={handleToggleSetWithAutoFocus}
              onUpdateRest={onUpdateRest}
              onOpenWarmup={onOpenWarmup}
              onOpenSwap={onOpenSwap}
              onAddSet={onAddSet}
              onRemoveSet={onRemoveSet}
              onDeleteSet={onDeleteSet}
              onOpenAnalytics={onOpenAnalytics}
              onDragStartCard={handleDragStartCard}
              onDragOverCard={handleDragOverCard}
              onDropCard={handleDropCard}
              onDragEndCard={handleDragEndCard}
              onPointerDownDragHandle={handlePointerDownDragHandle}
            />
          ))}
        </div>
      )}

      {/* 4. Ações Finais: Concluir / Descartar */}
      <WorkoutFooterActions
        onFinishSession={handleFinishSessionSafely}
        onDiscardSession={handleDiscardSessionSafely}
      />

      {/* 5. Modal de Aquecimento Articular Guiado (Lazy Loaded) */}
      {isMobilityOpen && (
        <Suspense fallback={null}>
          <JointMobilityModal
            isOpen={isMobilityOpen}
            onClose={() => setIsMobilityOpen(false)}
            routine={mobilityRoutine}
            routineTitle={routine.name}
          />
        </Suspense>
      )}
    </div>
  );
};
