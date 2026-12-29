/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { dismissActiveKeyboard, getPreferredScrollBehavior } from '../utils/mobileInput';

const KEYBOARD_HEIGHT_THRESHOLD_PX = 110;
const SCROLL_DISMISS_THRESHOLD_PX = 24;
const subscribers = new Set<(open: boolean) => void>();

let isKeyboardOpenState = false;
let isObserverInstalled = false;
let baselineViewportHeight = 0;
let lastOrientation = '';
let lastVvhPx: number | null = null;
let lastVvOffsetTopPx: number | null = null;
let scrollIntoViewTimer: ReturnType<typeof setTimeout> | null = null;
let focusOutTimer: ReturnType<typeof setTimeout> | null = null;
let viewportScrollRafId: number | null = null;
let viewportResizeRafId: number | null = null;

function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'hidden'].includes(type);
  }
  return false;
}

function isCoarseTouchViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
}

function getOrientationKey(): string {
  if (typeof window === 'undefined') return 'portrait';
  return window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
}

function notifySubscribers(nextOpen: boolean) {
  if (isKeyboardOpenState === nextOpen) return;
  isKeyboardOpenState = nextOpen;

  if (typeof document !== 'undefined' && document.documentElement) {
    if (nextOpen) {
      document.documentElement.setAttribute('data-keyboard-open', 'true');
    } else {
      document.documentElement.removeAttribute('data-keyboard-open');
    }
  }

  subscribers.forEach((cb) => {
    try {
      cb(nextOpen);
    } catch {
      // Ignore subscriber errors
    }
  });
}

function syncVisualViewportMetrics() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const orientation = getOrientationKey();
  const vv = window.visualViewport;
  const currentHeight = vv ? vv.height : window.innerHeight;
  const offsetTop = vv ? Math.max(0, vv.offsetTop) : 0;

  if (orientation !== lastOrientation || baselineViewportHeight === 0) {
    lastOrientation = orientation;
    baselineViewportHeight = Math.max(window.innerHeight, currentHeight);
  } else if (!isEditableElement(document.activeElement) && currentHeight > baselineViewportHeight) {
    baselineViewportHeight = currentHeight;
  }

  if (document.documentElement) {
    const roundedHeight = Math.round(currentHeight);
    const roundedOffsetTop = Math.round(offsetTop);
    if (lastVvhPx !== roundedHeight) {
      lastVvhPx = roundedHeight;
      document.documentElement.style.setProperty('--vvh', `${roundedHeight}px`);
    }
    if (lastVvOffsetTopPx !== roundedOffsetTop) {
      lastVvOffsetTopPx = roundedOffsetTop;
      document.documentElement.style.setProperty('--vv-offset-top', `${roundedOffsetTop}px`);
    }
  }

  const activeEditable = isEditableElement(document.activeElement);
  const deltaFromInner = vv ? window.innerHeight - vv.height : 0;
  const deltaFromBaseline = baselineViewportHeight - currentHeight;
  const keyboardVisible =
    isCoarseTouchViewport() &&
    activeEditable &&
    (deltaFromInner > KEYBOARD_HEIGHT_THRESHOLD_PX || deltaFromBaseline > KEYBOARD_HEIGHT_THRESHOLD_PX);

  notifySubscribers(keyboardVisible);
}

function ensureFocusedInputVisible(target: HTMLElement) {
  if (typeof window === 'undefined' || !isCoarseTouchViewport()) return;
  if (target.closest('[data-self-scroll="true"]')) return;
  if (scrollIntoViewTimer !== null) {
    clearTimeout(scrollIntoViewTimer);
  }
  // Aguarda a animação do teclado nativo no iOS/Android estabilizar antes de centralizar
  scrollIntoViewTimer = setTimeout(() => {
    scrollIntoViewTimer = null;
    if (document.activeElement !== target) return;
    const vv = window.visualViewport;
    const visibleTop = vv ? vv.offsetTop : 0;
    const visibleHeight = vv ? vv.height : window.innerHeight;
    const rect = target.getBoundingClientRect();

    const tooLow = rect.bottom > visibleTop + visibleHeight - 24;
    const tooHigh = rect.top < visibleTop + 56;
    if (tooLow || tooHigh) {
      try {
        target.scrollIntoView({
          behavior: getPreferredScrollBehavior(),
          block: 'center',
          inline: 'nearest',
        });
      } catch {
        target.scrollIntoView(false);
      }
    }
  }, 220);
}

/**
 * Instala um observador global único de `visualViewport` e foco de campos para adaptar
 * barras inferiores, bottom sheets, rolagem automática e recolhimento do teclado ao rolar listas.
 */
export function installVirtualKeyboardObserver(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  if (isObserverInstalled) {
    syncVisualViewportMetrics();
    return () => {};
  }
  isObserverInstalled = true;
  syncVisualViewportMetrics();

  let scrollDismissTouch: { id: number; startX: number; startY: number } | null = null;

  const findTouch = (list: TouchList, id: number): Touch | null => {
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].identifier === id) return list[i];
    }
    return null;
  };

  const handleTouchStart = (e: TouchEvent) => {
    if (!isCoarseTouchViewport() || e.touches.length !== 1) {
      scrollDismissTouch = null;
      return;
    }
    const active = document.activeElement;
    if (!isEditableElement(active)) {
      scrollDismissTouch = null;
      return;
    }
    const targetNode = e.target instanceof Node ? e.target : null;
    // Mantém o teclado aberto se o toque começar dentro do próprio campo ativo (ex.: textarea ou seleção)
    if (targetNode && active.contains(targetNode)) {
      scrollDismissTouch = null;
      return;
    }
    if (
      e.target instanceof Element &&
      e.target.closest('input, textarea, select, [contenteditable="true"], [data-keep-keyboard]')
    ) {
      scrollDismissTouch = null;
      return;
    }

    const touch = e.touches[0];
    if (!touch) return;
    scrollDismissTouch = {
      id: touch.identifier,
      startX: touch.clientX,
      startY: touch.clientY,
    };
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (!scrollDismissTouch || e.touches.length !== 1) return;
    const touch = findTouch(e.touches, scrollDismissTouch.id);
    if (!touch) return;

    const dx = Math.abs(touch.clientX - scrollDismissTouch.startX);
    const dy = Math.abs(touch.clientY - scrollDismissTouch.startY);
    if (dy >= SCROLL_DISMISS_THRESHOLD_PX && dy > dx * 1.35) {
      scrollDismissTouch = null;
      if (isEditableElement(document.activeElement)) {
        dismissActiveKeyboard();
      }
    }
  };

  const resetScrollDismissTouch = () => {
    scrollDismissTouch = null;
  };

  const runViewportResizeSync = () => {
    const prevOpen = isKeyboardOpenState;
    const prevVvh = lastVvhPx;
    syncVisualViewportMetrics();
    if (
      isKeyboardOpenState &&
      isEditableElement(document.activeElement) &&
      (!prevOpen || lastVvhPx !== prevVvh)
    ) {
      ensureFocusedInputVisible(document.activeElement);
    }
  };

  // Agrupa eventos contínuos de resize do visualViewport (animação do teclado) em 1 leitura por quadro
  const handleViewportResize = () => {
    if (viewportResizeRafId !== null) return;
    if (typeof window.requestAnimationFrame === 'function') {
      viewportResizeRafId = window.requestAnimationFrame(() => {
        viewportResizeRafId = null;
        runViewportResizeSync();
      });
    } else {
      runViewportResizeSync();
    }
  };

  // No scroll do visualViewport (iOS Safari pan/rubber-band), apenas atualiza métricas CSS
  // sem re-disparar ensureFocusedInputVisible para não brigar com a rolagem do usuário.
  const handleViewportScroll = () => {
    if (viewportScrollRafId !== null) return;
    if (typeof window.requestAnimationFrame === 'function') {
      viewportScrollRafId = window.requestAnimationFrame(() => {
        viewportScrollRafId = null;
        syncVisualViewportMetrics();
      });
    } else {
      syncVisualViewportMetrics();
    }
  };

  const handleFocusIn = (e: FocusEvent) => {
    if (focusOutTimer !== null) {
      clearTimeout(focusOutTimer);
      focusOutTimer = null;
    }
    const target = e.target as Element | null;
    if (isEditableElement(target)) {
      syncVisualViewportMetrics();
      ensureFocusedInputVisible(target);
    }
  };

  const handleFocusOut = () => {
    if (focusOutTimer !== null) {
      clearTimeout(focusOutTimer);
    }
    focusOutTimer = setTimeout(() => {
      focusOutTimer = null;
      syncVisualViewportMetrics();
    }, 80);
  };

  const vv = window.visualViewport;
  vv?.addEventListener('resize', handleViewportResize);
  vv?.addEventListener('scroll', handleViewportScroll);
  window.addEventListener('resize', handleViewportResize);
  document.addEventListener('focusin', handleFocusIn, true);
  document.addEventListener('focusout', handleFocusOut, true);
  document.addEventListener('touchstart', handleTouchStart, { passive: true, capture: true });
  document.addEventListener('touchmove', handleTouchMove, { passive: true, capture: true });
  document.addEventListener('touchend', resetScrollDismissTouch, { passive: true, capture: true });
  document.addEventListener('touchcancel', resetScrollDismissTouch, { passive: true, capture: true });

  return () => {
    vv?.removeEventListener('resize', handleViewportResize);
    vv?.removeEventListener('scroll', handleViewportScroll);
    window.removeEventListener('resize', handleViewportResize);
    document.removeEventListener('focusin', handleFocusIn, true);
    document.removeEventListener('focusout', handleFocusOut, true);
    document.removeEventListener('touchstart', handleTouchStart, true);
    document.removeEventListener('touchmove', handleTouchMove, true);
    document.removeEventListener('touchend', resetScrollDismissTouch, true);
    document.removeEventListener('touchcancel', resetScrollDismissTouch, true);
    if (viewportScrollRafId !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(viewportScrollRafId);
      viewportScrollRafId = null;
    }
    if (viewportResizeRafId !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(viewportResizeRafId);
      viewportResizeRafId = null;
    }
    if (focusOutTimer !== null) {
      clearTimeout(focusOutTimer);
      focusOutTimer = null;
    }
    if (scrollIntoViewTimer !== null) {
      clearTimeout(scrollIntoViewTimer);
      scrollIntoViewTimer = null;
    }
    lastVvhPx = null;
    lastVvOffsetTopPx = null;
    isObserverInstalled = false;
  };
}

/**
 * Hook reativo que indica se o teclado virtual está aberto em telas touch (iOS/Android).
 */
export function useVirtualKeyboardOpen(): boolean {
  const [open, setOpen] = useState<boolean>(isKeyboardOpenState);

  useEffect(() => {
    installVirtualKeyboardObserver();
    setOpen(isKeyboardOpenState);
    subscribers.add(setOpen);
    return () => {
      subscribers.delete(setOpen);
    };
  }, []);

  return open;
}
