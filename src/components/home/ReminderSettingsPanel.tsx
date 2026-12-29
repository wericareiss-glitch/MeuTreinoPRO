/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Bell, Plus, Trash2, MessageSquare, Check } from 'lucide-react';
import { DailyReminderConfig, getNextScheduledReminderInfo } from '../../utils/notifications';
import { useI18n } from '../../utils/i18n';

interface ReminderSettingsPanelProps {
  reminderConfig: DailyReminderConfig;
  configuredTimes: string[];
  nextReminderInfo: ReturnType<typeof getNextScheduledReminderInfo>;
  permStatus: NotificationPermission;
  testNotifSuccess: boolean;
  onToggleReminder: () => void;
  onUpdatePrimaryTime: (index: number, newTime: string) => void;
  onAddReminderTime: (timeToAdd?: string) => void;
  onRemoveReminderTime: (timeToRemove: string) => void;
  onToggleDay: (day: number) => void;
  onUpdateCustomMessage: (msg: string) => void;
  onSendTestNotification: () => void;
  onClose: () => void;
}

export const ReminderSettingsPanel: React.FC<ReminderSettingsPanelProps> = ({
  reminderConfig,
  configuredTimes,
  nextReminderInfo,
  permStatus,
  testNotifSuccess,
  onToggleReminder,
  onUpdatePrimaryTime,
  onAddReminderTime,
  onRemoveReminderTime,
  onToggleDay,
  onUpdateCustomMessage,
  onSendTestNotification,
  onClose,
}) => {
  const { t, language } = useI18n();
  const [newTimeInput, setNewTimeInput] = useState('07:00');
  const addTimeLabel = language === 'en' ? 'Add' : language === 'es' ? 'Añadir' : 'Adicionar';
  const customMessageLabel =
    language === 'en'
      ? 'Reminder message'
      : language === 'es'
      ? 'Mensaje del recordatorio'
      : 'Mensagem do lembrete';
  const customMessagePlaceholder =
    language === 'en'
      ? 'E.g.: Workout time! Grab your bottle and headphones.'
      : language === 'es'
      ? 'Ej.: ¡Hora de entrenar! Prepara tu botella y auriculares.'
      : 'Ex.: Hora do treino! Separe sua garrafa e fones.';

  return (
    <div className="bg-[#0b1220] border border-amber-500/30 rounded-2xl p-4 sm:p-5 shadow-2xl animate-fadeIn space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-3 gap-2">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-amber-400 shrink-0" />
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-white">
              {t.notifications.title}
            </h3>
            {nextReminderInfo && (
              <span className="text-[11px] font-mono text-emerald-400 block">
                {nextReminderInfo.dayLabel} · {nextReminderInfo.nextTime} ({nextReminderInfo.countdownText})
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            type="button"
            onClick={onToggleReminder}
            className={`min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 rounded-xl text-xs font-bold transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation ${
              reminderConfig.enabled
                ? 'bg-amber-400 text-slate-950 font-black shadow-md'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
            }`}
          >
            {reminderConfig.enabled ? t.notifications.enabledBadge : t.notifications.enableBtn}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 text-xs text-slate-400 hover:text-white cursor-pointer active:scale-95 touch-manipulation"
          >
            {t.common.close}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Gerenciador de Horários Definidos */}
        <div className="space-y-2.5">
          <label className="text-xs font-semibold text-slate-300 block">
            {t.notifications.timeLabel} ({configuredTimes.length}):
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {configuredTimes.map((slot, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5"
              >
                <input
                  type="time"
                  enterKeyHint="done"
                  value={slot}
                  onChange={(e) => onUpdatePrimaryTime(idx, e.target.value)}
                  className="bg-transparent text-[16px] sm:text-sm font-mono font-bold text-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-md cursor-pointer touch-manipulation"
                />
                {configuredTimes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveReminderTime(slot)}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-7 sm:h-7 sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-xl sm:rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer active:scale-90 touch-manipulation"
                    title={t.common.delete}
                    aria-label={t.common.delete}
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
              className="min-h-[44px] sm:min-h-[40px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-[16px] sm:text-xs font-mono font-bold text-white focus:outline-none focus:border-amber-400 touch-manipulation"
            />
            <button
              type="button"
              onClick={() => onAddReminderTime(newTimeInput)}
              className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 rounded-xl text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 flex items-center gap-1 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{addTimeLabel}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            {['06:30', '08:00', '12:30', '18:00', '19:30', '21:00'].map((preset) => {
              const isConfigured = configuredTimes.includes(preset);
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={isConfigured}
                  onClick={() => {
                    if (isConfigured) {
                      if (configuredTimes.length > 1) {
                        onRemoveReminderTime(preset);
                      }
                    } else {
                      onAddReminderTime(preset);
                    }
                  }}
                  className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-mono font-bold border transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                    isConfigured
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dias da Semana & Mensagem Personalizada */}
        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-2">
              {t.notifications.daysLabel}:
            </label>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-1">
              {t.notifications.weekdaysShort.map((label, dayIdx) => {
                const isDayActive = reminderConfig.days.includes(dayIdx);
                return (
                  <button
                    key={dayIdx}
                    type="button"
                    onClick={() => onToggleDay(dayIdx)}
                    className={`h-11 sm:h-9 rounded-xl font-bold text-xs transition-[background-color,border-color,color,transform,opacity] cursor-pointer flex items-center justify-center active:scale-95 touch-manipulation ${
                      isDayActive
                        ? 'bg-emerald-500 text-slate-950 font-black shadow-md'
                        : 'bg-slate-900 text-slate-500 border border-slate-800 hover:text-slate-300'
                    }`}
                    title={label}
                  >
                    <span>{label.slice(0, 1)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5 mb-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
              <span>{customMessageLabel}:</span>
            </label>
            <input
              type="text"
              enterKeyHint="done"
              value={reminderConfig.customMessage || ''}
              onChange={(e) => onUpdateCustomMessage(e.target.value)}
              placeholder={customMessagePlaceholder}
              className="w-full min-h-[44px] sm:min-h-[42px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="text-xs text-slate-400">
          {permStatus === 'granted' ? (
            <span className="text-emerald-400 font-bold flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              {t.notifications.enabledBadge}
            </span>
          ) : permStatus === 'denied' ? (
            <span className="text-rose-400 font-semibold">
              {t.notifications.blockedNotice}
            </span>
          ) : (
            <span>{t.notifications.subtitle}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSendTestNotification}
            className="min-h-[44px] sm:min-h-[38px] px-4 sm:px-3.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation"
          >
            <Bell className="w-3.5 h-3.5 text-amber-400" />
            <span>{t.notifications.testNotificationBtn}</span>
          </button>

          {testNotifSuccess && (
            <span className="text-xs text-emerald-400 font-bold flex items-center gap-1 animate-fadeIn">
              <Check className="w-3.5 h-3.5" />
              {t.common.saved}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
