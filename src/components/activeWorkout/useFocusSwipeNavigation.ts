/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { WorkoutItem } from '../../types/workout';
import { soundManager } from '../../utils/audio';

interface UseFocusSwipeNavigationParams {
  hasFocusItems: boolean;
  latestItemsRef: React.RefObject<WorkoutItem[]>;
  latestFocusedIdxRef: React.RefObject<number>;
  onSelectExercise: (idx: number) => void;
}

export function useFocusSwipeNavigation({
  hasFocusItems,
  latestItemsRef,
  latestFocusedIdxRef,
  onSelectExercise,
}: UseFocusSwipeNavigationParams) {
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

  const resetFocusSwipeSurface = useCallback(() => {
    setFocusSlideDirection(null);
    if (focusSwipeSurfaceRef.current) {
      focusSwipeSurfaceRef.current.style.transition = '';
      focusSwipeSurfaceRef.current.style.willChange = '';
      focusSwipeSurfaceRef.current.style.transform = '';
      focusSwipeSurfaceRef.current.style.opacity = '';
    }
  }, []);

  // Trava nativa de eixo horizontal no Modo Foco: evita rolagem vertical diagonal no iOS/Android
  // enquanto o atleta desliza lateralmente entre exercícios.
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
        onSelectExercise(safeIdx + 1);
      } else if (dx > 0 && safeIdx > 0) {
        soundManager.vibrate(12);
        onSelectExercise(safeIdx - 1);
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
  }, [hasFocusItems, latestFocusedIdxRef, latestItemsRef, onSelectExercise]);

  return {
    focusSwipeContainerRef,
    focusSwipeSurfaceRef,
    focusSlideDirection,
    setFocusSlideDirection,
    resetFocusSwipeSurface,
  };
}
