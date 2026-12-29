/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RefObject, useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(', ');

interface FocusTrapEntry {
  id: number;
  getContainer: () => HTMLElement | null;
  onClose?: () => void;
}

let trapIdSeq = 0;
const activeTrapStack: FocusTrapEntry[] = [];

function isCoarseTouchPointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

function isEditableInputElement(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'hidden'].includes(type);
  }
  return false;
}

function isElementFocusable(el: HTMLElement): boolean {
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') {
    return false;
  }
  if (
    el.hasAttribute('hidden') ||
    el.getAttribute('aria-hidden') === 'true' ||
    Boolean(el.closest('[hidden], [aria-hidden="true"], [inert]'))
  ) {
    return false;
  }
  if (el.style.display === 'none' || el.style.visibility === 'hidden') {
    return false;
  }
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    try {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
    } catch {
      // Ignore computedStyle errors in synthetic DOM environments
    }
  }
  return true;
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isElementFocusable
  );
}

function focusElementSafely(el: HTMLElement | null): void {
  if (!el || !el.isConnected) return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    try {
      el.focus();
    } catch {
      // Ignore focus errors in restricted environments
    }
  }
}

export interface FocusTrapOptions {
  onClose?: () => void;
  autoFocus?: boolean;
}

/**
 * Registra um focus trap empilhável (suporta modais aninhados como Resumo -> PDF ou Sheet -> Confirmação).
 * Apenas o trap no topo da pilha intercepta Tab/Shift+Tab e Escape.
 */
export function registerDialogFocusTrap(
  getContainer: () => HTMLElement | null,
  options?: FocusTrapOptions
): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  const entry: FocusTrapEntry = {
    id: ++trapIdSeq,
    getContainer,
    onClose: options?.onClose,
  };
  const previouslyFocused =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  activeTrapStack.push(entry);

  const moveFocusIntoContainer = (): boolean => {
    const container = getContainer();
    if (!container) return false;

    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLElement && container.contains(activeEl)) {
      return true;
    }

    const focusables = getFocusableElements(container);
    if (focusables.length > 0) {
      const firstFocusable = focusables[0];
      // Em telas touch, evita focar automaticamente campos de texto ao abrir o modal
      // (a menos que tenham autofocus explícito) para não abrir o teclado virtual de surpresa.
      if (
        isCoarseTouchPointer() &&
        isEditableInputElement(firstFocusable) &&
        !firstFocusable.hasAttribute('autofocus')
      ) {
        const nonEditableFocusable = focusables.find((el) => !isEditableInputElement(el));
        if (nonEditableFocusable) {
          focusElementSafely(nonEditableFocusable);
          return true;
        }
        if (!container.hasAttribute('tabindex')) {
          container.setAttribute('tabindex', '-1');
        }
        focusElementSafely(container);
        return true;
      }
      focusElementSafely(firstFocusable);
      return true;
    }

    if (!container.hasAttribute('tabindex')) {
      container.setAttribute('tabindex', '-1');
    }
    focusElementSafely(container);
    return true;
  };

  let rafId: number | null = null;
  if (options?.autoFocus !== false) {
    const focusedNow = moveFocusIntoContainer();
    if (!focusedNow && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (activeTrapStack[activeTrapStack.length - 1]?.id === entry.id) {
          moveFocusIntoContainer();
        }
      });
    }
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    const topEntry = activeTrapStack[activeTrapStack.length - 1];
    if (!topEntry || topEntry.id !== entry.id) return;

    if (event.key === 'Escape' && entry.onClose) {
      event.preventDefault();
      event.stopPropagation();
      entry.onClose();
      return;
    }

    if (event.key !== 'Tab') return;

    const container = getContainer();
    if (!container) return;

    const focusables = getFocusableElements(container);
    if (focusables.length === 0) {
      event.preventDefault();
      if (!container.hasAttribute('tabindex')) {
        container.setAttribute('tabindex', '-1');
      }
      focusElementSafely(container);
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const activeEl = document.activeElement;
    const isInside = activeEl instanceof HTMLElement && container.contains(activeEl);

    if (event.shiftKey) {
      if (!isInside || activeEl === first || activeEl === container) {
        event.preventDefault();
        focusElementSafely(last);
      }
    } else if (!isInside || activeEl === last) {
      event.preventDefault();
      focusElementSafely(first);
    }
  };

  document.addEventListener('keydown', handleKeyDown, true);

  return () => {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    document.removeEventListener('keydown', handleKeyDown, true);

    const idx = activeTrapStack.findIndex((item) => item.id === entry.id);
    if (idx !== -1) {
      activeTrapStack.splice(idx, 1);
    }

    if (
      previouslyFocused &&
      previouslyFocused.isConnected &&
      !(isCoarseTouchPointer() && isEditableInputElement(previouslyFocused))
    ) {
      focusElementSafely(previouslyFocused);
    }
  };
}

/**
 * Mantém o foco de teclado preso dentro de um modal/dialog aberto e devolve o foco
 * ao elemento acionador ao fechar.
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  options?: FocusTrapOptions
): void {
  const onCloseRef = useRef(options?.onClose);
  onCloseRef.current = options?.onClose;
  const autoFocus = options?.autoFocus;
  const hasOnClose = Boolean(options?.onClose);

  useEffect(() => {
    if (!isOpen) return;
    return registerDialogFocusTrap(
      () => containerRef.current,
      {
        autoFocus,
        onClose: hasOnClose ? () => onCloseRef.current?.() : undefined,
      }
    );
  }, [containerRef, isOpen, autoFocus, hasOnClose]);
}
