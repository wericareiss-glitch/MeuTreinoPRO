/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { soundManager } from '../utils/audio';

interface UseRestTimerMediaSessionParams {
  hasStartedEver: boolean;
  isRunning: boolean;
  activeExerciseName?: string;
  restLabel: string;
  totalTime: number;
  timeLeftRef: React.MutableRefObject<number>;
  mediaPositionSyncTick: number;
  tr: (pt: string, en: string, es: string) => string;
  onToggleRunning: () => void;
  onAdjust: (delta: number) => void;
  onStopAndClose: () => void;
}

/**
 * Integrates the Rest Timer with the browser MediaSession API for Android/iOS
 * lock-screen and smartwatch transport controls without recreating metadata every second.
 */
export function useRestTimerMediaSession({
  hasStartedEver,
  isRunning,
  activeExerciseName,
  restLabel,
  totalTime,
  timeLeftRef,
  mediaPositionSyncTick,
  tr,
  onToggleRunning,
  onAdjust,
  onStopAndClose,
}: UseRestTimerMediaSessionParams): void {
  const isRunningRef = useRef(isRunning);
  const onToggleRunningRef = useRef(onToggleRunning);
  const onAdjustRef = useRef(onAdjust);
  const onStopAndCloseRef = useRef(onStopAndClose);
  isRunningRef.current = isRunning;
  onToggleRunningRef.current = onToggleRunning;
  onAdjustRef.current = onAdjust;
  onStopAndCloseRef.current = onStopAndClose;

  const isMediaActive = hasStartedEver || isRunning;

  // Update lock-screen metadata only on state or active exercise changes
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof MediaMetadata === 'undefined'
    ) {
      return;
    }
    if (!isMediaActive) {
      try {
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.metadata = null;
      } catch {
        // Ignore MediaSession errors
      }
      return;
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `⏱️ ${restLabel}`,
        artist: activeExerciseName
          ? `${tr('Exercício', 'Exercise', 'Ejercicio')}: ${activeExerciseName}`
          : tr('MeuTreino Pro • Recuperação', 'MeuTreino Pro • Recovery', 'MeuTreino Pro • Recuperación'),
        album: tr('Toque em ⏮ -15s  |  ⏭ +15s', 'Tap ⏮ -15s  |  ⏭ +15s', 'Toca ⏮ -15s  |  ⏭ +15s'),
        artwork: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.playbackState = isRunning ? 'playing' : 'paused';
    } catch {
      // Safe fallback if browser restricts MediaSession metadata updates
    }
  }, [isMediaActive, isRunning, activeExerciseName, restLabel, tr]);

  // Clear ghost lock-screen card when RestTimerDock unmounts (e.g. exiting active workout)
  useEffect(() => {
    return () => {
      if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
      try {
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.metadata = null;
      } catch {
        // Ignore MediaSession cleanup errors
      }
    };
  }, []);

  // Sync progress bar on start/pause/adjust/duration change
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    if (!isMediaActive) return;
    if (!('setPositionState' in navigator.mediaSession) || totalTime <= 0) return;

    try {
      const duration = Math.max(1, totalTime);
      const elapsed = Math.min(duration, Math.max(0, duration - timeLeftRef.current));
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: isRunning ? 1 : 0,
        position: elapsed,
      });
    } catch {
      // Some browsers reject playbackRate: 0 on older implementations; fallback silently
    }
  }, [isMediaActive, isRunning, totalTime, mediaPositionSyncTick, timeLeftRef]);

  // Register transport action handlers once while timer is active (no pause/resume flicker)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    if (!isMediaActive) return;

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Action not supported on this platform
      }
    };

    safeSetHandler('play', () => {
      if (!isRunningRef.current) onToggleRunningRef.current();
    });
    safeSetHandler('pause', () => {
      if (isRunningRef.current) onToggleRunningRef.current();
    });
    safeSetHandler('previoustrack', () => {
      onAdjustRef.current(-15);
      soundManager.vibrate(20);
    });
    safeSetHandler('seekbackward', () => {
      onAdjustRef.current(-15);
      soundManager.vibrate(20);
    });
    safeSetHandler('nexttrack', () => {
      onAdjustRef.current(15);
      soundManager.vibrate(20);
    });
    safeSetHandler('seekforward', () => {
      onAdjustRef.current(15);
      soundManager.vibrate(20);
    });
    safeSetHandler('stop', () => {
      onStopAndCloseRef.current();
    });

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('seekbackward', null);
      safeSetHandler('nexttrack', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('stop', null);
    };
  }, [isMediaActive]);
}
