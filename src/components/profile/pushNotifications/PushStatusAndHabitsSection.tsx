/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Clock, ShieldCheck, Sparkles, Brain, Zap } from 'lucide-react';
import { DailyReminderConfig, analyzeWorkoutHabits } from '../../../utils/notifications';
import { useI18n } from '../../../utils/i18n';

interface NextReminderInfo {
  dayLabel: string;
  nextTime: string;
  countdownText: string;
}

interface PushStatusAndHabitsSectionProps {
  config: DailyReminderConfig;
  permStatus: NotificationPermission;
  supported: boolean;
  swReady: boolean;
  nextReminderInfo: NextReminderInfo | null;
  habitAnalysis: ReturnType<typeof analyzeWorkoutHabits>;
  onRequestPermission: () => void;
  onApplyHabitualSchedule: () => void;
}

export const PushStatusAndHabitsSection: React.FC<PushStatusAndHabitsSectionProps> = ({
  config,
  permStatus,
  supported,
  swReady,
  nextReminderInfo,
  habitAnalysis,
  onRequestPermission,
  onApplyHabitualSchedule,
}) => {
  const { t, tr } = useI18n();

  return (
    <>
      {/* Status de Permissão e Próximo Lembrete */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Card 1: Status da Permissão */}
        <div className="bg-[#0a101d] p-3.5 rounded-xl border border-slate-800/80 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">
              {tr('Status dos alertas', 'Alert status', 'Estado de alertas')}
            </span>
            <ShieldCheck
              className={`w-4 h-4 ${
                permStatus === 'granted'
                  ? 'text-emerald-400'
                  : permStatus === 'denied'
                  ? 'text-rose-400'
                  : 'text-amber-400'
              }`}
            />
          </div>

          <div>
            <span
              className={`text-sm font-bold block ${
                permStatus === 'granted'
                  ? 'text-emerald-400'
                  : permStatus === 'denied'
                  ? 'text-rose-400'
                  : 'text-amber-300'
              }`}
            >
              {permStatus === 'granted'
                ? tr('Autorizado', 'Allowed', 'Autorizado')
                : permStatus === 'denied'
                ? tr('Bloqueado', 'Blocked', 'Bloqueado')
                : tr('Aguardando permissão', 'Awaiting permission', 'Esperando permiso')}
            </span>
            <span className="text-[11px] text-slate-400 block mt-0.5">
              {permStatus === 'granted'
                ? tr('Pronto para enviar lembretes no aparelho.', 'Ready to send reminders on this device.', 'Listo para enviar recordatorios en el dispositivo.')
                : permStatus === 'denied'
                ? tr('Libere as notificações nas configurações do navegador.', 'Enable notifications in your browser settings.', 'Activa las notificaciones en la configuración del navegador.')
                : tr('Toque abaixo para permitir os lembretes.', 'Tap below to allow reminders.', 'Toca abajo para permitir recordatorios.')}
            </span>
          </div>

          {permStatus !== 'granted' && (
            <button
              type="button"
              onClick={onRequestPermission}
              className="mt-1 w-full min-h-[44px] sm:min-h-[36px] py-1.5 px-3 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              {tr('Permitir Lembretes', 'Allow Reminders', 'Permitir Recordatorios')}
            </button>
          )}
        </div>

        {/* Card 2: Tipo de Alerta */}
        <div className="bg-[#0a101d] p-3.5 rounded-xl border border-slate-800/80 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">
              {tr('Modo de aviso', 'Alert mode', 'Modo de aviso')}
            </span>
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <span className="text-sm font-bold text-white block">
              {!supported
                ? tr('Indisponível neste aparelho', 'Unavailable on this device', 'No disponible en este dispositivo')
                : swReady
                ? tr('Alertas inteligentes ativos', 'Smart alerts active', 'Alertas inteligentes activas')
                : tr('Alertas padrão do aparelho', 'Standard device alerts', 'Alertas estándar del dispositivo')}
            </span>
            <span className="text-[11px] text-slate-400 block mt-0.5">
              {swReady
                ? tr(
                    'Dispara automaticamente com o app aberto e via sincronização em segundo plano nos navegadores compatíveis.',
                    'Triggers automatically while the app is open and via background sync on supported browsers.',
                    'Se dispara automáticamente con la app abierta y por sincronización en segundo plano en navegadores compatibles.'
                  )
                : tr(
                    'Avisos diretos na tela enquanto o navegador estiver aberto.',
                    'Direct on-screen alerts while the browser is open.',
                    'Avisos directos en pantalla mientras el navegador esté abierto.'
                  )}
            </span>
          </div>
        </div>

        {/* Card 3: Próximo Disparo Programado */}
        <div className="bg-[#0a101d] p-3.5 rounded-xl border border-slate-800/80 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">
              {tr('Próximo lembrete', 'Next reminder', 'Próximo recordatorio')}
            </span>
            <Clock className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            {config.enabled && nextReminderInfo ? (
              <>
                <span className="text-sm font-bold font-mono tabular-nums text-emerald-400 block">
                  {nextReminderInfo.dayLabel} {tr('às', 'at', 'a las')} {nextReminderInfo.nextTime}
                </span>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums block mt-0.5">
                  {tr('Disparo previsto', 'Scheduled', 'Programado')} {nextReminderInfo.countdownText}
                </span>
              </>
            ) : (
              <>
                <span className="text-sm font-bold text-slate-400 block">
                  {tr('Agenda pausada', 'Schedule paused', 'Agenda pausada')}
                </span>
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  {tr('Ative a agenda para monitorar os horários definidos.', 'Enable schedule to monitor your set times.', 'Activa la agenda para monitorear los horarios definidos.')}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Card de Detecção Inteligente de Hábitos de Treino */}
      <div className="bg-[#0d1627] p-4 sm:p-5 rounded-2xl border border-emerald-500/30 space-y-3 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs sm:text-sm font-bold text-white">
                  {tr(
                    'Detecção de Horários Habituais',
                    'Habitual Schedule Detection',
                    'Detección de Horarios Habituales'
                  )}
                </span>
                <span aria-hidden="true" className="text-slate-600 text-xs">·</span>
                <span className="text-xs font-mono tabular-nums font-semibold text-emerald-400">
                  {habitAnalysis.hasEnoughData
                    ? `${habitAnalysis.confidencePercentage}% ${tr('confiança', 'confidence', 'confianza')}`
                    : tr('Aguardando mais treinos', 'Waiting for more workouts', 'Esperando más entrenos')}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {habitAnalysis.summaryText}
              </p>
            </div>
          </div>

          {habitAnalysis.hasEnoughData && (
            <button
              type="button"
              onClick={onApplyHabitualSchedule}
              className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-colors shrink-0 touch-manipulation"
            >
              <Zap className="w-3.5 h-3.5 fill-slate-950" />
              <span>{tr('Sincronizar com Meus Hábitos', 'Sync With My Habits', 'Sincronizar con Mis Hábitos')}</span>
            </button>
          )}
        </div>

        {habitAnalysis.hasEnoughData && (
          <div className="flex items-center gap-3 flex-wrap pt-2 border-t border-emerald-500/20 text-xs">
            <span className="text-slate-400">
              {tr('Horário Habitual Detectado:', 'Detected Usual Time:', 'Horario Habitual Detectado:')}{' '}
              <strong className="text-amber-300 font-mono tabular-nums">{habitAnalysis.primaryTime}</strong>
            </span>
            <span className="text-slate-600">•</span>
            <span className="text-slate-400">
              {tr('Dias Preferidos:', 'Preferred Days:', 'Días Preferidos:')}{' '}
              <strong className="text-emerald-300">
                {habitAnalysis.habitualDays
                  .map((d) => t.notifications.weekdaysShort[d] || ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d])
                  .join(', ')}
              </strong>
            </span>
            <span className="text-slate-600">•</span>
            <span className="text-slate-400">
              {tr('Amostra:', 'Sample:', 'Muestra:')}{' '}
              <strong className="text-white tabular-nums">
                {habitAnalysis.sampleSize} {tr('treinos', 'workouts', 'entrenos')}
              </strong>
            </span>
          </div>
        )}
      </div>
    </>
  );
};
