/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Check, Flame, Pencil } from 'lucide-react';
import { parseDecimalNumber } from '../../utils/storage';
import { formatWeight, formatWeightValue, WeightUnit } from '../../utils/weightUnit';
import { useI18n } from '../../utils/i18n';

interface SetTypeMeta {
  short: string;
  label: string;
  badgeClass: string;
}

interface SetRowCompletedSummaryProps {
  logKey: string;
  setTypeMeta: SetTypeMeta;
  canChangeSetType: boolean;
  onCycleSetType: () => void;
  prevSetRecord: { weight: string; reps: string } | null;
  isBodyweight: boolean;
  setWeightNum: number;
  weightUnit: WeightUnit;
  currRepsVal: string;
  hasPR: boolean;
  onToggleExpand: (logKey: string, expanded: boolean) => void;
  onFinishSet: () => void;
}

export const SetRowCompletedSummary: React.FC<SetRowCompletedSummaryProps> = ({
  logKey,
  setTypeMeta,
  canChangeSetType,
  onCycleSetType,
  prevSetRecord,
  isBodyweight,
  setWeightNum,
  weightUnit,
  currRepsVal,
  hasPR,
  onToggleExpand,
  onFinishSet,
}) => {
  const { tr } = useI18n();

  return (
    <div className="px-2.5 py-2 sm:p-2.5 bg-emerald-950/15 transition-colors">
      <div className="flex items-center justify-between gap-2 sm:grid sm:grid-cols-12 sm:gap-1">
        {/* Índice / Tipo da série no mobile (W = Aquec., D = Drop, F = Falha) */}
        <button
          type="button"
          onClick={onCycleSetType}
          disabled={!canChangeSetType}
          title={setTypeMeta.label}
          aria-label={setTypeMeta.label}
          className={`sm:hidden w-8 min-h-[44px] h-11 rounded-lg font-mono text-xs font-black shrink-0 tabular-nums flex items-center justify-center transition-colors touch-manipulation ${
            canChangeSetType ? 'cursor-pointer active:scale-90' : ''
          } ${setTypeMeta.badgeClass}`}
        >
          {setTypeMeta.short}
        </button>

        {/* 1. Anterior + Badge de Tipo (Desktop) */}
        <div className="hidden sm:flex sm:col-span-3 items-center justify-center gap-1.5 text-center font-mono text-[11px] text-slate-500 truncate tabular-nums">
          <button
            type="button"
            onClick={onCycleSetType}
            disabled={!canChangeSetType}
            title={setTypeMeta.label}
            aria-label={setTypeMeta.label}
            className={`w-7 h-7 sm:w-6 sm:h-6 rounded-md font-mono text-[11px] font-black shrink-0 flex items-center justify-center transition-colors touch-manipulation ${
              canChangeSetType ? 'cursor-pointer active:scale-90' : ''
            } ${setTypeMeta.badgeClass}`}
          >
            {setTypeMeta.short}
          </button>
          <span className="truncate">
            {prevSetRecord
              ? isBodyweight && (parseDecimalNumber(prevSetRecord.weight) || 0) === 0
                ? `${tr('Corporal', 'BW', 'Corporal')} × ${prevSetRecord.reps}`
                : `${isBodyweight ? '+' : ''}${formatWeightValue(parseDecimalNumber(prevSetRecord.weight) || 0, weightUnit)}${weightUnit === 'lb' ? 'lb' : 'k'} × ${prevSetRecord.reps}`
              : '-'}
          </span>
        </div>

        {/* 2. Carga */}
        <div className="flex-1 sm:col-span-4 text-center min-w-0">
          <span className="font-mono font-black text-emerald-300 text-sm sm:text-base truncate block tabular-nums">
            {isBodyweight
              ? setWeightNum > 0
                ? `+${formatWeight(setWeightNum, weightUnit, { space: true })}`
                : tr('Corporal', 'Bodyweight', 'Corporal')
              : formatWeight(setWeightNum, weightUnit, { space: true })}
          </span>
        </div>

        {/* 3. Reps */}
        <div className="w-[72px] sm:w-auto sm:col-span-3 text-center min-w-0 shrink-0">
          <span className="font-mono font-bold text-white text-sm truncate block tabular-nums">
            {currRepsVal || '0'} reps
          </span>
        </div>

        {/* 4. Ações (alvos táteis ≥ 44px no mobile) */}
        <div className="sm:col-span-2 flex items-center justify-end gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onToggleExpand(logKey, true)}
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
            title={tr('Editar série', 'Edit set', 'Editar serie')}
            aria-label={tr('Editar série', 'Edit set', 'Editar serie')}
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onFinishSet}
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-emerald-500 text-slate-950 font-bold flex items-center justify-center cursor-pointer shadow-sm active:scale-90 transition-transform touch-manipulation"
            title={tr('Desmarcar série', 'Uncheck set', 'Desmarcar serie')}
            aria-label={tr('Desmarcar série', 'Uncheck set', 'Desmarcar serie')}
          >
            <Check className="w-5 h-5 stroke-[3]" />
          </button>
        </div>
      </div>

      {/* Detalhes extras se houver PR */}
      {hasPR && (
        <div className="mt-1.5 flex items-center justify-center">
          <span className="text-amber-300 font-bold text-[11px] flex items-center gap-1 bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/30">
            <Flame className="w-3 h-3 text-amber-400 fill-current" />
            <span>{tr('NOVO RECORDE PESSOAL (PR)!', 'NEW PERSONAL RECORD (PR)!', '¡NUEVO RÉCORD PERSONAL (PR)!')}</span>
          </span>
        </div>
      )}
    </div>
  );
};
