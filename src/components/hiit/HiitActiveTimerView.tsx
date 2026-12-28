/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Pause, Play, Plus, RotateCcw, SkipForward } from 'lucide-react';
import { useI18n } from '../../utils/i18n';
import { HiitProtocol, TimerPhase, formatClock } from './hiitProtocols';

interface HiitActiveTimerViewProps {
  protocol: HiitProtocol;
  phase: TimerPhase;
  isRunning: boolean;
  currentRound: number;
  totalRounds: number;
  workSeconds: number;
  emomIntervalSec: number;
  amrapMinutes: number;
  amrapCompletedRounds: number;
  phaseDurationSec: number;
  phaseRemainingSec: number;
  elapsedTotalSec: number;
  onIncrementAmrapRound: () => void;
  onReset: () => void;
  onStart: () => void;
  onPause: () => void;
  onSkipPhase: () => void;
}

export const HiitActiveTimerView: React.FC<HiitActiveTimerViewProps> = ({
  protocol,
  phase,
  isRunning,
  currentRound,
  totalRounds,
  workSeconds,
  emomIntervalSec,
  amrapMinutes,
  amrapCompletedRounds,
  phaseDurationSec,
  phaseRemainingSec,
  elapsedTotalSec,
  onIncrementAmrapRound,
  onReset,
  onStart,
  onPause,
  onSkipPhase,
}) => {
  const { tr } = useI18n();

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

  return (
    <>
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
            onClick={onIncrementAmrapRound}
            className="mt-3 min-h-[48px] px-6 py-2.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold text-sm flex items-center gap-2 transition-transform active:scale-95 cursor-pointer touch-manipulation"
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
          onClick={onReset}
          disabled={phase === 'idle'}
          aria-label={tr('Reiniciar', 'Reset', 'Reiniciar')}
          className="min-h-[48px] min-w-[48px] rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
        >
          <RotateCcw className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={isRunning ? onPause : onStart}
          className={`min-h-[52px] flex-1 max-w-[220px] px-6 py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer touch-manipulation ${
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
            onClick={onSkipPhase}
            disabled={phase === 'idle' || phase === 'finished'}
            aria-label={tr('Pular fase', 'Skip phase', 'Saltar fase')}
            className="min-h-[48px] min-w-[48px] rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
          >
            <SkipForward className="w-5 h-5" />
          </button>
        )}
      </div>
    </>
  );
};
