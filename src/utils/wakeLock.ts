/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Screen Wake Lock API Helper
// Mantém a tela do celular ligada durante o treino ativo para não bloquear no bolso ou no banco

import { subscribeToAppResume } from './appLifecycle';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

class ScreenWakeLockManager {
  private sentinel: WakeLockSentinelLike | null = null;
  private acquirePromise: Promise<boolean> | null = null;
  private activeTokens: Set<string> = new Set();
  private listeners: Set<(active: boolean) => void> = new Set();
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly MAX_AUTO_RETRIES = 2;

  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'wakeLock' in navigator;
  }

  public isActive(): boolean {
    return !!this.sentinel;
  }

  public hasActiveRequests(): boolean {
    return this.activeTokens.size > 0;
  }

  public subscribe(cb: (active: boolean) => void): () => void {
    this.listeners.add(cb);
    cb(this.isActive());
    return () => this.listeners.delete(cb);
  }

  private notify() {
    const active = this.isActive();
    this.listeners.forEach((cb) => {
      try {
        cb(active);
      } catch {
        // Ignore subscriber error
      }
    });
  }

  private clearRetryTimer() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private async acquireSentinel(): Promise<boolean> {
    if (!this.isSupported() || this.activeTokens.size === 0) {
      return false;
    }
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return false;
    }
    if (this.sentinel) {
      return true;
    }
    if (this.acquirePromise) {
      return this.acquirePromise;
    }

    const requestPromise = (async (): Promise<boolean> => {
      try {
        const wakeLockApi = navigator.wakeLock as
          | { request: (type: 'screen') => Promise<WakeLockSentinelLike> }
          | undefined;
        if (!wakeLockApi) return false;
        const sentinel = await wakeLockApi.request('screen');
        // Caso todos os tokens tenham sido liberados ou outro sentinel já esteja ativo enquanto a Promise resolvia
        if (this.activeTokens.size === 0 || this.sentinel) {
          try {
            await sentinel.release();
          } catch {
            // Ignore
          }
          return Boolean(this.sentinel);
        }

        this.sentinel = sentinel;
        this.retryCount = 0;
        this.clearRetryTimer();
        this.notify();

        sentinel.addEventListener('release', () => {
          if (this.sentinel === sentinel) {
            this.sentinel = null;
            this.notify();
          }
          // Só tenta readquirir com backoff limitado se ainda houver tokens ativos e a aba estiver visível
          if (
            this.activeTokens.size > 0 &&
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible' &&
            this.retryCount < ScreenWakeLockManager.MAX_AUTO_RETRIES
          ) {
            this.retryCount += 1;
            const delayMs = this.retryCount * 1500;
            this.clearRetryTimer();
            this.retryTimer = setTimeout(() => {
              this.retryTimer = null;
              if (this.activeTokens.size > 0 && document.visibilityState === 'visible' && !this.sentinel) {
                this.acquireSentinel().catch(() => {});
              }
            }, delayMs);
          }
        });

        return true;
      } catch {
        return false;
      }
    })();

    this.acquirePromise = requestPromise;
    try {
      return await requestPromise;
    } finally {
      if (this.acquirePromise === requestPromise) {
        this.acquirePromise = null;
      }
    }
  }

  async request(token: string = 'default'): Promise<boolean> {
    this.activeTokens.add(token);
    if (!this.isSupported()) {
      return false;
    }
    if (this.sentinel) {
      return true;
    }
    this.retryCount = 0;
    return this.acquireSentinel();
  }

  async release(token?: string): Promise<void> {
    if (token) {
      this.activeTokens.delete(token);
    } else {
      this.activeTokens.clear();
    }

    // Mantém o Wake Lock ativo se outro recurso (ex: treino ativo) ainda estiver solicitando
    if (this.activeTokens.size > 0) {
      return;
    }

    this.clearRetryTimer();
    this.retryCount = 0;

    if (this.sentinel) {
      const currentSentinel = this.sentinel;
      this.sentinel = null;
      try {
        await currentSentinel.release();
      } catch {
        // Ignore release errors
      }
      this.notify();
    }
  }

  // Readquire automaticamente quando o atleta volta ao navegador (com retry resetado e fallback no próximo toque)
  bindVisibilityListener(): () => void {
    const handleResume = () => {
      if (document.visibilityState === 'visible' && this.activeTokens.size > 0 && !this.sentinel) {
        this.retryCount = 0;
        this.acquireSentinel().catch(() => {});
      }
    };

    let lastTapRetryAt = 0;
    const handleUserGestureRetry = () => {
      if (this.activeTokens.size === 0 || this.sentinel) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastTapRetryAt < 1200) return;
      lastTapRetryAt = now;
      this.retryCount = 0;
      this.acquireSentinel().catch(() => {});
    };

    const unsubscribeResume = subscribeToAppResume(handleResume);
    window.addEventListener('pointerdown', handleUserGestureRetry, { passive: true, capture: true });

    return () => {
      unsubscribeResume();
      window.removeEventListener('pointerdown', handleUserGestureRetry, true);
    };
  }
}

export const wakeLockManager = new ScreenWakeLockManager();
