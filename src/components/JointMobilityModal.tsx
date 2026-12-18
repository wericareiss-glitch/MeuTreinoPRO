/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  X, 
  Play, 
  Pause, 
  RotateCcw, 
  CheckCircle2, 
  ChevronRight, 
  ChevronLeft, 
  Sparkles, 
  ShieldCheck, 
  Flame, 
  Activity,
  Volume2,
  VolumeX,
  Clock,
  ArrowRight,
  Target
} from 'lucide-react';
import { WorkoutItem } from '../types/workout';
import {
  JointWarmupRoutine,
  MobilityExercise,
  generateJointWarmupRoutine,
} from '../utils/jointMobilityEngine';
import { soundManager } from '../utils/audio';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';

interface JointMobilityModalProps {
  isOpen: boolean;
  onClose: () => void;
  routine?: JointWarmupRoutine;
  workoutItems?: WorkoutItem[];
  routineTitle?: string;
}

export const JointMobilityModal: React.FC<JointMobilityModalProps> = ({
  isOpen,
  onClose,
  routine: providedRoutine,
  workoutItems = [],
  routineTitle,
}) => {
  const { tr, language } = useI18n();
  useModalBodyLock(isOpen);
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const routine = useMemo(
    () => providedRoutine ?? generateJointWarmupRoutine(workoutItems, routineTitle || '', language),
    [providedRoutine, workoutItems, routineTitle, language]
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [isRunning, setIsRunning] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isMuted, setIsMuted] = useState(() => soundManager.getMuted());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const targetEndTimestampRef = useRef<number | null>(null);
  const secondsRemainingRef = useRef<number>(secondsRemaining);
  secondsRemainingRef.current = secondsRemaining;

  const firstExerciseDuration = routine.exercises[0]?.durationSeconds ?? 0;
  const routineSignature = `${routine.title}::${routine.exercises.map((ex) => ex.id).join(',')}`;
  const currentExercise: MobilityExercise | undefined = routine.exercises[currentIndex];

  // Mantém o estado de mudo sincronizado com o restante do app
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

  // Fecha com tecla Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Reseta estado apenas ao abrir o modal ou quando a rotina realmente muda
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(0);
      setIsCompleted(false);
      setIsRunning(false);
      targetEndTimestampRef.current = null;
      setIsMuted(soundManager.getMuted());
      if (firstExerciseDuration > 0) {
        setSecondsRemaining(firstExerciseDuration);
      }
    } else {
      setIsRunning(false);
      targetEndTimestampRef.current = null;
      if (timerRef.current) clearInterval(timerRef.current);
    }
  }, [isOpen, routineSignature, firstExerciseDuration]);

  const currentExerciseId = currentExercise?.id ?? '';
  const currentExerciseDuration = currentExercise?.durationSeconds ?? 0;

  // Atualiza tempo ao avançar/retroceder exercício
  useEffect(() => {
    if (isOpen && currentExerciseDuration > 0) {
      targetEndTimestampRef.current = null;
      setSecondsRemaining(currentExerciseDuration);
      setIsRunning(false);
    }
  }, [currentIndex, isOpen, currentExerciseId, currentExerciseDuration]);

  // Contagem regressiva baseada em relógio real (Date.now) para não atrasar em segundo plano / tela bloqueada
  useEffect(() => {
    if (!isRunning || !isOpen) {
      if (timerRef.current) clearInterval(timerRef.current);
      targetEndTimestampRef.current = null;
      return;
    }

    targetEndTimestampRef.current = Date.now() + secondsRemainingRef.current * 1000;

    const tick = () => {
      if (targetEndTimestampRef.current === null) return;
      const remainingMs = targetEndTimestampRef.current - Date.now();
      const nextSec = Math.max(0, Math.ceil(remainingMs / 1000));
      setSecondsRemaining(nextSec);
    };

    timerRef.current = setInterval(tick, 250);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isRunning, isOpen]);

  // Transição segura quando o cronômetro zera
  useEffect(() => {
    if (!isOpen || !isRunning || isCompleted || secondsRemaining > 0) return;

    const shouldPlaySound = !isMuted;
    if (shouldPlaySound) {
      soundManager.playTimerFinish();
    }
    if (currentIndex < routine.exercises.length - 1) {
      setIsRunning(false);
      setCurrentIndex((idx) => idx + 1);
    } else {
      setIsRunning(false);
      setIsCompleted(true);
      if (shouldPlaySound) {
        soundManager.playCelebration();
      }
    }
  }, [secondsRemaining, isRunning, isOpen, isCompleted, currentIndex, routine.exercises.length, isMuted]);

  if (!isOpen) return null;

  const progressPercent = currentExercise && currentExercise.durationSeconds > 0
    ? Math.round(((currentExercise.durationSeconds - secondsRemaining) / currentExercise.durationSeconds) * 100)
    : 0;

  const totalProgressPercent = isCompleted
    ? 100
    : routine.exercises.length > 0
    ? Math.min(100, Math.max(0, Math.round(((currentIndex + progressPercent / 100) / routine.exercises.length) * 100)))
    : 0;

  const handleToggleTimer = () => {
    setIsRunning((prev) => !prev);
  };

  const handleResetCurrent = () => {
    setIsRunning(false);
    if (currentExercise) {
      setSecondsRemaining(currentExercise.durationSeconds);
    }
  };

  const handleNext = () => {
    if (currentIndex < routine.exercises.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setIsRunning(false);
      setSecondsRemaining(0);
      setIsCompleted(true);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/85 backdrop-blur-md animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-gradient-to-b from-[#0f172a] to-[#0a101f] border border-b-0 sm:border-b border-slate-700/80 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...dragHandleProps} className="bg-[#0c1424]" />

        {/* Cabeçalho */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3 bg-[#0c1424]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-white">
                  {tr('Aquecimento Articular & Mobilidade', 'Joint Warm-up & Mobility', 'Calentamiento Articular y Movilidad')}
                </h2>
                <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono">
                  {routine.totalDurationMinutes} min
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {routineTitle
                  ? tr(`Adaptado para ${routineTitle}`, `Tailored for ${routineTitle}`, `Adaptado para ${routineTitle}`)
                  : routine.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const nextMuted = !isMuted;
                setIsMuted(nextMuted);
                soundManager.setMuted(nextMuted);
              }}
              className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-white bg-slate-800/80 border border-slate-700 transition-colors cursor-pointer touch-manipulation"
              title={isMuted ? tr('Ativar avisos sonoros', 'Enable sound cues', 'Activar avisos sonoros') : tr('Silenciar', 'Mute', 'Silenciar')}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-white bg-slate-800/80 border border-slate-700 transition-colors cursor-pointer touch-manipulation"
              title={tr('Fechar', 'Close', 'Cerrar')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Barra de Progresso Global do Aquecimento */}
        <div className="w-full bg-slate-900 h-1.5 overflow-hidden">
          <div 
            className="bg-emerald-500 h-full transition-all duration-300"
            style={{ width: `${totalProgressPercent}%` }}
          />
        </div>

        {/* Conteúdo Principal */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {isCompleted ? (
            <div className="text-center py-6 space-y-4 animate-scaleUp">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-400 text-emerald-400 flex items-center justify-center mx-auto shadow-xl shadow-emerald-500/20">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div>
                <h3 className="text-lg font-black text-white">
                  {tr('Articulações 100% Lubrificadas!', 'Joints 100% Warmed Up!', '¡Articulaciones 100% Lubricadas!')}
                </h3>
                <p className="text-xs text-slate-300 max-w-md mx-auto mt-1 leading-relaxed">
                  {tr(
                    'Líquido sinovial aquecido, manguito e estabilizadores ativados. Suas cápsulas articulares estão protegidas contra atrito e prontas para carga pesada.',
                    'Synovial fluid warmed, rotator cuff and stabilizers activated. Your joints are protected and ready for heavy loads.',
                    'Líquido sinovial calentado, manguito y estabilizadores activados. Tus articulaciones están protegidas y listas para carga pesada.'
                  )}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#080d1a] border border-slate-800 max-w-sm mx-auto text-left space-y-1.5 text-xs">
                <div className="flex items-center gap-2 text-emerald-400 font-bold">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{tr('Articulações preparadas:', 'Prepared joints:', 'Articulaciones preparadas:')}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {routine.primaryJoints.map((j) => (
                    <span key={j} className="text-[11px] bg-slate-800/90 text-slate-300 px-2 py-0.5 rounded-md border border-slate-700 font-medium">
                      {j}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm shadow-xl shadow-emerald-500/25 transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-2 mx-auto"
                >
                  <span>{tr('Iniciar Séries de Força', 'Start Working Sets', 'Iniciar Series de Fuerza')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : currentExercise ? (
            <>
              {/* Etapa & Nome do Exercício */}
              <div className="bg-[#0b1220] p-4 rounded-2xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold text-emerald-400 uppercase tracking-wider">
                    {tr(
                      `Exercício ${currentIndex + 1} de ${routine.exercises.length}`,
                      `Exercise ${currentIndex + 1} of ${routine.exercises.length}`,
                      `Ejercicio ${currentIndex + 1} de ${routine.exercises.length}`
                    )}
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-800 text-slate-200 border border-slate-700">
                    {currentExercise.targetJoint}
                  </span>
                </div>

                <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                  {currentExercise.name}
                </h3>

                <div className="text-xs font-semibold text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-xl border border-amber-500/20 inline-flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{tr('Meta:', 'Target:', 'Meta:')} {currentExercise.repsOrTimeText}</span>
                </div>
              </div>

              {/* Cronômetro Central Grande com Controles */}
              <div className="bg-[#080d19] p-5 rounded-2xl border border-slate-800 flex flex-col items-center justify-center relative overflow-hidden">
                <div className="relative z-10 flex flex-col items-center">
                  <span className="text-4xl sm:text-5xl font-mono font-black text-white tracking-wider">
                    {String(Math.floor(secondsRemaining / 60)).padStart(2, '0')}:
                    {String(secondsRemaining % 60).padStart(2, '0')}
                  </span>
                  <span className="text-[11px] text-slate-400 font-bold uppercase tracking-widest mt-1">
                    {isRunning ? tr('Em Execução', 'Running', 'En Ejecución') : tr('Pausado', 'Paused', 'Pausado')}
                  </span>
                </div>

                {/* Controles de Play/Pause/Reset */}
                <div className="flex items-center gap-3 mt-4 relative z-10">
                  <button
                    type="button"
                    onClick={handleResetCurrent}
                    className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
                    title={tr('Reiniciar tempo', 'Reset timer', 'Reiniciar tiempo')}
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleTimer}
                    className={`min-h-[42px] px-6 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 shadow-lg transition-all cursor-pointer active:scale-95 ${
                      isRunning
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/20'
                    }`}
                  >
                    {isRunning ? (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>{tr('Pausar', 'Pause', 'Pausar')}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-slate-950" />
                        <span>{tr('Iniciar Cronômetro', 'Start Timer', 'Iniciar Cronómetro')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Instrução Biomecânica / Como Fazer */}
              <div className="p-3.5 rounded-2xl bg-[#0b1220] border border-slate-800 space-y-1.5">
                <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider block">
                  {tr('Como Executar com Precisão:', 'How to Perform Accurately:', 'Cómo Ejecutar con Precisión:')}
                </span>
                <p className="text-xs text-slate-300 leading-relaxed font-normal">
                  {currentExercise.cue}
                </p>
              </div>

              {/* Por que fazer este exercício */}
              <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-[11px] text-emerald-200/90 leading-relaxed">
                  <strong className="text-emerald-300">{tr('Benefício Fisiológico: ', 'Physiological Benefit: ', 'Beneficio Fisiológico: ')}</strong>
                  {currentExercise.benefits}
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Rodapé / Navegação entre exercícios */}
        {!isCompleted && (
          <div className="p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-800 bg-[#0c1424] flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={handlePrev}
              className="py-2 px-3 rounded-xl text-xs font-bold text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-slate-700 disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{tr('Anterior', 'Previous', 'Anterior')}</span>
            </button>

            <div className="flex items-center gap-1.5">
              {routine.exercises.map((_, idx) => (
                <div
                  key={idx}
                  className={`w-2 h-2 rounded-full transition-all ${
                    idx === currentIndex 
                      ? 'w-5 bg-emerald-400' 
                      : idx < currentIndex 
                      ? 'bg-emerald-600' 
                      : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="py-2 px-3.5 rounded-xl text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 transition-colors cursor-pointer active:scale-95"
            >
              <span>{currentIndex === routine.exercises.length - 1 ? tr('Concluir', 'Finish', 'Finalizar') : tr('Próximo', 'Next', 'Siguiente')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
