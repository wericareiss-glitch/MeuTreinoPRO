/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { auth } from '../firebase';
import { logger } from '../../utils/logger';
import { reportSyncStarted } from '../../utils/syncStatus';
import type { IntegrityReport } from '../dataIntegritySync';

const AUTO_SYNC_THROTTLE_MS = 15000;

export function createIntegrityAutoSyncController(
  lastAutoSyncByUser: Map<string, number>,
  runSync: (userId: string, options?: { silent?: boolean }) => Promise<IntegrityReport>
) {
  return function setupIntegrityAutoSync(
    userId: string,
    onMergeComplete?: (report: IntegrityReport) => void,
    options?: { skipInitial?: boolean }
  ): () => void {
    if (
      !userId ||
      userId.startsWith('user_guest_') ||
      userId.startsWith('alex_guest_') ||
      !auth.currentUser ||
      auth.currentUser.uid !== userId
    ) {
      return () => {};
    }

    const MAX_AUTO_RETRIES = 3;
    const BASE_RETRY_DELAY_MS = 2500;
    let retryAttempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const clearPendingRetry = () => {
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const scheduleRetryIfEligible = () => {
      if (
        !disposed &&
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        retryAttempt < MAX_AUTO_RETRIES
      ) {
        const delayMs = BASE_RETRY_DELAY_MS * Math.pow(2, retryAttempt);
        retryAttempt += 1;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          void triggerAutoSync(true, true);
        }, delayMs);
      }
    };

    const triggerAutoSync = async (force = false, isRetry = false) => {
      if (disposed) return;
      if (
        !auth.currentUser ||
        auth.currentUser.uid !== userId ||
        userId.startsWith('user_guest_') ||
        userId.startsWith('alex_guest_')
      ) {
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        clearPendingRetry();
        return;
      }
      const now = Date.now();
      const lastTs = lastAutoSyncByUser.get(userId) || 0;
      if (!force && !isRetry && now - lastTs < AUTO_SYNC_THROTTLE_MS) {
        return;
      }

      clearPendingRetry();
      if (isRetry) {
        reportSyncStarted(retryAttempt, MAX_AUTO_RETRIES);
      }

      try {
        const report = await runSync(userId, { silent: true });
        if (onMergeComplete) {
          onMergeComplete(report);
        }
        if (report.status === 'healthy' || report.status === 'merged' || report.status === 'conflict_pending') {
          retryAttempt = 0;
        } else {
          scheduleRetryIfEligible();
        }
      } catch (err) {
        logger.warn('Auto-sync integrity background check ignored error:', err);
        scheduleRetryIfEligible();
      }
    };

    const handleOnline = () => {
      retryAttempt = 0;
      void triggerAutoSync(true);
    };

    const handleOffline = () => {
      clearPendingRetry();
      retryAttempt = 0;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void triggerAutoSync();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const timer = options?.skipInitial
      ? null
      : setTimeout(() => {
          void triggerAutoSync();
        }, 100);

    return () => {
      disposed = true;
      clearPendingRetry();
      if (timer) clearTimeout(timer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  };
}
