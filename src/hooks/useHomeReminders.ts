/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import { UserProfile } from '../types/workout';
import {
  requestNotificationPermission,
  sendAppNotification,
  getReminderConfig,
  saveReminderConfig,
  checkAndTriggerScheduledNotification,
  getNotificationPermissionStatus,
  isValidTimeString,
  normalizeReminderTimes,
  getNextScheduledReminderInfo,
  DailyReminderConfig,
} from '../utils/notifications';

const DEFAULT_REMINDER_CONFIG: DailyReminderConfig = {
  enabled: false,
  time: '18:00',
  times: ['18:00'],
  days: [1, 2, 3, 4, 5],
  customMessage: '',
};

export function useHomeReminders(
  user: UserProfile | null,
  tr: (pt: string, en: string, es: string) => string
) {
  const [notifStatus, setNotifStatus] = useState<'idle' | 'success' | 'blocked'>('idle');
  const [permStatus, setPermStatus] = useState<NotificationPermission>(() =>
    getNotificationPermissionStatus()
  );
  const [showReminderSettings, setShowReminderSettings] = useState(false);
  const [testNotifSuccess, setTestNotifSuccess] = useState(false);
  const notifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const testNotifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
      if (testNotifTimerRef.current) clearTimeout(testNotifTimerRef.current);
    };
  }, []);

  const [reminderConfig, setReminderConfig] = useState<DailyReminderConfig>(() => {
    return user ? getReminderConfig(user.id) : DEFAULT_REMINDER_CONFIG;
  });

  const userId = user?.id;
  const userName = user?.name;

  useEffect(() => {
    setShowReminderSettings(false);
    if (userId) {
      setReminderConfig(getReminderConfig(userId));
    } else {
      setReminderConfig(DEFAULT_REMINDER_CONFIG);
    }
    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<{ userId: string; config: DailyReminderConfig }>;
      if (userId && customEvent.detail && customEvent.detail.userId === userId) {
        setReminderConfig(customEvent.detail.config);
      }
    };
    window.addEventListener('meutreino:reminder-updated', handleSync);
    return () => window.removeEventListener('meutreino:reminder-updated', handleSync);
  }, [userId]);

  useEffect(() => {
    setPermStatus(getNotificationPermissionStatus());
  }, []);

  const configuredTimes = useMemo(() => normalizeReminderTimes(reminderConfig), [reminderConfig]);
  const nextReminderInfo = useMemo(() => getNextScheduledReminderInfo(reminderConfig), [reminderConfig]);

  const reminderEnabled = reminderConfig.enabled;
  const reminderTimesKey = configuredTimes.join(',');
  const reminderDaysStr = reminderConfig.days.join(',');

  useEffect(() => {
    if (!userId || !reminderEnabled) return;
    checkAndTriggerScheduledNotification(userId, userName || 'Atleta');
  }, [userId, userName, reminderEnabled, reminderTimesKey, reminderDaysStr]);

  const handleToggleReminder = async () => {
    if (!user) return;

    if (!reminderConfig.enabled) {
      const currentPerm = getNotificationPermissionStatus();
      if (currentPerm !== 'granted') {
        const granted = await requestNotificationPermission();
        setPermStatus(getNotificationPermissionStatus());
        if (!granted) {
          setNotifStatus('blocked');
          if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
          notifTimerRef.current = setTimeout(() => setNotifStatus('idle'), 4000);
          return;
        }
      }
      const times = normalizeReminderTimes(reminderConfig);
      const nextConfig: DailyReminderConfig = {
        ...reminderConfig,
        enabled: true,
        time: times[0],
        times,
      };
      setReminderConfig(nextConfig);
      saveReminderConfig(user.id, nextConfig);
      sendAppNotification(
        tr(
          'MeuTreino Pro ⚡ • Lembretes Ativos',
          'MeuTreino Pro ⚡ • Reminders Active',
          'MeuTreino Pro ⚡ • Recordatorios Activos'
        ),
        tr(
          `Lembretes agendados para: ${times.join(', ')} nos dias selecionados!`,
          `Reminders scheduled for: ${times.join(', ')} on the selected days!`,
          `Recordatorios programados para: ${times.join(', ')} en los días seleccionados!`
        )
      );
      setNotifStatus('success');
      if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
      notifTimerRef.current = setTimeout(() => setNotifStatus('idle'), 3000);
    } else {
      const nextConfig = { ...reminderConfig, enabled: false };
      setReminderConfig(nextConfig);
      saveReminderConfig(user.id, nextConfig);
    }
  };

  const handleUpdatePrimaryTime = (index: number, newTime: string) => {
    if (!user) return;
    const trimmed = (newTime || '').trim();
    if (!isValidTimeString(trimmed)) return;
    const currentList = [...configuredTimes];
    currentList[index] = trimmed;
    const nextTimes = Array.from(new Set(currentList)).sort();
    const nextConfig: DailyReminderConfig = {
      ...reminderConfig,
      time: nextTimes[0] || '18:00',
      times: nextTimes,
    };
    setReminderConfig(nextConfig);
    saveReminderConfig(user.id, nextConfig);
  };

  const handleAddReminderTime = (timeToAdd?: string) => {
    if (!user) return;
    const target = (timeToAdd || '07:00').trim();
    if (!isValidTimeString(target)) return;
    const nextTimes = Array.from(new Set([...configuredTimes, target])).sort();
    const nextConfig: DailyReminderConfig = {
      ...reminderConfig,
      time: nextTimes[0],
      times: nextTimes,
    };
    setReminderConfig(nextConfig);
    saveReminderConfig(user.id, nextConfig);
  };

  const handleRemoveReminderTime = (timeToRemove: string) => {
    if (!user || configuredTimes.length <= 1) return;
    const nextTimes = configuredTimes.filter((tm) => tm !== timeToRemove);
    const nextConfig: DailyReminderConfig = {
      ...reminderConfig,
      time: nextTimes[0] || '18:00',
      times: nextTimes,
    };
    setReminderConfig(nextConfig);
    saveReminderConfig(user.id, nextConfig);
  };

  const handleUpdateCustomMessage = (msg: string) => {
    if (!user) return;
    const nextConfig: DailyReminderConfig = {
      ...reminderConfig,
      customMessage: msg,
    };
    setReminderConfig(nextConfig);
    saveReminderConfig(user.id, nextConfig);
  };

  const handleToggleDay = (day: number) => {
    if (!user) return;
    const exists = reminderConfig.days.includes(day);
    const nextDays = exists
      ? reminderConfig.days.filter((d) => d !== day)
      : [...reminderConfig.days, day].sort((a, b) => a - b);

    const nextConfig = { ...reminderConfig, days: nextDays.length > 0 ? nextDays : [day] };
    setReminderConfig(nextConfig);
    saveReminderConfig(user.id, nextConfig);
  };

  const handleSendTestNotification = async () => {
    const currentPerm = getNotificationPermissionStatus();
    if (currentPerm !== 'granted') {
      const granted = await requestNotificationPermission();
      setPermStatus(getNotificationPermissionStatus());
      if (!granted) return;
    }
    const msg =
      reminderConfig.customMessage && reminderConfig.customMessage.trim().length > 0
        ? reminderConfig.customMessage.trim()
        : tr(
            `Hora do treino! Seus horários definidos (${configuredTimes.join(', ')}) estão ativos`,
            `Time to train! Your scheduled times (${configuredTimes.join(', ')}) are active`,
            `¡Hora de entrenar! Tus horarios definidos (${configuredTimes.join(', ')}) están activos`
          );
    const sent = await sendAppNotification(
      tr(
        'MeuTreino Pro • Aviso de Teste',
        'MeuTreino Pro • Test Notification',
        'MeuTreino Pro • Aviso de Prueba'
      ),
      msg
    );
    if (sent) {
      setTestNotifSuccess(true);
      if (testNotifTimerRef.current) clearTimeout(testNotifTimerRef.current);
      testNotifTimerRef.current = setTimeout(() => setTestNotifSuccess(false), 3000);
    }
  };

  return {
    notifStatus,
    permStatus,
    showReminderSettings,
    setShowReminderSettings,
    testNotifSuccess,
    reminderConfig,
    configuredTimes,
    nextReminderInfo,
    handleToggleReminder,
    handleUpdatePrimaryTime,
    handleAddReminderTime,
    handleRemoveReminderTime,
    handleUpdateCustomMessage,
    handleToggleDay,
    handleSendTestNotification,
  };
}
