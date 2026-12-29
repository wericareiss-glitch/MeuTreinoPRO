/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GeneratedWorkoutRoutine } from '../../types/workout';
import { soundManager } from '../../utils/audio';
import { RoutineVisualEntry } from './types';

const HOLD_TO_DRAG_DELAY_MS = 180;
const HOLD_MOVE_TOLERANCE_PX = 16;

interface UseRoutineDragReorderParams {
  routines: GeneratedWorkoutRoutine[];
  filteredEntries: RoutineVisualEntry[];
  outerListRef: React.RefObject<HTMLDivElement | null>;
  onReorderRoutines?: (fromIndex: number, toIndex: number) => void;
}

export function useRoutineDragReorder({
  routines,
  filteredEntries,
  outerListRef,
  onReorderRoutines,
}: UseRoutineDragReorderParams) {
  const [holdingIdx, setHoldingIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const activeDragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  const handleReorderVisualCards = useCallback(
    (fromVisualIdx: number, toVisualIdx: number) => {
      if (fromVisualIdx === toVisualIdx || !onReorderRoutines) return;
      const fromRoutine = filteredEntries[fromVisualIdx]?.routine;
      const toRoutine = filteredEntries[toVisualIdx]?.routine;
      if (!fromRoutine || !toRoutine) return;

      const fromOriginalIdx = routines.findIndex((r) => r.id === fromRoutine.id);
      const toOriginalIdx = routines.findIndex((r) => r.id === toRoutine.id);

      if (fromOriginalIdx >= 0 && toOriginalIdx >= 0 && fromOriginalIdx !== toOriginalIdx) {
        onReorderRoutines(fromOriginalIdx, toOriginalIdx);
        soundManager.vibrate(25);
      }
    },
    [filteredEntries, routines, onReorderRoutines]
  );

  // Pointer Hold-and-Drag on Routine Card Grip Handle (180ms hold delay for fast, responsive pickup)
  const handlePointerDownRoutineHandle = useCallback(
    (startVisualIdx: number, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;

      const activePointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      let startScrollLeft = outerListRef.current?.scrollLeft ?? 0;
      let startScrollY = window.scrollY;
      let dragUnlocked = false;
      let latestTarget = startVisualIdx;
      let draggedCardEl: HTMLElement | null = null;
      let latestPointerCoords: { clientX: number; clientY: number } | null = null;
      let dragRafId: number | null = null;
      let lastHitTestAt = 0;

      const resetDraggedCardStyle = () => {
        if (draggedCardEl) {
          draggedCardEl.style.transform = '';
          draggedCardEl.style.willChange = '';
          draggedCardEl = null;
        }
      };

      const updateDropTarget = (clientX: number, clientY: number, force = false) => {
        const now = performance.now();
        if (!force && now - lastHitTestAt < 45) return;
        lastHitTestAt = now;
        const elUnder = document.elementFromPoint(clientX, clientY);
        const cardEl = elUnder?.closest('[data-routine-card-index]') as HTMLElement | null;
        if (cardEl) {
          const overIdx = parseInt(cardEl.getAttribute('data-routine-card-index') || '', 10);
          if (!isNaN(overIdx) && overIdx !== latestTarget) {
            latestTarget = overIdx;
            setDropTargetIdx(overIdx);
            soundManager.vibrate(10);
          }
        }
      };

      setHoldingIdx(startVisualIdx);

      const holdTimer = window.setTimeout(() => {
        dragUnlocked = true;
        startScrollLeft = outerListRef.current?.scrollLeft ?? 0;
        startScrollY = window.scrollY;
        draggedCardEl = document.querySelector(
          `[data-routine-card-index="${startVisualIdx}"]`
        ) as HTMLElement | null;
        if (draggedCardEl) {
          draggedCardEl.style.willChange = 'transform';
          draggedCardEl.style.transform = 'translate3d(0, 0px, 0) scale(1.025) rotate(-0.5deg)';
        }
        setHoldingIdx(null);
        setDraggingIdx(startVisualIdx);
        setDropTargetIdx(startVisualIdx);
        soundManager.vibrate([20, 35, 25]);
      }, HOLD_TO_DRAG_DELAY_MS);

      const cleanupListeners = () => {
        window.clearTimeout(holdTimer);
        if (dragRafId !== null && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(dragRafId);
          dragRafId = null;
        }
        latestPointerCoords = null;
        resetDraggedCardStyle();
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);
        if (activeDragCleanupRef.current === cleanupListeners) {
          activeDragCleanupRef.current = null;
        }
      };

      const processDragFrame = () => {
        dragRafId = null;
        if (!dragUnlocked || !latestPointerCoords) return;
        const { clientX, clientY } = latestPointerCoords;

        let didAutoScroll = false;
        const carouselEl = outerListRef.current;
        if (carouselEl) {
          const prevScrollLeft = carouselEl.scrollLeft;
          const viewportW = window.innerWidth;
          if (clientX < 72) {
            carouselEl.scrollBy({ left: -14, behavior: 'auto' });
          } else if (clientX > viewportW - 72) {
            carouselEl.scrollBy({ left: 14, behavior: 'auto' });
          }
          if (carouselEl.scrollLeft !== prevScrollLeft) {
            didAutoScroll = true;
          }
        }

        const prevScrollY = window.scrollY;
        const viewportH = window.innerHeight;
        if (clientY < 80) {
          window.scrollBy({ top: -12, behavior: 'auto' });
        } else if (clientY > viewportH - 80) {
          window.scrollBy({ top: 12, behavior: 'auto' });
        }
        if (window.scrollY !== prevScrollY) {
          didAutoScroll = true;
        }

        if (!draggedCardEl) {
          draggedCardEl = document.querySelector(
            `[data-routine-card-index="${startVisualIdx}"]`
          ) as HTMLElement | null;
        }
        if (draggedCardEl) {
          const dx = clientX - startX + ((carouselEl?.scrollLeft ?? 0) - startScrollLeft);
          const dy = clientY - startY + (window.scrollY - startScrollY);
          draggedCardEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.025) rotate(-0.5deg)`;
        }

        updateDropTarget(clientX, clientY, false);

        if (didAutoScroll && typeof window.requestAnimationFrame === 'function') {
          dragRafId = window.requestAnimationFrame(processDragFrame);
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

        latestPointerCoords = { clientX: moveEvt.clientX, clientY: moveEvt.clientY };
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
        if (dragUnlocked && latestPointerCoords) {
          updateDropTarget(latestPointerCoords.clientX, latestPointerCoords.clientY, true);
        }
        cleanupListeners();
        setHoldingIdx(null);
        if (dragUnlocked && latestTarget !== startVisualIdx) {
          handleReorderVisualCards(startVisualIdx, latestTarget);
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

      activeDragCleanupRef.current = cleanupListeners;
      window.addEventListener('pointermove', handlePointerMove, { passive: false });
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
    },
    [handleReorderVisualCards, outerListRef]
  );

  const handleCardDragStart = useCallback(
    (visualIdx: number, e: React.DragEvent<HTMLDivElement>) => {
      setDraggingIdx(visualIdx);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(visualIdx));
    },
    []
  );

  const handleCardDragOver = useCallback(
    (visualIdx: number, e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDropTargetIdx((prev) => (prev === visualIdx ? prev : visualIdx));
    },
    []
  );

  const handleCardDrop = useCallback(
    (visualIdx: number, e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const fromIdx =
        draggingIdx !== null ? draggingIdx : parseInt(e.dataTransfer.getData('text/plain'), 10);
      if (!isNaN(fromIdx) && fromIdx !== visualIdx) {
        handleReorderVisualCards(fromIdx, visualIdx);
      }
      setHoldingIdx(null);
      setDraggingIdx(null);
      setDropTargetIdx(null);
    },
    [draggingIdx, handleReorderVisualCards]
  );

  const handleCardDragEnd = useCallback(() => {
    setHoldingIdx(null);
    setDraggingIdx(null);
    setDropTargetIdx(null);
  }, []);

  return {
    holdingIdx,
    draggingIdx,
    dropTargetIdx,
    handlePointerDownRoutineHandle,
    handleCardDragStart,
    handleCardDragOver,
    handleCardDrop,
    handleCardDragEnd,
  };
}
