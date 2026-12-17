/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Volume2, 
  VolumeX, 
  X, 
  ChevronUp, 
  ChevronDown, 
  Bell, 
  Clock, 
  Minimize2, 
  Maximize2,
  Smartphone
} from 'lucide-react';
import { soundManager } from '../utils/audio';
import { wakeLockManager } from '../utils/wakeLock';
import { sendAppNotification, requestNotificationPermission } from '../utils/notifications';
import { useI18n } from '../utils/i18n';

interface RestTimerDockProps {
  initialSeconds: number;
  triggerKey: number; // Incrementing counter to reset & restart timer
  resetKey?: number; // Incrementing counter to stop and hide timer (e.g. session end / logout)
  isMuted: boolean;
  onToggleMute: () => void;
  activeExerciseName?: string;
  hasBottomNav?: boolean;
}

export const RestTimerDock: React.FC<RestTimerDockProps> = ({
  initialSeconds,
  triggerKey,
  resetKey = 0,
  isMuted,
  onToggleMute,
  activeExerciseName,
  hasBottomNav = false,
}) => {
  const { t, tr, language } = useI18n();
  const [timeLeft, setTimeLeft] = useState(initialSeconds);
  const [totalTime, setTotalTime] = useState(initialSeconds);
  const [isRunning, setIsRunning] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isPip, setIsPip] = useState(true); // Modo discreto padrão (Mini pill flutuante)
  const [hasStartedEver, setHasStartedEver] = useState(false);
  const [justFinished, setJustFinished] = useState(false);
  const [isIOSDevice] = useState(() => soundManager.isIOSDevice());
  const [iosKeepAliveEnabled, setIosKeepAliveEnabled] = useState(() =>
    soundManager.getIOSKeepAliveEnabled()
  );
  const [pocketAlertFeedback, setPocketAlertFeedback] = useState<'granted' | 'denied' | 'unsupported' | null>(null);
  const pocketFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (pocketFeedbackTimerRef.current) {
        clearTimeout(pocketFeedbackTimerRef.current);
      }
      if (finishFlashTimerRef.current) {
        clearTimeout(finishFlashTimerRef.current);
      }
    };
  }, []);

  const restLabel = language === 'en' ? 'Rest' : 'Descanso';
  const resetLabel = language === 'en' ? 'Reset' : 'Reiniciar';
  const pocketAlertLabel =
    pocketAlertFeedback === 'granted'
      ? tr('Alerta Ativo ✓', 'Alert Active ✓', 'Alerta Activa ✓')
      : pocketAlertFeedback === 'denied'
      ? tr('Permissão Negada', 'Permission Denied', 'Permiso Denegado')
      : pocketAlertFeedback === 'unsupported'
      ? tr('Indisponível', 'Unavailable', 'No Disponible')
      : language === 'en'
      ? 'Pocket Alert'
      : language === 'es'
      ? 'Alerta en Bolsillo'
      : 'Alerta no Bolso';
  const lockscreenLabel =
    language === 'en'
      ? 'Lock Screen & Smartwatch Controls Active'
      : language === 'es'
      ? 'Controles en Pantalla de Bloqueo y Reloj Activos'
      : 'Controles na Tela de Bloqueio & Smartwatch Ativos';

  const prevTriggerRef = useRef(triggerKey);
  const prevResetRef = useRef(resetKey);
  const endTimeRef = useRef<number | null>(null);
  const lastBeepSecRef = useRef<number | null>(null);
  const hasFinishedAlertedRef = useRef<boolean>(false);
  const timeLeftRef = useRef<number>(timeLeft);
  const isRunningRef = useRef<boolean>(isRunning);
  const totalTimeRef = useRef<number>(totalTime);

  timeLeftRef.current = timeLeft;
  isRunningRef.current = isRunning;
  totalTimeRef.current = totalTime;

  // Auto start or reset timer when triggerKey changes (e.g. set completed)
  useEffect(() => {
    if (triggerKey > 0 && triggerKey !== prevTriggerRef.current) {
      prevTriggerRef.current = triggerKey;
      if (finishFlashTimerRef.current) {
        clearTimeout(finishFlashTimerRef.current);
        finishFlashTimerRef.current = null;
      }
      setJustFinished(false);
      setTimeLeft(initialSeconds);
      setTotalTime(initialSeconds);
      timeLeftRef.current = initialSeconds;
      totalTimeRef.current = initialSeconds;
      endTimeRef.current = Date.now() + initialSeconds * 1000;
      lastBeepSecRef.current = null;
      hasFinishedAlertedRef.current = false;
      setIsRunning(true);
      setHasStartedEver(true);
      setIsPip(true);
      setMediaPositionSyncTick((prev) => prev + 1);
    }
  }, [triggerKey, initialSeconds]);

  // Stop & dismiss timer when resetKey increments (session finished/discarded or user changed)
  useEffect(() => {
    if (resetKey !== prevResetRef.current) {
      prevResetRef.current = resetKey;
      endTimeRef.current = null;
      lastBeepSecRef.current = null;
      hasFinishedAlertedRef.current = true;
      if (finishFlashTimerRef.current) {
        clearTimeout(finishFlashTimerRef.current);
        finishFlashTimerRef.current = null;
      }
      setJustFinished(false);
      setIsRunning(false);
      setHasStartedEver(false);
      setIsExpanded(false);
      setTimeLeft(initialSeconds);
      setTotalTime(initialSeconds);
      timeLeftRef.current = initialSeconds;
      totalTimeRef.current = initialSeconds;
      soundManager.stopBackgroundKeepAlive();
      wakeLockManager.release('rest_timer').catch(() => {});
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'none';
          navigator.mediaSession.metadata = null;
        } catch {
          // Ignore mediaSession cleanup errors
        }
      }
    }
  }, [resetKey, initialSeconds]);

  // Gerenciamento de WakeLock (por token) e Áudio contínuo em background somente durante o descanso ativo
  useEffect(() => {
    if (isRunning) {
      soundManager.startBackgroundKeepAlive();
      wakeLockManager.request('rest_timer').catch(() => {});
    } else {
      soundManager.stopBackgroundKeepAlive();
      wakeLockManager.release('rest_timer').catch(() => {});
    }
    return () => {
      soundManager.stopBackgroundKeepAlive();
      wakeLockManager.release('rest_timer').catch(() => {});
    };
  }, [isRunning]);

  const triggerCompletionAlert = useCallback(() => {
    if (hasFinishedAlertedRef.current) return;
    hasFinishedAlertedRef.current = true;
    soundManager.playTimerFinish();
    soundManager.vibrate([300, 150, 300, 150, 500]);

    // Feedback visual tátil para compensar ausência de vibração no iOS Safari
    setJustFinished(true);
    if (finishFlashTimerRef.current) {
      clearTimeout(finishFlashTimerRef.current);
    }
    finishFlashTimerRef.current = setTimeout(() => {
      setJustFinished(false);
      finishFlashTimerRef.current = null;
    }, 3000);

    sendAppNotification(
      t.active.restCompleteToast,
      activeExerciseName
        ? language === 'en'
          ? `Recovery complete for ${activeExerciseName}. Back to full focus!`
          : language === 'es'
          ? `Recuperación completada para ${activeExerciseName}. ¡Vuelve con foco máximo!`
          : `Recuperação concluída para ${activeExerciseName}. Volte com foco máximo!`
        : t.active.restNextExercise,
      'rest-timer-alert'
    );
  }, [activeExerciseName, language, t.active.restCompleteToast, t.active.restNextExercise]);

  const [mediaPositionSyncTick, setMediaPositionSyncTick] = useState(0);

  const handleAdjust = useCallback((delta: number) => {
    if (delta < 0 && timeLeftRef.current <= 0) {
      return;
    }
    const next = Math.max(0, timeLeftRef.current + delta);
    timeLeftRef.current = next;
    setTimeLeft(next);
    setMediaPositionSyncTick((v) => v + 1);

    if (next === 0) {
      endTimeRef.current = null;
      hasFinishedAlertedRef.current = true;
      lastBeepSecRef.current = null;
      setIsRunning(false);
      return;
    }

    if (next > totalTimeRef.current) {
      totalTimeRef.current = next;
      setTotalTime(next);
    }
    hasFinishedAlertedRef.current = false;
    lastBeepSecRef.current = null;
    if (isRunningRef.current) {
      endTimeRef.current = Date.now() + next * 1000;
    }
  }, []);

  const handleToggleRunning = useCallback(() => {
    if (isRunningRef.current) {
      endTimeRef.current = null;
      setIsRunning(false);
    } else {
      const base = timeLeftRef.current > 0 ? timeLeftRef.current : Math.max(5, totalTimeRef.current);
      timeLeftRef.current = base;
      setTimeLeft(base);
      hasFinishedAlertedRef.current = false;
      lastBeepSecRef.current = null;
      endTimeRef.current = Date.now() + base * 1000;
      setIsRunning(true);
    }
  }, []);

  const handleStopAndClose = useCallback(() => {
    setIsRunning(false);
    endTimeRef.current = null;
    setHasStartedEver(false);
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.metadata = null;
      } catch {
        // Ignore mediaSession cleanup errors
      }
    }
  }, []);

  // Sync remaining time whenever the app wakes up (screen unlocked, tab visible, window focused)
  useEffect(() => {
    const syncTime = () => {
      if (isRunning && endTimeRef.current) {
        const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
        setTimeLeft(remaining);
        if (remaining <= 0) {
          setIsRunning(false);
          endTimeRef.current = null;
          triggerCompletionAlert();
        }
      }
    };

    document.addEventListener('visibilitychange', syncTime);
    window.addEventListener('focus', syncTime);
    window.addEventListener('pageshow', syncTime);

    return () => {
      document.removeEventListener('visibilitychange', syncTime);
      window.removeEventListener('focus', syncTime);
      window.removeEventListener('pageshow', syncTime);
    };
  }, [isRunning, triggerCompletionAlert]);

  // Timer countdown loop based on wall-clock time (stable interval — no per-second teardown)
  useEffect(() => {
    if (!isRunning) return;

    if (!endTimeRef.current) {
      endTimeRef.current = Date.now() + Math.max(1, timeLeftRef.current) * 1000;
      hasFinishedAlertedRef.current = false;
    }

    const interval = setInterval(() => {
      if (!endTimeRef.current) return;
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setTimeLeft((prev) => (prev === remaining ? prev : remaining));

      if (remaining <= 0) {
        clearInterval(interval);
        setIsRunning(false);
        endTimeRef.current = null;
        triggerCompletionAlert();
      } else if (remaining <= 3 && remaining >= 1) {
        if (lastBeepSecRef.current !== remaining) {
          lastBeepSecRef.current = remaining;
          soundManager.playCountdownBeep(remaining);
        }
      }
    }, 250);

    return () => clearInterval(interval);
  }, [isRunning, triggerCompletionAlert]);

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  // ============================================================================
  // MediaSession API: Controles na Tela de Bloqueio (Android / iOS) & Smartwatches
  // Atualiza metadados apenas em mudanças de estado/exercício (sem recriar a cada segundo)
  // ============================================================================
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') {
      return;
    }
    if (!hasStartedEver && !isRunning) {
      try {
        navigator.mediaSession.playbackState = 'none';
      } catch {}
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
  }, [hasStartedEver, isRunning, activeExerciseName, restLabel, tr]);

  // Sincroniza a barra de progresso do MediaSession somente ao iniciar/pausar/ajustar/trocar duração
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    if (!hasStartedEver && !isRunning) return;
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
  }, [hasStartedEver, isRunning, totalTime, mediaPositionSyncTick]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    if (!hasStartedEver && !isRunning) return;

    const safeSetHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Action not supported on this platform
      }
    };

    safeSetHandler('play', () => {
      if (!isRunning) handleToggleRunning();
    });
    safeSetHandler('pause', () => {
      if (isRunning) handleToggleRunning();
    });
    safeSetHandler('previoustrack', () => {
      handleAdjust(-15);
      soundManager.vibrate(20);
    });
    safeSetHandler('seekbackward', () => {
      handleAdjust(-15);
      soundManager.vibrate(20);
    });
    safeSetHandler('nexttrack', () => {
      handleAdjust(15);
      soundManager.vibrate(20);
    });
    safeSetHandler('seekforward', () => {
      handleAdjust(15);
      soundManager.vibrate(20);
    });
    safeSetHandler('stop', () => {
      handleStopAndClose();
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
  }, [hasStartedEver, isRunning, handleToggleRunning, handleAdjust, handleStopAndClose]);

  if (!hasStartedEver && !isRunning) return null;

  const progressPercent = totalTime > 0 ? ((totalTime - timeLeft) / totalTime) * 100 : 0;

  const handlePreset = (secs: number) => {
    setTotalTime(secs);
    setTimeLeft(secs);
    totalTimeRef.current = secs;
    timeLeftRef.current = secs;
    hasFinishedAlertedRef.current = false;
    lastBeepSecRef.current = null;
    endTimeRef.current = Date.now() + secs * 1000;
    setIsRunning(true);
    setMediaPositionSyncTick((prev) => prev + 1);
  };

  const handleReset = () => {
    setIsRunning(false);
    endTimeRef.current = null;
    hasFinishedAlertedRef.current = false;
    lastBeepSecRef.current = null;
    timeLeftRef.current = totalTime;
    setTimeLeft(totalTime);
    setMediaPositionSyncTick((prev) => prev + 1);
  };

  const isMediaSessionSupported = typeof navigator !== 'undefined' && 'mediaSession' in navigator;

  // Posição vertical inteligente: se a barra inferior estiver presente, eleva o timer para não cobrir abas.
  // Durante treino ativo (sem abas), ancora rente à área de segurança (safe area) do aparelho.
  const bottomPositionClass = hasBottomNav
    ? 'bottom-[max(4.75rem,calc(4.25rem+env(safe-area-inset-bottom)))] md:bottom-5'
    : 'bottom-[max(1rem,env(safe-area-inset-bottom))] md:bottom-5';

  // 1. MODO ULTRA-COMPACTO DISCRETO (Mini Pill / Pip Flutuante)
  if (isPip) {
    return (
      <div className={`fixed ${bottomPositionClass} left-1/2 -translate-x-1/2 z-30 animate-fadeIn transition-all duration-200`}>
        <div
          className={`bg-[#0b1220]/95 backdrop-blur-xl border rounded-2xl px-2.5 sm:px-3.5 py-2 shadow-2xl shadow-black/70 flex items-center gap-1.5 sm:gap-2 ring-1 transition-all max-w-[calc(100vw-1rem)] ${
            justFinished
              ? 'border-emerald-400 ring-emerald-400/40 animate-rest-finish'
              : 'border-sky-500/35 ring-sky-400/15'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-xs font-semibold text-slate-400 hidden sm:inline">
              {restLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              handleAdjust(-15);
              soundManager.vibrate(15);
            }}
            disabled={timeLeft <= 0}
            className="min-h-[34px] px-2 py-1 rounded-xl bg-slate-800/90 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 text-[11px] font-mono font-semibold border border-slate-700/80 cursor-pointer active:scale-95 transition-colors shrink-0"
            title={tr('Menos 15s', 'Minus 15s', 'Menos 15s')}
            aria-label={tr('Subtrair 15 segundos do descanso', 'Subtract 15 seconds from rest', 'Restar 15 segundos al descanso')}
          >
            -15s
          </button>

          <span className={`text-sm font-mono font-extrabold tabular-nums tracking-tight px-0.5 ${timeLeft <= 5 ? 'text-amber-400' : 'text-sky-300'}`}>
            {formattedTime}
          </span>

          <button
            type="button"
            onClick={() => {
              handleAdjust(15);
              soundManager.vibrate(15);
            }}
            className="min-h-[34px] px-2 py-1 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[11px] font-mono font-semibold border border-sky-500/30 cursor-pointer active:scale-95 transition-colors shrink-0"
            title={tr('Mais 15s', 'Add 15s', 'Añadir 15s')}
            aria-label={tr('Adicionar 15 segundos ao descanso', 'Add 15 seconds to rest', 'Añadir 15 segundos al descanso')}
          >
            +15s
          </button>

          <button
            type="button"
            onClick={handleToggleRunning}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer active:scale-95 ${
              isRunning ? 'bg-amber-400 hover:bg-amber-300 text-slate-950' : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
            title={isRunning ? tr('Pausar', 'Pause', 'Pausar') : tr('Retomar', 'Resume', 'Reanudar')}
            aria-label={isRunning ? tr('Pausar descanso', 'Pause rest', 'Pausar descanso') : tr('Retomar descanso', 'Resume rest', 'Reanudar descanso')}
          >
            {isRunning ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => setIsPip(false)}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 flex items-center justify-center transition-colors cursor-pointer"
            title={tr('Expandir barra', 'Expand bar', 'Expandir barra')}
            aria-label={tr('Expandir barra de descanso', 'Expand rest timer bar', 'Expandir barra de descanso')}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleStopAndClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer"
            title={tr('Fechar descanso', 'Close rest timer', 'Cerrar descanso')}
            aria-label={tr('Fechar descanso', 'Close rest timer', 'Cerrar descanso')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // 2. MODO PADRÃO COMPACTO & RESPONSIVO (Capsule Moderna)
  return (
    <div className={`fixed ${bottomPositionClass} left-1/2 -translate-x-1/2 z-30 w-[calc(100vw-1.5rem)] max-w-md animate-fadeIn transition-all duration-200`}>
      <div
        className={`bg-[#0e1628]/95 backdrop-blur-xl border rounded-2xl p-3 sm:p-3.5 shadow-2xl shadow-black/75 ring-1 transition-all ${
          justFinished
            ? 'border-emerald-400 ring-emerald-400/40 animate-rest-finish'
            : 'border-sky-500/30 ring-sky-400/15'
        }`}
      >
        {/* Barra de Progresso Fina no Topo */}
        <div className="w-full h-1.5 bg-slate-800/90 rounded-full overflow-hidden mb-2.5">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              timeLeft <= 5 ? 'bg-amber-400' : 'bg-sky-400'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Linha Principal de Controle */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-sky-400" />
            </div>

            <div className="flex flex-col">
              <span className="text-[10px] font-semibold text-slate-400 leading-none">
                {restLabel}
              </span>
              <span
                className={`text-xl font-extrabold font-mono tracking-tight tabular-nums leading-tight ${
                  timeLeft <= 5 ? 'text-amber-400' : 'text-sky-300'
                }`}
              >
                {formattedTime}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleAdjust(-15)}
              className="min-h-[38px] px-2.5 py-1 bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-mono text-xs font-semibold rounded-xl border border-slate-700/80 transition-colors active:scale-95 cursor-pointer"
              title={tr('Menos 15s (também disponível na tela de bloqueio ⏮)', 'Minus 15s (also available on lock screen ⏮)', 'Menos 15s (también disponible en pantalla de bloqueo ⏮)')}
            >
              -15s
            </button>
            <button
              type="button"
              onClick={() => handleAdjust(30)}
              className="min-h-[38px] px-2.5 py-1 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 font-mono text-xs font-semibold rounded-xl border border-sky-500/30 transition-colors active:scale-95 cursor-pointer"
              title={tr('Mais 30s (na tela de bloqueio ⏭ adiciona +15s)', 'Plus 30s (lock screen ⏭ adds +15s)', 'Más 30s (en pantalla de bloqueo ⏭ añade +15s)')}
            >
              +30s
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleRunning}
              className={`w-10 h-10 rounded-xl font-bold flex items-center justify-center transition-colors cursor-pointer shadow-sm active:scale-95 ${
                isRunning
                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
              title={isRunning ? tr('Pausar Cronômetro', 'Pause Timer', 'Pausar Temporizador') : tr('Continuar Cronômetro', 'Resume Timer', 'Reanudar Temporizador')}
              aria-label={isRunning ? tr('Pausar Cronômetro', 'Pause Timer', 'Pausar Temporizador') : tr('Continuar Cronômetro', 'Resume Timer', 'Reanudar Temporizador')}
            >
              {isRunning ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={() => setIsPip(true)}
              className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              title={tr('Minimizar para chip compacto', 'Minimize to compact chip', 'Minimizar a chip compacto')}
              aria-label={tr('Minimizar descanso', 'Minimize rest timer', 'Minimizar descanso')}
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              title={isExpanded ? tr('Ocultar opções', 'Hide options', 'Ocultar opciones') : tr('Mais opções e presets', 'More options and presets', 'Más opciones y presets')}
              aria-label={isExpanded ? tr('Ocultar opções', 'Hide options', 'Ocultar opciones') : tr('Mais opções e presets', 'More options and presets', 'Más opciones y presets')}
            >
              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleStopAndClose}
              className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer"
              title={tr('Fechar descanso', 'Close rest timer', 'Cerrar descanso')}
              aria-label={tr('Fechar descanso', 'Close rest timer', 'Cerrar descanso')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Linha Expandida: Presets, MediaSession Lockscreen Info e Configurações Secundárias */}
        {isExpanded && (
          <div className="mt-2.5 pt-2 border-t border-slate-800/80 space-y-2 animate-fadeIn">
            {/* Presets de Tempo */}
            <div className="flex items-center justify-between gap-1 flex-wrap">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Presets:</span>
              <div className="flex items-center gap-1">
                {[30, 45, 60, 90, 120].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => handlePreset(sec)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer ${
                      totalTime === sec
                        ? 'bg-sky-500 text-slate-950 font-black'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            {isMediaSessionSupported && (
              <div className="px-2.5 py-1.5 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-between gap-2 text-[10px] text-sky-300">
                <div className="flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="font-bold">{lockscreenLabel}</span>
                </div>
                <span className="font-mono text-[9px] text-slate-400">⏮ -15s · ⏯ · ⏭ +15s</span>
              </div>
            )}

            {isIOSDevice && (
              <div className="px-2.5 py-2 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2 text-[10px]">
                <div className="min-w-0">
                  <span className="font-bold text-slate-200 block">
                    {tr('Áudio contínuo em tela bloqueada (iOS)', 'Background lock-screen audio (iOS)', 'Audio continuo en pantalla bloqueada (iOS)')}
                  </span>
                  <span className="text-slate-400 block truncate">
                    {tr('Desativado por padrão para não pausar sua música.', 'Off by default so your music stays playing.', 'Desactivado por defecto para no pausar tu música.')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !iosKeepAliveEnabled;
                    setIosKeepAliveEnabled(next);
                    soundManager.setIOSKeepAliveEnabled(next);
                    if (next && isRunning) {
                      soundManager.startBackgroundKeepAlive();
                    }
                  }}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg font-bold shrink-0 border transition-colors cursor-pointer ${
                    iosKeepAliveEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {iosKeepAliveEnabled ? t.nav.onLabel : t.nav.offLabel}
                </button>
              </div>
            )}

            {/* Ações Secundárias (Reset, Mute, Notificações) */}
            <div className="flex items-center justify-between pt-1 border-t border-slate-800/60 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                  title={resetLabel}
                >
                  <RotateCcw className="w-3 h-3 text-slate-400" />
                  <span>{resetLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleMute}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                  title={isMuted ? t.nav.enableSounds : t.nav.muteSounds}
                >
                  {isMuted ? <VolumeX className="w-3 h-3 text-slate-500" /> : <Volume2 className="w-3 h-3 text-emerald-400" />}
                  <span>{isMuted ? t.nav.offLabel : t.nav.onLabel}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={async () => {
                  let nextStatus: 'granted' | 'denied' | 'unsupported' = 'unsupported';
                  if (typeof window !== 'undefined' && 'Notification' in window) {
                    try {
                      const granted = await requestNotificationPermission();
                      nextStatus = granted ? 'granted' : 'denied';
                    } catch {
                      nextStatus = 'denied';
                    }
                  }
                  setPocketAlertFeedback(nextStatus);
                  if (pocketFeedbackTimerRef.current) {
                    clearTimeout(pocketFeedbackTimerRef.current);
                  }
                  pocketFeedbackTimerRef.current = setTimeout(() => {
                    setPocketAlertFeedback(null);
                  }, 3000);
                }}
                className={`px-2 py-1 rounded-lg border flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
                  pocketAlertFeedback === 'granted'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : pocketAlertFeedback === 'denied'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                }`}
                title={pocketAlertLabel}
              >
                <Bell className={`w-3 h-3 ${pocketAlertFeedback === 'granted' ? 'text-emerald-400' : pocketAlertFeedback === 'denied' ? 'text-rose-400' : 'text-amber-400'}`} />
                <span>{pocketAlertLabel}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
