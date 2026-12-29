/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

let persistentStorageGranted = false;
let persistentStorageInFlight: Promise<boolean> | null = null;

/**
 * Solicita ao navegador (iOS Safari/WebKit e Android Chrome) armazenamento persistente
 * para evitar limpeza automática de localStorage/IndexedDB após inatividade.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (persistentStorageGranted) return true;
  if (typeof navigator === 'undefined' || !navigator.storage) return false;
  if (persistentStorageInFlight) return persistentStorageInFlight;

  persistentStorageInFlight = (async () => {
    try {
      if (typeof navigator.storage.persisted === 'function') {
        const alreadyPersisted = await navigator.storage.persisted();
        if (alreadyPersisted) {
          persistentStorageGranted = true;
          return true;
        }
      }
      if (typeof navigator.storage.persist === 'function') {
        const granted = await navigator.storage.persist();
        if (granted) {
          persistentStorageGranted = true;
        }
        return Boolean(granted);
      }
      return false;
    } catch {
      return false;
    } finally {
      persistentStorageInFlight = null;
    }
  })();

  return persistentStorageInFlight;
}

/**
 * Tenta ativar armazenamento persistente no início e, caso o navegador exija gesto do usuário,
 * tenta novamente silenciosamente na primeira interação.
 */
export function bindPersistentStorageGuard(): () => void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.storage) {
    return () => {};
  }

  let disposed = false;
  let gestureListenerBound = false;

  const removeGestureListeners = () => {
    if (!gestureListenerBound) return;
    gestureListenerBound = false;
    window.removeEventListener('pointerdown', onFirstInteraction);
    window.removeEventListener('keydown', onFirstInteraction);
  };

  const onFirstInteraction = () => {
    removeGestureListeners();
    if (!disposed) {
      void requestPersistentStorage();
    }
  };

  void requestPersistentStorage().then((granted) => {
    if (disposed || granted) return;
    gestureListenerBound = true;
    window.addEventListener('pointerdown', onFirstInteraction, { passive: true, once: true });
    window.addEventListener('keydown', onFirstInteraction, { passive: true, once: true });
  });

  return () => {
    disposed = true;
    removeGestureListeners();
  };
}
