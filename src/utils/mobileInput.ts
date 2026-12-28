/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';

/**
 * Seleciona todo o conteúdo de um campo numérico/texto ao receber foco de forma confiável
 * no iOS Safari e Android Chrome (onde `input.select()` síncrono costuma ser ignorado pelo WebKit).
 */
export function selectInputOnFocus(el: HTMLInputElement | null): void {
  if (!el || !el.value) return;

  const performSelect = () => {
    if (typeof document !== 'undefined' && document.activeElement !== el) return;
    try {
      if (el.type === 'text' || el.type === 'search' || el.type === 'tel' || el.type === 'url') {
        el.setSelectionRange(0, el.value.length);
      } else {
        el.select();
      }
    } catch {
      try {
        el.select();
      } catch {
        // Ignore unsupported input selection errors
      }
    }
  };

  performSelect();
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(performSelect);
  }
}

/**
 * Impede que o evento mouseup logo após o foco desmarque o texto recém-selecionado.
 */
export function preserveFocusSelectionOnMouseUp(e: React.MouseEvent<HTMLInputElement>): void {
  const el = e.currentTarget;
  if (el.selectionStart === 0 && el.selectionEnd === el.value.length && el.value.length > 0) {
    e.preventDefault();
  }
}

/**
 * Cria um guarda leve contra toques duplos acidentais (mão suada na academia).
 */
export function createTapGuard(cooldownMs: number = 350): () => boolean {
  let lastAcceptedAt = -Infinity;
  return () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastAcceptedAt < cooldownMs) {
      return false;
    }
    lastAcceptedAt = now;
    return true;
  };
}

/**
 * Desfoca o campo editável ativo para fechar o teclado virtual no iOS/Android
 * e evitar desalinhamento do viewport ao trocar de aba ou fechar modais.
 */
export function dismissActiveKeyboard(): void {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  if (!active || !(active instanceof HTMLElement)) return;
  const tag = active.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
    try {
      active.blur();
    } catch {
      // Ignore blur errors in detached elements
    }
  }
}

/**
 * Fecha o teclado mobile ao tocar na tecla "Buscar"/"Concluído" (Enter) em campos de pesquisa.
 */
export function blurOnEnterKey(e: React.KeyboardEvent<HTMLInputElement>): void {
  if (e.key === 'Enter') {
    e.currentTarget.blur();
  }
}

/**
 * Respeita a preferência nativa "Reduzir Movimento" (iOS/Android) ao executar rolagens programáticas.
 */
export function getPreferredScrollBehavior(): ScrollBehavior {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return 'auto';
  }
  return 'smooth';
}
