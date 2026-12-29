/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { soundManager } from '../../utils/audio';

interface UseCardSwipeToDeleteParams {
  index: number;
  disableCardSwipeDelete: boolean;
  onDeleteExercise?: (index: number) => void;
  onBeforeDelete?: () => void;
}

export function useCardSwipeToDelete({
  index,
  disableCardSwipeDelete,
  onDeleteExercise,
  onBeforeDelete,
}: UseCardSwipeToDeleteParams) {
  const [isCardSwipeArmed, setIsCardSwipeArmed] = useState<boolean>(false);
  const [isExiting, setIsExiting] = useState<boolean>(false);
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<'card' | 'last_set' | null>(null);
  const cardSurfaceRef = useRef<HTMLDivElement | null>(null);
  const cardSwipeOffsetRef = useRef<number>(0);
  const isCardSwipingRef = useRef<boolean>(false);
  const cardPointerStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const cardSwipePointerIdRef = useRef<number | null>(null);
  const isDeletedRef = useRef<boolean>(false);
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) {
        clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = null;
      }
    };
  }, []);

  const triggerSmoothDelete = useCallback(() => {
    if (!onDeleteExercise || isExiting) return;
    isDeletedRef.current = true;
    onBeforeDelete?.();
    setIsExiting(true);
    soundManager.vibrate(35);
    if (deleteTimerRef.current) {
      clearTimeout(deleteTimerRef.current);
    }
    deleteTimerRef.current = setTimeout(() => {
      deleteTimerRef.current = null;
      onDeleteExercise(index);
    }, 320);
  }, [index, isExiting, onBeforeDelete, onDeleteExercise]);

  const applyCardSwipe = useCallback((offsetPx: number, swiping: boolean) => {
    cardSwipeOffsetRef.current = offsetPx;
    isCardSwipingRef.current = swiping;
    const armed = offsetPx <= -85;
    setIsCardSwipeArmed((prev) => (prev === armed ? prev : armed));
    const el = cardSurfaceRef.current;
    if (!el) return;
    el.style.transition = swiping
      ? 'none'
      : 'transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.28s ease';
    el.style.willChange = swiping ? 'transform' : '';
    el.style.transform = offsetPx !== 0 ? `translate3d(${offsetPx}px, 0, 0)` : '';
  }, []);

  const requestCardDeleteConfirmation = useCallback(() => {
    cardPointerStartRef.current = null;
    cardSwipePointerIdRef.current = null;
    applyCardSwipe(0, false);
    if (!onDeleteExercise || isExiting) return;
    soundManager.vibrate(20);
    setConfirmDeleteMode('card');
  }, [applyCardSwipe, isExiting, onDeleteExercise]);

  const releaseCardPointerCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardSwipePointerIdRef.current !== null) {
      try {
        if (e.currentTarget.hasPointerCapture?.(cardSwipePointerIdRef.current)) {
          e.currentTarget.releasePointerCapture(cardSwipePointerIdRef.current);
        }
      } catch {
        // Ignore release errors
      }
      cardSwipePointerIdRef.current = null;
    }
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disableCardSwipeDelete || !onDeleteExercise) {
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    if (cardPointerStartRef.current !== null && cardPointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    // Evita conflito com gesto nativo "Voltar" nas bordas laterais do Android / iOS
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 0;
    if (e.clientX < 24 || (viewportW > 0 && e.clientX > viewportW - 24)) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('input, button, select, a, [data-set-row], .drag-handle-touch, .set-table-container, .set-row')) {
      return;
    }
    cardPointerStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
    cardSwipePointerIdRef.current = null;
    isCardSwipingRef.current = false;
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cardPointerStartRef.current || cardPointerStartRef.current.pointerId !== e.pointerId || isExiting) return;
    const diffX = e.clientX - cardPointerStartRef.current.x;
    const diffY = e.clientY - cardPointerStartRef.current.y;

    // Alta precisão para não ativar acidentalmente ao rolar a página verticalmente
    if (isCardSwipingRef.current || (diffX < -25 && Math.abs(diffX) > Math.abs(diffY) * 1.8)) {
      if (cardSwipePointerIdRef.current === null) {
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          cardSwipePointerIdRef.current = e.pointerId;
        } catch {
          // Ignore environments without pointer capture
        }
      }
      applyCardSwipe(Math.max(-140, Math.min(0, diffX)), true);
    } else if (!isCardSwipingRef.current && Math.abs(diffY) > 12) {
      cardPointerStartRef.current = null;
    }
  };

  const handleCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardPointerStartRef.current && cardPointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    releaseCardPointerCapture(e);
    if (cardPointerStartRef.current && isCardSwipingRef.current && !isExiting) {
      if (cardSwipeOffsetRef.current <= -85) {
        requestCardDeleteConfirmation();
        return;
      }
    }
    cardPointerStartRef.current = null;
    applyCardSwipe(0, false);
  };

  const handleCardPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardPointerStartRef.current && cardPointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    releaseCardPointerCapture(e);
    cardPointerStartRef.current = null;
    applyCardSwipe(0, false);
  };

  return {
    cardSurfaceRef,
    isCardSwipeArmed,
    isCardSwipingRef,
    isExiting,
    confirmDeleteMode,
    setConfirmDeleteMode,
    triggerSmoothDelete,
    requestCardDeleteConfirmation,
    handleCardPointerDown,
    handleCardPointerMove,
    handleCardPointerUp,
    handleCardPointerCancel,
  };
}
