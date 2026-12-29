/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import { soundManager } from '../../utils/audio';

const SWIPE_REVEAL_WIDTH = 96;

export function useSetRowSwipe() {
  const [isSwipeRevealed, setIsSwipeRevealed] = useState<boolean>(false);
  const pointerStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    baseOffset: number;
  } | null>(null);
  const swipePointerIdRef = useRef<number | null>(null);
  const swipeSurfaceRef = useRef<HTMLDivElement | null>(null);
  const swipeActionRef = useRef<HTMLButtonElement | null>(null);
  const swipeOffsetRef = useRef<number>(0);
  const isSwipingRef = useRef<boolean>(false);
  const thresholdCrossedRef = useRef<boolean>(false);

  const applySwipeTransform = (offsetPx: number, swiping: boolean) => {
    swipeOffsetRef.current = offsetPx;
    isSwipingRef.current = swiping;
    const surface = swipeSurfaceRef.current;
    if (surface) {
      surface.style.transition = swiping
        ? 'none'
        : 'transform 260ms cubic-bezier(0.32, 0.72, 0, 1)';
      surface.style.willChange = swiping ? 'transform' : '';
      surface.style.transform = offsetPx !== 0 ? `translate3d(${offsetPx}px, 0, 0)` : '';
    }

    const actionEl = swipeActionRef.current;
    if (actionEl) {
      const progress = Math.min(1, Math.abs(offsetPx) / SWIPE_REVEAL_WIDTH);
      actionEl.style.transition = swiping
        ? 'none'
        : 'transform 260ms cubic-bezier(0.32, 0.72, 0, 1), opacity 200ms ease';
      actionEl.style.opacity = offsetPx === 0 ? '' : String(Math.min(1, 0.35 + progress * 0.65));
      actionEl.style.transform = offsetPx === 0 ? '' : `scale(${(0.8 + progress * 0.2).toFixed(3)})`;
    }
  };

  const closeSwipe = () => {
    setIsSwipeRevealed(false);
    thresholdCrossedRef.current = false;
    applySwipeTransform(0, false);
  };

  const releasePointerCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipePointerIdRef.current !== null) {
      try {
        if (e.currentTarget.hasPointerCapture?.(swipePointerIdRef.current)) {
          e.currentTarget.releasePointerCapture(swipePointerIdRef.current);
        }
      } catch {
        // Ignore release errors
      }
      swipePointerIdRef.current = null;
    }
  };

  // Swipe seguro: arrastar para a esquerda revela e trava o botão Excluir (exige toque explícito para apagar)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    if (pointerStartRef.current !== null && pointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    if ((e.target as HTMLElement).closest('input, button, select, a')) {
      return;
    }
    // Zona morta de 24px nas bordas evita conflito com o gesto nativo "Voltar" do Android/iOS
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 0;
    if (!isSwipeRevealed && (e.clientX < 24 || (viewportW > 0 && e.clientX > viewportW - 24))) {
      return;
    }
    pointerStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      baseOffset: isSwipeRevealed ? -SWIPE_REVEAL_WIDTH : 0,
    };
    swipePointerIdRef.current = null;
    isSwipingRef.current = false;
    thresholdCrossedRef.current = isSwipeRevealed;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current || pointerStartRef.current.pointerId !== e.pointerId) return;
    const diffX = e.clientX - pointerStartRef.current.x;
    const diffY = e.clientY - pointerStartRef.current.y;

    // Se o usuário estiver deslizando verticalmente antes de engatar o swipe, libera para o scroll nativo
    if (!isSwipingRef.current && Math.abs(diffY) > 8 && Math.abs(diffY) > Math.abs(diffX)) {
      pointerStartRef.current = null;
      applySwipeTransform(isSwipeRevealed ? -SWIPE_REVEAL_WIDTH : 0, false);
      return;
    }

    const wantsHorizontalSwipe =
      isSwipingRef.current ||
      (Math.abs(diffX) > 20 &&
        Math.abs(diffX) > Math.abs(diffY) * 1.8 &&
        (diffX < 0 || isSwipeRevealed));

    if (wantsHorizontalSwipe) {
      e.stopPropagation();
      if (swipePointerIdRef.current === null) {
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          swipePointerIdRef.current = e.pointerId;
        } catch {
          // Ignore environments without pointer capture
        }
      }
      const rawNext = pointerStartRef.current.baseOffset + diffX;
      // Resistência elástica suave ao puxar além da largura do botão Excluir
      const clampedOffset =
        rawNext < -SWIPE_REVEAL_WIDTH
          ? -SWIPE_REVEAL_WIDTH - Math.min(18, Math.pow(Math.abs(rawNext + SWIPE_REVEAL_WIDTH), 0.65))
          : Math.min(0, rawNext);

      if (clampedOffset <= -SWIPE_REVEAL_WIDTH / 2 && !thresholdCrossedRef.current) {
        thresholdCrossedRef.current = true;
        soundManager.vibrate(10);
      } else if (clampedOffset > -SWIPE_REVEAL_WIDTH / 2 + 12 && thresholdCrossedRef.current) {
        thresholdCrossedRef.current = false;
      }

      applySwipeTransform(clampedOffset, true);
    } else if (!isSwipingRef.current && Math.abs(diffY) > 12) {
      pointerStartRef.current = null;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartRef.current && pointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    releasePointerCapture(e);
    if (pointerStartRef.current && isSwipingRef.current) {
      e.stopPropagation();
      if (swipeOffsetRef.current <= -SWIPE_REVEAL_WIDTH / 2) {
        setIsSwipeRevealed(true);
        applySwipeTransform(-SWIPE_REVEAL_WIDTH, false);
        if (!thresholdCrossedRef.current) {
          soundManager.vibrate(15);
        }
      } else {
        closeSwipe();
      }
    } else if (isSwipeRevealed && pointerStartRef.current) {
      closeSwipe();
    }
    pointerStartRef.current = null;
    isSwipingRef.current = false;
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartRef.current && pointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    releasePointerCapture(e);
    pointerStartRef.current = null;
    applySwipeTransform(isSwipeRevealed ? -SWIPE_REVEAL_WIDTH : 0, false);
  };

  return {
    swipeSurfaceRef,
    swipeActionRef,
    closeSwipe,
    swipeHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onLostPointerCapture: handlePointerCancel,
    },
  };
}
