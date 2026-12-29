/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { getCurrentLanguage, pickLang } from '../utils/i18n';
import { ToastOptions } from '../types/toast';
import { subscribeToAppResume } from '../utils/appLifecycle';

const UPDATE_CHECK_MIN_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Detecção e atualização segura do Service Worker (nunca recarrega na primeira instalação nem durante treino ativo).
 */
export function useServiceWorkerUpdates(
  onShowToast: (msg: string, options?: ToastOptions) => void
): void {
  const onShowToastRef = useRef(onShowToast);
  onShowToastRef.current = onShowToast;

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    let pendingWorker: ServiceWorker | null = null;
    let pendingReloadAfterWorkout = false;
    let activeRegistration: ServiceWorkerRegistration | null = null;
    let lastUpdateCheckAt = Date.now();
    let cancelled = false;

    const hasActiveWorkout = () =>
      Boolean(
        (window as unknown as { __meutreinoHasActiveWorkout?: boolean }).__meutreinoHasActiveWorkout
      );

    const triggerSkipWaiting = (worker: ServiceWorker | null | undefined) => {
      if (!worker || cancelled) return;
      if (hasActiveWorkout()) {
        pendingWorker = worker;
        onShowToastRef.current(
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
      if (reg) {
        activeRegistration = reg;
      }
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

    const handleAppResume = () => {
      if (cancelled || !activeRegistration || hasActiveWorkout()) return;
      if (activeRegistration.waiting && navigator.serviceWorker.controller) {
        triggerSkipWaiting(activeRegistration.waiting);
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (now - lastUpdateCheckAt < UPDATE_CHECK_MIN_INTERVAL_MS) return;
      lastUpdateCheckAt = now;
      try {
        void activeRegistration.update().catch(() => {});
      } catch {
        // Ignore transient update check failures
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    window.addEventListener('meutreino:sw-update-available', handleSwUpdateAvailable);
    window.addEventListener('meutreino:active-workout-ended', handleActiveWorkoutEnded);
    const unsubscribeResume = subscribeToAppResume(handleAppResume);

    const swRegPromise = (
      window as Window & { __meutreinoSwRegPromise?: Promise<ServiceWorkerRegistration | null> }
    ).__meutreinoSwRegPromise;

    if (swRegPromise) {
      swRegPromise
        .then((registration) => {
          if (cancelled || !registration) return;
          activeRegistration = registration;
          if (registration.waiting && navigator.serviceWorker.controller) {
            triggerSkipWaiting(registration.waiting);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      unsubscribeResume();
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      window.removeEventListener('meutreino:sw-update-available', handleSwUpdateAvailable);
      window.removeEventListener('meutreino:active-workout-ended', handleActiveWorkoutEnded);
    };
  }, []);
}
