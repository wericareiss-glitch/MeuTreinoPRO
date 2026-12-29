/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  dismissToast,
  getCurrentToast,
  pauseToastTimer,
  resumeToastTimer,
  subscribeToToast,
} from '../../utils/toastManager';
import { soundManager } from '../../utils/audio';

const SWIPE_DISMISS_DISTANCE_PX = 28;
const SWIPE_DISMISS_VELOCITY_PX_PER_SEC = 320;
const SWIPE_DISMISS_MIN_VELOCITY_PX = 14;

export const ToastHost: React.FC = React.memo(() => {
  const toast = useSyncExternalStore(subscribeToToast, getCurrentToast, () => null);

  const toastRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const buttonPointerIdRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const latestDragYRef = useRef(0);
  const dragRafIdRef = useRef<number | null>(null);
  const snapBackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelDragRaf = () => {
    if (dragRafIdRef.current !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(dragRafIdRef.current);
      dragRafIdRef.current = null;
    }
  };

  const clearSnapBackTimer = () => {
    if (snapBackTimerRef.current !== null) {
      clearTimeout(snapBackTimerRef.current);
      snapBackTimerRef.current = null;
    }
  };

  const clearToastInlineStyle = () => {
    const el = toastRef.current;
    if (!el) return;
    el.style.transform = '';
    el.style.opacity = '';
    el.style.transition = '';
    el.style.willChange = '';
  };

  const applyToastDragStyle = (dy: number, dragging: boolean) => {
    const el = toastRef.current;
    if (!el) return;
    const upwardProgress = dy < 0 ? Math.min(1, Math.abs(dy) / 72) : 0;
    el.style.willChange = dragging ? 'transform, opacity' : '';
    el.style.transition = dragging
      ? 'none'
      : 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 160ms ease';
    el.style.transform = `translate3d(-50%, ${dy}px, 0)`;
    el.style.opacity = String(Math.max(0.25, 1 - upwardProgress * 0.75));
  };

  useEffect(() => {
    cancelDragRaf();
    clearSnapBackTimer();
    activePointerIdRef.current = null;
    buttonPointerIdRef.current = null;
    latestDragYRef.current = 0;
    clearToastInlineStyle();
    return () => {
      cancelDragRaf();
      clearSnapBackTimer();
    };
  }, [toast?.id]);

  if (!toast) return null;

  const isButtonTarget = (target: EventTarget | null) =>
    target instanceof Element && Boolean(target.closest('button'));

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointerIdRef.current !== null) return;

    pauseToastTimer();

    if (isButtonTarget(e.target)) {
      buttonPointerIdRef.current = e.pointerId;
      return;
    }

    clearSnapBackTimer();
    activePointerIdRef.current = e.pointerId;
    startYRef.current = e.clientY;
    startTimeRef.current = performance.now();
    latestDragYRef.current = 0;
    applyToastDragStyle(0, true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const rawDy = e.clientY - startYRef.current;
    // Livre para cima (dispensar) e leve resistência elástica para baixo
    const clampedDy = rawDy < 0 ? Math.max(-96, rawDy) : Math.min(12, rawDy * 0.22);
    latestDragYRef.current = clampedDy;

    if (dragRafIdRef.current === null) {
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        dragRafIdRef.current = window.requestAnimationFrame(() => {
          dragRafIdRef.current = null;
          if (activePointerIdRef.current !== null) {
            applyToastDragStyle(latestDragYRef.current, true);
          }
        });
      } else {
        applyToastDragStyle(clampedDy, true);
      }
    }
  };

  const releaseCapture = (el: HTMLDivElement, pointerId: number) => {
    try {
      if (el.hasPointerCapture(pointerId)) {
        el.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore synthetic release failures
    }
  };

  const snapBackAndResume = () => {
    latestDragYRef.current = 0;
    applyToastDragStyle(0, false);
    clearSnapBackTimer();
    snapBackTimerRef.current = setTimeout(() => {
      snapBackTimerRef.current = null;
      if (activePointerIdRef.current === null) {
        clearToastInlineStyle();
      }
    }, 200);
    resumeToastTimer();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null) {
      if (activePointerIdRef.current !== e.pointerId) {
        return;
      }
    } else {
      if (buttonPointerIdRef.current === e.pointerId || buttonPointerIdRef.current === null) {
        buttonPointerIdRef.current = null;
        resumeToastTimer();
      }
      return;
    }

    cancelDragRaf();
    releaseCapture(e.currentTarget, e.pointerId);
    activePointerIdRef.current = null;

    const dy = latestDragYRef.current;
    const elapsedMs = Math.max(16, performance.now() - startTimeRef.current);
    const upwardVelocity = (-dy / elapsedMs) * 1000;

    if (
      dy <= -SWIPE_DISMISS_DISTANCE_PX ||
      (dy <= -SWIPE_DISMISS_MIN_VELOCITY_PX && upwardVelocity >= SWIPE_DISMISS_VELOCITY_PX_PER_SEC)
    ) {
      soundManager.vibrate(10);
      clearToastInlineStyle();
      dismissToast();
      return;
    }

    snapBackAndResume();
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null) {
      if (activePointerIdRef.current !== e.pointerId) {
        return;
      }
      cancelDragRaf();
      releaseCapture(e.currentTarget, e.pointerId);
      activePointerIdRef.current = null;
      snapBackAndResume();
      return;
    }

    if (buttonPointerIdRef.current === e.pointerId) {
      buttonPointerIdRef.current = null;
      resumeToastTimer();
    }
  };

  return (
    <div
      ref={toastRef}
      key={toast.id}
      role="presentation"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onMouseEnter={pauseToastTimer}
      onMouseLeave={() => {
        if (activePointerIdRef.current === null) {
          resumeToastTimer();
        }
      }}
      className="fixed top-[calc(1rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[70] bg-emerald-500 text-slate-950 font-bold text-xs sm:text-sm pl-4 pr-3 py-2.5 rounded-xl shadow-xl shadow-emerald-500/25 border border-emerald-400/50 max-w-[min(calc(100vw-1.5rem),28rem)] flex items-center gap-3 animate-toastIn touch-none select-none cursor-grab active:cursor-grabbing"
    >
      <span role="status" aria-live="polite" className="line-clamp-2 break-words leading-snug">{toast.message}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            const fn = toast.onAction;
            dismissToast();
            fn?.();
          }}
          className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-slate-950/90 hover:bg-slate-950 text-emerald-300 font-black text-xs shrink-0 cursor-pointer active:scale-95 transition-transform touch-manipulation"
        >
          {toast.actionLabel}
        </button>
      )}
    </div>
  );
});
