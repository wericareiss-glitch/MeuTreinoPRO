/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { registerDialogFocusTrap } from './useFocusTrap';

let activeModalLocks = 0;
let savedBodyOverflow: string | null = null;

function acquireBodyLock() {
  if (typeof document === 'undefined' || !document.body) return;
  if (activeModalLocks === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeModalLocks += 1;
}

function releaseBodyLock() {
  if (typeof document === 'undefined' || !document.body) return;
  if (activeModalLocks <= 0) return;
  activeModalLocks -= 1;
  if (activeModalLocks === 0) {
    document.body.style.overflow = savedBodyOverflow ?? '';
    savedBodyOverflow = null;
  }
}

function getTopmostDialogElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
  return dialogs.length > 0 ? dialogs[dialogs.length - 1] : null;
}

export interface ModalBodyLockOptions {
  trapFocus?: boolean;
}

/**
 * Trava o scroll da página de fundo enquanto um modal ou sheet está aberto e aplica
 * focus trap acessível (Tab/Shift+Tab + retorno de foco ao fechar) no diálogo ativo.
 * Usa contagem de referência para suportar modais empilhados (ex.: Resumo → PDF).
 */
export function useModalBodyLock(isOpen: boolean, options?: ModalBodyLockOptions): void {
  const shouldTrapFocus = options?.trapFocus !== false;

  useEffect(() => {
    if (!isOpen) return;
    acquireBodyLock();
    const releaseFocusTrap = shouldTrapFocus
      ? registerDialogFocusTrap(getTopmostDialogElement)
      : undefined;

    return () => {
      releaseFocusTrap?.();
      releaseBodyLock();
    };
  }, [isOpen, shouldTrapFocus]);
}

