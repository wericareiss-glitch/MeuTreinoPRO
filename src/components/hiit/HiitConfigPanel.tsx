/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Timer } from 'lucide-react';
import { useI18n } from '../../utils/i18n';
import {
  AMRAP_PRESETS,
  CardioActivityId,
  HiitProtocol,
  clampInt,
  formatClock,
} from './hiitProtocols';
import {
  selectInputOnFocus,
  preserveFocusSelectionOnMouseUp,
  blurOnEnterKey,
} from '../../utils/mobileInput';

export interface CardioActivityOption {
  id: CardioActivityId;
  label: string;
}

interface HiitConfigPanelProps {
  protocol: HiitProtocol;
  workSeconds: number;
  restSeconds: number;
  totalRounds: number;
  emomIntervalSec: number;
  amrapMinutes: number;
  cardioActivity: CardioActivityId;
  cardioActivities: CardioActivityOption[];
  distanceKm: string;
  notes: string;
  workSecondsDraft: string;
  restSecondsDraft: string;
  totalRoundsDraft: string;
  emomIntervalDraft: string;
  amrapMinutesDraft: string;
  onWorkSecondsChange: (val: number, draft: string) => void;
  onRestSecondsChange: (val: number, draft: string) => void;
  onTotalRoundsChange: (val: number, draft: string) => void;
  onEmomIntervalChange: (val: number, draft: string) => void;
  onAmrapMinutesChange: (val: number, draft: string) => void;
  onWorkSecondsDraftChange: (draft: string) => void;
  onRestSecondsDraftChange: (draft: string) => void;
  onTotalRoundsDraftChange: (draft: string) => void;
  onEmomIntervalDraftChange: (draft: string) => void;
  onAmrapMinutesDraftChange: (draft: string) => void;
  onCardioActivityChange: (id: CardioActivityId) => void;
  onDistanceKmChange: (val: string) => void;
  onNotesChange: (val: string) => void;
}

export const HiitConfigPanel: React.FC<HiitConfigPanelProps> = ({
  protocol,
  workSeconds,
  restSeconds,
  totalRounds,
  emomIntervalSec,
  amrapMinutes,
  cardioActivity,
  cardioActivities,
  distanceKm,
  notes,
  workSecondsDraft,
  restSecondsDraft,
  totalRoundsDraft,
  emomIntervalDraft,
  amrapMinutesDraft,
  onWorkSecondsChange,
  onRestSecondsChange,
  onTotalRoundsChange,
  onEmomIntervalChange,
  onAmrapMinutesChange,
  onWorkSecondsDraftChange,
  onRestSecondsDraftChange,
  onTotalRoundsDraftChange,
  onEmomIntervalDraftChange,
  onAmrapMinutesDraftChange,
  onCardioActivityChange,
  onDistanceKmChange,
  onNotesChange,
}) => {
  const { tr } = useI18n();

  return (
    <div className="p-4 rounded-2xl bg-[#070b14] border border-slate-800 space-y-3">
      {protocol === 'tabata' && (
        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              {tr('Trabalho (s)', 'Work (s)', 'Trabajo (s)')}
            </label>
            <input
              type="text"
              inputMode="numeric"
              enterKeyHint="next"
              value={workSecondsDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                const num = parseInt(raw, 10);
                if (Number.isFinite(num) && num >= 5 && num <= 180) {
                  onWorkSecondsChange(num, raw);
                } else {
                  onWorkSecondsDraftChange(raw);
                }
              }}
              onBlur={() => {
                const clamped = clampInt(workSecondsDraft, 5, 180, 20);
                onWorkSecondsChange(clamped, String(clamped));
              }}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-[16px] sm:text-sm font-mono font-bold text-white text-center tabular-nums"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              {tr('Descanso (s)', 'Rest (s)', 'Descanso (s)')}
            </label>
            <input
              type="text"
              inputMode="numeric"
              enterKeyHint="next"
              value={restSecondsDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                const num = parseInt(raw, 10);
                if (Number.isFinite(num) && num >= 0 && num <= 180) {
                  onRestSecondsChange(num, raw);
                } else {
                  onRestSecondsDraftChange(raw);
                }
              }}
              onBlur={() => {
                const clamped = clampInt(restSecondsDraft, 0, 180, 0);
                onRestSecondsChange(clamped, String(clamped));
              }}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-[16px] sm:text-sm font-mono font-bold text-white text-center tabular-nums"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              {tr('Rounds', 'Rounds', 'Rondas')}
            </label>
            <input
              type="text"
              inputMode="numeric"
              enterKeyHint="done"
              value={totalRoundsDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onKeyDown={blurOnEnterKey}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                const num = parseInt(raw, 10);
                if (Number.isFinite(num) && num >= 1 && num <= 30) {
                  onTotalRoundsChange(num, raw);
                } else {
                  onTotalRoundsDraftChange(raw);
                }
              }}
              onBlur={() => {
                const clamped = clampInt(totalRoundsDraft, 1, 30, 8);
                onTotalRoundsChange(clamped, String(clamped));
              }}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-[16px] sm:text-sm font-mono font-bold text-white text-center tabular-nums"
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
              type="text"
              inputMode="numeric"
              enterKeyHint="next"
              value={emomIntervalDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                const num = parseInt(raw, 10);
                if (Number.isFinite(num) && num >= 20 && num <= 180) {
                  onEmomIntervalChange(num, raw);
                } else {
                  onEmomIntervalDraftChange(raw);
                }
              }}
              onBlur={() => {
                const clamped = clampInt(emomIntervalDraft, 20, 180, 60);
                onEmomIntervalChange(clamped, String(clamped));
              }}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-[16px] sm:text-sm font-mono font-bold text-white text-center tabular-nums"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              {tr('Total de Rounds', 'Total Rounds', 'Total de Rondas')}
            </label>
            <input
              type="text"
              inputMode="numeric"
              enterKeyHint="done"
              value={totalRoundsDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onKeyDown={blurOnEnterKey}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                const num = parseInt(raw, 10);
                if (Number.isFinite(num) && num >= 1 && num <= 40) {
                  onTotalRoundsChange(num, raw);
                } else {
                  onTotalRoundsDraftChange(raw);
                }
              }}
              onBlur={() => {
                const clamped = clampInt(totalRoundsDraft, 1, 40, 10);
                onTotalRoundsChange(clamped, String(clamped));
              }}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-[16px] sm:text-sm font-mono font-bold text-white text-center tabular-nums"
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
              type="text"
              inputMode="numeric"
              enterKeyHint="done"
              value={amrapMinutesDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onKeyDown={blurOnEnterKey}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                const num = parseInt(raw, 10);
                if (Number.isFinite(num) && num >= 1 && num <= 60) {
                  onAmrapMinutesChange(num, raw);
                } else {
                  onAmrapMinutesDraftChange(raw);
                }
              }}
              onBlur={() => {
                const clamped = clampInt(amrapMinutesDraft, 1, 60, 12);
                onAmrapMinutesChange(clamped, String(clamped));
              }}
              aria-label={tr('Minutos personalizados', 'Custom minutes', 'Minutos personalizados')}
              className="w-20 min-h-[44px] sm:min-h-[36px] rounded-xl bg-[#0f172a] border border-slate-700 px-2.5 py-1.5 text-[16px] sm:text-xs font-mono font-bold text-white text-center tabular-nums"
            />
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {AMRAP_PRESETS.map((min) => (
              <button
                key={min}
                type="button"
                onClick={() => onAmrapMinutesChange(min, String(min))}
                className={`min-h-[44px] sm:min-h-[40px] rounded-xl text-xs font-mono font-bold cursor-pointer border transition-colors whitespace-nowrap active:scale-95 touch-manipulation ${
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
                onClick={() => onCardioActivityChange(act.id)}
                className={`min-h-[44px] sm:min-h-[40px] px-2 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-colors active:scale-95 touch-manipulation ${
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
                enterKeyHint="next"
                value={distanceKm}
                onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                onMouseUp={preserveFocusSelectionOnMouseUp}
                onChange={(e) => onDistanceKmChange(e.target.value)}
                placeholder="ex: 3.5"
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-[16px] sm:text-xs font-mono text-white placeholder-slate-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                {tr('Observação opcional', 'Optional notes', 'Nota opcional')}
              </label>
              <input
                type="text"
                enterKeyHint="done"
                value={notes}
                onKeyDown={blurOnEnterKey}
                onChange={(e) => onNotesChange(e.target.value)}
                placeholder={tr('ex: Inclinação 6%', 'e.g. 6% incline', 'ej: Inclinación 6%')}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-xl bg-[#0f172a] border border-slate-700 px-3 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500"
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
  );
};
