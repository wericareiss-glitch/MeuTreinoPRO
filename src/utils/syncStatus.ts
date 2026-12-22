/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Lightweight reactive sync status store & bounded exponential backoff helper (zero Firebase imports).
 */

import { useEffect, useState } from 'react';
import { getPendingSyncCount, SYNC_QUEUE_CHANGED_EVENT } from './syncQueue';
import type { SyncConflictReport } from './syncConflict';

export const SYNC_STATUS_EVENT = 'meutreino:sync-status-changed';

export interface SyncUiState {
  isSyncing: boolean;
  retryAttempt: number;
  maxRetries: number;
  pendingCount: number;
  conflictCount: number;
  conflictSummary: string | null;
  pendingConflict: SyncConflictReport | null;
  lastSyncError: string | null;
}

interface InternalSyncState {
  isSyncing: boolean;
  retryAttempt: number;
  maxRetries: number;
  conflictCount: number;
  conflictSummary: string | null;
  pendingConflict: SyncConflictReport | null;
  lastSyncError: string | null;
}

const DEFAULT_INTERNAL_STATE: InternalSyncState = {
  isSyncing: false,
  retryAttempt: 0,
  maxRetries: 3,
  conflictCount: 0,
  conflictSummary: null,
  pendingConflict: null,
  lastSyncError: null,
};

let currentState: InternalSyncState = { ...DEFAULT_INTERNAL_STATE };

function emitSyncStatusChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(SYNC_STATUS_EVENT, {
      detail: { ...currentState },
    })
  );
}

export function getSyncStatusSnapshot(userId?: string | null): SyncUiState {
  return {
    ...currentState,
    pendingCount: userId ? getPendingSyncCount(userId) : 0,
  };
}

export function reportSyncStarted(retryAttempt = 0, maxRetries = 3): void {
  currentState = {
    ...currentState,
    isSyncing: true,
    retryAttempt,
    maxRetries,
    lastSyncError: null,
  };
  emitSyncStatusChanged();
}

export function reportSyncFinished(params: {
  ok: boolean;
  error?: string | null;
  conflictCount?: number;
  conflictSummary?: string | null;
  clearPendingConflict?: boolean;
}): void {
  const nextConflictCount =
    typeof params.conflictCount === 'number' && params.conflictCount > 0
      ? params.conflictCount
      : currentState.conflictCount;
  const nextConflictSummary =
    typeof params.conflictCount === 'number' && params.conflictCount > 0
      ? params.conflictSummary ?? currentState.conflictSummary
      : currentState.conflictSummary;

  currentState = {
    ...currentState,
    isSyncing: false,
    retryAttempt: params.ok ? 0 : currentState.retryAttempt,
    lastSyncError: params.ok ? null : (params.error ?? 'Falha temporária na sincronização'),
    conflictCount: nextConflictCount,
    conflictSummary: nextConflictSummary,
    pendingConflict: params.clearPendingConflict ? null : currentState.pendingConflict,
  };
  emitSyncStatusChanged();
}

export function reportPendingSyncConflict(conflict: SyncConflictReport | null): void {
  currentState = {
    ...currentState,
    pendingConflict: conflict,
  };
  emitSyncStatusChanged();
}

export function clearPendingSyncConflict(): void {
  if (!currentState.pendingConflict) return;
  currentState = {
    ...currentState,
    pendingConflict: null,
  };
  emitSyncStatusChanged();
}

export function dismissSyncConflictNotice(): void {
  if (currentState.conflictCount === 0 && !currentState.conflictSummary) return;
  currentState = {
    ...currentState,
    conflictCount: 0,
    conflictSummary: null,
  };
  emitSyncStatusChanged();
}

export function resetSyncStatus(): void {
  currentState = { ...DEFAULT_INTERNAL_STATE };
  emitSyncStatusChanged();
}

export interface BackoffOptions<T> {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (result: T) => boolean;
  onRetryScheduled?: (nextAttempt: number, delayMs: number) => void;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Executes an async operation with bounded exponential backoff retries.
 * Avoids unbounded polling and respects Firestore quota efficiency.
 */
export async function runWithExponentialBackoff<T>(
  operation: (attempt: number) => Promise<T>,
  options: BackoffOptions<T> = {}
): Promise<T> {
  const maxRetries = Math.max(0, options.maxRetries ?? 3);
  const baseDelayMs = Math.max(50, options.baseDelayMs ?? 1500);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 20000);
  const sleepFn = options.sleep ?? defaultSleep;

  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const result = await operation(attempt);
      if (!options.shouldRetry || !options.shouldRetry(result) || attempt >= maxRetries) {
        return result;
      }
      const nextAttempt = attempt + 1;
      const delayMs = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
      options.onRetryScheduled?.(nextAttempt, delayMs);
      await sleepFn(delayMs);
      attempt = nextAttempt;
    } catch (err) {
      if (attempt >= maxRetries) {
        throw err;
      }
      const nextAttempt = attempt + 1;
      const delayMs = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
      options.onRetryScheduled?.(nextAttempt, delayMs);
      await sleepFn(delayMs);
      attempt = nextAttempt;
    }
  }
}

export function useSyncStatus(userId?: string | null): SyncUiState {
  const [state, setState] = useState<SyncUiState>(() => getSyncStatusSnapshot(userId));

  useEffect(() => {
    setState(getSyncStatusSnapshot(userId));

    const handleSyncStatus = () => {
      setState(getSyncStatusSnapshot(userId));
    };

    const handleQueueChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ userId?: string }>).detail;
      if (!userId || !detail?.userId || detail.userId === userId) {
        setState(getSyncStatusSnapshot(userId));
      }
    };

    window.addEventListener(SYNC_STATUS_EVENT, handleSyncStatus);
    window.addEventListener(SYNC_QUEUE_CHANGED_EVENT, handleQueueChanged);
    window.addEventListener('meutreino:remote-sync-applied', handleSyncStatus);
    return () => {
      window.removeEventListener(SYNC_STATUS_EVENT, handleSyncStatus);
      window.removeEventListener(SYNC_QUEUE_CHANGED_EVENT, handleQueueChanged);
      window.removeEventListener('meutreino:remote-sync-applied', handleSyncStatus);
    };
  }, [userId]);

  return state;
}
