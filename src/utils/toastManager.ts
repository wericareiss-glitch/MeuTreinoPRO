/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ToastNotification, ToastOptions } from '../types/toast';

type ToastListener = (toast: ToastNotification | null) => void;

let currentToast: ToastNotification | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let toastSeq = 0;
const listeners = new Set<ToastListener>();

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
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  emitToast(null);
}

export function showToast(msg: string, options?: ToastOptions): void {
  const id = ++toastSeq;
  const duration = options?.durationMs ?? (options?.actionLabel ? 6500 : 2800);

  if (toastTimer) {
    clearTimeout(toastTimer);
  }

  emitToast({
    id,
    message: msg,
    actionLabel: options?.actionLabel,
    onAction: options?.onAction,
  });

  toastTimer = setTimeout(() => {
    toastTimer = null;
    if (currentToast && currentToast.id === id) {
      emitToast(null);
    }
  }, duration);
}
