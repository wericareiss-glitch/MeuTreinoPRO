/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ArrowRight, Check, Disc } from 'lucide-react';
import { HoldRepeatButton } from '../common/HoldRepeatButton';
import { parseDecimalNumber } from '../../utils/storage';
import { useI18n } from '../../utils/i18n';

interface SetRowMobileKeypadBarProps {
  focusedField: 'weight' | 'reps' | null;
  weightStep: number;
  stepLabel: string;
  doubleStep: number;
  doubleStepLabel: string;
  isBodyweight: boolean;
  logKey: string;
  currWeightVal: string;
  smartFallbackWeight: string;
  weightInputRef: React.RefObject<HTMLInputElement | null>;
  repsInputRef: React.RefObject<HTMLInputElement | null>;
  clearBlurTimer: () => void;
  adjustWeightByStep: (delta: number) => void;
  adjustRepsByStep: (delta: number) => void;
  onOpenPlateCalculator?: (logKey: string, currentWeightKg: number) => void;
  onClearFocus: () => void;
  onFinishSet: () => void;
}

export const SetRowMobileKeypadBar: React.FC<SetRowMobileKeypadBarProps> = ({
  focusedField,
  weightStep,
  stepLabel,
  doubleStep,
  doubleStepLabel,
  isBodyweight,
  logKey,
  currWeightVal,
  smartFallbackWeight,
  weightInputRef,
  repsInputRef,
  clearBlurTimer,
  adjustWeightByStep,
  adjustRepsByStep,
  onOpenPlateCalculator,
  onClearFocus,
  onFinishSet,
}) => {
  const { tr } = useI18n();

  if (focusedField === 'weight') {
    return (
      <div
        role="toolbar"
        tabIndex={-1}
        aria-label={tr('Ajuste rápido de carga', 'Quick weight adjustment', 'Ajuste rápido de carga')}
        className="sm:hidden mt-2 pt-2 border-t border-slate-800/70 flex items-center gap-1.5 animate-fadeIn"
        onMouseDown={(e) => {
          e.preventDefault();
          clearBlurTimer();
        }}
      >
        <HoldRepeatButton
          onStep={() => {
            clearBlurTimer();
            adjustWeightByStep(-doubleStep);
            weightInputRef.current?.focus();
          }}
          className="flex-1 min-h-[44px] rounded-xl bg-slate-800/90 active:bg-slate-700 text-slate-200 font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
        >
          −{doubleStepLabel}
        </HoldRepeatButton>
        <HoldRepeatButton
          onStep={() => {
            clearBlurTimer();
            adjustWeightByStep(-weightStep);
            weightInputRef.current?.focus();
          }}
          className="flex-1 min-h-[44px] rounded-xl bg-slate-800 active:bg-slate-700 text-white font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
        >
          −{stepLabel}
        </HoldRepeatButton>
        <HoldRepeatButton
          onStep={() => {
            clearBlurTimer();
            adjustWeightByStep(weightStep);
            weightInputRef.current?.focus();
          }}
          className="flex-1 min-h-[44px] rounded-xl bg-slate-800 active:bg-slate-700 text-white font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
        >
          +{stepLabel}
        </HoldRepeatButton>
        <HoldRepeatButton
          onStep={() => {
            clearBlurTimer();
            adjustWeightByStep(doubleStep);
            weightInputRef.current?.focus();
          }}
          className="flex-1 min-h-[44px] rounded-xl bg-slate-800/90 active:bg-slate-700 text-slate-200 font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
        >
          +{doubleStepLabel}
        </HoldRepeatButton>
        {!isBodyweight && onOpenPlateCalculator && (
          <button
            type="button"
            onClick={() => {
              clearBlurTimer();
              weightInputRef.current?.blur();
              onClearFocus();
              const wNum =
                parseDecimalNumber(currWeightVal) ||
                parseDecimalNumber(smartFallbackWeight) ||
                60;
              onOpenPlateCalculator(logKey, wNum);
            }}
            className="w-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-sky-300 hover:text-sky-200 flex items-center justify-center shrink-0 cursor-pointer active:scale-95 touch-manipulation"
            title={tr('Calculadora de anilhas', 'Plate calculator', 'Calculadora de discos')}
            aria-label={tr('Abrir calculadora de anilhas', 'Open plate calculator', 'Abrir calculadora de discos')}
          >
            <Disc className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            clearBlurTimer();
            repsInputRef.current?.focus();
          }}
          className="min-h-[44px] px-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 touch-manipulation"
        >
          <span>Reps</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  if (focusedField === 'reps') {
    return (
      <div
        role="toolbar"
        tabIndex={-1}
        aria-label={tr('Ajuste rápido de repetições', 'Quick reps adjustment', 'Ajuste rápido de repeticiones')}
        className="sm:hidden mt-2 pt-2 border-t border-slate-800/70 flex items-center gap-1.5 animate-fadeIn"
        onMouseDown={(e) => {
          e.preventDefault();
          clearBlurTimer();
        }}
      >
        <HoldRepeatButton
          onStep={() => {
            clearBlurTimer();
            adjustRepsByStep(-2);
            repsInputRef.current?.focus();
          }}
          className="flex-1 min-h-[44px] rounded-xl bg-slate-800/90 active:bg-slate-700 text-slate-200 font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
        >
          −2
        </HoldRepeatButton>
        <HoldRepeatButton
          onStep={() => {
            clearBlurTimer();
            adjustRepsByStep(-1);
            repsInputRef.current?.focus();
          }}
          className="flex-1 min-h-[44px] rounded-xl bg-slate-800 active:bg-slate-700 text-white font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
        >
          −1
        </HoldRepeatButton>
        <HoldRepeatButton
          onStep={() => {
            clearBlurTimer();
            adjustRepsByStep(1);
            repsInputRef.current?.focus();
          }}
          className="flex-1 min-h-[44px] rounded-xl bg-slate-800 active:bg-slate-700 text-white font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
        >
          +1
        </HoldRepeatButton>
        <HoldRepeatButton
          onStep={() => {
            clearBlurTimer();
            adjustRepsByStep(2);
            repsInputRef.current?.focus();
          }}
          className="flex-1 min-h-[44px] rounded-xl bg-slate-800/90 active:bg-slate-700 text-slate-200 font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
        >
          +2
        </HoldRepeatButton>
        <button
          type="button"
          onClick={() => {
            clearBlurTimer();
            repsInputRef.current?.blur();
            onClearFocus();
            onFinishSet();
          }}
          className="min-h-[44px] px-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 touch-manipulation"
        >
          <Check className="w-3.5 h-3.5 stroke-[3]" />
          <span>{tr('OK', 'Done', 'OK')}</span>
        </button>
      </div>
    );
  }

  return null;
};
