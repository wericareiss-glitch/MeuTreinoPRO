/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { soundManager } from '../../utils/audio';

const HOLD_TO_DRAG_DELAY_MS = 180;
const HOLD_MOVE_TOLERANCE_PX = 16;

interface UseExerciseDragReorderParams {
  onReorderExercises?: (fromIdx: number, toIdx: number) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
}

export function useExerciseDragReorder({
  onReorderExercises,
  onMoveUp,
  onMoveDown,
}: UseExerciseDragReorderParams) {
  const [holdingIdx, setHoldingIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const activeDragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (activeDragCleanupRef.current) {
        activeDragCleanupRef.current();
        activeDragCleanupRef.current = null;
      }
    };
  }, []);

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

  // Pointer Long Press on Drag Handle (GPU rAF + edge auto-scroll + throttled hit-testing)
  const handlePointerDownDragHandle = useCallback(
    (startIdx: number, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      const activePointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      let startScrollY = window.scrollY;
      let dragUnlocked = false;
      let latestTarget = startIdx;
      let draggedCardEl: HTMLElement | null = null;
      let latestPointerCoords: { clientX: number; clientY: number } | null = null;
      let dragRafId: number | null = null;
      let lastHitTestAt = 0;

      soundManager.vibrate(15);
      setHoldingIdx(startIdx);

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

      const holdTimer = window.setTimeout(() => {
        dragUnlocked = true;
        startScrollY = window.scrollY;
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
        latestPointerCoords = null;
        resetDraggedCardStyle();
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);
        if (activeDragCleanupRef.current === cleanupListeners) {
          activeDragCleanupRef.current = null;
        }
      };

      if (activeDragCleanupRef.current) {
        activeDragCleanupRef.current();
      }
      activeDragCleanupRef.current = cleanupListeners;

      const processDragFrame = () => {
        dragRafId = null;
        if (!dragUnlocked || !latestPointerCoords) return;
        const { clientX, clientY } = latestPointerCoords;

        const prevScrollY = window.scrollY;
        const viewportH = window.innerHeight;
        if (clientY < 90) {
          window.scrollBy({ top: -14, behavior: 'auto' });
        } else if (clientY > viewportH - 90) {
          window.scrollBy({ top: 14, behavior: 'auto' });
        }
        const didAutoScroll = window.scrollY !== prevScrollY;

        if (!draggedCardEl) {
          draggedCardEl = document.getElementById(`exercise-card-${startIdx}`);
        }
        if (draggedCardEl) {
          const deltaY = clientY - startY + (window.scrollY - startScrollY);
          draggedCardEl.style.transform = `translate3d(0, ${deltaY}px, 0) scale(1.025) rotate(-0.5deg)`;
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

  return {
    holdingIdx,
    draggingIdx,
    dropTargetIdx,
    handleDragStartCard,
    handleDragOverCard,
    handleDropCard,
    handleDragEndCard,
    handlePointerDownDragHandle,
  };
}
