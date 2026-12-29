/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Clock, Plus, Trash2, Timer, MessageSquare } from 'lucide-react';
import { DailyReminderConfig } from '../../../utils/notifications';
import { useI18n } from '../../../utils/i18n';
import { PushPresetMessage } from './usePushNotificationController';

const SHORTCUT_TIMES = ['06:30', '08:00', '12:00', '18:00', '19:30', '21:00'];
const QUICK_COUNTDOWN_OPTIONS = [
  { sec: 5, label: '5s' },
  { sec: 60, label: '1 min' },
  { sec: 300, label: '5 min' },
  { sec: 900, label: '15 min' },
];

interface PushScheduleSectionProps {
  config: DailyReminderConfig;
  presetMessages: PushPresetMessage[];
  configuredTimes: string[];
  draftTimes: string[];
  newTimeInput: string;
  setNewTimeInput: (val: string) => void;
  quickTimerSecondsLeft: number | null;
  onApplyPresetMessage: (preset: PushPresetMessage) => void;
  onUpdateTextFieldDebounced: (patch: Partial<DailyReminderConfig>) => void;
  onFlushPendingTextSave: () => void;
  onDraftTimeChange: (idx: number, val: string) => void;
  onCommitTimeAt: (idx: number, rawVal?: string) => void;
  onRemoveTimeAt: (idx: number) => void;
  onAddTime: (val?: string) => void;
  onTogglePresetTime: (preset: string) => void;
  onToggleDay: (day: number) => void;
  onScheduleQuickCountdown: (seconds: number, label: string) => void;
  onCancelQuickCountdown: () => void;
}

export const PushScheduleSection: React.FC<PushScheduleSectionProps> = ({
  config,
  presetMessages,
  configuredTimes,
  draftTimes,
  newTimeInput,
  setNewTimeInput,
  quickTimerSecondsLeft,
  onApplyPresetMessage,
  onUpdateTextFieldDebounced,
  onFlushPendingTextSave,
  onDraftTimeChange,
  onCommitTimeAt,
  onRemoveTimeAt,
  onAddTime,
  onTogglePresetTime,
  onToggleDay,
  onScheduleQuickCountdown,
  onCancelQuickCountdown,
}) => {
  const { t, tr } = useI18n();

  return (
    <>
      {/* Personalização do Lembrete (Título & Mensagem) */}
      <div className="bg-[#0a101d] p-4 sm:p-5 rounded-2xl border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <label className="text-xs font-bold text-white flex items-center gap-1.5">
            <MessageSquare className="w-4 h-4 text-amber-400" />
            <span>{tr('Personalizar Conteúdo do Lembrete Push', 'Customize Push Reminder Content', 'Personalizar Contenido del Recordatorio')}</span>
          </label>

          {/* Modelos rápidos */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-slate-400">{tr('Modelos:', 'Templates:', 'Plantillas:')}</span>
            {presetMessages.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onApplyPresetMessage(preset)}
                className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer transition-colors active:scale-95 touch-manipulation"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              {tr('Título do Alerta:', 'Alert Title:', 'Título de la Alerta:')}
            </label>
            <input
              type="text"
              enterKeyHint="next"
              value={config.customTitle ?? tr('Hora do treino ⚡', 'Workout time ⚡', 'Hora de entrenar ⚡')}
              onChange={(e) => onUpdateTextFieldDebounced({ customTitle: e.target.value })}
              onBlur={onFlushPendingTextSave}
              placeholder={tr('Hora do treino ⚡', 'Workout time ⚡', 'Hora de entrenar ⚡')}
              className="w-full min-h-[44px] sm:min-h-[36px] bg-[#0f172a] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-bold text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              {tr('Mensagem de Motivação / Lembrete:', 'Motivation / Reminder Message:', 'Mensaje de Motivación / Recordatorio:')}
            </label>
            <input
              type="text"
              enterKeyHint="done"
              value={config.customMessage ?? ''}
              onChange={(e) => onUpdateTextFieldDebounced({ customMessage: e.target.value })}
              onBlur={onFlushPendingTextSave}
              placeholder={tr(
                'Ex: Hora do treino! Mantenha sua sobrecarga progressiva em dia 💪',
                'E.g. Workout time! Keep your progressive overload on track 💪',
                'Ej: ¡Hora de entrenar! Mantén tu sobrecarga progresiva al día 💪'
              )}
              className="w-full min-h-[44px] sm:min-h-[36px] bg-[#0f172a] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>
      </div>

      {/* Agendamento de Horários Diários e Dias da Semana */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Coluna 1: Horários Definidos */}
        <div className="bg-[#0a101d] p-4 rounded-2xl border border-slate-800 space-y-3">
          <label className="text-xs font-bold text-white flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-emerald-400" />
            <span>{t.notifications.timeLabel} ({draftTimes.length})</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {draftTimes.map((slot, idx) => (
              <div
                key={`slot-idx-${idx}`}
                className="flex items-center gap-1 bg-[#0f172a] border border-slate-700 rounded-xl pl-2.5 pr-1 sm:px-2.5 py-0.5 sm:py-1.5 min-h-[44px] sm:min-h-[34px]"
              >
                <input
                  type="time"
                  enterKeyHint="done"
                  value={slot}
                  onChange={(e) => onDraftTimeChange(idx, e.target.value)}
                  onBlur={(e) => onCommitTimeAt(idx, e.target.value)}
                  className="bg-transparent text-[16px] sm:text-xs font-mono font-bold tabular-nums text-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-md cursor-pointer touch-manipulation"
                />
                {draftTimes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveTimeAt(idx)}
                    aria-label={tr('Remover horário', 'Remove time', 'Eliminar horario')}
                    className="min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                    title={tr('Remover horário', 'Remove time', 'Eliminar horario')}
                  >
                    <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="time"
              enterKeyHint="done"
              value={newTimeInput}
              onChange={(e) => setNewTimeInput(e.target.value)}
              className="min-h-[44px] sm:min-h-[36px] bg-[#0f172a] border border-slate-700 rounded-xl px-3 py-1.5 text-[16px] sm:text-xs font-mono font-bold tabular-nums text-white focus:outline-none focus:border-emerald-500 touch-manipulation"
            />
            <button
              type="button"
              onClick={() => onAddTime()}
              className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl text-xs font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span>{tr('Adicionar Horário', 'Add Time', 'Añadir Horario')}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            <span className="text-[11px] text-slate-400">{tr('Atalhos:', 'Shortcuts:', 'Atajos:')}</span>
            {SHORTCUT_TIMES.map((preset) => {
              const active = configuredTimes.includes(preset);
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onTogglePresetTime(preset)}
                  className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-mono font-bold tabular-nums select-none border transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-[#0f172a] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>

        {/* Coluna 2: Dias da Semana + Timer de Lembrete Rápido */}
        <div className="bg-[#0a101d] p-4 rounded-2xl border border-slate-800 space-y-4 flex flex-col justify-between">
          <div>
            <label className="text-xs font-bold text-white block mb-2">
              {t.notifications.daysLabel}
            </label>
            <div className="grid grid-cols-7 gap-1.5">
              {[0, 1, 2, 3, 4, 5, 6].map((day) => {
                const shortLabel = t.notifications.weekdaysShort[day] || ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'][day];
                const isDayActive = config.days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={isDayActive}
                    aria-label={shortLabel}
                    onClick={() => onToggleDay(day)}
                    className={`h-11 sm:h-9 rounded-xl font-bold text-xs transition-[background-color,border-color,color,transform,opacity] cursor-pointer flex items-center justify-center active:scale-95 touch-manipulation ${
                      isDayActive
                        ? 'bg-emerald-500 text-slate-950 font-black shadow-md'
                        : 'bg-[#0f172a] text-slate-500 border border-slate-800 hover:text-slate-300'
                    }`}
                    title={shortLabel}
                  >
                    {shortLabel.slice(0, 1).toUpperCase()}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Agendador Rápido por Contagem Regressiva */}
          <div className="pt-3 border-t border-slate-800/80">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                <Timer className="w-3.5 h-3.5" />
                <span>Timer:</span>
              </span>
              {quickTimerSecondsLeft !== null && (
                <span className="text-[11px] font-mono font-bold tabular-nums text-amber-400">
                  {quickTimerSecondsLeft}s...
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {QUICK_COUNTDOWN_OPTIONS.map((item) => (
                <button
                  key={item.sec}
                  type="button"
                  onClick={() => onScheduleQuickCountdown(item.sec, item.label)}
                  className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-mono font-bold tabular-nums select-none bg-[#0f172a] hover:bg-slate-800 text-emerald-300 border border-emerald-500/30 cursor-pointer transition-[background-color,border-color,color,transform,opacity] active:scale-95 touch-manipulation"
                >
                  +{item.label}
                </button>
              ))}
              {quickTimerSecondsLeft !== null && (
                <button
                  type="button"
                  onClick={onCancelQuickCountdown}
                  className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-bold text-rose-400 hover:underline cursor-pointer active:scale-95 touch-manipulation"
                >
                  {t.common.cancel}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
