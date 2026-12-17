/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';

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

/**
 * Trava o scroll da página de fundo enquanto um modal ou sheet está aberto.
 * Usa contagem de referência para suportar modais empilhados (ex.: Resumo → PDF)
 * sem liberar o scroll prematuramente nem deixá-lo preso ao desmontar.
 */
export function useModalBodyLock(isOpen: boolean): void {
  useEffect(() => {
    if (!isOpen) return;
    acquireBodyLock();
    return () => {
      releaseBodyLock();
    };
  }, [isOpen]);
}
