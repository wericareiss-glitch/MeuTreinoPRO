/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ToastNotification, ToastOptions } from '../types/toast';

type ToastListener = (toast: ToastNotification | null) => void;

let currentToast: ToastNotification | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let toastSeq = 0;
let activeDurationMs = 0;
let activeTimerStartedAt = 0;
let activeRemainingMs = 0;
let isTimerPaused = false;
const listeners = new Set<ToastListener>();

function clearActiveTimer(): void {
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
}

function scheduleDismiss(id: number, delayMs: number): void {
  clearActiveTimer();
  const safeDelay = Math.max(250, delayMs);
  activeRemainingMs = safeDelay;
  activeTimerStartedAt = Date.now();
  isTimerPaused = false;
  toastTimer = setTimeout(() => {
    toastTimer = null;
    activeRemainingMs = 0;
    if (currentToast && currentToast.id === id) {
      emitToast(null);
    }
  }, safeDelay);
}

function emitToast(next: ToastNotification | null): void {
  currentToast = next;
  listeners.forEach((listener) => {
    try {
      listener(currentToast);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getCurrentToast(): ToastNotification | null {
  return currentToast;
}

export function subscribeToToast(listener: ToastListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissToast(): void {
  clearActiveTimer();
  activeDurationMs = 0;
  activeRemainingMs = 0;
  isTimerPaused = false;
  emitToast(null);
}

/**
 * Pausa o temporizador de auto-fechamento enquanto o usuário segura/interage
 * com a notificação no celular (ex.: para ler ou tocar em "Desfazer").
 */
export function pauseToastTimer(): void {
  if (!currentToast || isTimerPaused) return;
  if (toastTimer) {
    const elapsed = Math.max(0, Date.now() - activeTimerStartedAt);
    activeRemainingMs = Math.max(0, activeRemainingMs - elapsed);
    clearActiveTimer();
  }
  isTimerPaused = true;
}

/**
 * Retoma o temporizador após soltar o toque, garantindo folga mínima de leitura.
 */
export function resumeToastTimer(): void {
  if (!currentToast || !isTimerPaused) return;
  const resumeDelay = Math.max(activeRemainingMs, Math.min(activeDurationMs || 2800, 1200));
  scheduleDismiss(currentToast.id, resumeDelay);
}

export function showToast(msg: string, options?: ToastOptions): void {
  const id = ++toastSeq;
  const duration = options?.durationMs ?? (options?.actionLabel ? 6500 : 2800);
  activeDurationMs = duration;

  clearActiveTimer();

  emitToast({
    id,
    message: msg,
    actionLabel: options?.actionLabel,
    onAction: options?.onAction,
  });

  scheduleDismiss(id, duration);
}
