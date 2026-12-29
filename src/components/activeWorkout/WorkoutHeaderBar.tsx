/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Clock,
  FileEdit,
  Check,
  Flame,
  CheckCircle2,
  ChevronUp,
  Volume2,
  VolumeX,
  Plus,
  Sparkles,
  SlidersHorizontal,
  HeartPulse,
  Bluetooth,
} from 'lucide-react';
import {
  GeneratedWorkoutRoutine,
  PeriodizationStrategy,
  PERIODIZATION_PHASES,
} from '../../types/workout';
import { soundManager } from '../../utils/audio';
import { subscribeToAppResume } from '../../utils/appLifecycle';
import { heartRateBleManager, isWebBluetoothSupported } from '../../utils/heartRateBle';
import { useI18n } from '../../utils/i18n';
import { ActionSheet, ActionSheetItem } from '../common/ActionSheet';

function formatElapsedTime(totalSecs: number): string {
  const safeSecs = Math.max(0, totalSecs);
  const hrs = Math.floor(safeSecs / 3600);
  const mins = Math.floor((safeSecs % 3600) / 60);
  const secs = safeSecs % 60;
  if (hrs > 0) {
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

const ElapsedWorkoutClock: React.FC<{ startedAt?: number | null; routineId: string }> = React.memo(
  ({ startedAt, routineId }) => {
    const [elapsedSecs, setElapsedSecs] = useState<number>(() =>
      Math.max(0, Math.floor((Date.now() - (startedAt || Date.now())) / 1000))
    );

    useEffect(() => {
      const updateElapsed = () => {
        setElapsedSecs(Math.max(0, Math.floor((Date.now() - (startedAt || Date.now())) / 1000)));
      };

      let interval: ReturnType<typeof setInterval> | null = null;
      const startClock = () => {
        if (interval !== null) return;
        interval = setInterval(updateElapsed, 1000);
      };
      const stopClock = () => {
        if (interval !== null) {
          clearInterval(interval);
          interval = null;
        }
      };

      const handleVisibility = () => {
        if (document.visibilityState === 'visible') {
          updateElapsed();
          startClock();
        } else {
          stopClock();
        }
      };

      updateElapsed();
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        startClock();
      }

      document.addEventListener('visibilitychange', handleVisibility);
      const unsubscribeResume = subscribeToAppResume(() => {
        updateElapsed();
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          startClock();
        }
      });

      return () => {
        stopClock();
        document.removeEventListener('visibilitychange', handleVisibility);
        unsubscribeResume();
      };
    }, [startedAt, routineId]);

    return <span>{formatElapsedTime(elapsedSecs)}</span>;
  }
);
ElapsedWorkoutClock.displayName = 'ElapsedWorkoutClock';

const MOBILE_PHASE_OPTIONS: PeriodizationStrategy[] = ['strength', 'hypertrophy', 'metabolic'];

export interface WorkoutHeaderBarProps {
  routine: GeneratedWorkoutRoutine;
  onBackToList: () => void;
  startedAt?: number | null;
  completedSets: number;
  totalSets: number;
  progressPercent: number;
  localNotes: string;
  notesSaveStatus: 'idle' | 'saving' | 'saved';
  onNotesChange: (val: string) => void;
  onNotesBlur: () => void;
  beatenSetsCount: number;
  onFinishSession: () => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  activePhase?: PeriodizationStrategy;
  onSelectPeriodizationStrategy?: (phase: PeriodizationStrategy) => void;
  onOpenMobility?: () => void;
  onOpenAddExercise?: () => void;
}

export const WorkoutHeaderBar: React.FC<WorkoutHeaderBarProps> = ({
  routine,
  onBackToList,
  startedAt,
  completedSets,
  totalSets,
  progressPercent,
  localNotes,
  notesSaveStatus,
  onNotesChange,
  onNotesBlur,
  beatenSetsCount,
  onFinishSession,
  isMuted = false,
  onToggleMute,
  activePhase = 'hypertrophy',
  onSelectPeriodizationStrategy,
  onOpenMobility,
  onOpenAddExercise,
}) => {
  const { t, tr } = useI18n();
  const [isNotesExpanded, setIsNotesExpanded] = useState(false);
  const [isMobileOptionsOpen, setIsMobileOptionsOpen] = useState(false);
  const [hrState, setHrState] = useState(() => heartRateBleManager.getSnapshot());
  const lastFinishTapAtRef = React.useRef<number>(0);
  const showNotesBox = localNotes.trim().length > 0 || isNotesExpanded;

  useEffect(() => {
    return heartRateBleManager.subscribe(setHrState);
  }, []);

  const phaseLabel = (phase: PeriodizationStrategy) => {
    if (phase === 'strength') return tr('Força', 'Strength', 'Fuerza');
    if (phase === 'metabolic') return tr('Metabólico', 'Metabolic', 'Metabólico');
    return tr('Hipertrofia', 'Hypertrophy', 'Hipertrofia');
  };

  return (
    <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl sm:rounded-3xl p-2.5 sm:p-5 landscape:py-3 landscape:pl-[max(0.75rem,env(safe-area-inset-left))] landscape:pr-[max(0.75rem,env(safe-area-inset-right))] shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              soundManager.vibrate(8);
              onBackToList();
            }}
            className="flex w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-slate-800/70 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer shrink-0 items-center justify-center active:scale-95 touch-manipulation"
            title={tr('Voltar à lista de treinos', 'Back to workouts', 'Volver a la lista de entrenos')}
            aria-label={tr('Voltar à lista de treinos', 'Back to workouts', 'Volver a la lista de entrenos')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-md sm:rounded-lg bg-emerald-500 text-slate-950 font-mono font-extrabold text-[11px] sm:text-xs flex items-center justify-center shrink-0">
                {routine.letter}
              </span>
              <h1 className="text-sm sm:text-xl font-extrabold text-white tracking-tight truncate">
                {routine.name}
              </h1>
            </div>
            {/* Mobile: Metadados enxutos na linha de apoio (sem 2ª barra separada) */}
            <div className="flex sm:hidden items-center gap-1.5 mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 min-w-0">
              <span className="inline-flex items-center gap-1 text-slate-200 font-semibold shrink-0">
                <Clock className="w-3 h-3 text-emerald-400 shrink-0" />
                <ElapsedWorkoutClock startedAt={startedAt} routineId={routine.id} />
              </span>
              {hrState.status === 'connected' && (
                <>
                  <span aria-hidden="true" className="text-slate-700">·</span>
                  <span className="inline-flex items-center gap-0.5 text-rose-400 font-semibold shrink-0">
                    <HeartPulse className="w-3 h-3 shrink-0 animate-pulse" />
                    <span>{hrState.bpm ?? '--'}</span>
                  </span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-700">·</span>
              <span className="text-emerald-400 font-bold shrink-0">
                {completedSets}/{totalSets}
              </span>
              <span className="text-slate-500 shrink-0">({progressPercent}%)</span>
            </div>
            {routine.subtitle && (
              <p className="text-xs text-slate-400 truncate mt-0.5 hidden sm:block">
                {routine.subtitle}
              </p>
            )}
          </div>
        </div>

        {/* Desktop: Duração, BPM (se pareado), Progresso & Notas */}
        <div className="hidden sm:flex items-center gap-3 shrink-0 font-mono tabular-nums">
          <div className="flex items-center gap-1 text-sm text-slate-200 font-bold">
            <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
            <ElapsedWorkoutClock startedAt={startedAt} routineId={routine.id} />
          </div>
          {hrState.status === 'connected' ? (
            <>
              <span aria-hidden="true" className="text-slate-700">·</span>
              <button
                type="button"
                onClick={() => heartRateBleManager.disconnect()}
                className="flex items-center gap-1 min-h-[44px] sm:min-h-[40px] px-2 sm:px-1.5 rounded-xl sm:rounded-lg text-sm text-rose-400 hover:text-rose-300 font-bold cursor-pointer transition-colors active:scale-95 touch-manipulation"
                title={tr(
                  `${hrState.deviceName || 'Sensor cardíaco Bluetooth'} (clique para desconectar)`,
                  `${hrState.deviceName || 'Bluetooth heart rate sensor'} (click to disconnect)`,
                  `${hrState.deviceName || 'Sensor cardíaco Bluetooth'} (clic para desconectar)`
                )}
                aria-label={tr('Desconectar sensor cardíaco Bluetooth', 'Disconnect Bluetooth heart rate sensor', 'Desconectar sensor cardíaco Bluetooth')}
              >
                <HeartPulse className="w-4 h-4 shrink-0 animate-pulse" />
                <span>{hrState.bpm ?? '--'} bpm</span>
              </button>
            </>
          ) : isWebBluetoothSupported() ? (
            <button
              type="button"
              onClick={() => void heartRateBleManager.connect()}
              disabled={hrState.status === 'connecting'}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-0 sm:min-h-0 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-sky-400 hover:text-sky-300 disabled:opacity-50 flex items-center justify-center cursor-pointer transition-colors active:scale-95 touch-manipulation"
              title={tr('Conectar Sensor Cardíaco (BLE)', 'Connect Heart Rate Sensor (BLE)', 'Conectar Sensor Cardíaco (BLE)')}
              aria-label={tr('Conectar Sensor Cardíaco (BLE)', 'Connect Heart Rate Sensor (BLE)', 'Conectar Sensor Cardíaco (BLE)')}
            >
              <Bluetooth className="w-4 h-4" />
            </button>
          ) : null}
          <span aria-hidden="true" className="text-slate-700">·</span>
          <div className="text-sm text-emerald-400 font-bold flex items-baseline gap-1">
            <span>{completedSets}/{totalSets}</span>
            <span className="text-xs text-slate-400 font-medium">({progressPercent}%)</span>
          </div>
          {!showNotesBox && (
            <button
              type="button"
              onClick={() => setIsNotesExpanded(true)}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-0 sm:min-h-0 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors active:scale-95 touch-manipulation"
              title={tr('Adicionar anotações do treino', 'Add workout notes', 'Agregar notas del entreno')}
              aria-label={tr('Adicionar anotações do treino', 'Add workout notes', 'Agregar notas del entreno')}
            >
              <FileEdit className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Mobile: Botão contextual único de Ferramentas (Som, Notas, +Exercício, Mobilidade, Periodização) */}
        <div className="flex sm:hidden items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              soundManager.vibrate(8);
              setIsMobileOptionsOpen(true);
            }}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer transition-colors active:scale-95 touch-manipulation"
            title={tr('Ferramentas do treino', 'Workout tools', 'Herramientas del entreno')}
            aria-label={tr('Ferramentas do treino', 'Workout tools', 'Herramientas del entreno')}
          >
            <SlidersHorizontal className="w-4 h-4 text-emerald-400" />
          </button>
        </div>
      </div>

      {/* Barra de Progresso */}
      <div className="w-full h-1 sm:h-1.5 bg-[#080d19] rounded-full overflow-hidden mt-2.5 sm:mt-3.5">
        <div
          className="h-full bg-emerald-400 rounded-full transition-[width] duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* ActionSheet Mobile: + Exercício, Notas, Som, Mobilidade, Sensor BLE e Fase de Periodização */}
      <ActionSheet
        isOpen={isMobileOptionsOpen}
        onClose={() => setIsMobileOptionsOpen(false)}
        title={tr('Ferramentas do Treino', 'Workout Tools', 'Herramientas del Entreno')}
        subtitle={routine.name}
        icon={<SlidersHorizontal className="w-5 h-5 text-emerald-400" />}
        closeLabel={t.common.close}
      >
        {onOpenAddExercise && (
          <ActionSheetItem
            onClick={() => {
              setIsMobileOptionsOpen(false);
              onOpenAddExercise();
            }}
            icon={<Plus className="w-4 h-4" />}
            title={tr('Adicionar Exercício', 'Add Exercise', 'Agregar Ejercicio')}
            description={tr('Incluir exercício extra nesta sessão', 'Include an extra exercise in this session', 'Incluir ejercicio extra en esta sesión')}
            variant="accent"
          />
        )}

        <ActionSheetItem
          onClick={() => {
            setIsMobileOptionsOpen(false);
            setIsNotesExpanded((prev) => !prev);
          }}
          icon={<FileEdit className="w-4 h-4 text-emerald-400" />}
          title={
            showNotesBox
              ? tr('Anotações do treino (abertas)', 'Workout notes (open)', 'Notas del entreno (abiertas)')
              : tr('Anotações do treino', 'Workout notes', 'Notas del entreno')
          }
          description={tr('Registrar sensação, dor articular ou observações da sessão', 'Log feel, joint comfort or session notes', 'Registrar sensaciones u observaciones de la sesión')}
          badge={localNotes.trim().length > 0 ? tr('Com nota', 'Has note', 'Con nota') : undefined}
        />

        {onToggleMute && (
          <ActionSheetItem
            onClick={() => {
              onToggleMute();
            }}
            icon={
              isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )
            }
            title={isMuted ? t.nav.enableSounds : t.nav.muteSounds}
            description={
              isMuted
                ? tr('Sons de descanso e alertas desativados', 'Rest timer and alert sounds muted', 'Sonidos de descanso silenciados')
                : tr('Avisos sonoros e vibração do timer ativados', 'Timer sounds and vibration active', 'Sonidos y vibración del temporizador activos')
            }
            badge={isMuted ? tr('Mudo', 'Muted', 'Mudo') : tr('Ativo', 'On', 'Activo')}
          />
        )}

        {onOpenMobility && (
          <ActionSheetItem
            onClick={() => {
              setIsMobileOptionsOpen(false);
              onOpenMobility();
            }}
            icon={<Sparkles className="w-4 h-4 text-amber-400" />}
            title={tr('Aquecimento & Mobilidade', 'Warm-Up & Mobility', 'Calentamiento y Movilidad')}
            description={tr('Rotina articular guiada (3–5 min)', 'Guided joint routine (3–5 min)', 'Rutina articular guiada (3–5 min)')}
          />
        )}

        {isWebBluetoothSupported() && (
          <ActionSheetItem
            disabled={hrState.status === 'connecting'}
            onClick={() => {
              if (hrState.status === 'connecting') return;
              setIsMobileOptionsOpen(false);
              if (hrState.status === 'connected') {
                heartRateBleManager.disconnect();
              } else {
                void heartRateBleManager.connect();
              }
            }}
            icon={
              hrState.status === 'connected' ? (
                <HeartPulse className="w-4 h-4 text-rose-400" />
              ) : (
                <Bluetooth className="w-4 h-4 text-sky-400" />
              )
            }
            title={
              hrState.status === 'connecting'
                ? tr('Conectando Sensor Cardíaco...', 'Connecting Heart Rate Sensor...', 'Conectando Sensor Cardíaco...')
                : hrState.status === 'connected'
                ? tr(`Desconectar ${hrState.deviceName || 'Sensor BPM'}`, `Disconnect ${hrState.deviceName || 'HR Sensor'}`, `Desconectar ${hrState.deviceName || 'Sensor BPM'}`)
                : tr('Conectar Sensor Cardíaco (BLE)', 'Connect Heart Rate Sensor (BLE)', 'Conectar Sensor Cardíaco (BLE)')
            }
            description={
              hrState.status === 'connecting'
                ? tr('Aguarde o pareamento Bluetooth...', 'Waiting for Bluetooth pairing...', 'Esperando vinculación Bluetooth...')
                : hrState.status === 'connected'
                ? tr(`Batimentos ao vivo: ${hrState.bpm ?? '--'} bpm`, `Live heart rate: ${hrState.bpm ?? '--'} bpm`, `Ritmo en vivo: ${hrState.bpm ?? '--'} bpm`)
                : tr('Pareie cinta peitoral ou relógio Bluetooth para ver BPM ao vivo', 'Pair a chest strap or BLE watch for live BPM', 'Vincula banda pectoral o reloj Bluetooth para BPM en vivo')
            }
            badge={hrState.status === 'connected' && hrState.bpm ? `${hrState.bpm} bpm` : undefined}
          />
        )}

        {onSelectPeriodizationStrategy && (
          <div className="pt-2 border-t border-theme-menu-subtle space-y-2">
            <span className="text-xs font-semibold text-theme-menu-muted px-1 block">
              {tr('Fase de Periodização', 'Periodization Phase', 'Fase de Periodización')}
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {MOBILE_PHASE_OPTIONS.map((phase) => {
                const cfg = PERIODIZATION_PHASES[phase];
                const isSelected = activePhase === phase;
                return (
                  <button
                    key={phase}
                    type="button"
                    onClick={() => {
                      onSelectPeriodizationStrategy(phase);
                      setIsMobileOptionsOpen(false);
                    }}
                    className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer active:scale-[0.98] flex flex-col items-center justify-center touch-manipulation ${
                      isSelected
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'bg-slate-800/80 text-slate-200 border border-slate-700/70'
                    }`}
                  >
                    <span className="truncate max-w-full">{phaseLabel(phase)}</span>
                    <span className={`text-[11px] font-mono ${isSelected ? 'text-slate-900' : 'text-slate-400'}`}>
                      {cfg.repRange}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </ActionSheet>

      {/* Anotações do Treino com Auto-Save */}
      {showNotesBox && (
        <div className="mt-3 pt-2.5 border-t border-slate-800/70">
          <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
            <div className="flex items-center gap-1.5 text-slate-300">
              <FileEdit className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-xs font-semibold text-white">
                {tr('Anotações do treino', 'Workout notes', 'Notas del entreno')}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {notesSaveStatus === 'saving' && (
                <span className="text-amber-400 font-medium">{tr('Salvando...', 'Saving...', 'Guardando...')}</span>
              )}
              {notesSaveStatus === 'saved' && (
                <span className="flex items-center gap-1 text-emerald-400 font-medium">
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>{tr('Salvo', 'Saved', 'Guardado')}</span>
                </span>
              )}
              {notesSaveStatus === 'idle' && localNotes.trim().length > 0 && (
                <span className="text-[11px] text-slate-500 font-mono">
                  {tr('Auto-salvo', 'Auto-saved', 'Auto-guardado')}
                </span>
              )}
              {!localNotes.trim() && (
                <button
                  type="button"
                  onClick={() => setIsNotesExpanded(false)}
                  className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-0.5 text-xs text-slate-400 hover:text-slate-200 px-2.5 sm:px-2 py-1 rounded-lg hover:bg-slate-800/60 cursor-pointer active:scale-95 touch-manipulation"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>{tr('Recolher', 'Collapse', 'Ocultar')}</span>
                </button>
              )}
            </div>
          </div>
          <textarea
            value={localNotes}
            onChange={(e) => onNotesChange(e.target.value)}
            onBlur={onNotesBlur}
            placeholder={tr('Observações rápidas: carga subiu fácil, dor articular zero, sensação geral...', 'Quick notes: load felt smooth, zero joint pain, energy level...', 'Notas rápidas: carga fluida, sin dolor articular, sensación general...')}
            rows={2}
            className="w-full min-h-[64px] bg-[#080d19] border border-slate-800 rounded-xl p-2.5 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors resize-none font-medium leading-relaxed touch-manipulation"
          />
        </div>
      )}

      {/* Alerta de Recordes Batidos (enxuto sem caixa extra no mobile) */}
      {beatenSetsCount > 0 && (
        <div className="mt-2 pt-2 border-t border-slate-800/70 sm:mt-2.5 sm:px-3 sm:py-2 sm:rounded-xl sm:bg-emerald-500/10 sm:border sm:border-emerald-500/25 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 sm:gap-2 text-emerald-300 font-semibold min-w-0">
            <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 fill-emerald-400 shrink-0" />
            <span className="truncate">
              {beatenSetsCount}{' '}
              {beatenSetsCount === 1
                ? tr('série superou o histórico anterior', 'set beat previous record', 'serie superó el registro anterior')
                : tr('séries superaram o histórico anterior', 'sets beat previous records', 'series superaron el registro anterior')}
            </span>
          </div>
          <span className="text-[11px] font-mono text-amber-300 font-semibold whitespace-nowrap shrink-0">
            {tr('+2.5% a 5% próx.', '+2.5–5% next', '+2.5–5% próx.')}
          </span>
        </div>
      )}

      {/* Banner de Treino 100% Concluído */}
      {totalSets > 0 && completedSets === totalSets && (
        <div className="mt-3.5 p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-400/40 flex flex-col sm:flex-row landscape:flex-row items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center gap-2.5 text-emerald-300 text-xs sm:text-sm font-bold">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>
              {tr(
                `Todas as ${totalSets} séries de hoje foram concluídas!`,
                `All ${totalSets} sets for today are complete!`,
                `¡Se completaron las ${totalSets} series de hoy!`
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
              if (now - lastFinishTapAtRef.current < 450) return;
              lastFinishTapAtRef.current = now;
              soundManager.vibrate([60, 40, 120]);
              onFinishSession();
            }}
            className="min-h-[44px] sm:min-h-[42px] w-full sm:w-auto landscape:w-auto px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md cursor-pointer active:scale-[0.98] shrink-0 whitespace-nowrap touch-manipulation"
          >
            <Check className="w-4 h-4 stroke-[2.75]" />
            <span>{tr('Concluir e Salvar', 'Finish & Save', 'Finalizar y Guardar')}</span>
          </button>
        </div>
      )}
    </div>
  );
};
