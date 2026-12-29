/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Play, Pause, X, ChevronUp, Clock } from 'lucide-react';
import { soundManager } from '../../utils/audio';
import { HoldRepeatButton } from '../common/HoldRepeatButton';

interface RestTimerPipChipProps {
  bottomPositionClass: string;
  keyboardHideClass: string;
  justFinished: boolean;
  timeLeft: number;
  formattedTime: string;
  isRunning: boolean;
  liveAnnouncement: string;
  tr: (pt: string, en: string, es: string) => string;
  onAdjust: (delta: number) => void;
  onExpandToCapsule: () => void;
  onToggleRunning: () => void;
  onStopAndClose: () => void;
}

export const RestTimerPipChip: React.FC<RestTimerPipChipProps> = ({
  bottomPositionClass,
  keyboardHideClass,
  justFinished,
  timeLeft,
  formattedTime,
  isRunning,
  liveAnnouncement,
  tr,
  onAdjust,
  onExpandToCapsule,
  onToggleRunning,
  onStopAndClose,
}) => {
  return (
    <div
      className={`fixed ${bottomPositionClass} left-1/2 -translate-x-1/2 z-30 animate-fadeIn transition-[background-color,border-color,color,transform,opacity] duration-200 ${keyboardHideClass}`}
    >
      <div
        className={`bg-[#0b1220]/[0.97] sm:bg-[#0b1220]/95 sm:backdrop-blur-xl border rounded-2xl px-2 sm:px-3 py-1.5 sm:py-2 shadow-2xl shadow-black/70 flex items-center gap-1.5 sm:gap-2 transition-[background-color,border-color,color,transform,opacity] max-w-[calc(100vw-1rem-env(safe-area-inset-left)-env(safe-area-inset-right))] ${
          justFinished
            ? 'border-emerald-400 ring-1 ring-emerald-400/40 animate-rest-finish'
            : 'border-slate-700/90'
        }`}
      >
        <HoldRepeatButton
          onStep={() => {
            onAdjust(-15);
            soundManager.vibrate(15);
          }}
          disabled={timeLeft <= 0}
          className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-xl bg-slate-800/90 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 text-xs font-mono font-semibold tabular-nums select-none border border-slate-700/80 cursor-pointer active:scale-95 transition-colors shrink-0 touch-manipulation"
          title={tr('Menos 15s', 'Minus 15s', 'Menos 15s')}
          aria-label={tr('Subtrair 15 segundos do descanso', 'Subtract 15 seconds from rest', 'Restar 15 segundos al descanso')}
        >
          -15s
        </HoldRepeatButton>

        <button
          type="button"
          onClick={onExpandToCapsule}
          className="min-h-[44px] sm:min-h-[36px] px-2 py-1 rounded-xl hover:bg-slate-800/75 flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 shrink-0 touch-manipulation"
          title={tr('Toque para expandir barra de descanso', 'Tap to expand rest timer', 'Toca para expandir barra de descanso')}
          aria-label={tr('Expandir barra de descanso', 'Expand rest timer bar', 'Expandir barra de descanso')}
        >
          <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0 hidden sm:block" />
          <span className={`text-sm font-mono font-extrabold tabular-nums tracking-tight ${timeLeft <= 5 ? 'text-amber-400' : 'text-emerald-300'}`}>
            {formattedTime}
          </span>
          <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>

        <HoldRepeatButton
          onStep={() => {
            onAdjust(15);
            soundManager.vibrate(15);
          }}
          className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-mono font-semibold tabular-nums select-none border border-emerald-500/30 cursor-pointer active:scale-95 transition-colors shrink-0 touch-manipulation"
          title={tr('Mais 15s', 'Add 15s', 'Añadir 15s')}
          aria-label={tr('Adicionar 15 segundos ao descanso', 'Add 15 seconds to rest', 'Añadir 15 segundos al descanso')}
        >
          +15s
        </HoldRepeatButton>

        <button
          type="button"
          onClick={onToggleRunning}
          className={`w-11 h-11 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer active:scale-95 shrink-0 touch-manipulation ${
            isRunning ? 'bg-amber-400 hover:bg-amber-300 text-slate-950' : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
          }`}
          title={isRunning ? tr('Pausar', 'Pause', 'Pausar') : tr('Retomar', 'Resume', 'Reanudar')}
          aria-label={isRunning ? tr('Pausar descanso', 'Pause rest', 'Pausar descanso') : tr('Retomar descanso', 'Resume rest', 'Reanudar descanso')}
        >
          {isRunning ? <Pause className="w-4 h-4 sm:w-3.5 sm:h-3.5 fill-current" /> : <Play className="w-4 h-4 sm:w-3.5 sm:h-3.5 fill-current ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={onStopAndClose}
          className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
          title={tr('Fechar descanso', 'Close rest timer', 'Cerrar descanso')}
          aria-label={tr('Fechar descanso', 'Close rest timer', 'Cerrar descanso')}
        >
          <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
        </button>
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>
    </div>
  );
};
