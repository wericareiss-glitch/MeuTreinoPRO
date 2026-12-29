/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
} from '../../../utils/notifications';
import { WorkoutSessionSummary } from '../../../types/workout';
import { useI18n } from '../../../utils/i18n';
import { subscribeToAppResume } from '../../../utils/appLifecycle';

export interface PushFeedbackBanner {
  type: 'success' | 'warning' | 'error';
  text: string;
}

export interface PushPresetMessage {
  label: string;
  title: string;
  message: string;
}

interface UsePushNotificationControllerParams {
  userId: string;
  userName: string;
  sessions?: WorkoutSessionSummary[];
}

export function usePushNotificationController({
  userId,
  userName,
  sessions,
}: UsePushNotificationControllerParams) {
  const { tr, language } = useI18n();
  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);

  const presetMessages = useMemo<PushPresetMessage[]>(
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
  const [feedbackBanner, setFeedbackBanner] = useState<PushFeedbackBanner | null>(null);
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

  const hasQuickTimer = quickTimerSecondsLeft !== null;

  // Contagem regressiva baseada em relógio real (wall-clock) para o lembrete rápido persistido
  useEffect(() => {
    if (!hasQuickTimer) return;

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
  }, [hasQuickTimer, userId, showFeedback]);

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

  const nextReminderInfo = useMemo(() => {
    void language;
    return getNextScheduledReminderInfo(config);
  }, [config, language]);
  const habitAnalysis = useMemo(() => {
    void language;
    return analyzeWorkoutHabits(sessions || []);
  }, [sessions, language]);

  const updateAndSave = useCallback(
    (next: DailyReminderConfig) => {
      if (textSaveDebounceRef.current) {
        clearTimeout(textSaveDebounceRef.current);
        textSaveDebounceRef.current = null;
      }
      pendingTextSaveRef.current = null;
      setConfig(next);
      saveReminderConfig(userId, next);
    },
    [userId]
  );

  const updateTextFieldDebounced = useCallback(
    (patch: Partial<DailyReminderConfig>) => {
      setConfig((prev) => {
        const next = { ...prev, ...patch };
        pendingTextSaveRef.current = { userId, config: next };
        if (textSaveDebounceRef.current) {
          clearTimeout(textSaveDebounceRef.current);
        }
        textSaveDebounceRef.current = setTimeout(() => {
          textSaveDebounceRef.current = null;
          pendingTextSaveRef.current = null;
          saveReminderConfig(userId, next);
        }, 450);
        return next;
      });
    },
    [userId]
  );

  const flushPendingTextSave = useCallback(() => {
    if (textSaveDebounceRef.current) {
      clearTimeout(textSaveDebounceRef.current);
      textSaveDebounceRef.current = null;
    }
    if (pendingTextSaveRef.current) {
      const pending = pendingTextSaveRef.current;
      pendingTextSaveRef.current = null;
      saveReminderConfig(pending.userId, pending.config);
    }
  }, []);

  const handleApplyHabitualSchedule = useCallback(async () => {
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
  }, [permStatus, config, habitAnalysis, updateAndSave, showFeedback, tr]);

  const handleRequestPermission = useCallback(async () => {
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
  }, [supported, showFeedback, tr, userName]);

  const handleToggleEnabled = useCallback(async () => {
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
      updateAndSave({ ...config, enabled: false });
      showFeedback(
        'warning',
        tr('Lembretes automáticos pausados.', 'Automatic reminders paused.', 'Recordatorios automáticos pausados.')
      );
    }
  }, [config, permStatus, configuredTimes, updateAndSave, showFeedback, tr]);

  const handleAddTime = useCallback(
    (timeVal?: string) => {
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
    },
    [newTimeInput, configuredTimes, config, updateAndSave, showFeedback, tr]
  );

  const handleTogglePresetTime = useCallback(
    (preset: string) => {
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
    },
    [configuredTimes, handleAddTime, config, updateAndSave, showFeedback, tr]
  );

  const handleDraftTimeChange = useCallback((idx: number, newVal: string) => {
    setDraftTimes((prev) => {
      const next = [...prev];
      next[idx] = newVal;
      return next;
    });
  }, []);

  const handleCommitTimeAt = useCallback(
    (idx: number, rawVal?: string) => {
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
    },
    [draftTimes, configuredTimes, config, updateAndSave]
  );

  const handleRemoveTimeAt = useCallback(
    (idx: number) => {
      if (draftTimes.length <= 1) return;
      const remainingDrafts = draftTimes.filter((_, i) => i !== idx);
      const validTimes = Array.from(new Set(remainingDrafts.filter((v) => isValidTimeString(v)))).sort();
      const fallbackTimes =
        validTimes.length > 0 ? validTimes : configuredTimes.filter((_, i) => i !== idx);
      const nextTimes = fallbackTimes.length > 0 ? fallbackTimes : ['18:00'];
      setDraftTimes(nextTimes);
      updateAndSave({
        ...config,
        time: nextTimes[0],
        times: nextTimes,
      });
    },
    [draftTimes, configuredTimes, config, updateAndSave]
  );

  const handleToggleDay = useCallback(
    (day: number) => {
      const exists = config.days.includes(day);
      const nextDays = exists
        ? config.days.filter((d) => d !== day)
        : [...config.days, day].sort();
      updateAndSave({
        ...config,
        days: nextDays.length > 0 ? nextDays : [day],
      });
    },
    [config, updateAndSave]
  );

  const handleTestInstantNotification = useCallback(async () => {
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
  }, [permStatus, config, userName, showFeedback, tr]);

  const handleScheduleQuickCountdown = useCallback(
    async (seconds: number, label: string) => {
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
    },
    [permStatus, config, userName, userId, showFeedback, tr]
  );

  const handleCancelQuickCountdown = useCallback(() => {
    clearQuickReminderTarget(userId);
    setQuickTimerSecondsLeft(null);
  }, [userId]);

  const handleApplyPresetMessage = useCallback(
    (preset: PushPresetMessage) => {
      updateAndSave({
        ...config,
        customTitle: preset.title,
        customMessage: preset.message,
      });
    },
    [config, updateAndSave]
  );

  return {
    config,
    permStatus,
    swReady,
    supported,
    newTimeInput,
    setNewTimeInput,
    feedbackBanner,
    quickTimerSecondsLeft,
    configuredTimes,
    draftTimes,
    nextReminderInfo,
    habitAnalysis,
    presetMessages,
    updateTextFieldDebounced,
    flushPendingTextSave,
    handleApplyHabitualSchedule,
    handleRequestPermission,
    handleToggleEnabled,
    handleAddTime,
    handleTogglePresetTime,
    handleDraftTimeChange,
    handleCommitTimeAt,
    handleRemoveTimeAt,
    handleToggleDay,
    handleTestInstantNotification,
    handleScheduleQuickCountdown,
    handleCancelQuickCountdown,
    handleApplyPresetMessage,
  };
}
