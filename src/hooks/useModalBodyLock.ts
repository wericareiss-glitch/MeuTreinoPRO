/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { registerDialogFocusTrap } from './useFocusTrap';
import { registerModalBackHandler } from '../utils/mobileBackStack';
import { dismissActiveKeyboard } from '../utils/mobileInput';

let activeModalLocks = 0;
let savedBodyOverflow: string | null = null;
let savedHtmlOverflow: string | null = null;
let savedBodyPosition: string | null = null;
let savedBodyTop: string | null = null;
let savedBodyLeft: string | null = null;
let savedBodyRight: string | null = null;
let savedBodyWidth: string | null = null;
let savedScrollY = 0;
let lockedWithFixedPosition = false;
let iosScrollRestoreTimer: ReturnType<typeof setTimeout> | null = null;
let cancelUserScrollGuard: (() => void) | null = null;

function isEditableFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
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

function clearPendingIosScrollRestore() {
  if (iosScrollRestoreTimer !== null) {
    clearTimeout(iosScrollRestoreTimer);
    iosScrollRestoreTimer = null;
  }
  if (cancelUserScrollGuard) {
    cancelUserScrollGuard();
    cancelUserScrollGuard = null;
  }
}

function isIOSTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent.toLowerCase();
  return (
    /iphone|ipad|ipod/.test(ua) ||
    (ua.includes('macintosh') && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1)
  );
}

const MODAL_DIMMED_THEME_COLORS: Record<'light' | 'dark' | 'oled', string> = {
  light: '#828b99',
  dark: '#040710',
  oled: '#000000',
};

const RESTORED_THEME_COLORS: Record<'light' | 'dark' | 'oled', string> = {
  light: '#ffffff',
  dark: '#0d1424',
  oled: '#000000',
};

function getCurrentDomTheme(): 'light' | 'dark' | 'oled' {
  if (typeof document === 'undefined') return 'dark';
  const attr = document.documentElement?.getAttribute('data-theme');
  if (attr === 'light' || attr === 'oled' || attr === 'dark') return attr;
  return 'dark';
}

function syncStatusBarForModal(dimmed: boolean) {
  if (typeof document === 'undefined') return;
  const meta =
    document.getElementById('meta-theme-color') ||
    document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const theme = getCurrentDomTheme();
  const nextColor = dimmed ? MODAL_DIMMED_THEME_COLORS[theme] : RESTORED_THEME_COLORS[theme];
  meta.setAttribute('content', nextColor);
}

function acquireBodyLock() {
  if (typeof document === 'undefined' || !document.body) return;
  clearPendingIosScrollRestore();
  if (activeModalLocks === 0) {
    const html = document.documentElement;
    const body = document.body;

    savedBodyOverflow = body.style.overflow;
    savedHtmlOverflow = html ? html.style.overflow : null;

    if (html) {
      html.style.overflow = 'hidden';
    }
    body.style.overflow = 'hidden';
    syncStatusBarForModal(true);

    // No iOS Safari / iOS PWA, apenas overflow: hidden não impede o scroll rubber-band de fundo.
    // Fixamos o body preservando o scrollY exato para restaurar sem salto ao fechar.
    if (isIOSTouchDevice() && typeof window !== 'undefined') {
      savedScrollY = window.scrollY || window.pageYOffset || 0;
      savedBodyPosition = body.style.position;
      savedBodyTop = body.style.top;
      savedBodyLeft = body.style.left;
      savedBodyRight = body.style.right;
      savedBodyWidth = body.style.width;

      body.style.position = 'fixed';
      body.style.top = `-${savedScrollY}px`;
      body.style.left = '0';
      body.style.right = '0';
      body.style.width = '100%';
      lockedWithFixedPosition = true;
    } else {
      lockedWithFixedPosition = false;
    }
  }
  activeModalLocks += 1;
}

function restoreScrollInstant(targetY: number) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const html = document.documentElement;
  const prevScrollBehavior = html ? html.style.scrollBehavior : '';
  if (html) html.style.scrollBehavior = 'auto';
  window.scrollTo(0, targetY);
  if (html) html.style.scrollBehavior = prevScrollBehavior;
}

function releaseBodyLock(hadEditableFocus: boolean = false) {
  if (typeof document === 'undefined' || !document.body) return;
  if (activeModalLocks <= 0) return;
  activeModalLocks -= 1;
  if (activeModalLocks === 0) {
    const html = document.documentElement;
    const body = document.body;

    if (html) {
      html.style.overflow = savedHtmlOverflow ?? '';
    }
    body.style.overflow = savedBodyOverflow ?? '';
    savedBodyOverflow = null;
    savedHtmlOverflow = null;
    syncStatusBarForModal(false);

    if (lockedWithFixedPosition) {
      body.style.position = savedBodyPosition ?? '';
      body.style.top = savedBodyTop ?? '';
      body.style.left = savedBodyLeft ?? '';
      body.style.right = savedBodyRight ?? '';
      body.style.width = savedBodyWidth ?? '';
      savedBodyPosition = null;
      savedBodyTop = null;
      savedBodyLeft = null;
      savedBodyRight = null;
      savedBodyWidth = null;
      lockedWithFixedPosition = false;

      const targetScrollY = savedScrollY;
      savedScrollY = 0;

      if (typeof window !== 'undefined') {
        restoreScrollInstant(targetScrollY);

        // No iOS, se o teclado estava aberto ao fechar o modal, o recolhimento do viewport
        // pode deslocar o scroll ~100ms depois — revalida uma única vez se o usuário não tocou na tela.
        if (hadEditableFocus) {
          clearPendingIosScrollRestore();
          const abortRestore = () => clearPendingIosScrollRestore();
          window.addEventListener('touchstart', abortRestore, { passive: true, once: true });
          window.addEventListener('wheel', abortRestore, { passive: true, once: true });
          cancelUserScrollGuard = () => {
            window.removeEventListener('touchstart', abortRestore);
            window.removeEventListener('wheel', abortRestore);
          };
          iosScrollRestoreTimer = setTimeout(() => {
            clearPendingIosScrollRestore();
            if (activeModalLocks === 0 && Math.abs((window.scrollY || 0) - targetScrollY) > 4) {
              restoreScrollInstant(targetScrollY);
            }
          }, 140);
        }
      }
    }
  }
}

function getTopmostDialogElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
  return dialogs.length > 0 ? dialogs[dialogs.length - 1] : null;
}

export interface ModalBodyLockOptions {
  trapFocus?: boolean;
  /** Callback opcional para fechar o modal via botão/gesto "Voltar" nativo no Android */
  onClose?: () => void;
}

/**
 * Trava o scroll da página de fundo enquanto um modal ou sheet está aberto (incluindo proteção
 * anti-rubber-band no iOS Safari), aplica focus trap acessível e opcionalmente integra o
 * botão/gesto "Voltar" nativo do Android.
 */
export function useModalBodyLock(isOpen: boolean, options?: ModalBodyLockOptions): void {
  const shouldTrapFocus = options?.trapFocus !== false;
  const hasBackClose = typeof options?.onClose === 'function';
  const onCloseRef = useRef(options?.onClose);
  onCloseRef.current = options?.onClose;

  useEffect(() => {
    if (!isOpen) return;
    acquireBodyLock();
    const releaseFocusTrap = shouldTrapFocus
      ? registerDialogFocusTrap(getTopmostDialogElement)
      : undefined;
    const releaseBackHandler = hasBackClose
      ? registerModalBackHandler(() => onCloseRef.current?.())
      : undefined;

    return () => {
      const hadEditableFocus = isEditableFocused();
      dismissActiveKeyboard();
      releaseBackHandler?.();
      releaseFocusTrap?.();
      releaseBodyLock(hadEditableFocus);
    };
  }, [isOpen, shouldTrapFocus, hasBackClose]);
}
