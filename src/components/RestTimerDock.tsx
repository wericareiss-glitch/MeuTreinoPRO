/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play,
  Pause,
  X,
  ChevronUp,
  ChevronDown,
  Clock,
  Minimize2,
} from 'lucide-react';
import { soundManager } from '../utils/audio';
import { wakeLockManager } from '../utils/wakeLock';
import { useI18n } from '../utils/i18n';
import { useRestTimerMediaSession } from '../hooks/useRestTimerMediaSession';
import { useVirtualKeyboardOpen } from '../hooks/useVirtualKeyboard';
import { subscribeToAppResume } from '../utils/appLifecycle';
import { registerModalBackHandler } from '../utils/mobileBackStack';
import { HoldRepeatButton } from './common/HoldRepeatButton';
import { RestTimerPipChip } from './restTimer/RestTimerPipChip';
import { RestTimerExpandedDrawer } from './restTimer/RestTimerExpandedDrawer';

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
  const isKeyboardOpen = useVirtualKeyboardOpen();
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

  const clearFinishFlash = useCallback(() => {
    if (finishFlashTimerRef.current) {
      clearTimeout(finishFlashTimerRef.current);
      finishFlashTimerRef.current = null;
    }
    setJustFinished(false);
  }, []);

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

  // No Android, pressionar Voltar com o painel expandido do descanso recolhe o painel primeiro
  useEffect(() => {
    if (!hasStartedEver || isPip || !isExpanded) return;
    return registerModalBackHandler(() => setIsExpanded(false));
  }, [hasStartedEver, isPip, isExpanded]);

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

  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const prevTriggerRef = useRef(triggerKey);
  const prevResetRef = useRef(resetKey);
  const endTimeRef = useRef<number | null>(null);
  const lastBeepSecRef = useRef<number | null>(null);
  const hasAnnouncedTenSecRef = useRef<boolean>(false);
  const hasFinishedAlertedRef = useRef<boolean>(false);
  const timeLeftRef = useRef<number>(timeLeft);
  const isRunningRef = useRef<boolean>(isRunning);
  const totalTimeRef = useRef<number>(totalTime);
  const trRef = useRef(tr);

  timeLeftRef.current = timeLeft;
  isRunningRef.current = isRunning;
  totalTimeRef.current = totalTime;
  trRef.current = tr;

  // Auto start or reset timer when triggerKey changes (e.g. set completed)
  useEffect(() => {
    if (triggerKey > 0 && triggerKey !== prevTriggerRef.current) {
      prevTriggerRef.current = triggerKey;
      clearFinishFlash();
      setTimeLeft(initialSeconds);
      setTotalTime(initialSeconds);
      timeLeftRef.current = initialSeconds;
      totalTimeRef.current = initialSeconds;
      endTimeRef.current = Date.now() + initialSeconds * 1000;
      lastBeepSecRef.current = null;
      hasAnnouncedTenSecRef.current = initialSeconds <= 10;
      hasFinishedAlertedRef.current = false;
      setIsRunning(true);
      setHasStartedEver(true);
      setIsPip(true);
      setMediaPositionSyncTick((prev) => prev + 1);
      setLiveAnnouncement(
        trRef.current(
          `Descanso iniciado: ${initialSeconds} segundos.`,
          `Rest timer started: ${initialSeconds} seconds.`,
          `Descanso iniciado: ${initialSeconds} segundos.`
        )
      );
    }
  }, [triggerKey, initialSeconds, clearFinishFlash]);

  // Stop & dismiss timer when resetKey increments (session finished/discarded or user changed)
  useEffect(() => {
    if (resetKey !== prevResetRef.current) {
      prevResetRef.current = resetKey;
      endTimeRef.current = null;
      lastBeepSecRef.current = null;
      hasAnnouncedTenSecRef.current = false;
      hasFinishedAlertedRef.current = true;
      clearFinishFlash();
      setIsRunning(false);
      setHasStartedEver(false);
      setIsExpanded(false);
      setTimeLeft(initialSeconds);
      setTotalTime(initialSeconds);
      timeLeftRef.current = initialSeconds;
      totalTimeRef.current = initialSeconds;
      soundManager.stopBackgroundKeepAlive('rest_timer');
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
  }, [resetKey, initialSeconds, clearFinishFlash]);

  // Gerenciamento de WakeLock (por token) e Áudio contínuo em background somente durante o descanso ativo
  useEffect(() => {
    if (isRunning) {
      soundManager.startBackgroundKeepAlive('rest_timer');
      wakeLockManager.request('rest_timer').catch(() => {});
    } else {
      soundManager.stopBackgroundKeepAlive('rest_timer');
      wakeLockManager.release('rest_timer').catch(() => {});
    }
    return () => {
      soundManager.stopBackgroundKeepAlive('rest_timer');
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

    setLiveAnnouncement(t.active.restCompleteToast);

    const alertTitle = t.active.restCompleteToast;
    const alertBody = activeExerciseName
      ? language === 'en'
        ? `Recovery complete for ${activeExerciseName}. Back to full focus!`
        : language === 'es'
        ? `Recuperación completada para ${activeExerciseName}. ¡Vuelve con foco máximo!`
        : `Recuperação concluída para ${activeExerciseName}. Volte com foco máximo!`
      : t.active.restNextExercise;
    void import('../utils/notifications')
      .then(({ sendAppNotification }) => sendAppNotification(alertTitle, alertBody, 'rest-timer-alert'))
      .catch(() => {});
  }, [activeExerciseName, language, t.active.restCompleteToast, t.active.restNextExercise]);

  const [mediaPositionSyncTick, setMediaPositionSyncTick] = useState(0);

  const handleAdjust = useCallback((delta: number) => {
    if (delta < 0 && timeLeftRef.current <= 0) {
      return;
    }
    clearFinishFlash();
    const next = Math.max(0, timeLeftRef.current + delta);
    timeLeftRef.current = next;
    setTimeLeft(next);
    setMediaPositionSyncTick((v) => v + 1);
    hasAnnouncedTenSecRef.current = next <= 10;

    if (next === 0) {
      endTimeRef.current = null;
      hasFinishedAlertedRef.current = true;
      lastBeepSecRef.current = null;
      setIsRunning(false);
      setLiveAnnouncement(
        trRef.current('Descanso zerado.', 'Rest timer cleared.', 'Descanso reiniciado a cero.')
      );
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
    setLiveAnnouncement(
      trRef.current(
        `Descanso ajustado para ${next} segundos.`,
        `Rest timer adjusted to ${next} seconds.`,
        `Descanso ajustado a ${next} segundos.`
      )
    );
  }, [clearFinishFlash]);

  const handleToggleRunning = useCallback(() => {
    if (isRunningRef.current) {
      endTimeRef.current = null;
      setIsRunning(false);
      setLiveAnnouncement(
        trRef.current(
          `Descanso pausado com ${timeLeftRef.current} segundos restantes.`,
          `Rest timer paused with ${timeLeftRef.current} seconds left.`,
          `Descanso pausado con ${timeLeftRef.current} segundos restantes.`
        )
      );
    } else {
      clearFinishFlash();
      const base = timeLeftRef.current > 0 ? timeLeftRef.current : Math.max(5, totalTimeRef.current);
      timeLeftRef.current = base;
      setTimeLeft(base);
      hasFinishedAlertedRef.current = false;
      hasAnnouncedTenSecRef.current = base <= 10;
      lastBeepSecRef.current = null;
      endTimeRef.current = Date.now() + base * 1000;
      setIsRunning(true);
      setLiveAnnouncement(
        trRef.current(
          `Descanso retomado: ${base} segundos restantes.`,
          `Rest timer resumed: ${base} seconds remaining.`,
          `Descanso reanudado: ${base} segundos restantes.`
        )
      );
    }
  }, [clearFinishFlash]);

  const handleStopAndClose = useCallback(() => {
    clearFinishFlash();
    setIsRunning(false);
    endTimeRef.current = null;
    hasAnnouncedTenSecRef.current = false;
    setHasStartedEver(false);
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.metadata = null;
      } catch {
        // Ignore mediaSession cleanup errors
      }
    }
  }, [clearFinishFlash]);

  // Sync remaining time immediately whenever the app wakes up (screen unlocked, bfcache, frozen resume, tab visible)
  useEffect(() => {
    const syncTime = () => {
      if (isRunning && endTimeRef.current) {
        const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
        timeLeftRef.current = remaining;
        setTimeLeft((prev) => (prev === remaining ? prev : remaining));
        setMediaPositionSyncTick((v) => v + 1);
        if (remaining <= 0) {
          setIsRunning(false);
          endTimeRef.current = null;
          triggerCompletionAlert();
        }
      }
    };

    return subscribeToAppResume(syncTime);
  }, [isRunning, triggerCompletionAlert]);

  // Timer countdown loop aligned to exact second boundaries (1x/s foreground, 0.5x/s hidden until alert window)
  useEffect(() => {
    if (!isRunning) return;

    if (!endTimeRef.current) {
      endTimeRef.current = Date.now() + Math.max(1, timeLeftRef.current) * 1000;
      hasFinishedAlertedRef.current = false;
    }

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const tickAndSchedule = () => {
      if (cancelled || !endTimeRef.current) return;
      const remainingMs = endTimeRef.current - Date.now();
      const remaining = Math.max(0, Math.ceil(remainingMs / 1000));
      timeLeftRef.current = remaining;

      const isHidden = typeof document !== 'undefined' && document.hidden;
      if (!isHidden || remaining <= 0) {
        setTimeLeft((prev) => (prev === remaining ? prev : remaining));
      }

      if (remaining <= 0) {
        setIsRunning(false);
        endTimeRef.current = null;
        triggerCompletionAlert();
        return;
      }

      if (remaining === 10 && !hasAnnouncedTenSecRef.current) {
        hasAnnouncedTenSecRef.current = true;
        setLiveAnnouncement(
          trRef.current(
            '10 segundos restantes de descanso.',
            '10 seconds of rest remaining.',
            'Quedan 10 segundos de descanso.'
          )
        );
      } else if (remaining <= 3 && remaining >= 1) {
        if (lastBeepSecRef.current !== remaining) {
          lastBeepSecRef.current = remaining;
          soundManager.playCountdownBeep(remaining);
        }
      }

      const nextBoundaryMs = (remaining - 1) * 1000;
      const delayMs =
        isHidden && remaining > 11
          ? Math.min(2000, Math.max(250, remainingMs - 10500))
          : Math.max(50, Math.min(1015, remainingMs - nextBoundaryMs + 15));

      timeoutId = setTimeout(tickAndSchedule, delayMs);
    };

    tickAndSchedule();

    return () => {
      cancelled = true;
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [isRunning, triggerCompletionAlert, mediaPositionSyncTick]);

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  useRestTimerMediaSession({
    hasStartedEver,
    isRunning,
    activeExerciseName,
    restLabel,
    totalTime,
    timeLeftRef,
    mediaPositionSyncTick,
    tr,
    onToggleRunning: handleToggleRunning,
    onAdjust: handleAdjust,
    onStopAndClose: handleStopAndClose,
  });

  if (!hasStartedEver && !isRunning) return null;

  const progressPercent = totalTime > 0 ? ((totalTime - timeLeft) / totalTime) * 100 : 0;

  const handlePreset = (secs: number) => {
    clearFinishFlash();
    setTotalTime(secs);
    setTimeLeft(secs);
    totalTimeRef.current = secs;
    timeLeftRef.current = secs;
    hasFinishedAlertedRef.current = false;
    hasAnnouncedTenSecRef.current = secs <= 10;
    lastBeepSecRef.current = null;
    endTimeRef.current = Date.now() + secs * 1000;
    setIsRunning(true);
    setMediaPositionSyncTick((prev) => prev + 1);
    setLiveAnnouncement(
      trRef.current(
        `Descanso iniciado: ${secs} segundos.`,
        `Rest timer started: ${secs} seconds.`,
        `Descanso iniciado: ${secs} segundos.`
      )
    );
  };

  const handleReset = () => {
    clearFinishFlash();
    setIsRunning(false);
    endTimeRef.current = null;
    hasFinishedAlertedRef.current = false;
    hasAnnouncedTenSecRef.current = totalTime <= 10;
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

  const keyboardHideClass = isKeyboardOpen
    ? 'max-md:opacity-0 max-md:pointer-events-none max-md:translate-y-4'
    : '';

  // 1. MODO ULTRA-COMPACTO DISCRETO (Mini Pill / Pip Flutuante)
  if (isPip) {
    return (
      <RestTimerPipChip
        bottomPositionClass={bottomPositionClass}
        keyboardHideClass={keyboardHideClass}
        justFinished={justFinished}
        timeLeft={timeLeft}
        formattedTime={formattedTime}
        isRunning={isRunning}
        liveAnnouncement={liveAnnouncement}
        tr={tr}
        onAdjust={handleAdjust}
        onExpandToCapsule={() => setIsPip(false)}
        onToggleRunning={handleToggleRunning}
        onStopAndClose={handleStopAndClose}
      />
    );
  }

  // 2. MODO PADRÃO COMPACTO & RESPONSIVO (Capsule Moderna — 2 linhas limpas no mobile, 1 linha no desktop)
  return (
    <div className={`fixed ${bottomPositionClass} left-1/2 -translate-x-1/2 z-30 w-[calc(100vw-1.5rem-env(safe-area-inset-left)-env(safe-area-inset-right))] max-w-md animate-fadeIn transition-[background-color,border-color,color,transform,opacity] duration-200 ${keyboardHideClass}`}>
      <div
        className={`bg-[#0e1628]/[0.98] sm:bg-[#0e1628]/95 sm:backdrop-blur-xl border rounded-2xl p-3 sm:p-3.5 shadow-2xl shadow-black/75 transition-[background-color,border-color,color,transform,opacity] ${
          justFinished
            ? 'border-emerald-400 ring-1 ring-emerald-400/40 animate-rest-finish'
            : 'border-slate-700/90'
        }`}
      >
        {/* Barra de Progresso Fina no Topo */}
        <div className="w-full h-1.5 bg-slate-800/90 rounded-full overflow-hidden mb-2.5">
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${
              timeLeft <= 5 ? 'bg-amber-400' : 'bg-emerald-400'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Linha Principal de Controle (zero aperto em 360px) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-emerald-400" />
            </div>

            <div className="flex flex-col">
              <span className="text-xs sm:text-[11px] font-semibold text-slate-400 leading-none">
                {restLabel}
              </span>
              <span
                className={`text-xl font-extrabold font-mono tracking-tight tabular-nums leading-tight ${
                  timeLeft <= 5 ? 'text-amber-400' : 'text-emerald-300'
                }`}
              >
                {formattedTime}
              </span>
            </div>
          </div>

          {/* Desktop/Tablet: ajustes inline na mesma linha */}
          <div className="hidden sm:flex items-center gap-1.5">
            <HoldRepeatButton
              onStep={() => handleAdjust(-15)}
              disabled={timeLeft <= 0}
              className="min-h-[44px] md:min-h-[38px] px-3 md:px-2.5 py-1 bg-slate-800/90 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-mono text-xs font-semibold tabular-nums select-none rounded-xl border border-slate-700/80 transition-colors active:scale-95 cursor-pointer touch-manipulation"
              title={tr('Menos 15s (também disponível na tela de bloqueio)', 'Minus 15s (also available on lock screen)', 'Menos 15s (también disponible en pantalla de bloqueo)')}
            >
              -15s
            </HoldRepeatButton>
            <HoldRepeatButton
              onStep={() => handleAdjust(30)}
              className="min-h-[44px] md:min-h-[38px] px-3 md:px-2.5 py-1 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-mono text-xs font-semibold tabular-nums select-none rounded-xl border border-emerald-500/30 transition-colors active:scale-95 cursor-pointer touch-manipulation"
              title={tr('Mais 30s (na tela de bloqueio adiciona +15s)', 'Plus 30s (lock screen adds +15s)', 'Más 30s (en pantalla de bloqueo añade +15s)')}
            >
              +30s
            </HoldRepeatButton>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleRunning}
              className={`w-11 h-11 md:w-10 md:h-10 rounded-xl font-bold flex items-center justify-center transition-colors cursor-pointer shadow-sm active:scale-95 touch-manipulation ${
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
              className="w-11 h-11 md:w-9 md:h-9 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
              title={tr('Minimizar para chip compacto', 'Minimize to compact chip', 'Minimizar a chip compacto')}
              aria-label={tr('Minimizar descanso', 'Minimize rest timer', 'Minimizar descanso')}
            >
              <Minimize2 className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="w-11 h-11 md:w-9 md:h-9 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
              title={isExpanded ? tr('Ocultar opções', 'Hide options', 'Ocultar opciones') : tr('Mais opções e presets', 'More options and presets', 'Más opciones y presets')}
              aria-label={isExpanded ? tr('Ocultar opções', 'Hide options', 'Ocultar opciones') : tr('Mais opções e presets', 'More options and presets', 'Más opciones y presets')}
            >
              {isExpanded ? <ChevronDown className="w-4 h-4 md:w-3.5 md:h-3.5" /> : <ChevronUp className="w-4 h-4 md:w-3.5 md:h-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleStopAndClose}
              className="w-11 h-11 md:w-9 md:h-9 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
              title={tr('Fechar descanso', 'Close rest timer', 'Cerrar descanso')}
              aria-label={tr('Fechar descanso', 'Close rest timer', 'Cerrar descanso')}
            >
              <X className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile: Linha 2 ergonômica para ajustes rápidos de tempo (-15s / +15s / +30s) */}
        <div className="mt-2.5 grid grid-cols-3 gap-1.5 sm:hidden">
          <HoldRepeatButton
            onStep={() => {
              handleAdjust(-15);
              soundManager.vibrate(15);
            }}
            disabled={timeLeft <= 0}
            className="min-h-[44px] px-2 py-1.5 bg-slate-800/90 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-mono text-xs font-bold tabular-nums select-none rounded-xl border border-slate-700/80 transition-colors active:scale-95 cursor-pointer touch-manipulation"
            title={tr('Menos 15s', 'Minus 15s', 'Menos 15s')}
          >
            -15s
          </HoldRepeatButton>
          <HoldRepeatButton
            onStep={() => {
              handleAdjust(15);
              soundManager.vibrate(15);
            }}
            className="min-h-[44px] px-2 py-1.5 bg-slate-800/90 hover:bg-slate-700 text-slate-100 font-mono text-xs font-bold tabular-nums select-none rounded-xl border border-slate-700/80 transition-colors active:scale-95 cursor-pointer touch-manipulation"
            title={tr('Mais 15s', 'Plus 15s', 'Más 15s')}
          >
            +15s
          </HoldRepeatButton>
          <HoldRepeatButton
            onStep={() => {
              handleAdjust(30);
              soundManager.vibrate(15);
            }}
            className="min-h-[44px] px-2 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-mono text-xs font-bold tabular-nums select-none rounded-xl border border-emerald-500/30 transition-colors active:scale-95 cursor-pointer touch-manipulation"
            title={tr('Mais 30s', 'Plus 30s', 'Más 30s')}
          >
            +30s
          </HoldRepeatButton>
        </div>

        {/* Linha Expandida: Presets, MediaSession Lockscreen Info e Configurações Secundárias */}
        {isExpanded && (
          <RestTimerExpandedDrawer
            totalTime={totalTime}
            isMediaSessionSupported={isMediaSessionSupported}
            lockscreenLabel={lockscreenLabel}
            isIOSDevice={isIOSDevice}
            iosKeepAliveEnabled={iosKeepAliveEnabled}
            isRunning={isRunning}
            isMuted={isMuted}
            resetLabel={resetLabel}
            pocketAlertFeedback={pocketAlertFeedback}
            pocketAlertLabel={pocketAlertLabel}
            navLabels={t.nav}
            tr={tr}
            onSelectPreset={handlePreset}
            onToggleIosKeepAlive={setIosKeepAliveEnabled}
            onReset={handleReset}
            onToggleMute={onToggleMute}
            onRequestPocketAlert={async () => {
              let nextStatus: 'granted' | 'denied' | 'unsupported' = 'unsupported';
              if (typeof window !== 'undefined' && 'Notification' in window) {
                try {
                  const { requestNotificationPermission } = await import('../utils/notifications');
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
          />
        )}
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>
    </div>
  );
};
