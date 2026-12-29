/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { registerModalBackHandler } from '../../utils/mobileBackStack';
import { soundManager } from '../../utils/audio';

const CLOSE_DISTANCE_PX = 90;
const CLOSE_VELOCITY_PX_PER_SEC = 500;
const CLOSE_MIN_VELOCITY_DISTANCE_PX = 36;
const HEADER_DRAG_SLOP_PX = 8;

const BODY_DRAG_SLOP_PX = 10;

function isInteractiveDragTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  return Boolean(
    target.closest('button, a, input, select, textarea, [role="button"], [role="tab"], [data-no-sheet-drag]')
  );
}

function isBodyDragExcludedTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, select, textarea, [contenteditable="true"], [role="slider"], [data-no-sheet-drag], .touch-none'
    )
  );
}

function hasScrolledVerticalAncestor(target: EventTarget | null, boundary: HTMLElement): boolean {
  let node: HTMLElement | null = target instanceof HTMLElement ? target : null;
  while (node && node !== boundary) {
    if (node.scrollTop > 1) return true;
    node = node.parentElement;
  }
  return boundary.scrollTop > 1;
}

export interface SheetDragHandleProps {
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
  /** Callback interno usado pelo ModalDragHandle para estender a zona de arraste ao cabeçalho do modal */
  onAttachHeaderDrag?: (headerEl: HTMLElement | null) => () => void;
  /** Callback interno usado pelo ModalDragHandle para permitir arrastar o corpo quando scrollTop === 0 */
  onAttachSheetBodyDrag?: (sheetEl: HTMLElement | null, handleEl: HTMLElement | null) => () => void;
}

function isTouchSheetDragAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth < 640) return true;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) {
    return true;
  }
  return false;
}

export function useSheetDragToClose(isOpen: boolean, onClose: () => void) {
  const [fallbackDragOffsetY, setFallbackDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragOffsetYRef = useRef<number>(0);
  const sheetElRef = useRef<HTMLElement | null>(null);
  const backdropElRef = useRef<HTMLElement | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartXRef = useRef<number>(0);
  const dragStartTimeRef = useRef<number>(0);
  const activePointerIdRef = useRef<number | null>(null);
  const activeBodyTouchIdRef = useRef<number | null>(null);
  const hapticCrossedRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);
  const pendingDeltaYRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const cancelScheduledDragFrame = () => {
    pendingDeltaYRef.current = null;
    if (
      rafIdRef.current !== null &&
      typeof window !== 'undefined' &&
      typeof window.cancelAnimationFrame === 'function'
    ) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  };

  const setDraggingStateIfNeeded = (dragging: boolean) => {
    if (!sheetElRef.current) {
      setIsDragging(dragging);
    }
  };

  const applyDragStyles = (deltaY: number, dragging: boolean) => {
    dragOffsetYRef.current = deltaY;
    const sheet = sheetElRef.current;
    if (!sheet) {
      setFallbackDragOffsetY(deltaY);
      return;
    }

    const progress = deltaY > 0 ? Math.min(1, deltaY / 320) : 0;
    if (dragging) {
      sheet.style.animation = 'none';
    }
    sheet.style.willChange = dragging ? 'transform' : '';
    sheet.style.transition = dragging
      ? 'none'
      : 'transform 280ms cubic-bezier(0.32, 0.72, 0, 1), opacity 200ms ease';
    sheet.style.transform = deltaY !== 0 ? `translate3d(0, ${deltaY}px, 0)` : '';
    sheet.style.opacity = deltaY > 0 ? String(Math.max(0.84, 1 - progress * 0.16)) : '';

    const backdrop = backdropElRef.current;
    if (backdrop) {
      const backdropStyleObj = backdrop.style as CSSStyleDeclaration & {
        webkitBackdropFilter?: string;
      };
      backdrop.style.transition = dragging ? 'none' : 'opacity 240ms cubic-bezier(0.32, 0.72, 0, 1)';
      backdrop.style.opacity = deltaY > 0 ? String(Math.max(0.2, 1 - progress * 0.8)) : '';
      backdrop.style.backdropFilter = dragging ? 'none' : '';
      backdropStyleObj.webkitBackdropFilter = dragging ? 'none' : '';
    }
  };

  // Integra automaticamente o botão/gesto "Voltar" nativo do Android para fechar o sheet
  useEffect(() => {
    if (!isOpen) return;
    return registerModalBackHandler(() => onCloseRef.current());
  }, [isOpen]);

  useEffect(() => {
    return () => {
      cancelScheduledDragFrame();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      cancelScheduledDragFrame();
      applyDragStyles(0, false);
      setFallbackDragOffsetY(0);
      setIsDragging(false);
      dragStartYRef.current = null;
      activePointerIdRef.current = null;
      activeBodyTouchIdRef.current = null;
      hapticCrossedRef.current = false;
    }
  }, [isOpen]);

  const updateDragDelta = (deltaY: number) => {
    if (deltaY >= CLOSE_DISTANCE_PX && !hapticCrossedRef.current) {
      hapticCrossedRef.current = true;
      soundManager.vibrate(12);
    } else if (deltaY < CLOSE_DISTANCE_PX - 18 && hapticCrossedRef.current) {
      hapticCrossedRef.current = false;
    }

    if (
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      applyDragStyles(deltaY, true);
      return;
    }

    // Leading-edge rAF coalescing: zero initial latency, max 1 DOM write per frame on 120Hz screens
    if (rafIdRef.current === null) {
      applyDragStyles(deltaY, true);
      if (deltaY === 0) {
        return;
      }
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (pendingDeltaYRef.current !== null) {
          const nextDelta = pendingDeltaYRef.current;
          pendingDeltaYRef.current = null;
          applyDragStyles(nextDelta, true);
        }
      });
    } else {
      pendingDeltaYRef.current = deltaY;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointerIdRef.current !== null || activeBodyTouchIdRef.current !== null) return;
    activePointerIdRef.current = e.pointerId;
    dragStartYRef.current = e.clientY;
    dragStartXRef.current = e.clientX;
    dragStartTimeRef.current = performance.now();
    hapticCrossedRef.current = false;
    setDraggingStateIfNeeded(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture may fail in synthetic events
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null || activePointerIdRef.current !== e.pointerId) return;
    const rawDeltaY = e.clientY - dragStartYRef.current;
    // Resistência elástica sutil ao puxar para cima (sensação de sheet nativo iOS)
    const deltaY = rawDeltaY >= 0 ? rawDeltaY : -Math.min(10, Math.pow(Math.abs(rawDeltaY), 0.65));
    updateDragDelta(deltaY);
  };

  const releaseCaptureSafely = (target: Element, pointerId: number) => {
    try {
      if (target.hasPointerCapture(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore synthetic event release errors
    }
  };

  const completeDragAt = (clientY: number) => {
    if (dragStartYRef.current === null) return;
    const deltaY = Math.max(0, clientY - dragStartYRef.current);
    const elapsedMs = Math.max(16, performance.now() - dragStartTimeRef.current);
    const velocityPxPerSec = (deltaY / elapsedMs) * 1000;

    cancelScheduledDragFrame();
    dragStartYRef.current = null;
    activePointerIdRef.current = null;
    activeBodyTouchIdRef.current = null;
    hapticCrossedRef.current = false;
    applyDragStyles(0, false);
    setDraggingStateIfNeeded(false);

    if (
      deltaY > CLOSE_DISTANCE_PX ||
      (deltaY > CLOSE_MIN_VELOCITY_DISTANCE_PX && velocityPxPerSec > CLOSE_VELOCITY_PX_PER_SEC)
    ) {
      onCloseRef.current();
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null || activePointerIdRef.current !== e.pointerId) return;
    releaseCaptureSafely(e.currentTarget, e.pointerId);
    completeDragAt(e.clientY);
  };

  const cancelDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) return;
    releaseCaptureSafely(e.currentTarget, e.pointerId);
    cancelScheduledDragFrame();
    dragStartYRef.current = null;
    activePointerIdRef.current = null;
    hapticCrossedRef.current = false;
    applyDragStyles(0, false);
    setDraggingStateIfNeeded(false);
  };

  // Permite arrastar para fechar a partir de toda a área de cabeçalho do sheet no mobile (retrato e paisagem)
  const onAttachHeaderDrag = (headerEl: HTMLElement | null): (() => void) => {
    if (!headerEl || typeof window === 'undefined') return () => {};
    let pendingId: number | null = null;
    let startX = 0;
    let startY = 0;
    let engaged = false;

    const onDown = (e: PointerEvent) => {
      if (!isTouchSheetDragAllowed()) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (
        activePointerIdRef.current !== null ||
        activeBodyTouchIdRef.current !== null ||
        pendingId !== null
      ) {
        return;
      }
      if (isInteractiveDragTarget(e.target)) return;
      pendingId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      engaged = false;
    };

    const onMove = (e: PointerEvent) => {
      if (pendingId !== e.pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!engaged) {
        // Se for gesto horizontal (ex.: abas/scroll lateral), cancela imediatamente
        if (Math.abs(dx) > HEADER_DRAG_SLOP_PX && Math.abs(dx) >= Math.abs(dy)) {
          pendingId = null;
          return;
        }
        if (dy <= HEADER_DRAG_SLOP_PX) return;
        engaged = true;
        activePointerIdRef.current = e.pointerId;
        dragStartYRef.current = startY;
        dragStartXRef.current = startX;
        dragStartTimeRef.current = performance.now();
        hapticCrossedRef.current = false;
        setDraggingStateIfNeeded(true);
        try {
          headerEl.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors
        }
      }

      const deltaY = Math.max(0, e.clientY - startY);
      updateDragDelta(deltaY);
    };

    const onUp = (e: PointerEvent) => {
      if (pendingId !== e.pointerId) return;
      pendingId = null;
      if (engaged) {
        engaged = false;
        releaseCaptureSafely(headerEl, e.pointerId);
        completeDragAt(e.clientY);
      }
    };

    const onCancel = (e: PointerEvent) => {
      if (pendingId !== e.pointerId) return;
      pendingId = null;
      if (engaged) {
        engaged = false;
        releaseCaptureSafely(headerEl, e.pointerId);
        cancelScheduledDragFrame();
        dragStartYRef.current = null;
        activePointerIdRef.current = null;
        hapticCrossedRef.current = false;
        applyDragStyles(0, false);
        setDraggingStateIfNeeded(false);
      }
    };

    headerEl.addEventListener('pointerdown', onDown);
    headerEl.addEventListener('pointermove', onMove);
    headerEl.addEventListener('pointerup', onUp);
    headerEl.addEventListener('pointercancel', onCancel);

    return () => {
      headerEl.removeEventListener('pointerdown', onDown);
      headerEl.removeEventListener('pointermove', onMove);
      headerEl.removeEventListener('pointerup', onUp);
      headerEl.removeEventListener('pointercancel', onCancel);
    };
  };

  // Permite puxar para fechar de qualquer área do corpo quando o scroll já estiver no topo (scrollTop === 0)
  const onAttachSheetBodyDrag = (
    sheetEl: HTMLElement | null,
    handleEl: HTMLElement | null
  ): (() => void) => {
    if (!sheetEl || typeof window === 'undefined') return () => {};
    sheetElRef.current = sheetEl;
    const prevSibling = sheetEl.previousElementSibling;
    backdropElRef.current =
      prevSibling instanceof HTMLElement &&
      prevSibling.getAttribute('aria-hidden') === 'true' &&
      prevSibling.classList.contains('fixed')
        ? prevSibling
        : null;

    let trackingTouchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let originTarget: EventTarget | null = null;
    let state: 'idle' | 'pending' | 'engaged' | 'aborted' = 'idle';

    const findTouch = (list: TouchList, id: number): Touch | null => {
      for (let i = 0; i < list.length; i += 1) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
    };

    const resetBodyGesture = () => {
      trackingTouchId = null;
      originTarget = null;
      state = 'idle';
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!isTouchSheetDragAllowed()) return;
      if (e.touches.length !== 1) {
        resetBodyGesture();
        return;
      }
      if (activePointerIdRef.current !== null || activeBodyTouchIdRef.current !== null) return;
      const targetNode = e.target instanceof Node ? e.target : null;
      // Alça superior e cabeçalho já têm seus próprios listeners
      const headerEl = handleEl?.nextElementSibling ?? null;
      if (handleEl && targetNode && handleEl.contains(targetNode)) return;
      if (headerEl && targetNode && headerEl.contains(targetNode)) return;
      if (isBodyDragExcludedTarget(e.target)) return;
      if (hasScrolledVerticalAncestor(e.target, sheetEl)) return;

      const touch = e.touches[0];
      if (!touch) return;
      trackingTouchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      originTarget = e.target;
      state = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (trackingTouchId === null || state === 'idle' || state === 'aborted') return;
      if (e.touches.length !== 1) {
        if (state === 'engaged') {
          cancelScheduledDragFrame();
          dragStartYRef.current = null;
          activeBodyTouchIdRef.current = null;
          hapticCrossedRef.current = false;
          applyDragStyles(0, false);
          setDraggingStateIfNeeded(false);
        }
        resetBodyGesture();
        return;
      }
      const touch = findTouch(e.touches, trackingTouchId);
      if (!touch) return;

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (state === 'pending') {
        // Gesto horizontal ou rolagem para baixo no conteúdo: libera 100% pro navegador
        if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy)) {
          state = 'aborted';
          return;
        }
        if (dy < -6) {
          state = 'aborted';
          return;
        }
        if (hasScrolledVerticalAncestor(originTarget, sheetEl)) {
          state = 'aborted';
          return;
        }
        if (dy <= BODY_DRAG_SLOP_PX || dy <= Math.abs(dx) * 1.3) {
          return;
        }

        // Engata o arraste de fechamento sem salto brusco inicial
        state = 'engaged';
        activeBodyTouchIdRef.current = trackingTouchId;
        dragStartYRef.current = touch.clientY;
        dragStartXRef.current = touch.clientX;
        dragStartTimeRef.current = performance.now();
        hapticCrossedRef.current = false;
        setDraggingStateIfNeeded(true);
      }

      if (state === 'engaged') {
        if (e.cancelable) {
          e.preventDefault();
        }
        const originY = dragStartYRef.current ?? startY;
        const deltaY = Math.max(0, touch.clientY - originY);
        updateDragDelta(deltaY);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (trackingTouchId === null) return;
      const touch = findTouch(e.changedTouches, trackingTouchId);
      if (!touch) return;
      const wasEngaged = state === 'engaged';
      resetBodyGesture();
      if (wasEngaged) {
        completeDragAt(touch.clientY);
      }
    };

    const onTouchCancel = (e: TouchEvent) => {
      if (trackingTouchId === null) return;
      const touch = findTouch(e.changedTouches, trackingTouchId);
      if (!touch && e.touches.length > 0) return;
      const wasEngaged = state === 'engaged';
      resetBodyGesture();
      if (wasEngaged) {
        cancelScheduledDragFrame();
        dragStartYRef.current = null;
        activeBodyTouchIdRef.current = null;
        hapticCrossedRef.current = false;
        applyDragStyles(0, false);
        setDraggingStateIfNeeded(false);
      }
    };

    sheetEl.addEventListener('touchstart', onTouchStart, { passive: true });
    sheetEl.addEventListener('touchmove', onTouchMove, { passive: false });
    sheetEl.addEventListener('touchend', onTouchEnd, { passive: true });
    sheetEl.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      sheetEl.removeEventListener('touchstart', onTouchStart);
      sheetEl.removeEventListener('touchmove', onTouchMove);
      sheetEl.removeEventListener('touchend', onTouchEnd);
      sheetEl.removeEventListener('touchcancel', onTouchCancel);
      if (sheetElRef.current === sheetEl) {
        sheetElRef.current = null;
        backdropElRef.current = null;
      }
    };
  };

  const handleProps: SheetDragHandleProps = {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: finishDrag,
    onPointerCancel: cancelDrag,
    onAttachHeaderDrag,
    onAttachSheetBodyDrag,
  };

  const dragProgress = Math.min(1, fallbackDragOffsetY / 320);

  const sheetStyle: React.CSSProperties =
    fallbackDragOffsetY > 0
      ? {
          overscrollBehavior: 'contain',
          transform: `translate3d(0, ${fallbackDragOffsetY}px, 0)`,
          opacity: Math.max(0.84, 1 - dragProgress * 0.16),
          willChange: isDragging ? 'transform' : undefined,
          transition: isDragging
            ? 'none'
            : 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 180ms ease',
        }
      : {
          overscrollBehavior: 'contain',
        };

  const backdropStyle: React.CSSProperties =
    fallbackDragOffsetY > 0
      ? {
          opacity: Math.max(0.2, 1 - dragProgress * 0.8),
          transition: isDragging ? 'none' : 'opacity 200ms ease',
        }
      : {};

  return {
    isDragging,
    dragOffsetY: dragOffsetYRef.current,
    handleProps,
    sheetStyle,
    backdropStyle,
  };
}

interface ModalDragHandleProps extends SheetDragHandleProps {
  className?: string;
}

export const ModalDragHandle: React.FC<ModalDragHandleProps> = ({
  className = '',
  onAttachHeaderDrag,
  onAttachSheetBodyDrag,
  ...pointerProps
}) => {
  const handleRef = useRef<HTMLDivElement | null>(null);
  const attachHeaderRef = useRef(onAttachHeaderDrag);
  attachHeaderRef.current = onAttachHeaderDrag;
  const attachBodyRef = useRef(onAttachSheetBodyDrag);
  attachBodyRef.current = onAttachSheetBodyDrag;

  useEffect(() => {
    const el = handleRef.current;
    if (!el) return;
    const cleanups: Array<() => void> = [];

    const nextHeader = el.nextElementSibling instanceof HTMLElement ? el.nextElementSibling : null;
    if (nextHeader && attachHeaderRef.current) {
      cleanups.push(attachHeaderRef.current(nextHeader));
    }

    const sheetContainer = el.parentElement instanceof HTMLElement ? el.parentElement : null;
    if (sheetContainer && attachBodyRef.current) {
      cleanups.push(attachBodyRef.current(sheetContainer, el));
    }

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, []);

  return (
    <div
      ref={handleRef}
      {...pointerProps}
      aria-hidden="true"
      className={`pt-3 pb-2.5 flex justify-center cursor-grab active:cursor-grabbing touch-none select-none shrink-0 sm:hidden ${className}`}
    >
      <div className="w-11 h-1.5 rounded-full bg-slate-500/50" />
    </div>
  );
};
