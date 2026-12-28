/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  CheckCircle2,
  Flame,
  Volume2,
  VolumeX,
  AlertTriangle,
} from 'lucide-react';
import { WorkoutSessionSummary } from '../types/workout';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { soundManager } from '../utils/audio';
import { subscribeToAppResume } from '../utils/appLifecycle';
import { wakeLockManager } from '../utils/wakeLock';
import { safeStorage } from '../utils/storage';
import {
  CardioActivityId,
  HiitProtocol,
  PREP_SECONDS,
  TimerPhase,
  buildHiitSessionSummary,
  clampInt,
} from './hiit/hiitProtocols';
import { HiitActiveTimerView } from './hiit/HiitActiveTimerView';
import { HiitConfigPanel } from './hiit/HiitConfigPanel';

export type { HiitProtocol };

export interface HiitCardioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveSession: (session: WorkoutSessionSummary) => void;
}

export const HiitCardioModal: React.FC<HiitCardioModalProps> = ({
  isOpen,
  onClose,
  onSaveSession,
}) => {
  const { t, tr } = useI18n();
  useModalBodyLock(isOpen);

  const [protocol, setProtocol] = useState<HiitProtocol>('tabata');

  // Protocol configuration
  const [workSeconds, setWorkSeconds] = useState(20);
  const [restSeconds, setRestSeconds] = useState(10);
  const [totalRounds, setTotalRounds] = useState(8);
  const [emomIntervalSec, setEmomIntervalSec] = useState(60);
  const [amrapMinutes, setAmrapMinutes] = useState(12);
  const [cardioActivity, setCardioActivity] = useState<CardioActivityId>('esteira');
  const [distanceKm, setDistanceKm] = useState('');
  const [notes, setNotes] = useState('');

  // Live timer state
  const [phase, setPhase] = useState<TimerPhase>('idle');
  const [isRunning, setIsRunning] = useState(false);
  const [currentRound, setCurrentRound] = useState(1);
  const [phaseDurationSec, setPhaseDurationSec] = useState(PREP_SECONDS);
  const [phaseRemainingSec, setPhaseRemainingSec] = useState(PREP_SECONDS);
  const [elapsedTotalSec, setElapsedTotalSec] = useState(0);
  const [amrapCompletedRounds, setAmrapCompletedRounds] = useState(0);
  const [isMuted, setIsMuted] = useState(() => soundManager.getMuted());
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  // String drafts for unconstrained numeric editing (clamped onBlur / Start)
  const [workSecondsDraft, setWorkSecondsDraft] = useState(() => String(20));
  const [restSecondsDraft, setRestSecondsDraft] = useState(() => String(10));
  const [totalRoundsDraft, setTotalRoundsDraft] = useState(() => String(8));
  const [emomIntervalDraft, setEmomIntervalDraft] = useState(() => String(60));
  const [amrapMinutesDraft, setAmrapMinutesDraft] = useState(() => String(12));

  // Wall-clock and live-state refs so the tick loop never restarts on phase/round transitions
  const lastTickAtRef = useRef<number>(0);
  const phaseEndAtRef = useRef<number>(0);
  const elapsedMsRef = useRef<number>(0);
  const pausedRemainingMsRef = useRef<number | null>(null);
  const lastCountdownBeepRef = useRef<number>(-1);
  const stateRef = useRef({
    phase,
    protocol,
    currentRound,
    totalRounds,
    workSeconds,
    restSeconds,
    emomIntervalSec,
    amrapMinutes,
  });
  stateRef.current = {
    phase,
    protocol,
    currentRound,
    totalRounds,
    workSeconds,
    restSeconds,
    emomIntervalSec,
    amrapMinutes,
  };

  const cardioActivities = useMemo(
    () => [
      { id: 'esteira' as const, label: tr('Esteira', 'Treadmill', 'Cinta') },
      { id: 'bike' as const, label: tr('Bike', 'Bike', 'Bici') },
      { id: 'escada' as const, label: tr('Escada', 'Stair Climber', 'Escalera') },
      { id: 'eliptico' as const, label: tr('Elíptico', 'Elliptical', 'Elíptica') },
      { id: 'corrida' as const, label: tr('Corrida', 'Run', 'Carrera') },
      { id: 'corda' as const, label: tr('Corda / Remo', 'Jump Rope / Row', 'Cuerda / Remo') },
    ],
    [tr]
  );

  const hasUnsavedProgress = phase !== 'idle' && (elapsedTotalSec >= 5 || amrapCompletedRounds > 0 || isRunning);

  const requestClose = useCallback(() => {
    if (hasUnsavedProgress) {
      if (isRunning && stateRef.current.protocol !== 'cardio') {
        pausedRemainingMsRef.current = Math.max(0, phaseEndAtRef.current - Date.now());
      }
      setIsRunning(false);
      setConfirmExitOpen(true);
      return;
    }
    setConfirmExitOpen(false);
    onClose();
  }, [hasUnsavedProgress, isRunning, onClose]);

  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, requestClose);

  useEffect(() => {
    if (isOpen) {
      setIsMuted(soundManager.getMuted());
    }
  }, [isOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleMuteChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ muted?: boolean }>).detail;
      if (typeof detail?.muted === 'boolean') {
        setIsMuted(detail.muted);
      }
    };
    window.addEventListener('meutreino:mute-changed', handleMuteChanged);
    return () => window.removeEventListener('meutreino:mute-changed', handleMuteChanged);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setIsRunning(false);
      setConfirmExitOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, requestClose]);

  useEffect(() => {
    if (isOpen && isRunning) {
      wakeLockManager.request('hiit_timer').catch(() => {});
      soundManager.startBackgroundKeepAlive('hiit_timer');
    } else {
      wakeLockManager.release('hiit_timer').catch(() => {});
      soundManager.stopBackgroundKeepAlive('hiit_timer');
    }
    return () => {
      wakeLockManager.release('hiit_timer').catch(() => {});
      soundManager.stopBackgroundKeepAlive('hiit_timer');
    };
  }, [isOpen, isRunning]);

  const resetTimer = useCallback(() => {
    setIsRunning(false);
    setConfirmExitOpen(false);
    setPhase('idle');
    setCurrentRound(1);
    setElapsedTotalSec(0);
    elapsedMsRef.current = 0;
    setAmrapCompletedRounds(0);
    setPhaseDurationSec(PREP_SECONDS);
    setPhaseRemainingSec(PREP_SECONDS);
    pausedRemainingMsRef.current = null;
    lastCountdownBeepRef.current = -1;
  }, []);

  const commitAllConfigDrafts = useCallback(() => {
    const nextWork = clampInt(workSecondsDraft, 5, 180, 20);
    const nextRest = clampInt(restSecondsDraft, 0, 180, 0);
    const maxRounds = protocol === 'emom' ? 40 : 30;
    const defaultRounds = protocol === 'emom' ? 10 : 8;
    const nextRounds = clampInt(totalRoundsDraft, 1, maxRounds, defaultRounds);
    const nextEmom = clampInt(emomIntervalDraft, 20, 180, 60);
    const nextAmrap = clampInt(amrapMinutesDraft, 1, 60, 12);

    setWorkSeconds(nextWork);
    setWorkSecondsDraft(String(nextWork));
    setRestSeconds(nextRest);
    setRestSecondsDraft(String(nextRest));
    setTotalRounds(nextRounds);
    setTotalRoundsDraft(String(nextRounds));
    setEmomIntervalSec(nextEmom);
    setEmomIntervalDraft(String(nextEmom));
    setAmrapMinutes(nextAmrap);
    setAmrapMinutesDraft(String(nextAmrap));

    stateRef.current.workSeconds = nextWork;
    stateRef.current.restSeconds = nextRest;
    stateRef.current.totalRounds = nextRounds;
    stateRef.current.emomIntervalSec = nextEmom;
    stateRef.current.amrapMinutes = nextAmrap;
  }, [workSecondsDraft, restSecondsDraft, totalRoundsDraft, emomIntervalDraft, amrapMinutesDraft, protocol]);

  const handleSelectProtocol = (next: HiitProtocol) => {
    if (phase !== 'idle') resetTimer();
    setProtocol(next);
    if (next === 'tabata') {
      setWorkSeconds(20);
      setWorkSecondsDraft('20');
      setRestSeconds(10);
      setRestSecondsDraft('10');
      setTotalRounds(8);
      setTotalRoundsDraft('8');
    } else if (next === 'emom') {
      setEmomIntervalSec(60);
      setEmomIntervalDraft('60');
      setTotalRounds(10);
      setTotalRoundsDraft('10');
    } else if (next === 'amrap') {
      setAmrapMinutes(12);
      setAmrapMinutesDraft('12');
    }
  };

  const beginPhase = useCallback(
    (nextPhase: TimerPhase, durationSec: number, roundNum: number, referenceNowMs: number = Date.now()) => {
      stateRef.current.phase = nextPhase;
      stateRef.current.currentRound = roundNum;
      setPhase(nextPhase);
      setCurrentRound(roundNum);
      setPhaseDurationSec(durationSec);
      const endAt = referenceNowMs + durationSec * 1000;
      phaseEndAtRef.current = endAt;
      setPhaseRemainingSec(Math.max(0, Math.ceil((endAt - Date.now()) / 1000)));
      pausedRemainingMsRef.current = null;
      lastCountdownBeepRef.current = -1;
    },
    []
  );

  const playTransitionCue = useCallback((cue: 'work' | 'rest' | 'finished') => {
    if (cue === 'finished') {
      soundManager.playCelebration();
      soundManager.vibrate([120, 60, 120, 60, 240]);
    } else if (cue === 'rest') {
      soundManager.playTone(440, 0.25);
      soundManager.vibrate([70, 50, 70]);
    } else {
      soundManager.playTimerFinish();
      soundManager.vibrate([80, 40, 120]);
    }
  }, []);

  const advanceToNextInterval = useCallback(
    (referenceNowMs: number = Date.now(), emitCue: boolean = true): 'work' | 'rest' | 'finished' | null => {
      const cur = stateRef.current;

      if (cur.protocol === 'cardio') {
        setIsRunning(false);
        stateRef.current.phase = 'finished';
        setPhase('finished');
        if (emitCue) playTransitionCue('finished');
        return 'finished';
      }

      if (cur.phase === 'prep') {
        if (cur.protocol === 'tabata') {
          beginPhase('work', cur.workSeconds, 1, referenceNowMs);
        } else if (cur.protocol === 'emom') {
          beginPhase('work', cur.emomIntervalSec, 1, referenceNowMs);
        } else if (cur.protocol === 'amrap') {
          beginPhase('work', cur.amrapMinutes * 60, 1, referenceNowMs);
        }
        if (emitCue) playTransitionCue('work');
        return 'work';
      }

      if (cur.protocol === 'tabata') {
        if (cur.phase === 'work') {
          if (cur.currentRound >= cur.totalRounds) {
            setIsRunning(false);
            stateRef.current.phase = 'finished';
            setPhase('finished');
            setPhaseRemainingSec(0);
            if (emitCue) playTransitionCue('finished');
            return 'finished';
          } else if (cur.restSeconds > 0) {
            beginPhase('rest', cur.restSeconds, cur.currentRound, referenceNowMs);
            if (emitCue) playTransitionCue('rest');
            return 'rest';
          } else {
            beginPhase('work', cur.workSeconds, cur.currentRound + 1, referenceNowMs);
            if (emitCue) playTransitionCue('work');
            return 'work';
          }
        } else if (cur.phase === 'rest') {
          beginPhase('work', cur.workSeconds, cur.currentRound + 1, referenceNowMs);
          if (emitCue) playTransitionCue('work');
          return 'work';
        }
        return null;
      }

      if (cur.protocol === 'emom') {
        if (cur.currentRound >= cur.totalRounds) {
          setIsRunning(false);
          stateRef.current.phase = 'finished';
          setPhase('finished');
          setPhaseRemainingSec(0);
          if (emitCue) playTransitionCue('finished');
          return 'finished';
        } else {
          beginPhase('work', cur.emomIntervalSec, cur.currentRound + 1, referenceNowMs);
          if (emitCue) playTransitionCue('work');
          return 'work';
        }
      }

      if (cur.protocol === 'amrap') {
        setIsRunning(false);
        stateRef.current.phase = 'finished';
        setPhase('finished');
        setPhaseRemainingSec(0);
        if (emitCue) playTransitionCue('finished');
        return 'finished';
      }

      return null;
    },
    [beginPhase, playTransitionCue]
  );

  const handleStart = () => {
    setConfirmExitOpen(false);
    commitAllConfigDrafts();
    const now = Date.now();
    if (phase === 'idle' || phase === 'finished') {
      elapsedMsRef.current = 0;
      setElapsedTotalSec(0);
      setAmrapCompletedRounds(0);
      if (protocol === 'cardio') {
        stateRef.current.phase = 'work';
        stateRef.current.currentRound = 1;
        setPhase('work');
        setCurrentRound(1);
        setPhaseDurationSec(1);
        setPhaseRemainingSec(0);
        lastTickAtRef.current = now;
      } else {
        beginPhase('prep', PREP_SECONDS, 1, now);
        lastTickAtRef.current = now;
      }
      setIsRunning(true);
      soundManager.playTone(660, 0.12);
      soundManager.vibrate(40);
      return;
    }

    const resumeMs =
      pausedRemainingMsRef.current !== null ? pausedRemainingMsRef.current : phaseRemainingSec * 1000;
    phaseEndAtRef.current = now + resumeMs;
    pausedRemainingMsRef.current = null;
    lastTickAtRef.current = now;
    setIsRunning(true);
    soundManager.playTone(580, 0.08);
  };

  const handlePause = () => {
    if (stateRef.current.protocol !== 'cardio') {
      pausedRemainingMsRef.current = Math.max(0, phaseEndAtRef.current - Date.now());
    }
    setIsRunning(false);
    soundManager.vibrate(20);
  };

  useEffect(() => {
    if (!isRunning || !isOpen) return;

    const tick = () => {
      const now = Date.now();
      const prevTickAt = lastTickAtRef.current || now;
      lastTickAtRef.current = now;
      const isHidden = typeof document !== 'undefined' && document.hidden;

      const cur = stateRef.current;
      if (cur.protocol === 'cardio') {
        const deltaMs = Math.max(0, now - prevTickAt);
        if (deltaMs > 0) {
          elapsedMsRef.current += deltaMs;
        }
        if (!isHidden) {
          const nextElapsedSec = Math.floor(elapsedMsRef.current / 1000);
          setElapsedTotalSec((prev) => (prev === nextElapsedSec ? prev : nextElapsedSec));
        }
        return;
      }

      let cursorMs = prevTickAt;
      let elapsedAddedMs = 0;
      let lastCue: 'work' | 'rest' | 'finished' | null = null;
      let guard = 0;

      while (
        stateRef.current.phase !== 'finished' &&
        phaseEndAtRef.current <= now &&
        guard < 200
      ) {
        guard += 1;
        const transitionAt = phaseEndAtRef.current;
        if (stateRef.current.phase !== 'prep' && transitionAt > cursorMs) {
          elapsedAddedMs += transitionAt - cursorMs;
        }
        cursorMs = Math.max(cursorMs, transitionAt);
        lastCue = advanceToNextInterval(transitionAt, false);
      }

      if (stateRef.current.phase !== 'finished') {
        if (stateRef.current.phase !== 'prep' && now > cursorMs) {
          elapsedAddedMs += now - cursorMs;
        }
        const remMs = phaseEndAtRef.current - now;
        const remSec = Math.max(0, Math.ceil(remMs / 1000));
        if (!isHidden) {
          setPhaseRemainingSec((prev) => (prev === remSec ? prev : remSec));
        }

        if (lastCue) {
          playTransitionCue(lastCue);
        } else if (remSec <= 3 && remSec >= 1 && lastCountdownBeepRef.current !== remSec) {
          lastCountdownBeepRef.current = remSec;
          soundManager.playCountdownBeep(remSec);
        }
      } else if (lastCue) {
        playTransitionCue(lastCue);
      }

      if (elapsedAddedMs > 0) {
        elapsedMsRef.current += elapsedAddedMs;
      }
      if (!isHidden || stateRef.current.phase === 'finished') {
        const nextElapsedSec = Math.floor(elapsedMsRef.current / 1000);
        setElapsedTotalSec((prev) => (prev === nextElapsedSec ? prev : nextElapsedSec));
      }
    };

    const timer = window.setInterval(tick, 200);
    const unsubscribeResume = subscribeToAppResume(tick);

    return () => {
      window.clearInterval(timer);
      unsubscribeResume();
    };
  }, [isRunning, isOpen, advanceToNextInterval, playTransitionCue]);

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundManager.setMuted(next);
    safeStorage.set('alex_muted', next);
  };

  const handleFinishAndSave = () => {
    setIsRunning(false);
    setConfirmExitOpen(false);
    const actLabel = cardioActivities.find((a) => a.id === cardioActivity)?.label || 'Cardio';
    const session = buildHiitSessionSummary({
      protocol,
      phase,
      elapsedTotalSec: Math.max(elapsedTotalSec, Math.floor(elapsedMsRef.current / 1000)),
      currentRound,
      totalRounds,
      workSeconds,
      restSeconds,
      emomIntervalSec,
      amrapMinutes,
      amrapCompletedRounds,
      cardioActivityLabel: actLabel,
      distanceKm,
      notes,
      tr,
    });

    onSaveSession(session);
    soundManager.playCelebration();
    resetTimer();
    onClose();
  };

  if (!isOpen) return null;

  const canSave = phase !== 'idle' && (elapsedTotalSec >= 5 || phase === 'finished' || amrapCompletedRounds > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/88 sm:bg-black/80 sm:backdrop-blur-sm p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Cronômetro Cardio & HIIT', 'Cardio & HIIT Timer', 'Cronómetro Cardio y HIIT')}
      onClick={requestClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[94dvh] flex flex-col bg-[#0c1322] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...dragHandleProps} />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-white truncate">
                {tr('Cardio & HIIT', 'Cardio & HIIT', 'Cardio y HIIT')}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {tr('Tabata · EMOM · AMRAP · Treino Livre', 'Tabata · EMOM · AMRAP · Free Cardio', 'Tabata · EMOM · AMRAP · Cardio Libre')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? tr('Ativar som', 'Unmute', 'Activar sonido') : tr('Silenciar', 'Mute', 'Silenciar')}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              {isMuted ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={requestClose}
              aria-label={t.common.close}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Unsaved Session Exit Guard */}
        {confirmExitOpen && (
          <div className="px-5 py-3 bg-amber-950/35 border-b border-amber-500/30 space-y-2.5 shrink-0">
            <div className="flex items-start gap-2 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {tr(
                  'Sessão em andamento pausada. Deseja salvar no histórico ou descartar?',
                  'Active session paused. Save it to history or discard?',
                  'Sesión en curso pausada. ¿Guardar en el historial o descartar?'
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmExitOpen(false)}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
              >
                {tr('Continuar', 'Keep going', 'Continuar')}
              </button>
              {canSave && (
                <button
                  type="button"
                  onClick={handleFinishAndSave}
                  className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
                >
                  {tr('Salvar e Sair', 'Save & Exit', 'Guardar y Salir')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  resetTimer();
                  onClose();
                }}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
              >
                {tr('Descartar', 'Discard', 'Descartar')}
              </button>
            </div>
          </div>
        )}

        {/* Protocol Segmented Tabs */}
        <div className="px-5 pt-3 shrink-0">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070b14] border border-slate-800">
            {(
              [
                { id: 'tabata', label: 'Tabata' },
                { id: 'emom', label: 'EMOM' },
                { id: 'amrap', label: 'AMRAP' },
                { id: 'cardio', label: tr('Livre', 'Free', 'Libre') },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectProtocol(item.id)}
                className={`min-h-[44px] sm:min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                  protocol === item.id
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto overscroll-contain space-y-5">
          <HiitActiveTimerView
            protocol={protocol}
            phase={phase}
            isRunning={isRunning}
            currentRound={currentRound}
            totalRounds={totalRounds}
            workSeconds={workSeconds}
            emomIntervalSec={emomIntervalSec}
            amrapMinutes={amrapMinutes}
            amrapCompletedRounds={amrapCompletedRounds}
            phaseDurationSec={phaseDurationSec}
            phaseRemainingSec={phaseRemainingSec}
            elapsedTotalSec={elapsedTotalSec}
            onIncrementAmrapRound={() => {
              setAmrapCompletedRounds((r) => r + 1);
              soundManager.playTone(784, 0.1);
              soundManager.vibrate(40);
            }}
            onReset={resetTimer}
            onStart={handleStart}
            onPause={handlePause}
            onSkipPhase={() => advanceToNextInterval()}
          />

          {phase === 'idle' && (
            <HiitConfigPanel
              protocol={protocol}
              workSeconds={workSeconds}
              restSeconds={restSeconds}
              totalRounds={totalRounds}
              emomIntervalSec={emomIntervalSec}
              amrapMinutes={amrapMinutes}
              cardioActivity={cardioActivity}
              cardioActivities={cardioActivities}
              distanceKm={distanceKm}
              notes={notes}
              workSecondsDraft={workSecondsDraft}
              restSecondsDraft={restSecondsDraft}
              totalRoundsDraft={totalRoundsDraft}
              emomIntervalDraft={emomIntervalDraft}
              amrapMinutesDraft={amrapMinutesDraft}
              onWorkSecondsChange={(val, draft) => {
                setWorkSeconds(val);
                setWorkSecondsDraft(draft);
              }}
              onRestSecondsChange={(val, draft) => {
                setRestSeconds(val);
                setRestSecondsDraft(draft);
              }}
              onTotalRoundsChange={(val, draft) => {
                setTotalRounds(val);
                setTotalRoundsDraft(draft);
              }}
              onEmomIntervalChange={(val, draft) => {
                setEmomIntervalSec(val);
                setEmomIntervalDraft(draft);
              }}
              onAmrapMinutesChange={(val, draft) => {
                setAmrapMinutes(val);
                setAmrapMinutesDraft(draft);
              }}
              onWorkSecondsDraftChange={setWorkSecondsDraft}
              onRestSecondsDraftChange={setRestSecondsDraft}
              onTotalRoundsDraftChange={setTotalRoundsDraft}
              onEmomIntervalDraftChange={setEmomIntervalDraft}
              onAmrapMinutesDraftChange={setAmrapMinutesDraft}
              onCardioActivityChange={setCardioActivity}
              onDistanceKmChange={setDistanceKm}
              onNotesChange={setNotes}
            />
          )}

          {/* Save to History CTA */}
          {canSave && (
            <button
              type="button"
              onClick={handleFinishAndSave}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.98] touch-manipulation"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {tr(
                  'Finalizar e Registrar na Constância Semanal',
                  'Finish & Log to Workout History',
                  'Finalizar y Guardar en el Historial'
                )}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
