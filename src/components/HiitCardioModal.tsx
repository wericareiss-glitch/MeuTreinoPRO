/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  CheckCircle2,
  Flame,
  Timer,
  Plus,
  Volume2,
  VolumeX,
  AlertTriangle,
} from 'lucide-react';
import { WorkoutSessionSummary } from '../types/workout';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { soundManager } from '../utils/audio';
import { wakeLockManager } from '../utils/wakeLock';
import { safeStorage } from '../utils/storage';

export type HiitProtocol = 'tabata' | 'emom' | 'amrap' | 'cardio';

type TimerPhase = 'idle' | 'prep' | 'work' | 'rest' | 'finished';

type CardioActivityId = 'esteira' | 'bike' | 'escada' | 'eliptico' | 'corrida' | 'corda';

export interface HiitCardioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveSession: (session: WorkoutSessionSummary) => void;
}

const PREP_SECONDS = 5;
const AMRAP_PRESETS = [8, 10, 12, 15, 20] as const;

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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

  // Wall-clock and live-state refs so the tick loop never restarts on phase/round transitions
  const lastTickAtRef = useRef<number>(0);
  const phaseEndAtRef = useRef<number>(0);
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

  // Sync mute state when modal opens or changes externally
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

  // Reset running/confirm state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setIsRunning(false);
      setConfirmExitOpen(false);
    }
  }, [isOpen]);

  // Escape key listener (isolated from WakeLock lifecycle so parent re-renders never drop WakeLock)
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

  // Manage WakeLock & audio keep-alive strictly based on open + running state and unmount
  useEffect(() => {
    if (isOpen && isRunning) {
      wakeLockManager.request('hiit_timer').catch(() => {});
      soundManager.startBackgroundKeepAlive();
    } else {
      wakeLockManager.release('hiit_timer').catch(() => {});
      soundManager.stopBackgroundKeepAlive();
    }
    return () => {
      wakeLockManager.release('hiit_timer').catch(() => {});
      soundManager.stopBackgroundKeepAlive();
    };
  }, [isOpen, isRunning]);

  const resetTimer = useCallback(() => {
    setIsRunning(false);
    setConfirmExitOpen(false);
    setPhase('idle');
    setCurrentRound(1);
    setElapsedTotalSec(0);
    setAmrapCompletedRounds(0);
    setPhaseDurationSec(PREP_SECONDS);
    setPhaseRemainingSec(PREP_SECONDS);
    pausedRemainingMsRef.current = null;
    lastCountdownBeepRef.current = -1;
  }, []);

  const handleSelectProtocol = (next: HiitProtocol) => {
    if (phase !== 'idle') resetTimer();
    setProtocol(next);
    if (next === 'tabata') {
      setWorkSeconds(20);
      setRestSeconds(10);
      setTotalRounds(8);
    } else if (next === 'emom') {
      setEmomIntervalSec(60);
      setTotalRounds(10);
    } else if (next === 'amrap') {
      setAmrapMinutes(12);
    }
  };

  const beginPhase = useCallback((nextPhase: TimerPhase, durationSec: number, roundNum: number) => {
    const now = Date.now();
    stateRef.current.phase = nextPhase;
    stateRef.current.currentRound = roundNum;
    setPhase(nextPhase);
    setCurrentRound(roundNum);
    setPhaseDurationSec(durationSec);
    setPhaseRemainingSec(durationSec);
    phaseEndAtRef.current = now + durationSec * 1000;
    pausedRemainingMsRef.current = null;
    lastTickAtRef.current = now;
    lastCountdownBeepRef.current = -1;
  }, []);

  const advanceToNextInterval = useCallback(() => {
    const cur = stateRef.current;

    if (cur.protocol === 'cardio') {
      setIsRunning(false);
      stateRef.current.phase = 'finished';
      setPhase('finished');
      soundManager.playCelebration();
      return;
    }

    if (cur.phase === 'prep') {
      soundManager.playTimerFinish();
      soundManager.vibrate([80, 40, 120]);
      if (cur.protocol === 'tabata') {
        beginPhase('work', cur.workSeconds, 1);
      } else if (cur.protocol === 'emom') {
        beginPhase('work', cur.emomIntervalSec, 1);
      } else if (cur.protocol === 'amrap') {
        beginPhase('work', cur.amrapMinutes * 60, 1);
      }
      return;
    }

    if (cur.protocol === 'tabata') {
      if (cur.phase === 'work') {
        if (cur.currentRound >= cur.totalRounds) {
          setIsRunning(false);
          stateRef.current.phase = 'finished';
          setPhase('finished');
          soundManager.playCelebration();
          soundManager.vibrate([120, 60, 120, 60, 240]);
        } else if (cur.restSeconds > 0) {
          soundManager.playTone(440, 0.25);
          soundManager.vibrate([70, 50, 70]);
          beginPhase('rest', cur.restSeconds, cur.currentRound);
        } else {
          soundManager.playTimerFinish();
          beginPhase('work', cur.workSeconds, cur.currentRound + 1);
        }
      } else if (cur.phase === 'rest') {
        soundManager.playTimerFinish();
        soundManager.vibrate([80, 40, 120]);
        beginPhase('work', cur.workSeconds, cur.currentRound + 1);
      }
      return;
    }

    if (cur.protocol === 'emom') {
      if (cur.currentRound >= cur.totalRounds) {
        setIsRunning(false);
        stateRef.current.phase = 'finished';
        setPhase('finished');
        soundManager.playCelebration();
        soundManager.vibrate([120, 60, 120, 60, 240]);
      } else {
        soundManager.playTimerFinish();
        soundManager.vibrate([80, 40, 120]);
        beginPhase('work', cur.emomIntervalSec, cur.currentRound + 1);
      }
      return;
    }

    if (cur.protocol === 'amrap') {
      setIsRunning(false);
      stateRef.current.phase = 'finished';
      setPhase('finished');
      soundManager.playCelebration();
      soundManager.vibrate([120, 60, 120, 60, 240]);
    }
  }, [beginPhase]);

  const handleStart = () => {
    setConfirmExitOpen(false);
    const now = Date.now();
    if (phase === 'idle' || phase === 'finished') {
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
        beginPhase('prep', PREP_SECONDS, 1);
      }
      setIsRunning(true);
      soundManager.playTone(660, 0.12);
      soundManager.vibrate(40);
      return;
    }

    // Resume from pause without fractional-second drift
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

  // Stable wall-clock tick loop (only mounts/unmounts when isRunning or isOpen toggles)
  useEffect(() => {
    if (!isRunning || !isOpen) return;

    const tick = () => {
      const now = Date.now();
      const deltaSec = Math.max(0, (now - lastTickAtRef.current) / 1000);
      lastTickAtRef.current = now;

      const cur = stateRef.current;
      if (cur.phase !== 'prep') {
        setElapsedTotalSec((prev) => prev + deltaSec);
      }

      if (cur.protocol === 'cardio') {
        return;
      }

      const remMs = phaseEndAtRef.current - now;
      const remSec = Math.max(0, Math.ceil(remMs / 1000));
      setPhaseRemainingSec(remSec);

      if (remSec <= 3 && remSec >= 1 && lastCountdownBeepRef.current !== remSec) {
        lastCountdownBeepRef.current = remSec;
        soundManager.playCountdownBeep(remSec);
      }

      if (remMs <= 0) {
        advanceToNextInterval();
      }
    };

    const timer = window.setInterval(tick, 200);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isRunning, isOpen, advanceToNextInterval]);

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundManager.setMuted(next);
    safeStorage.set('alex_muted', next);
  };

  const handleFinishAndSave = () => {
    setIsRunning(false);
    setConfirmExitOpen(false);
    const nowIso = new Date().toISOString();
    const durationMinutes = Math.max(1, Math.round(elapsedTotalSec / 60));
    const parsedDist = parseFloat(distanceKm.replace(',', '.'));
    const validDist = Number.isFinite(parsedDist) && parsedDist > 0 ? parsedDist : undefined;

    let splitName = '';
    let completedRoundsCount = 1;
    let detailSummary = '';

    if (protocol === 'tabata') {
      completedRoundsCount = phase === 'finished' ? totalRounds : Math.max(1, currentRound);
      splitName = `HIIT Tabata · ${completedRoundsCount} rounds (${workSeconds}s/${restSeconds}s)`;
      detailSummary = `${completedRoundsCount}/${totalRounds} rounds · ${workSeconds}s trabalho / ${restSeconds}s descanso`;
    } else if (protocol === 'emom') {
      completedRoundsCount = phase === 'finished' ? totalRounds : Math.max(1, currentRound);
      splitName = `EMOM · ${completedRoundsCount}×${emomIntervalSec}s`;
      detailSummary = `${completedRoundsCount} rounds a cada ${emomIntervalSec}s`;
    } else if (protocol === 'amrap') {
      completedRoundsCount = Math.max(1, amrapCompletedRounds);
      splitName = `AMRAP ${amrapMinutes}min · ${amrapCompletedRounds} rounds`;
      detailSummary = `${amrapCompletedRounds} rounds completados em ${formatClock(elapsedTotalSec)}`;
    } else {
      const actLabel = cardioActivities.find((a) => a.id === cardioActivity)?.label || 'Cardio';
      splitName = validDist
        ? `Cardio ${actLabel} · ${validDist.toFixed(1)} km`
        : `Cardio ${actLabel} · ${durationMinutes} min`;
      detailSummary = `${actLabel} · ${formatClock(elapsedTotalSec)}${validDist ? ` · ${validDist.toFixed(1)} km` : ''}`;
    }

    const combinedNotes = [detailSummary, notes.trim()].filter(Boolean).join(' — ');

    const session: WorkoutSessionSummary = {
      id: `hiit_${Date.now()}`,
      date: nowIso,
      splitName,
      durationMinutes,
      totalSets: completedRoundsCount,
      totalVolumeLoadKg: 0,
      notes: combinedNotes,
      completedExercises: [
        {
          exerciseId: `conditioning_${protocol}`,
          name: splitName,
          muscleGroup: tr('Cardio & Condicionamento', 'Cardio & Conditioning', 'Cardio y Acondicionamiento'),
          sets: Array.from({ length: Math.min(20, completedRoundsCount) }, () => ({
            weight: 0,
            reps:
              protocol === 'cardio'
                ? durationMinutes
                : protocol === 'emom'
                ? emomIntervalSec
                : protocol === 'amrap'
                ? amrapMinutes
                : workSeconds,
          })),
        },
      ],
      updatedAt: nowIso,
    };

    onSaveSession(session);
    soundManager.playCelebration();
    resetTimer();
    onClose();
  };

  if (!isOpen) return null;

  const progressRatio =
    protocol === 'cardio'
      ? (elapsedTotalSec % 60) / 60
      : phase === 'idle'
      ? 1
      : phase === 'finished'
      ? 0
      : Math.max(0, Math.min(1, phaseRemainingSec / Math.max(1, phaseDurationSec)));

  const ringRadius = 86;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference * (1 - progressRatio);

  const phaseMeta = (() => {
    if (phase === 'prep') {
      return {
        label: tr('Prepare-se', 'Get Ready', 'Prepárate'),
        stroke: '#f59e0b',
        textClass: 'text-amber-400',
      };
    }
    if (phase === 'work') {
      return {
        label:
          protocol === 'cardio'
            ? tr('Em Andamento', 'In Progress', 'En Curso')
            : tr('Trabalho Intenso', 'Work Interval', 'Trabajo Intenso'),
        stroke: '#10b981',
        textClass: 'text-emerald-400',
      };
    }
    if (phase === 'rest') {
      return {
        label: tr('Descanso Ativo', 'Rest Interval', 'Descanso Activo'),
        stroke: '#f59e0b',
        textClass: 'text-amber-400',
      };
    }
    if (phase === 'finished') {
      return {
        label: tr('Concluído', 'Completed', 'Completado'),
        stroke: '#10b981',
        textClass: 'text-emerald-400',
      };
    }
    return {
      label: tr('Pronto para iniciar', 'Ready to start', 'Listo para iniciar'),
      stroke: '#334155',
      textClass: 'text-slate-400',
    };
  })();

  const canSave = phase !== 'idle' && (elapsedTotalSec >= 5 || phase === 'finished' || amrapCompletedRounds > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4 animate-fadeIn"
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
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={requestClose}
              aria-label={t.common.close}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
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
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                {tr('Continuar', 'Keep going', 'Continuar')}
              </button>
              {canSave && (
                <button
                  type="button"
                  onClick={handleFinishAndSave}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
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
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-xs font-bold cursor-pointer"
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
                className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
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
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Circular Timer Focal Anchor */}
          <div className="flex flex-col items-center justify-center">
            <div className="relative w-52 h-52 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
                <circle
                  cx="100"
                  cy="100"
                  r={ringRadius}
                  fill="none"
                  stroke="#1e293b"
                  strokeWidth="10"
                  className="stroke-slate-800"
                />
                <circle
                  cx="100"
                  cy="100"
                  r={ringRadius}
                  fill="none"
                  stroke={phaseMeta.stroke}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-[stroke-dashoffset] duration-200"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                <span className={`text-xs font-bold tracking-wide ${phaseMeta.textClass}`}>
                  {phaseMeta.label}
                </span>
                <span className="text-4xl font-bold font-mono tabular-nums text-white mt-1">
                  {protocol === 'cardio'
                    ? formatClock(elapsedTotalSec)
                    : phase === 'idle'
                    ? protocol === 'tabata'
                      ? formatClock(workSeconds)
                      : protocol === 'emom'
                      ? formatClock(emomIntervalSec)
                      : formatClock(amrapMinutes * 60)
                    : formatClock(phaseRemainingSec)}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-400 mt-1">
                  {protocol === 'tabata' || protocol === 'emom'
                    ? `${tr('Round', 'Round', 'Ronda')} ${currentRound}/${totalRounds}`
                    : protocol === 'amrap'
                    ? `${amrapCompletedRounds} ${tr('rounds feitos', 'rounds done', 'rondas hechas')}`
                    : `${tr('Decorrido', 'Elapsed', 'Transcurrido')} ${formatClock(elapsedTotalSec)}`}
                </span>
              </div>
            </div>

            {/* AMRAP giant tactile +1 Round button when active */}
            {protocol === 'amrap' && phase === 'work' && (
              <button
                type="button"
                onClick={() => {
                  setAmrapCompletedRounds((r) => r + 1);
                  soundManager.playTone(784, 0.1);
                  soundManager.vibrate(40);
                }}
                className="mt-3 min-h-[48px] px-6 py-2.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold text-sm flex items-center gap-2 transition-transform active:scale-95 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{tr('Marcar +1 Round Completo', 'Log +1 Completed Round', 'Sumar +1 Ronda')}</span>
              </button>
            )}
          </div>

          {/* Primary Controls */}
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={resetTimer}
              disabled={phase === 'idle'}
              aria-label={tr('Reiniciar', 'Reset', 'Reiniciar')}
              className="min-h-[48px] min-w-[48px] rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={isRunning ? handlePause : handleStart}
              className={`min-h-[52px] flex-1 max-w-[220px] px-6 py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer ${
                isRunning
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {isRunning ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              <span>
                {isRunning
                  ? tr('Pausar', 'Pause', 'Pausar')
                  : phase === 'idle' || phase === 'finished'
                  ? tr('Iniciar', 'Start', 'Iniciar')
                  : tr('Retomar', 'Resume', 'Reanudar')}
              </span>
            </button>

            {protocol !== 'cardio' && (
              <button
                type="button"
                onClick={advanceToNextInterval}
                disabled={phase === 'idle' || phase === 'finished'}
                aria-label={tr('Pular fase', 'Skip phase', 'Saltar fase')}
                className="min-h-[48px] min-w-[48px] rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <SkipForward className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Protocol Configuration (editable when idle) */}
          {phase === 'idle' && (
            <div className="p-4 rounded-2xl bg-[#070b14] border border-slate-800 space-y-3">
              {protocol === 'tabata' && (
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      {tr('Trabalho (s)', 'Work (s)', 'Trabajo (s)')}
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={180}
                      value={workSeconds}
                      onChange={(e) => setWorkSeconds(Math.max(5, Math.min(180, Number(e.target.value) || 20)))}
                      className="w-full rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-sm font-mono font-bold text-white text-center tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      {tr('Descanso (s)', 'Rest (s)', 'Descanso (s)')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={180}
                      value={restSeconds}
                      onChange={(e) => setRestSeconds(Math.max(0, Math.min(180, Number(e.target.value) || 0)))}
                      className="w-full rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-sm font-mono font-bold text-white text-center tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      {tr('Rounds', 'Rounds', 'Rondas')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={totalRounds}
                      onChange={(e) => setTotalRounds(Math.max(1, Math.min(30, Number(e.target.value) || 8)))}
                      className="w-full rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-sm font-mono font-bold text-white text-center tabular-nums"
                    />
                  </div>
                </div>
              )}

              {protocol === 'emom' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      {tr('Intervalo (segundos)', 'Interval (seconds)', 'Intervalo (segundos)')}
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={180}
                      step={10}
                      value={emomIntervalSec}
                      onChange={(e) => setEmomIntervalSec(Math.max(20, Math.min(180, Number(e.target.value) || 60)))}
                      className="w-full rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-sm font-mono font-bold text-white text-center tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                      {tr('Total de Rounds', 'Total Rounds', 'Total de Rondas')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={totalRounds}
                      onChange={(e) => setTotalRounds(Math.max(1, Math.min(40, Number(e.target.value) || 10)))}
                      className="w-full rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-sm font-mono font-bold text-white text-center tabular-nums"
                    />
                  </div>
                </div>
              )}

              {protocol === 'amrap' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-slate-400">
                      {tr('Duração do AMRAP (minutos)', 'AMRAP Duration (minutes)', 'Duración AMRAP (minutos)')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={amrapMinutes}
                      onChange={(e) =>
                        setAmrapMinutes(Math.max(1, Math.min(60, Number(e.target.value) || 12)))
                      }
                      aria-label={tr('Minutos personalizados', 'Custom minutes', 'Minutos personalizados')}
                      className="w-20 rounded-xl bg-[#0f172a] border border-slate-700 px-2.5 py-1.5 text-xs font-mono font-bold text-white text-center tabular-nums"
                    />
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {AMRAP_PRESETS.map((min) => (
                      <button
                        key={min}
                        type="button"
                        onClick={() => setAmrapMinutes(min)}
                        className={`min-h-[40px] rounded-xl text-xs font-mono font-bold cursor-pointer border transition-colors whitespace-nowrap ${
                          amrapMinutes === min
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-[#0f172a] text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {min}m
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {protocol === 'cardio' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-1.5">
                    {cardioActivities.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => setCardioActivity(act.id)}
                        className={`min-h-[40px] px-2 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-colors ${
                          cardioActivity === act.id
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-[#0f172a] text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                        {tr('Distância opcional (km)', 'Optional distance (km)', 'Distancia opcional (km)')}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={distanceKm}
                        onChange={(e) => setDistanceKm(e.target.value)}
                        placeholder="ex: 3.5"
                        className="w-full rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-xs font-mono text-white placeholder-slate-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                        {tr('Observação opcional', 'Optional notes', 'Nota opcional')}
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={tr('ex: Inclinação 6%', 'e.g. 6% incline', 'ej: Inclinación 6%')}
                        className="w-full rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/80 font-mono tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Timer className="w-3.5 h-3.5 text-emerald-400" />
                  {tr('Tempo total estimado', 'Estimated total time', 'Tiempo total estimado')}
                </span>
                <strong className="text-slate-200">
                  {protocol === 'tabata'
                    ? formatClock(totalRounds * workSeconds + Math.max(0, totalRounds - 1) * restSeconds)
                    : protocol === 'emom'
                    ? formatClock(totalRounds * emomIntervalSec)
                    : protocol === 'amrap'
                    ? formatClock(amrapMinutes * 60)
                    : tr('Cronômetro livre', 'Open stopwatch', 'Cronómetro libre')}
                </strong>
              </div>
            </div>
          )}

          {/* Save to History CTA */}
          {canSave && (
            <button
              type="button"
              onClick={handleFinishAndSave}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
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
