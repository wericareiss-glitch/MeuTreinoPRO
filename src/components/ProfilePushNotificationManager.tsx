/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Bell,
  Clock,
  Check,
  AlertTriangle,
  ShieldCheck,
  Plus,
  Trash2,
  Send,
  Timer,
  Sparkles,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import {
  DailyReminderConfig,
  getReminderConfig,
  saveReminderConfig,
  requestNotificationPermission,
  getNotificationPermissionStatus,
  isNotificationSupported,
  sendAppNotification,
  normalizeReminderTimes,
  isValidTimeString,
  getNextScheduledReminderInfo,
  analyzeWorkoutHabits,
  getQuickReminderTarget,
  setQuickReminderTarget,
  clearQuickReminderTarget,
  checkAndTriggerQuickReminder,
} from '../utils/notifications';
import { WorkoutSessionSummary } from '../types/workout';
import { Brain, Zap } from 'lucide-react';
import { useI18n } from '../utils/i18n';
import { subscribeToAppResume } from '../utils/appLifecycle';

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
  const { t, tr, language } = useI18n();
  const trRef = useRef(tr);
  trRef.current = tr;
  const presetMessages = useMemo(
    () => [
      {
        label: tr('⚡ Hora do treino', '⚡ Workout time', '⚡ Hora de entrenar'),
        title: tr('Hora do treino ⚡', 'Workout time ⚡', 'Hora de entrenar ⚡'),
        message: tr(
          'Hora do treino! Seu corpo precisa do estímulo de hipertrofia hoje 💪',
          'Workout time! Your body needs its hypertrophy stimulus today 💪',
          '¡Hora de entrenar! Tu cuerpo necesita su estímulo de hipertrofia hoy 💪'
        ),
      },
      {
        label: tr('🏆 Bater PR hoje', '🏆 Hit a PR today', '🏆 Romper PR hoy'),
        title: tr('Dia de Bater Recorde 🏆', 'PR Day 🏆', 'Día de Récord 🏆'),
        message: tr(
          'Foco total nas séries principais! Vamos buscar +1 repetição ou carga hoje 🔥',
          'Full focus on your working sets! Let’s chase +1 rep or more load today 🔥',
          '¡Enfoque total en tus series principales! Vamos por +1 repetición o más carga hoy 🔥'
        ),
      },
      {
        label: tr('🎯 Meta Semanal', '🎯 Weekly Goal', '🎯 Meta Semanal'),
        title: tr('Mantenha o Microciclo 🎯', 'Stay on Your Microcycle 🎯', 'Mantén tu Microciclo 🎯'),
        message: tr(
          'Não fure seu treino de hoje! A consistência constrói o físico definitivo 🏋️‍♂️',
          "Don't skip today's workout! Consistency builds the physique you want 🏋️‍♂️",
          '¡No faltes a tu entreno de hoy! La constancia construye tu mejor físico 🏋️‍♂️'
        ),
      },
    ],
    [tr]
  );
  const [config, setConfig] = useState<DailyReminderConfig>(() => getReminderConfig(userId));
  const [permStatus, setPermStatus] = useState<NotificationPermission>(() =>
    getNotificationPermissionStatus()
  );
  const [swReady, setSwReady] = useState<boolean>(false);
  const [newTimeInput, setNewTimeInput] = useState<string>('18:00');
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Timer regressivo persistido (sobrevive a troca de aba / desmontagem do componente)
  const [quickTimerSecondsLeft, setQuickTimerSecondsLeft] = useState<number | null>(() => {
    const existing = getQuickReminderTarget(userId);
    if (!existing) return null;
    return Math.max(0, Math.ceil((existing.targetAt - Date.now()) / 1000));
  });

  const supported = isNotificationSupported();

  const showFeedback = useCallback((type: 'success' | 'warning' | 'error', text: string) => {
    setFeedbackBanner({ type, text });
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackBanner((curr) => (curr?.text === text ? null : curr));
      feedbackTimerRef.current = null;
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // Sincroniza quando o usuário muda ou quando outro componente atualiza a agenda
  useEffect(() => {
    setConfig(getReminderConfig(userId));
    setPermStatus(getNotificationPermissionStatus());

    const existingTarget = getQuickReminderTarget(userId);
    setQuickTimerSecondsLeft(
      existingTarget ? Math.max(0, Math.ceil((existingTarget.targetAt - Date.now()) / 1000)) : null
    );

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => setSwReady(Boolean(reg)))
        .catch(() => setSwReady(false));
    }

    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<{ userId: string; config: DailyReminderConfig }>;
      if (customEvent.detail && customEvent.detail.userId === userId) {
        setConfig(customEvent.detail.config);
      }
    };

    const handleQuickSync = (e: Event) => {
      const customEvent = e as CustomEvent<{ userId: string; target: { targetAt: number } | null }>;
      if (customEvent.detail && customEvent.detail.userId === userId) {
        const tgt = customEvent.detail.target;
        setQuickTimerSecondsLeft(
          tgt ? Math.max(0, Math.ceil((tgt.targetAt - Date.now()) / 1000)) : null
        );
      }
    };

    window.addEventListener('meutreino:reminder-updated', handleSync);
    window.addEventListener('meutreino:quick-reminder-updated', handleQuickSync);
    return () => {
      window.removeEventListener('meutreino:reminder-updated', handleSync);
      window.removeEventListener('meutreino:quick-reminder-updated', handleQuickSync);
    };
  }, [userId]);

  // Contagem regressiva baseada em relógio real (wall-clock) para o lembrete rápido persistido
  useEffect(() => {
    if (quickTimerSecondsLeft === null) return;

    const tick = async () => {
      const target = getQuickReminderTarget(userId);
      if (!target) {
        setQuickTimerSecondsLeft(null);
        return;
      }
      const remaining = Math.max(0, Math.ceil((target.targetAt - Date.now()) / 1000));
      if (remaining <= 0) {
        setQuickTimerSecondsLeft(null);
        const ok = await checkAndTriggerQuickReminder(userId);
        if (ok) {
          showFeedback(
            'success',
            trRef.current(
              `Notificação "${target.title}" disparada no horário agendado!`,
              `Notification "${target.title}" triggered on schedule!`,
              `¡Notificación "${target.title}" enviada a la hora programada!`
            )
          );
        }
      } else {
        setQuickTimerSecondsLeft((prev) => (prev === remaining ? prev : remaining));
      }
    };

    let interval: number | null = null;
    const startInterval = () => {
      if (interval !== null) return;
      interval = window.setInterval(() => {
        tick().catch(() => {});
      }, 1000);
    };
    const stopInterval = () => {
      if (interval !== null) {
        window.clearInterval(interval);
        interval = null;
      }
    };

    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      startInterval();
    }

    const unsubscribeResume = subscribeToAppResume(() => {
      tick().catch(() => {});
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        startInterval();
      }
    });

    const onVis = () => {
      if (document.visibilityState !== 'visible') {
        stopInterval();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      stopInterval();
      unsubscribeResume();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [quickTimerSecondsLeft !== null, userId, showFeedback]);

  const configuredTimes = useMemo(() => normalizeReminderTimes(config), [config]);
  const [draftTimes, setDraftTimes] = useState<string[]>(() => normalizeReminderTimes(config));
  const textSaveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTextSaveRef = useRef<{ userId: string; config: DailyReminderConfig } | null>(null);

  useEffect(() => {
    setDraftTimes((prev) => {
      if (prev.length === configuredTimes.length && prev.every((v, i) => v === configuredTimes[i])) {
        return prev;
      }
      return configuredTimes;
    });
  }, [configuredTimes]);

  useEffect(() => {
    return () => {
      if (textSaveDebounceRef.current) {
        clearTimeout(textSaveDebounceRef.current);
        textSaveDebounceRef.current = null;
      }
      if (pendingTextSaveRef.current) {
        saveReminderConfig(pendingTextSaveRef.current.userId, pendingTextSaveRef.current.config);
        pendingTextSaveRef.current = null;
      }
    };
  }, [userId]);

  const nextReminderInfo = useMemo(() => getNextScheduledReminderInfo(config), [config, language]);
  const habitAnalysis = useMemo(() => analyzeWorkoutHabits(sessions || []), [sessions, language]);

  const updateAndSave = (next: DailyReminderConfig) => {
    if (textSaveDebounceRef.current) {
      clearTimeout(textSaveDebounceRef.current);
      textSaveDebounceRef.current = null;
    }
    pendingTextSaveRef.current = null;
    setConfig(next);
    saveReminderConfig(userId, next);
  };

  const updateTextFieldDebounced = (patch: Partial<DailyReminderConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    pendingTextSaveRef.current = { userId, config: next };
    if (textSaveDebounceRef.current) {
      clearTimeout(textSaveDebounceRef.current);
    }
    textSaveDebounceRef.current = setTimeout(() => {
      textSaveDebounceRef.current = null;
      pendingTextSaveRef.current = null;
      saveReminderConfig(userId, next);
    }, 450);
  };

  const handleApplyHabitualSchedule = async () => {
    if (permStatus !== 'granted') {
      const granted = await requestNotificationPermission();
      setPermStatus(getNotificationPermissionStatus());
      if (!granted) {
        showFeedback(
          'error',
          tr(
            'Autorize as notificações para ativar o agendamento baseado nos seus hábitos.',
            'Allow notifications to enable habit-based scheduling.',
            'Autoriza las notificaciones para activar la programación basada en tus hábitos.'
          )
        );
        return;
      }
    }

    const nextConfig = {
      ...config,
      ...habitAnalysis.recommendedReminderConfig,
      enabled: true,
    };
    updateAndSave(nextConfig);
    showFeedback(
      'success',
      tr(
        `Lembretes sincronizados com seus horários habituais (${habitAnalysis.primaryTime})!`,
        `Reminders synced to your usual training time (${habitAnalysis.primaryTime})!`,
        `¡Recordatorios sincronizados con tu horario habitual (${habitAnalysis.primaryTime})!`
      )
    );
  };

  const handleRequestPermission = async () => {
    if (!supported) {
      showFeedback(
        'error',
        tr(
          'Este navegador não suporta envio de lembretes.',
          'This browser does not support notifications.',
          'Este navegador no soporta el envío de recordatorios.'
        )
      );
      return;
    }
    const granted = await requestNotificationPermission();
    const updatedPerm = getNotificationPermissionStatus();
    setPermStatus(updatedPerm);

    if (granted) {
      showFeedback(
        'success',
        tr(
          'Lembretes ativados com sucesso! Você já pode agendar seus alertas de treino.',
          'Reminders enabled! You can now schedule your workout alerts.',
          '¡Recordatorios activados! Ya puedes programar tus alertas de entreno.'
        )
      );
      await sendAppNotification(
        tr('Lembretes Ativados ⚡', 'Reminders Enabled ⚡', 'Recordatorios Activados ⚡'),
        tr(
          `Perfeito, ${userName}! Os avisos de treino do MeuTreino Pro estão prontos.`,
          `All set, ${userName}! Your MeuTreino Pro workout alerts are ready.`,
          `¡Perfecto, ${userName}! Tus avisos de entreno en MeuTreino Pro están listos.`
        )
      );
    } else if (updatedPerm === 'denied') {
      showFeedback(
        'error',
        tr(
          'Permissão negada no navegador. Clique no ícone de cadeado na barra de endereço para permitir Notificações.',
          'Permission denied in browser. Click the lock icon in the address bar to allow Notifications.',
          'Permiso denegado en el navegador. Toca el ícono de candado en la barra de dirección para permitir Notificaciones.'
        )
      );
    } else {
      showFeedback(
        'warning',
        tr(
          'A solicitação de permissão foi fechada sem confirmação.',
          'Permission prompt was closed without confirmation.',
          'La solicitud de permiso se cerró sin confirmación.'
        )
      );
    }
  };

  const handleToggleEnabled = async () => {
    if (!config.enabled) {
      if (permStatus !== 'granted') {
        const granted = await requestNotificationPermission();
        setPermStatus(getNotificationPermissionStatus());
        if (!granted) {
          showFeedback(
            'error',
            tr(
              'Para ativar o agendamento automático, autorize a permissão de notificações do navegador.',
              'To enable automatic scheduling, allow browser notification permissions.',
              'Para activar la programación automática, autoriza los permisos de notificación del navegador.'
            )
          );
          return;
        }
      }
      const next: DailyReminderConfig = {
        ...config,
        enabled: true,
        time: configuredTimes[0] || '18:00',
        times: configuredTimes,
      };
      updateAndSave(next);
      showFeedback(
        'success',
        tr(
          `Agendamento diário ativado para ${configuredTimes.join(', ')}!`,
          `Daily schedule enabled for ${configuredTimes.join(', ')}!`,
          `¡Programación diaria activada para ${configuredTimes.join(', ')}!`
        )
      );
    } else {
      const next: DailyReminderConfig = {
        ...config,
        enabled: false,
      };
      updateAndSave(next);
      showFeedback(
        'warning',
        tr('Lembretes automáticos pausados.', 'Automatic reminders paused.', 'Recordatorios automáticos pausados.')
      );
    }
  };

  const handleAddTime = (timeVal?: string) => {
    const target = (timeVal || newTimeInput || '18:00').trim();
    if (!isValidTimeString(target)) return;
    if (configuredTimes.includes(target)) {
      showFeedback(
        'warning',
        tr(
          `O horário ${target} já está na sua agenda de lembretes.`,
          `Time ${target} is already in your reminder schedule.`,
          `El horario ${target} ya está en tu agenda de recordatorios.`
        )
      );
      return;
    }
    const nextTimes = Array.from(new Set([...configuredTimes, target])).sort();
    updateAndSave({
      ...config,
      time: nextTimes[0],
      times: nextTimes,
    });
    showFeedback(
      'success',
      tr(
        `Horário ${target} adicionado à agenda de lembretes.`,
        `Time ${target} added to your reminder schedule.`,
        `Horario ${target} añadido a tu agenda de recordatorios.`
      )
    );
  };

  const handleTogglePresetTime = (preset: string) => {
    if (!configuredTimes.includes(preset)) {
      handleAddTime(preset);
      return;
    }
    if (configuredTimes.length <= 1) {
      showFeedback(
        'warning',
        tr(
          'Mantenha ao menos 1 horário configurado.',
          'Keep at least 1 reminder time configured.',
          'Mantén al menos 1 horario configurado.'
        )
      );
      return;
    }
    const nextTimes = configuredTimes.filter((tItem) => tItem !== preset);
    setDraftTimes(nextTimes);
    updateAndSave({
      ...config,
      time: nextTimes[0],
      times: nextTimes,
    });
    showFeedback(
      'warning',
      tr(
        `Horário ${preset} removido da agenda.`,
        `Time ${preset} removed from schedule.`,
        `Horario ${preset} eliminado de la agenda.`
      )
    );
  };

  const handleDraftTimeChange = (idx: number, newVal: string) => {
    setDraftTimes((prev) => {
      const next = [...prev];
      next[idx] = newVal;
      return next;
    });
  };

  const handleCommitTimeAt = (idx: number, rawVal?: string) => {
    const targetVal = (rawVal ?? draftTimes[idx] ?? '').trim();
    if (!targetVal || !isValidTimeString(targetVal)) {
      setDraftTimes(configuredTimes);
      return;
    }
    const copy = [...draftTimes];
    copy[idx] = targetVal;
    const validTimes = Array.from(new Set(copy.filter((v) => isValidTimeString(v)))).sort();
    const nextTimes = validTimes.length > 0 ? validTimes : ['18:00'];
    setDraftTimes(nextTimes);
    updateAndSave({
      ...config,
      time: nextTimes[0],
      times: nextTimes,
    });
  };

  const handleRemoveTimeAt = (idx: number) => {
    if (draftTimes.length <= 1) return;
    const remainingDrafts = draftTimes.filter((_, i) => i !== idx);
    const validTimes = Array.from(new Set(remainingDrafts.filter((v) => isValidTimeString(v)))).sort();
    const fallbackTimes =
      validTimes.length > 0
        ? validTimes
        : configuredTimes.filter((_, i) => i !== idx);
    const nextTimes = fallbackTimes.length > 0 ? fallbackTimes : ['18:00'];
    setDraftTimes(nextTimes);
    updateAndSave({
      ...config,
      time: nextTimes[0],
      times: nextTimes,
    });
  };

  const handleToggleDay = (day: number) => {
    const exists = config.days.includes(day);
    const nextDays = exists
      ? config.days.filter((d) => d !== day)
      : [...config.days, day].sort();
    updateAndSave({
      ...config,
      days: nextDays.length > 0 ? nextDays : [day],
    });
  };

  const handleTestInstantNotification = async () => {
    if (permStatus !== 'granted') {
      const granted = await requestNotificationPermission();
      setPermStatus(getNotificationPermissionStatus());
      if (!granted) {
        showFeedback(
          'error',
          tr(
            'Permissão necessária para disparar a notificação de teste.',
            'Permission is required to send the test notification.',
            'Se requiere permiso para enviar la notificación de prueba.'
          )
        );
        return;
      }
    }

    const title =
      config.customTitle && config.customTitle.trim()
        ? config.customTitle.trim()
        : tr('Hora do treino ⚡', 'Workout time ⚡', 'Hora de entrenar ⚡');
    const body =
      config.customMessage && config.customMessage.trim()
        ? config.customMessage.trim()
        : tr(
            `Hora do treino, ${userName}! Seus lembretes estão funcionando perfeitamente 💪`,
            `Workout time, ${userName}! Your reminders are working great 💪`,
            `¡Hora de entrenar, ${userName}! Tus recordatorios funcionan perfectamente 💪`
          );

    const ok = await sendAppNotification(title, body, 'meutreino-profile-test');
    if (ok) {
      showFeedback(
        'success',
        tr(
          `Alerta de teste "${title}" enviado para o seu aparelho!`,
          `Test alert "${title}" sent to your device!`,
          `¡Alerta de prueba "${title}" enviada a tu dispositivo!`
        )
      );
    } else {
      showFeedback(
        'error',
        tr(
          'Não foi possível enviar o alerta. Verifique se as notificações estão permitidas.',
          'Could not send alert. Check that notifications are allowed.',
          'No se pudo enviar la alerta. Verifica que las notificaciones estén permitidas.'
        )
      );
    }
  };

  const handleScheduleQuickCountdown = async (seconds: number, label: string) => {
    if (permStatus !== 'granted') {
      const granted = await requestNotificationPermission();
      setPermStatus(getNotificationPermissionStatus());
      if (!granted) {
        showFeedback(
          'error',
          tr(
            'Autorize as notificações primeiro para agendar o disparo programado.',
            'Allow notifications first to schedule a countdown alert.',
            'Autoriza primero las notificaciones para programar el aviso.'
          )
        );
        return;
      }
    }
    const title =
      config.customTitle && config.customTitle.trim()
        ? config.customTitle.trim()
        : tr('Hora do treino ⚡', 'Workout time ⚡', 'Hora de entrenar ⚡');
    const body =
      config.customMessage && config.customMessage.trim()
        ? config.customMessage.trim()
        : tr(
            `Hora do treino, ${userName}! Lembrete agendado disparado com sucesso 💪`,
            `Workout time, ${userName}! Scheduled reminder triggered successfully 💪`,
            `¡Hora de entrenar, ${userName}! Recordatorio programado enviado con éxito 💪`
          );
    setQuickReminderTarget(userId, Date.now() + seconds * 1000, title, body);
    setQuickTimerSecondsLeft(seconds);
    showFeedback(
      'success',
      tr(
        `Lembrete "${title}" agendado para disparar em ${label}!`,
        `Reminder "${title}" scheduled to fire in ${label}!`,
        `¡Recordatorio "${title}" programado para dispararse en ${label}!`
      )
    );
  };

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
              <span className={`text-xs font-semibold ${config.enabled ? 'text-emerald-400' : 'text-amber-300'}`}>
                {config.enabled ? t.notifications.enabledBadge : 'Push'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {t.notifications.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleEnabled}
          className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 active:scale-95 touch-manipulation ${
            config.enabled
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>{config.enabled ? t.notifications.enabledBadge : t.notifications.enableBtn}</span>
        </button>
      </div>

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
              onClick={handleRequestPermission}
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

      {/* 🧠 Card de Detecção Inteligente de Hábitos de Treino (Push Nativo via Service Worker) */}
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
              onClick={handleApplyHabitualSchedule}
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

      {/* Personalização do Lembrete (Título & Mensagem - ex: "Hora do treino") */}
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
                onClick={() => {
                  updateAndSave({
                    ...config,
                    customTitle: preset.title,
                    customMessage: preset.message,
                  });
                }}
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
              onChange={(e) =>
                updateTextFieldDebounced({
                  customTitle: e.target.value,
                })
              }
              onBlur={() => {
                if (textSaveDebounceRef.current) {
                  clearTimeout(textSaveDebounceRef.current);
                  textSaveDebounceRef.current = null;
                  pendingTextSaveRef.current = null;
                  saveReminderConfig(userId, config);
                }
              }}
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
              onChange={(e) =>
                updateTextFieldDebounced({
                  customMessage: e.target.value,
                })
              }
              onBlur={() => {
                if (textSaveDebounceRef.current) {
                  clearTimeout(textSaveDebounceRef.current);
                  textSaveDebounceRef.current = null;
                  pendingTextSaveRef.current = null;
                  saveReminderConfig(userId, config);
                }
              }}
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
                  onChange={(e) => handleDraftTimeChange(idx, e.target.value)}
                  onBlur={(e) => handleCommitTimeAt(idx, e.target.value)}
                  className="bg-transparent text-[16px] sm:text-xs font-mono font-bold tabular-nums text-amber-300 focus:outline-none cursor-pointer touch-manipulation"
                />
                {draftTimes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveTimeAt(idx)}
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
              onClick={() => handleAddTime()}
              className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl text-xs font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span>{tr('Adicionar Horário', 'Add Time', 'Añadir Horario')}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            <span className="text-[11px] text-slate-400">{tr('Atalhos:', 'Shortcuts:', 'Atajos:')}</span>
            {['06:30', '08:00', '12:00', '18:00', '19:30', '21:00'].map((preset) => {
              const active = configuredTimes.includes(preset);
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleTogglePresetTime(preset)}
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
                    onClick={() => handleToggleDay(day)}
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

          {/* Agendador Rápido por Contagem Regressiva (ex: lembrar em 5s, 1 min, 5 min, 15 min) */}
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
              {[
                { sec: 5, label: '5s' },
                { sec: 60, label: '1 min' },
                { sec: 300, label: '5 min' },
                { sec: 900, label: '15 min' },
              ].map((item) => (
                <button
                  key={item.sec}
                  type="button"
                  onClick={() => handleScheduleQuickCountdown(item.sec, item.label)}
                  className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-mono font-bold tabular-nums select-none bg-[#0f172a] hover:bg-slate-800 text-emerald-300 border border-emerald-500/30 cursor-pointer transition-[background-color,border-color,color,transform,opacity] active:scale-95 touch-manipulation"
                >
                  +{item.label}
                </button>
              ))}
              {quickTimerSecondsLeft !== null && (
                <button
                  type="button"
                  onClick={() => {
                    clearQuickReminderTarget(userId);
                    setQuickTimerSecondsLeft(null);
                  }}
                  className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-bold text-rose-400 hover:underline cursor-pointer active:scale-95 touch-manipulation"
                >
                  {t.common.cancel}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banner se houver */}
      {feedbackBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 animate-fadeIn ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : feedbackBanner.type === 'warning'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          {feedbackBanner.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedbackBanner.text}</span>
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
          {permStatus !== 'granted' && (
            <button
              type="button"
              onClick={handleRequestPermission}
              className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 touch-manipulation"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tr('Verificar Permissão', 'Check Permission', 'Verificar Permiso')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleTestInstantNotification}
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
