/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Inscreve um callback para sincronização imediata sempre que o app retorna
 * do segundo plano, tela bloqueada, bfcache (iOS Safari) ou estado congelado (Android Chrome).
 */
export function subscribeToAppResume(onResume: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let lastFiredAt = -Infinity;

  const fireOncePerBurst = () => {
    if (document.visibilityState === 'hidden') return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastFiredAt < 32) return;
    lastFiredAt = now;
    onResume();
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      fireOncePerBurst();
    }
  };

  const handlePageShow = () => {
    fireOncePerBurst();
  };

  const handleFocus = () => {
    fireOncePerBurst();
  };

  const handleResume = () => {
    fireOncePerBurst();
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  document.addEventListener('resume', handleResume);
  window.addEventListener('pageshow', handlePageShow);
  window.addEventListener('focus', handleFocus);

  return () => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    document.removeEventListener('resume', handleResume);
    window.removeEventListener('pageshow', handlePageShow);
    window.removeEventListener('focus', handleFocus);
  };
}

/**
 * Sincroniza `data-app-hidden="true"` no elemento raiz quando o app vai para segundo plano
 * ou congela, permitindo pausar animações contínuas via CSS para economizar bateria no celular.
 */
export function installBackgroundPauseObserver(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const root = document.documentElement;

  const setHiddenState = (hidden: boolean) => {
    if (hidden) {
      root.dataset.appHidden = 'true';
    } else {
      delete root.dataset.appHidden;
    }
  };

  const syncFromVisibility = () => {
    setHiddenState(document.hidden || document.visibilityState === 'hidden');
  };

  const handleHide = () => setHiddenState(true);
  const handleShow = () => syncFromVisibility();

  syncFromVisibility();

  document.addEventListener('visibilitychange', syncFromVisibility);
  document.addEventListener('freeze', handleHide);
  document.addEventListener('resume', handleShow);
  window.addEventListener('pagehide', handleHide);
  window.addEventListener('pageshow', handleShow);

  return () => {
    document.removeEventListener('visibilitychange', syncFromVisibility);
    document.removeEventListener('freeze', handleHide);
    document.removeEventListener('resume', handleShow);
    window.removeEventListener('pagehide', handleHide);
    window.removeEventListener('pageshow', handleShow);
    delete root.dataset.appHidden;
  };
}
