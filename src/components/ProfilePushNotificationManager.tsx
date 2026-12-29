/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Bell, Check, AlertTriangle, Send, RefreshCw } from 'lucide-react';
import { WorkoutSessionSummary } from '../types/workout';
import { useI18n } from '../utils/i18n';
import { usePushNotificationController } from './profile/pushNotifications/usePushNotificationController';
import { PushStatusAndHabitsSection } from './profile/pushNotifications/PushStatusAndHabitsSection';
import { PushScheduleSection } from './profile/pushNotifications/PushScheduleSection';

interface ProfilePushNotificationManagerProps {
  userId: string;
  userName: string;
  sessions?: WorkoutSessionSummary[];
}

export const ProfilePushNotificationManager: React.FC<ProfilePushNotificationManagerProps> = ({
  userId,
  userName,
  sessions,
}) => {
  const { t, tr } = useI18n();
  const ctrl = usePushNotificationController({ userId, userName, sessions });

  return (
    <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-5">
      {/* Cabeçalho do Gerenciador de Push na Aba Perfil */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-800/75">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/12 text-amber-400 border border-amber-500/25 flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                {t.notifications.title}
              </h2>
              <span aria-hidden="true" className="text-slate-600 text-xs">·</span>
              <span className={`text-xs font-semibold ${ctrl.config.enabled ? 'text-emerald-400' : 'text-amber-300'}`}>
                {ctrl.config.enabled ? t.notifications.enabledBadge : 'Push'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {t.notifications.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={ctrl.handleToggleEnabled}
          className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 active:scale-95 touch-manipulation ${
            ctrl.config.enabled
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>{ctrl.config.enabled ? t.notifications.enabledBadge : t.notifications.enableBtn}</span>
        </button>
      </div>

      {/* Status de Permissão, Modo de Alerta, Próximo Disparo e Detecção de Hábitos */}
      <PushStatusAndHabitsSection
        config={ctrl.config}
        permStatus={ctrl.permStatus}
        supported={ctrl.supported}
        swReady={ctrl.swReady}
        nextReminderInfo={ctrl.nextReminderInfo}
        habitAnalysis={ctrl.habitAnalysis}
        onRequestPermission={ctrl.handleRequestPermission}
        onApplyHabitualSchedule={ctrl.handleApplyHabitualSchedule}
      />

      {/* Mensagem Personalizada, Horários, Dias da Semana e Timer Rápido */}
      <PushScheduleSection
        config={ctrl.config}
        presetMessages={ctrl.presetMessages}
        configuredTimes={ctrl.configuredTimes}
        draftTimes={ctrl.draftTimes}
        newTimeInput={ctrl.newTimeInput}
        setNewTimeInput={ctrl.setNewTimeInput}
        quickTimerSecondsLeft={ctrl.quickTimerSecondsLeft}
        onApplyPresetMessage={ctrl.handleApplyPresetMessage}
        onUpdateTextFieldDebounced={ctrl.updateTextFieldDebounced}
        onFlushPendingTextSave={ctrl.flushPendingTextSave}
        onDraftTimeChange={ctrl.handleDraftTimeChange}
        onCommitTimeAt={ctrl.handleCommitTimeAt}
        onRemoveTimeAt={ctrl.handleRemoveTimeAt}
        onAddTime={ctrl.handleAddTime}
        onTogglePresetTime={ctrl.handleTogglePresetTime}
        onToggleDay={ctrl.handleToggleDay}
        onScheduleQuickCountdown={ctrl.handleScheduleQuickCountdown}
        onCancelQuickCountdown={ctrl.handleCancelQuickCountdown}
      />

      {/* Feedback Banner */}
      {ctrl.feedbackBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 animate-fadeIn ${
            ctrl.feedbackBanner.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : ctrl.feedbackBanner.type === 'warning'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          {ctrl.feedbackBanner.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{ctrl.feedbackBanner.text}</span>
        </div>
      )}

      {/* Barra Inferior de Teste Imediato */}
      <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <span className="text-xs text-slate-400">
          {tr(
            'Clique ao lado para testar imediatamente sua notificação personalizada no dispositivo.',
            'Click next to test your custom notification right away on this device.',
            'Haz clic al lado para probar de inmediato tu notificación personalizada en el dispositivo.'
          )}
        </span>

        <div className="flex items-center gap-2 flex-wrap">
          {ctrl.permStatus !== 'granted' && (
            <button
              type="button"
              onClick={ctrl.handleRequestPermission}
              className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 touch-manipulation"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tr('Verificar Permissão', 'Check Permission', 'Verificar Permiso')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={ctrl.handleTestInstantNotification}
            className="min-h-[44px] sm:min-h-[40px] px-4 py-2.5 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer active:scale-95 transition-[background-color,border-color,color,transform,opacity] touch-manipulation"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{t.notifications.testNotificationBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
