/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, Suspense, useMemo, useCallback } from 'react';
import { Link2, ArrowLeftRight } from 'lucide-react';
import {
  PeriodizationStrategy,
  PERIODIZATION_PHASES,
} from '../types/workout';
import { wakeLockManager } from '../utils/wakeLock';
import { safeStorage, parseDecimalNumber } from '../utils/storage';
import { authStorage } from '../utils/auth';
import { soundManager } from '../utils/audio';
import { useExperienceMode } from '../utils/experienceMode';
import { useI18n } from '../utils/i18n';
import {
  getWorkoutSetLog,
  findWorkoutItemIndexByLogKey,
} from '../utils/workoutLogKeys';
import { isBodyweightExercise } from '../utils/sessionRebuilder';
import { getPreferredScrollBehavior } from '../utils/mobileInput';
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
  onUpdateSetType,
  onToggleSuperset,
  onToggleSet,
  onUpdateRest,
  onOpenWarmup,
  onOpenSwap,
  onAddSet,
  onRemoveSet,
  onDeleteSet,
  onOpenAnalytics,
  isMuted,
  onToggleMute,
  onFinishSession,
  onDiscardSession,
  onBackToList,
}) => {
  const { isEssential } = useExperienceMode();
  const { tr } = useI18n();
  const [isMobilityOpen, setIsMobilityOpen] = useState(false);
  const [holdingIdx, setHoldingIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const focusSwipeContainerRef = useRef<HTMLDivElement | null>(null);
  const focusSwipeSurfaceRef = useRef<HTMLDivElement | null>(null);
  const focusSwipeStartRef = useRef<{
    touchId: number;
    x: number;
    y: number;
    time: number;
    locked: 'h' | 'v' | null;
  } | null>(null);
  const [focusSlideDirection, setFocusSlideDirection] = useState<'left' | 'right' | null>(null);

  // Modo de visualização (1 por vez vs Lista) + Exercício em foco para reduzir scroll
  const [viewMode, setViewMode] = useState<ActiveWorkoutViewMode>(() => {
    const saved = safeStorage.get<string>('meutreino_active_view_mode', 'focus');
    return saved === 'list' ? 'list' : 'focus';
  });
  const [focusedExerciseIdx, setFocusedExerciseIdx] = useState<number>(() =>
    findFirstIncompleteExerciseIndex(workoutItems, logs)
  );
  const latestFocusedIdxRef = useRef<number>(focusedExerciseIdx);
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
    latestFocusedIdxRef.current = focusedExerciseIdx;
  }, [focusedExerciseIdx]);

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
    setFocusSlideDirection(null);
    if (focusSwipeSurfaceRef.current) {
      focusSwipeSurfaceRef.current.style.transition = '';
      focusSwipeSurfaceRef.current.style.willChange = '';
      focusSwipeSurfaceRef.current.style.transform = '';
      focusSwipeSurfaceRef.current.style.opacity = '';
    }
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
        target.scrollIntoView({ behavior: getPreferredScrollBehavior(), block: 'start' });
      }
    });
  }, []);

  const handleSelectExercise = useCallback(
    (idx: number) => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      const prevIdx = latestFocusedIdxRef.current;
      if (idx !== prevIdx) {
        setFocusSlideDirection(idx > prevIdx ? 'right' : 'left');
      }
      latestFocusedIdxRef.current = idx;
      setFocusedExerciseIdx(idx);
      if (latestViewModeRef.current === 'list') {
        scrollToExerciseCard(idx);
      }
    },
    [scrollToExerciseCard]
  );

  // Trava nativa de eixo horizontal no Modo Foco: evita rolagem vertical diagonal no iOS/Android
  // enquanto o atleta desliza lateralmente entre exercícios.
  const hasFocusItems = viewMode === 'focus' && workoutItems.length > 0;
  useEffect(() => {
    const container = focusSwipeContainerRef.current;
    if (!container || !hasFocusItems) return;

    const findTouch = (list: TouchList, id: number): Touch | null => {
      for (let i = 0; i < list.length; i += 1) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
    };

    const applySwipeVisual = (offsetPx: number, swiping: boolean) => {
      const surface = focusSwipeSurfaceRef.current;
      if (!surface) return;
      surface.style.transition = swiping ? 'none' : '';
      surface.style.willChange = swiping ? 'transform' : '';
      surface.style.transform = offsetPx !== 0 ? `translate3d(${offsetPx}px, 0, 0)` : '';
      surface.style.opacity =
        offsetPx !== 0 ? String(Math.max(0.82, 1 - Math.abs(offsetPx) / 360)) : '';
    };

    const resetSwipe = () => {
      focusSwipeStartRef.current = null;
      applySwipeVisual(0, false);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        resetSwipe();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target.closest('input, button, select, textarea, [data-set-row], [data-no-focus-swipe]')
      ) {
        focusSwipeStartRef.current = null;
        return;
      }
      const touch = e.touches[0];
      if (!touch) return;

      // Preserva as bordas laterais para o gesto nativo "Voltar" (iOS / Android)
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 0;
      if (touch.clientX < 24 || (viewportW > 0 && touch.clientX > viewportW - 24)) {
        focusSwipeStartRef.current = null;
        return;
      }

      focusSwipeStartRef.current = {
        touchId: touch.identifier,
        x: touch.clientX,
        y: touch.clientY,
        time: performance.now(),
        locked: null,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const start = focusSwipeStartRef.current;
      if (!start) return;
      if (e.touches.length !== 1) {
        resetSwipe();
        return;
      }
      const touch = findTouch(e.touches, start.touchId);
      if (!touch) return;

      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;

      if (start.locked === null) {
        if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
          start.locked = 'v';
          return;
        }
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.35) {
          start.locked = 'h';
        } else {
          return;
        }
      }

      if (start.locked !== 'h') return;

      // Impede o desvio vertical simultâneo do navegador enquanto o gesto lateral está engatado
      if (e.cancelable) {
        e.preventDefault();
      }

      const itemsCount = latestItemsRef.current.length;
      const safeIdx = Math.max(0, Math.min(latestFocusedIdxRef.current, Math.max(0, itemsCount - 1)));
      const atStartEdge = safeIdx === 0 && dx > 0;
      const atEndEdge = safeIdx === itemsCount - 1 && dx < 0;
      const nextOffset =
        atStartEdge || atEndEdge
          ? Math.max(-36, Math.min(36, dx * 0.24))
          : Math.max(-96, Math.min(96, dx * 0.65));
      applySwipeVisual(nextOffset, true);
    };

    const onTouchCancel = () => {
      resetSwipe();
    };

    const onTouchEnd = (e: TouchEvent) => {
      const start = focusSwipeStartRef.current;
      if (!start) return;
      const touch = findTouch(e.changedTouches, start.touchId);
      if (!touch) return;

      resetSwipe();
      if (start.locked !== 'h') return;

      const dx = touch.clientX - start.x;
      const elapsedMs = Math.max(16, performance.now() - start.time);
      const velocityPxPerSec = (Math.abs(dx) / elapsedMs) * 1000;
      const triggered = Math.abs(dx) > 54 || (Math.abs(dx) > 32 && velocityPxPerSec > 420);

      if (!triggered) return;

      const itemsCount = latestItemsRef.current.length;
      const safeIdx = Math.max(0, Math.min(latestFocusedIdxRef.current, Math.max(0, itemsCount - 1)));
      if (dx < 0 && safeIdx < itemsCount - 1) {
        soundManager.vibrate(12);
        handleSelectExercise(safeIdx + 1);
      } else if (dx > 0 && safeIdx > 0) {
        soundManager.vibrate(12);
        handleSelectExercise(safeIdx - 1);
      }
    };

    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchCancel);
      focusSwipeStartRef.current = null;
    };
  }, [hasFocusItems, handleSelectExercise]);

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
            const prevIdx = latestFocusedIdxRef.current;
            if (nextIncompleteIdx !== prevIdx) {
              setFocusSlideDirection(nextIncompleteIdx > prevIdx ? 'right' : 'left');
            }
            latestFocusedIdxRef.current = nextIncompleteIdx;
            setFocusedExerciseIdx(nextIncompleteIdx);
            if (latestViewModeRef.current === 'list') {
              scrollToExerciseCard(nextIncompleteIdx);
            } else {
              exerciseNavRef.current?.scrollIntoView({
                behavior: getPreferredScrollBehavior(),
                block: 'nearest',
              });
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
      setDropTargetIdx(null);
    },
    [draggingIdx, performReorder]
  );

  const handleDragEndCard = useCallback(() => {
    setHoldingIdx(null);
    setDraggingIdx(null);
    setDropTargetIdx(null);
  }, []);

  // Pointer Long Press on Drag Handle (180ms hold delay para resposta ágil, imediata e suave)
  const HOLD_TO_DRAG_DELAY_MS = 180;
  const HOLD_MOVE_TOLERANCE_PX = 16;

  const handlePointerDownDragHandle = useCallback(
    (startIdx: number, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      const activePointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      let dragUnlocked = false;
      let latestTarget = startIdx;
      let draggedCardEl: HTMLElement | null = null;
      let pendingMoveCoords: { clientX: number; clientY: number } | null = null;
      let dragRafId: number | null = null;

      soundManager.vibrate(15);
      setHoldingIdx(startIdx);

      const resetDraggedCardStyle = () => {
        if (draggedCardEl) {
          draggedCardEl.style.transform = '';
          draggedCardEl.style.willChange = '';
          draggedCardEl = null;
        }
      };

      const holdTimer = window.setTimeout(() => {
        dragUnlocked = true;
        draggedCardEl = document.getElementById(`exercise-card-${startIdx}`);
        if (draggedCardEl) {
          draggedCardEl.style.willChange = 'transform';
          draggedCardEl.style.transform = 'translate3d(0, 0px, 0) scale(1.025) rotate(-0.5deg)';
        }
        setHoldingIdx(null);
        setDraggingIdx(startIdx);
        setDropTargetIdx(startIdx);
        soundManager.vibrate([25, 35]);
      }, HOLD_TO_DRAG_DELAY_MS);

      const cleanupListeners = () => {
        window.clearTimeout(holdTimer);
        if (dragRafId !== null && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(dragRafId);
          dragRafId = null;
        }
        pendingMoveCoords = null;
        resetDraggedCardStyle();
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);
        if (activeDragCleanupRef.current === cleanupListeners) {
          activeDragCleanupRef.current = null;
        }
      };

      // Limpa eventual listener anterior antes de registrar novo gesto
      if (activeDragCleanupRef.current) {
        activeDragCleanupRef.current();
      }
      activeDragCleanupRef.current = cleanupListeners;

      const processDragFrame = () => {
        dragRafId = null;
        if (!dragUnlocked || !pendingMoveCoords) return;
        const { clientX, clientY } = pendingMoveCoords;
        pendingMoveCoords = null;

        // Move o card diretamente na GPU sem re-renderizar a lista de exercícios a cada quadro
        if (!draggedCardEl) {
          draggedCardEl = document.getElementById(`exercise-card-${startIdx}`);
        }
        if (draggedCardEl) {
          const deltaY = clientY - startY;
          draggedCardEl.style.transform = `translate3d(0, ${deltaY}px, 0) scale(1.025) rotate(-0.5deg)`;
        }

        const viewportH = window.innerHeight;
        if (clientY < 90) {
          window.scrollBy({ top: -14, behavior: 'auto' });
        } else if (clientY > viewportH - 90) {
          window.scrollBy({ top: 14, behavior: 'auto' });
        }

        const elUnder = document.elementFromPoint(clientX, clientY);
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

      const handlePointerMove = (moveEvt: PointerEvent) => {
        if (moveEvt.pointerId !== activePointerId) return;
        if (!dragUnlocked) {
          const dist = Math.hypot(moveEvt.clientX - startX, moveEvt.clientY - startY);
          if (dist > HOLD_MOVE_TOLERANCE_PX) {
            cleanupListeners();
            setHoldingIdx(null);
          }
          return;
        }

        if (moveEvt.cancelable) {
          moveEvt.preventDefault();
        }

        pendingMoveCoords = { clientX: moveEvt.clientX, clientY: moveEvt.clientY };
        if (dragRafId === null) {
          if (typeof window.requestAnimationFrame === 'function') {
            dragRafId = window.requestAnimationFrame(processDragFrame);
          } else {
            processDragFrame();
          }
        }
      };

      const handlePointerUp = (upEvt: PointerEvent) => {
        if (upEvt.pointerId !== activePointerId) return;
        cleanupListeners();
        setHoldingIdx(null);
        if (dragUnlocked && latestTarget !== startIdx) {
          performReorder(startIdx, latestTarget);
        }
        setDraggingIdx(null);
        setDropTargetIdx(null);
      };

      const handlePointerCancel = (cancelEvt: PointerEvent) => {
        if (cancelEvt.pointerId !== activePointerId) return;
        cleanupListeners();
        setHoldingIdx(null);
        setDraggingIdx(null);
        setDropTargetIdx(null);
      };

      window.addEventListener('pointermove', handlePointerMove, { passive: false });
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
    },
    [performReorder]
  );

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

  // Screen Wake Lock API & Keep-Alive (usando token dedicado para não conflitar com RestTimerDock)
  useEffect(() => {
    wakeLockManager.request('active_workout').catch(() => {});
    const unbind = wakeLockManager.bindVisibilityListener();
    return () => {
      unbind();
      wakeLockManager.release('active_workout').catch(() => {});
    };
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

  // Pré-indexa as séries de referência anteriores por exercício (evita varrer sessions/history a cada digitação de carga/reps)
  const referenceSetsByItemIndex = useMemo(() => {
    return workoutItems.map((item) => {
      let latestTs = -Infinity;
      let latestNonWarmup: { weight: number; reps: number }[] | null = null;
      const targetNameLower = (item.exercise.name || '').trim().toLowerCase();

      for (const sess of sessions) {
        const found = (sess.completedExercises || []).find(
          (ce) =>
            (ce.exerciseId && ce.exerciseId === item.exercise.id) ||
            (Boolean(targetNameLower) && (ce.name || '').trim().toLowerCase() === targetNameLower)
        );
        if (found && Array.isArray(found.sets) && found.sets.length > 0) {
          const nonWarmup = found.sets.filter((st) => st.setType !== 'warmup');
          if (nonWarmup.length > 0) {
            const parsedTs = sess.date ? Date.parse(sess.date) : NaN;
            const ts = Number.isFinite(parsedTs) ? parsedTs : 0;
            if (!latestNonWarmup || ts > latestTs) {
              latestTs = ts;
              latestNonWarmup = nonWarmup;
            }
          }
        }
      }

      if (latestNonWarmup) {
        return latestNonWarmup;
      }

      const histWorkingSets: { weight: number; reps: number }[] = [];
      const prefix = `${item.exercise.id}_`;
      const matchedEntries = Object.entries(history)
        .filter(([k, v]) => k.startsWith(prefix) && /^\d+$/.test(k.slice(prefix.length)) && v?.setType !== 'warmup')
        .sort((a, b) => parseInt(a[0].slice(prefix.length), 10) - parseInt(b[0].slice(prefix.length), 10));
      for (const [, entry] of matchedEntries) {
        histWorkingSets.push({
          weight: parseDecimalNumber(entry.weight) || 0,
          reps: parseInt(entry.reps || '0', 10) || 0,
        });
      }
      return histWorkingSets;
    });
  }, [workoutItems, history, sessions]);

  // Contagem de séries efetivas que superaram carga/volume anterior (ignora aquecimentos)
  const beatenSetsCount = useMemo(() => {
    let count = 0;
    workoutItems.forEach((item, idx) => {
      const isBodyweight = isBodyweightExercise(item.exercise);
      const referenceSets = referenceSetsByItemIndex[idx] || [];
      let workingOrdinal = 0;

      for (let s = 1; s <= item.sets; s++) {
        const log = getWorkoutSetLog(logs, item, s, workoutItems);
        if (log?.setType === 'warmup') continue;

        const refSet = referenceSets[workingOrdinal];
        workingOrdinal++;
        if (!refSet) continue;

        const currW = parseDecimalNumber(log?.weight) || 0;
        const currR = parseInt(log?.reps || '0', 10) || 0;
        const currVol = currW * currR;
        const histW = refSet.weight || 0;
        const histR = refSet.reps || 0;
        const histVol = histW * histR;

        const hasValidHistory = histR > 0 && (histW > 0 || isBodyweight);
        const hasValidCurrent = currR > 0 && (currW > 0 || isBodyweight);

        if (hasValidHistory && hasValidCurrent && (log?.done || currW > 0 || (isBodyweight && currR > 0))) {
          if (currW > histW || currVol > histVol || (currW === histW && currR > histR)) {
            count++;
          }
        }
      }
    });
    return count;
  }, [workoutItems, logs, referenceSetsByItemIndex]);

  const progressPercent = totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;

  return (
    <div className="space-y-2.5 sm:space-y-4 animate-fadeIn pb-[max(9.5rem,calc(8rem+env(safe-area-inset-bottom)))] sm:pb-32 w-full max-w-4xl mx-auto min-w-0 touch-pan-y">
      {/* 1. Header do Treino Ativo (unificado no mobile com Som, Notas e Ferramentas) */}
      <WorkoutHeaderBar
        routine={routine}
        onBackToList={onBackToList}
        startedAt={startedAt}
        completedSets={completedSets}
        totalSets={totalSets}
        progressPercent={progressPercent}
        localNotes={localNotes}
        notesSaveStatus={notesSaveStatus}
        onNotesChange={handleNotesChange}
        onNotesBlur={handleNotesBlur}
        beatenSetsCount={beatenSetsCount}
        onFinishSession={handleFinishSessionSafely}
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        activePhase={activePhase}
        onSelectPeriodizationStrategy={
          !isEssential && onSelectPeriodizationStrategy ? handleSelectPhase : undefined
        }
        onOpenMobility={() => setIsMobilityOpen(true)}
        onOpenAddExercise={onOpenAddExercise}
      />

      {/* 2. Barra de Ações Rápidas */}
      <WorkoutToolbar
        workoutItemsCount={workoutItems.length}
        activePhase={activePhase}
        onSelectPeriodizationStrategy={
          !isEssential && onSelectPeriodizationStrategy ? handleSelectPhase : undefined
        }
        onOpenMobility={() => setIsMobilityOpen(true)}
        onOpenAddExercise={onOpenAddExercise}
      />

      {/* 2.5 Navegação Horizontal Rápida + Seletor 1 por vez / Lista */}
      {workoutItems.length > 0 && (
        <div ref={exerciseNavRef} className="scroll-mt-[calc(4rem+env(safe-area-inset-top))]">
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
        const slideAnimClass =
          focusSlideDirection === 'right'
            ? 'animate-focus-slide-right'
            : focusSlideDirection === 'left'
              ? 'animate-focus-slide-left'
              : '';
        return (
          <div
            ref={focusSwipeContainerRef}
            className="space-y-3 overflow-x-clip"
          >
            <div
              ref={focusSwipeSurfaceRef}
              className="transition-[transform,opacity] duration-200 ease-out"
            >
              <div
                key={focusedItem.id}
                className={slideAnimClass}
                onAnimationEnd={() => setFocusSlideDirection(null)}
              >
                <MemoizedWorkoutItemRow
                  item={focusedItem}
                  allWorkoutItems={workoutItems}
                  index={safeIdx}
                  totalItems={workoutItems.length}
                  logs={logs}
                  history={history}
                  sessions={sessions}
                  isDragging={draggingIdx === safeIdx}
                  dragOffsetY={0}
                  isHoldingDrag={holdingIdx === safeIdx}
                  isDropTarget={dropTargetIdx === safeIdx && draggingIdx !== safeIdx}
                  hideDragHandle={true}
                  disableCardSwipeDelete={true}
                  onMoveUp={handleMoveUpWithFocus}
                  onMoveDown={handleMoveDownWithFocus}
                  onDeleteExercise={onDeleteExercise}
                  onUpdateLog={onUpdateLog}
                  onUpdateSetType={onUpdateSetType}
                  onToggleSuperset={onToggleSuperset}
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
              </div>
            </div>

            {focusedItem.supersetGroup && (() => {
              const partners = workoutItems
                .map((it, idx) => ({ it, idx }))
                .filter(({ it, idx }) => it.supersetGroup === focusedItem.supersetGroup && idx !== safeIdx);
              if (partners.length === 0) return null;
              const nextPartner = partners.find((p) => p.idx > safeIdx) || partners[0];
              return (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.vibrate(14);
                    handleSelectExercise(nextPartner.idx);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl bg-violet-500/12 hover:bg-violet-500/20 border border-violet-500/35 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer active:scale-[0.99] touch-manipulation"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Link2 className="w-4 h-4 text-violet-400 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold text-violet-300 block leading-tight">
                        {tr(`Supersérie ${focusedItem.supersetGroup}`, `Superset ${focusedItem.supersetGroup}`, `Superserie ${focusedItem.supersetGroup}`)}
                      </span>
                      <span className="text-xs font-bold text-white truncate block">
                        {nextPartner.idx + 1}. {nextPartner.it.exercise.name}
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-violet-300 shrink-0">
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              );
            })()}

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
          {workoutItems.map((item, index) => {
            const nextItem = workoutItems[index + 1];
            const isLinkedToNext = Boolean(
              item.supersetGroup && nextItem?.supersetGroup === item.supersetGroup
            );
            return (
              <React.Fragment key={item.id}>
                <MemoizedWorkoutItemRow
                  item={item}
                  allWorkoutItems={workoutItems}
                  index={index}
                  totalItems={workoutItems.length}
                  logs={logs}
                  history={history}
                  sessions={sessions}
                  isDragging={draggingIdx === index}
                  dragOffsetY={0}
                  isHoldingDrag={holdingIdx === index}
                  isDropTarget={dropTargetIdx === index && draggingIdx !== index}
                  onMoveUp={handleMoveUpWithFocus}
                  onMoveDown={handleMoveDownWithFocus}
                  onDeleteExercise={onDeleteExercise}
                  onUpdateLog={onUpdateLog}
                  onUpdateSetType={onUpdateSetType}
                  onToggleSuperset={onToggleSuperset}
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
                {isLinkedToNext && (
                  <div className="-my-1.5 flex items-center justify-center gap-1.5 py-0.5 text-[11px] font-bold text-violet-300 select-none">
                    <span className="h-3 w-0.5 rounded-full bg-violet-500/60" />
                    <Link2 className="w-3.5 h-3.5 text-violet-400" />
                    <span>{tr(`Supersérie ${item.supersetGroup}`, `Superset ${item.supersetGroup}`, `Superserie ${item.supersetGroup}`)}</span>
                    <span className="h-3 w-0.5 rounded-full bg-violet-500/60" />
                  </div>
                )}
              </React.Fragment>
            );
          })}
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
            workoutItems={workoutItems}
            routineTitle={routine.name}
          />
        </Suspense>
      )}
    </div>
  );
};
