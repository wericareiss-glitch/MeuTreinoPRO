/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Gerenciador LIFO do botão/gesto "Voltar" (Android hardware/edge back & iOS swipe-back)
 * para fechar modais e bottom sheets empilhados em vez de sair do PWA.
 */

interface BackEntry {
  id: string;
  onClose: () => void;
}

const backStack: BackEntry[] = [];
let entryCounter = 0;
let isListenerBound = false;
let pendingProgrammaticPops = 0;
let programmaticResetTimer: ReturnType<typeof setTimeout> | null = null;

function clearProgrammaticResetTimer() {
  if (programmaticResetTimer !== null) {
    clearTimeout(programmaticResetTimer);
    programmaticResetTimer = null;
  }
}

function handlePopState() {
  if (pendingProgrammaticPops > 0) {
    pendingProgrammaticPops -= 1;
    if (pendingProgrammaticPops === 0) {
      clearProgrammaticResetTimer();
    }
    return;
  }

  const topEntry = backStack.pop();
  if (!topEntry) return;

  try {
    topEntry.onClose();
  } catch {
    // Ignore close callback errors so history stack remains consistent
  }
}

function ensureListenerBound() {
  if (isListenerBound || typeof window === 'undefined') return;
  window.addEventListener('popstate', handlePopState);
  isListenerBound = true;
}

/**
 * Registra uma camada modal na pilha de histórico.
 * Retorna uma função de limpeza que remove a entrada caso o modal seja fechado manualmente.
 */
export function registerModalBackHandler(onClose: () => void): () => void {
  if (
    typeof window === 'undefined' ||
    !window.history ||
    typeof window.history.pushState !== 'function'
  ) {
    return () => {};
  }

  ensureListenerBound();

  entryCounter += 1;
  const id = `mt_modal_${entryCounter}_${Date.now()}`;
  backStack.push({ id, onClose });

  try {
    const currentState =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    window.history.pushState({ ...currentState, __mtModalId: id }, '');
  } catch {
    // Some restricted sandboxes block pushState; gracefully degrade without breaking modal
    const idx = backStack.findIndex((e) => e.id === id);
    if (idx >= 0) backStack.splice(idx, 1);
    return () => {};
  }

  let cleaned = false;
  return () => {
    if (cleaned) return;
    cleaned = true;

    const idx = backStack.findIndex((e) => e.id === id);
    if (idx === -1) {
      // Já foi fechado pelo próprio gesto/botão Voltar (popstate)
      return;
    }

    const wasTop = idx === backStack.length - 1;
    backStack.splice(idx, 1);

    // Só chama history.back() se esta entrada ainda estiver exatamente no topo do histórico
    if (wasTop) {
      try {
        const state = window.history.state as { __mtModalId?: string } | null;
        if (state && state.__mtModalId === id) {
          pendingProgrammaticPops += 1;
          clearProgrammaticResetTimer();
          programmaticResetTimer = setTimeout(() => {
            pendingProgrammaticPops = 0;
            programmaticResetTimer = null;
          }, 400);
          window.history.back();
        }
      } catch {
        // Ignore history navigation errors
      }
    }
  };
}

/** Utilitário para testes unitários */
export function __resetMobileBackStackForTests(): void {
  backStack.length = 0;
  pendingProgrammaticPops = 0;
  clearProgrammaticResetTimer();
}
