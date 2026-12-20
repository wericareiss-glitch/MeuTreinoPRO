/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { getCurrentLanguage, pickLang } from '../utils/i18n';
import { ToastOptions } from '../types/toast';

/**
 * Detecção e atualização segura do Service Worker (nunca recarrega na primeira instalação nem durante treino ativo).
 */
export function useServiceWorkerUpdates(
  onShowToast: (msg: string, options?: ToastOptions) => void
): void {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    let pendingWorker: ServiceWorker | null = null;
    let pendingReloadAfterWorkout = false;
    let cancelled = false;

    const hasActiveWorkout = () =>
      Boolean(
        (window as unknown as { __meutreinoHasActiveWorkout?: boolean }).__meutreinoHasActiveWorkout
      );

    const triggerSkipWaiting = (worker: ServiceWorker | null | undefined) => {
      if (!worker || cancelled) return;
      if (hasActiveWorkout()) {
        pendingWorker = worker;
        onShowToast(
          pickLang(
            getCurrentLanguage(),
            'Nova versão pronta — será aplicada ao finalizar o treino.',
            'New version ready — it will apply once you finish your workout.',
            'Nueva versión lista — se aplicará al finalizar el entrenamiento.'
          )
        );
        return;
      }
      hadController = true;
      try {
        worker.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        // Fallback caso postMessage falhe
      }
    };

    const handleControllerChange = () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (hasActiveWorkout()) {
        pendingReloadAfterWorkout = true;
        return;
      }
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };

    const handleSwUpdateAvailable = (event: Event) => {
      const reg = (event as CustomEvent<{ registration?: ServiceWorkerRegistration }>)?.detail
        ?.registration;
      if (reg?.waiting) {
        triggerSkipWaiting(reg.waiting);
      }
    };

    const handleActiveWorkoutEnded = () => {
      if (pendingWorker) {
        const w = pendingWorker;
        pendingWorker = null;
        triggerSkipWaiting(w);
      } else if (pendingReloadAfterWorkout && !refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    window.addEventListener('meutreino:sw-update-available', handleSwUpdateAvailable);
    window.addEventListener('meutreino:active-workout-ended', handleActiveWorkoutEnded);

    const swRegPromise = (
      window as Window & { __meutreinoSwRegPromise?: Promise<ServiceWorkerRegistration | null> }
    ).__meutreinoSwRegPromise;

    if (swRegPromise) {
      swRegPromise
        .then((registration) => {
          if (cancelled || !registration) return;
          if (registration.waiting && navigator.serviceWorker.controller) {
            triggerSkipWaiting(registration.waiting);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      window.removeEventListener('meutreino:sw-update-available', handleSwUpdateAvailable);
      window.removeEventListener('meutreino:active-workout-ended', handleActiveWorkoutEnded);
    };
  }, [onShowToast]);
}
