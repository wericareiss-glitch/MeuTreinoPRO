/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutSessionSummary } from '../types/workout';
import { safeStorage, getStartOfCurrentWeekMs } from './storage';
import { soundManager } from './audio';
import { getCurrentLanguage, Language } from './i18n';
import { logger } from './logger';

export interface DailyReminderConfig {
  enabled: boolean;
  time: string; // Horário principal (compatibilidade), ex: "18:00"
  times?: string[]; // Múltiplos horários definidos pelo usuário, ex: ["07:30", "18:00"]
  days: number[]; // 0: Dom, 1: Seg, 2: Ter, 3: Qua, 4: Qui, 5: Sex, 6: Sáb
  customTitle?: string; // Título personalizado do lembrete (ex: "Hora do treino")
  customMessage?: string; // Mensagem personalizada opcional
  lastNotifiedDate?: string; // Formato YYYY-MM-DD (compatibilidade)
  notifiedSlots?: string[]; // Lista de slots já notificados no formato "YYYY-MM-DD@HH:MM"
}

export const DEFAULT_REMINDER_CONFIG: DailyReminderConfig = {
  enabled: false,
  time: '18:00',
  times: ['18:00'],
  days: [1, 2, 3, 4, 5], // Segunda a Sexta
  customTitle: 'Hora do treino ⚡',
  customMessage: 'Hora do treino! Mantenha sua consistência e sobrecarga progressiva em dia 💪',
  notifiedSlots: [],
};

const DAY_NAMES_BY_LANG: Record<Language, string[]> = {
  pt: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  es: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
};
const HABIT_REMINDERS_CACHE_NAME = 'meutreino-habit-reminders';

export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  try {
    const permission = await Notification.requestPermission();
    return permission === 'granted';
  } catch {
    return false;
  }
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermissionStatus(): NotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'default';
  }
  return Notification.permission;
}

/**
 * Dispara notificação local via Push (Service Worker registration.showNotification)
 * com fallback imediato para a API Notification nativa do navegador.
 */
export async function sendAppNotification(
  title: string,
  body: string,
  tag: string = 'meutreino-workout-push'
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    soundManager.vibrate([200, 100, 200]);

    const iconUrl = '/pwa-192x192.png';

    // Prioriza disparo via Service Worker Push Local quando ativo e aguarda confirmação real
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration && typeof registration.showNotification === 'function') {
          await registration.showNotification(title, {
            body,
            icon: iconUrl,
            badge: iconUrl,
            tag,
            vibrate: [200, 100, 200],
            data: { url: '/?action=start-workout' },
          } as NotificationOptions);
          return true;
        }
      } catch {
        // Fallback para API Notification nativa abaixo
      }
    }

    // Fallback direto para API Notification do navegador
    new Notification(title, {
      body,
      icon: iconUrl,
      badge: iconUrl,
      tag,
    });
    return true;
  } catch {
    return false;
  }
}

export function isValidTimeString(timeStr: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(timeStr)) return false;
  const [h, m] = timeStr.split(':').map((v) => parseInt(v, 10));
  return !isNaN(h) && !isNaN(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

/**
 * Normaliza a lista de horários definidos garantindo ordenação e formato HH:MM válido (00:00–23:59)
 */
export function normalizeReminderTimes(config: DailyReminderConfig): string[] {
  const rawList =
    Array.isArray(config.times) && config.times.length > 0
      ? config.times
      : config.time
      ? [config.time]
      : ['18:00'];

  const valid = Array.from(
    new Set(
      rawList
        .map((t) => (t || '').trim())
        .filter((t) => isValidTimeString(t))
    )
  ).sort();

  return valid.length > 0 ? valid : ['18:00'];
}

/**
 * Lê configuração de lembretes diários do usuário
 */
export function getReminderConfig(userId: string): DailyReminderConfig {
  const raw = safeStorage.get<DailyReminderConfig>(
    `alex_reminder_cfg_${userId}`,
    DEFAULT_REMINDER_CONFIG
  );
  const times = normalizeReminderTimes(raw);
  return {
    ...DEFAULT_REMINDER_CONFIG,
    ...raw,
    time: times[0],
    times,
    days: Array.isArray(raw.days) ? raw.days : [1, 2, 3, 4, 5],
    notifiedSlots: Array.isArray(raw.notifiedSlots) ? raw.notifiedSlots : [],
  };
}

/**
 * Salva configuração de lembretes diários do usuário
 */
export function saveReminderConfig(
  userId: string,
  config: DailyReminderConfig,
  options?: { syncToSw?: boolean }
): void {
  const times = normalizeReminderTimes(config);
  const normalized: DailyReminderConfig = {
    ...config,
    time: times[0],
    times,
  };
  safeStorage.set(`alex_reminder_cfg_${userId}`, normalized);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('meutreino:reminder-updated', { detail: { userId, config: normalized } })
    );
  }
  if (options?.syncToSw !== false) {
    syncHabitsToServiceWorker(normalized, userId);
  }
}

/**
 * Lê slots já notificados pelo Service Worker em background para evitar disparos duplicados
 */
async function readSwNotifiedSlots(todayStr: string, userId?: string): Promise<string[]> {
  if (typeof window === 'undefined' || !('caches' in window)) return [];
  try {
    const cache = await caches.open(HABIT_REMINDERS_CACHE_NAME);
    const res = await cache.match('/__meutreino_habit_schedule__');
    if (!res) return [];
    const data = await res.json();
    if (userId && data?.userId && data.userId !== userId) return [];
    if (!Array.isArray(data?.notifiedSlots)) return [];
    return data.notifiedSlots.filter((s: unknown): s is string => typeof s === 'string' && s.startsWith(todayStr));
  } catch {
    return [];
  }
}

/**
 * Calcula quando ocorrerá o próximo disparo de lembrete com base nos horários e dias configurados
 */
export function getNextScheduledReminderInfo(config: DailyReminderConfig): {
  nextTime: string;
  dayLabel: string;
  countdownText: string;
} | null {
  if (!config.enabled || !config.days || config.days.length === 0) {
    return null;
  }

  const lang = getCurrentLanguage();
  const dayNames = DAY_NAMES_BY_LANG[lang] || DAY_NAMES_BY_LANG.pt;
  const times = normalizeReminderTimes(config);
  const now = new Date();
  const currentDay = now.getDay();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
    const checkDay = (currentDay + dayOffset) % 7;
    if (!config.days.includes(checkDay)) continue;

    for (const timeStr of times) {
      const [h, m] = timeStr.split(':').map((v) => parseInt(v, 10));
      if (isNaN(h) || isNaN(m)) continue;
      const slotMinutes = h * 60 + m;

      if (dayOffset === 0 && slotMinutes <= currentMinutes) {
        continue; // Horário de hoje já passou
      }

      const totalDiffMinutes =
        dayOffset * 24 * 60 + (slotMinutes - currentMinutes);
      const diffHours = Math.floor(totalDiffMinutes / 60);
      const diffRemMinutes = totalDiffMinutes % 60;

      let dayLabel = '';
      if (dayOffset === 0) {
        dayLabel = lang === 'en' ? 'Today' : lang === 'es' ? 'Hoy' : 'Hoje';
      } else if (dayOffset === 1) {
        const tomorrowWord = lang === 'en' ? 'Tomorrow' : lang === 'es' ? 'Mañana' : 'Amanhã';
        dayLabel = `${tomorrowWord} (${dayNames[checkDay]})`;
      } else {
        dayLabel = `${dayNames[checkDay]}`;
      }

      const inWord = lang === 'en' ? 'in' : lang === 'es' ? 'en' : 'em';
      let countdownText = '';
      if (diffHours === 0) {
        countdownText = `${inWord} ${diffRemMinutes} min`;
      } else if (diffHours < 24) {
        countdownText = `${inWord} ${diffHours}h ${diffRemMinutes > 0 ? `${diffRemMinutes}m` : ''}`.trim();
      } else {
        const days = Math.floor(diffHours / 24);
        countdownText = `${inWord} ${days}d ${diffHours % 24}h`;
      }

      return {
        nextTime: timeStr,
        dayLabel,
        countdownText,
      };
    }
  }

  return null;
}

/**
 * Verifica se no momento atual deve disparar o lembrete de treino agendado
 * Suporta múltiplos horários definidos pelo usuário no mesmo dia.
 */
export async function checkAndTriggerScheduledNotification(
  userId: string,
  athleteName: string = 'Atleta'
): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const config = getReminderConfig(userId);
  if (!config.enabled || !Array.isArray(config.days) || config.days.length === 0) return false;

  const formatLocalDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const currentDay = now.getDay();
  const yesterdayDay = yesterday.getDay();
  const todayStr = formatLocalDate(now);
  const yesterdayStr = formatLocalDate(yesterday);

  const times = normalizeReminderTimes(config);
  const currentTotalMinutes = now.getHours() * 60 + now.getMinutes();

  const recentDates = new Set([todayStr, yesterdayStr]);
  const localSlots = Array.isArray(config.notifiedSlots)
    ? config.notifiedSlots.filter((slot) => recentDates.has(slot.split('@')[0]))
    : [];
  const swSlotsToday = await readSwNotifiedSlots(todayStr, userId);
  const swSlotsYesterday = currentTotalMinutes <= 10 ? await readSwNotifiedSlots(yesterdayStr, userId) : [];
  const notifiedSlots = Array.from(new Set([...localSlots, ...swSlotsToday, ...swSlotsYesterday]));

  if (notifiedSlots.length > localSlots.length) {
    const freshCfg = getReminderConfig(userId);
    const mergedFreshSlots = Array.from(
      new Set([
        ...(Array.isArray(freshCfg.notifiedSlots) ? freshCfg.notifiedSlots : []).filter((s) =>
          recentDates.has(s.split('@')[0])
        ),
        ...notifiedSlots,
      ])
    );
    saveReminderConfig(userId, { ...freshCfg, notifiedSlots: mergedFreshSlots }, { syncToSw: false });
  }

  let triggeredAny = false;
  const lang = getCurrentLanguage();

  const evaluateSlot = async (dateStr: string, dayOfWeek: number, timeSlot: string, diffMinutes: number) => {
    if (!config.days.includes(dayOfWeek)) return;
    if (diffMinutes < 0 || diffMinutes > 5) return;

    const slotKey = `${dateStr}@${timeSlot}`;
    if (notifiedSlots.includes(slotKey)) return;

    if (times.length === 1 && config.lastNotifiedDate === dateStr && notifiedSlots.length === 0) {
      return;
    }

    const defaultMessages =
      lang === 'en'
        ? [
            `Workout time (${timeSlot}), ${athleteName}! Stay consistent and keep progressing 💪`,
            `Let's train, ${athleteName}! Reminder for ${timeSlot}: consistency builds lasting results 🔥`,
          ]
        : lang === 'es'
        ? [
            `¡Hora de entrenar (${timeSlot}), ${athleteName}! Mantén tu constancia y sobrecarga progresiva 💪`,
            `¡Vamos a entrenar, ${athleteName}! Recordatorio de las ${timeSlot}: la constancia construye resultados 🔥`,
          ]
        : [
            `Hora do treino (${timeSlot}), ${athleteName}! Seu corpo precisa do estímulo de hipertrofia hoje 💪`,
            `Bora treinar, ${athleteName}! Lembrete das ${timeSlot}: a consistência constrói resultados definitivos 🔥`,
            `Seu treino das ${timeSlot} está pronto no MeuTreino Pro! Vamos buscar a sobrecarga progressiva 🏋️‍♂️`,
            `Lembrete de treino (${timeSlot}): Mantenha sua meta semanal em dia! 🎯`,
          ];
    const messageToSend =
      config.customMessage && config.customMessage.trim().length > 0
        ? config.customMessage.trim()
        : defaultMessages[Math.floor(Math.random() * defaultMessages.length)];

    const fallbackTitle =
      lang === 'en' ? 'Workout time ⚡' : lang === 'es' ? 'Hora de entrenar ⚡' : 'Hora do treino ⚡';
    const titleToSend =
      config.customTitle && config.customTitle.trim().length > 0
        ? `${config.customTitle.trim()} • ${timeSlot}`
        : `${fallbackTitle} • ${timeSlot}`;

    const success = await sendAppNotification(
      titleToSend,
      messageToSend,
      `meutreino-push-${slotKey}`
    );

    if (success) {
      notifiedSlots.push(slotKey);
      // Re-read latest config after async notification so user edits are never overwritten
      const latestConfig = getReminderConfig(userId);
      const mergedSlots = Array.from(
        new Set([
          ...(Array.isArray(latestConfig.notifiedSlots) ? latestConfig.notifiedSlots : []).filter((s) =>
            recentDates.has(s.split('@')[0])
          ),
          ...notifiedSlots,
        ])
      );
      saveReminderConfig(userId, {
        ...latestConfig,
        lastNotifiedDate: dateStr,
        notifiedSlots: mergedSlots,
      });
      triggeredAny = true;
    }
  };

  for (const timeSlot of times) {
    if (!timeSlot || !isValidTimeString(timeSlot)) continue;
    const [targetH, targetM] = timeSlot.split(':').map((v) => parseInt(v, 10));
    if (isNaN(targetH) || isNaN(targetM)) continue;
    const targetTotalMinutes = targetH * 60 + targetM;

    await evaluateSlot(todayStr, currentDay, timeSlot, currentTotalMinutes - targetTotalMinutes);

    // Midnight rollover check (e.g. reminder at 23:58 evaluated at 00:02)
    if (currentTotalMinutes <= 5 && targetTotalMinutes >= 23 * 60 + 55) {
      await evaluateSlot(
        yesterdayStr,
        yesterdayDay,
        timeSlot,
        currentTotalMinutes + 1440 - targetTotalMinutes
      );
    }
  }

  return triggeredAny;
}

export interface QuickReminderTarget {
  targetAt: number;
  title: string;
  body: string;
}

function getQuickReminderKey(userId: string): string {
  return `alex_quick_reminder_${userId}`;
}

export function getQuickReminderTarget(userId: string): QuickReminderTarget | null {
  const raw = safeStorage.get<QuickReminderTarget | null>(getQuickReminderKey(userId), null);
  if (!raw || typeof raw !== 'object' || typeof raw.targetAt !== 'number' || !Number.isFinite(raw.targetAt)) {
    return null;
  }
  return raw;
}

export function setQuickReminderTarget(
  userId: string,
  targetAtMs: number,
  title: string,
  body: string
): void {
  const payload: QuickReminderTarget = { targetAt: targetAtMs, title, body };
  safeStorage.set(getQuickReminderKey(userId), payload);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('meutreino:quick-reminder-updated', { detail: { userId, target: payload } })
    );
  }
}

export function clearQuickReminderTarget(userId: string): void {
  safeStorage.remove(getQuickReminderKey(userId));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('meutreino:quick-reminder-updated', { detail: { userId, target: null } })
    );
  }
}

export async function checkAndTriggerQuickReminder(userId: string): Promise<boolean> {
  const target = getQuickReminderTarget(userId);
  if (!target) return false;
  if (Date.now() < target.targetAt) return false;

  // Limpa imediatamente para evitar disparos duplicados entre abas/componentes
  clearQuickReminderTarget(userId);

  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  return sendAppNotification(target.title, target.body, 'meutreino-scheduled-timer');
}

/**
 * Retorna o timestamp (ms) da segunda-feira 00:00:00 local da semana da data informada.
 */
function getCalendarWeekStartMs(date: Date): number {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = start.getDay(); // 0 = Dom, 1 = Seg ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diffToMonday);
  start.setHours(0, 0, 0, 0);
  return start.getTime();
}

/**
 * Calcula o progresso do microciclo semanal e consistência do atleta.
 */
export function getWeeklyMicrocycleStatus(
  sessions: WorkoutSessionSummary[],
  targetFrequency: number = 4
): {
  completedThisWeek: number;
  targetFrequency: number;
  percentage: number;
  isComplete: number;
  consecutiveWeeksStreak: number;
  statusMessage: string;
} {
  const safeTarget = Math.max(1, targetFrequency);
  const currentWeekStartMs = getStartOfCurrentWeekMs();

  // Agrupa sessões por semana calendário (Segunda 00:00 local)
  const sessionsPerWeek = new Map<number, number>();
  for (const s of sessions) {
    const d = new Date(s.date);
    if (isNaN(d.getTime())) continue;
    const weekMs = getCalendarWeekStartMs(d);
    sessionsPerWeek.set(weekMs, (sessionsPerWeek.get(weekMs) || 0) + 1);
  }

  const completedThisWeek = sessionsPerWeek.get(currentWeekStartMs) || 0;
  const percentage = Math.min(100, Math.round((completedThisWeek / safeTarget) * 100));

  const lang = getCurrentLanguage();
  let statusMessage = '';
  if (completedThisWeek >= safeTarget) {
    if (lang === 'en') {
      statusMessage = `🔥 Weekly goal hit (${completedThisWeek}/${safeTarget} workouts)! Great consistency.`;
    } else if (lang === 'es') {
      statusMessage = `🔥 ¡Meta semanal alcanzada (${completedThisWeek}/${safeTarget} entrenos)! Gran constancia.`;
    } else {
      statusMessage = `🔥 Meta da semana batida (${completedThisWeek}/${safeTarget} treinos)! Parabéns pela consistência.`;
    }
  } else {
    const remaining = safeTarget - completedThisWeek;
    if (lang === 'en') {
      statusMessage = `${remaining} workout${remaining > 1 ? 's' : ''} left to complete your ${safeTarget}x weekly goal!`;
    } else if (lang === 'es') {
      statusMessage = `Falta${remaining > 1 ? 'n' : ''} ${remaining} entrenamiento${remaining > 1 ? 's' : ''} para completar tu meta de ${safeTarget}x esta semana.`;
    } else {
      statusMessage = `Resta${remaining > 1 ? 'm' : ''} ${remaining} treino${remaining > 1 ? 's' : ''} para concluir a meta de ${safeTarget}x nesta semana!`;
    }
  }

  // Conta semanas calendário consecutivas em que a meta semanal foi atingida
  // Se a semana atual ainda está em andamento e não bateu a meta, verifica a sequência a partir da semana anterior
  let consecutiveWeeksStreak = 0;
  const cursorDate = new Date(currentWeekStartMs);
  if (completedThisWeek < safeTarget) {
    cursorDate.setDate(cursorDate.getDate() - 7);
  }

  while (consecutiveWeeksStreak < 104) {
    const cursorWeekMs = getCalendarWeekStartMs(cursorDate);
    const countInWeek = sessionsPerWeek.get(cursorWeekMs) || 0;
    if (countInWeek >= safeTarget) {
      consecutiveWeeksStreak += 1;
      cursorDate.setDate(cursorDate.getDate() - 7);
    } else {
      break;
    }
  }

  return {
    completedThisWeek,
    targetFrequency: safeTarget,
    percentage,
    isComplete: completedThisWeek >= safeTarget ? 1 : 0,
    consecutiveWeeksStreak,
    statusMessage,
  };
}

export interface HabitAnalysisResult {
  hasEnoughData: boolean;
  habitualTimes: string[];
  habitualDays: number[];
  primaryTime: string;
  sampleSize: number;
  confidencePercentage: number;
  summaryText: string;
  recommendedReminderConfig: DailyReminderConfig;
}

/**
 * Analisa o histórico de sessões para detectar os horários e dias habituais de treino
 */
export function analyzeWorkoutHabits(sessions: WorkoutSessionSummary[]): HabitAnalysisResult {
  const lang = getCurrentLanguage();
  const validSessions = (sessions || []).filter((s) => {
    if (!s?.date) return false;
    const d = new Date(s.date);
    return !Number.isNaN(d.getTime());
  });

  if (validSessions.length < 2) {
    const insufficientText =
      lang === 'en'
        ? 'Not enough data. Complete at least 2 workouts to auto-detect your habitual training times.'
        : lang === 'es'
        ? 'Datos insuficientes. Completa al menos 2 entrenamientos para detectar automáticamente tus horarios habituales.'
        : 'Dados insuficientes. Conclua pelo menos 2 treinos para detecção automática dos seus horários habituais.';

    return {
      hasEnoughData: false,
      habitualTimes: ['18:00'],
      habitualDays: [1, 3, 5],
      primaryTime: '18:00',
      sampleSize: validSessions.length,
      confidencePercentage: 0,
      summaryText: insufficientText,
      recommendedReminderConfig: {
        ...DEFAULT_REMINDER_CONFIG,
        time: '18:00',
        times: ['18:00'],
        days: [1, 3, 5],
      },
    };
  }

  // Agrupa treinos por horário arredondado para intervalos de 30 min (ex: 18:30)
  const hourBuckets: Record<string, number> = {};
  const dayCounts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };

  validSessions.forEach((s) => {
    const d = new Date(s.date);
    const day = d.getDay();
    dayCounts[day] = (dayCounts[day] || 0) + 1;

    const h = d.getHours();
    const m = d.getMinutes();
    const roundedM = m >= 45 ? 0 : m >= 15 ? 30 : 0;
    const resolvedH = m >= 45 ? (h + 1) % 24 : h;
    const timeKey = `${String(resolvedH).padStart(2, '0')}:${String(roundedM).padStart(2, '0')}`;
    hourBuckets[timeKey] = (hourBuckets[timeKey] || 0) + 1;
  });

  const sortedTimes = Object.entries(hourBuckets).sort((a, b) => b[1] - a[1]);
  const primaryTime = sortedTimes.length > 0 ? sortedTimes[0][0] : '18:00';
  const topTimes = sortedTimes.slice(0, 2).map((entry) => entry[0]);

  const activeDays = Object.entries(dayCounts)
    .filter(([_, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([day]) => parseInt(day, 10));

  const habitualDays = activeDays.length > 0 ? activeDays.slice(0, 5).sort((a, b) => a - b) : [1, 3, 5];
  const primaryCount = sortedTimes.length > 0 ? sortedTimes[0][1] : 0;
  const confidencePercentage = Math.min(98, Math.round((primaryCount / validSessions.length) * 100) + 20);

  const dayNames = DAY_NAMES_BY_LANG[lang] || DAY_NAMES_BY_LANG.pt;
  const dayLabels = habitualDays.map((d) => dayNames[d]).join(', ');
  const summaryText =
    lang === 'en'
      ? `Based on ${validSessions.length} analyzed workouts, you usually train at ${primaryTime} (${dayLabels}).`
      : lang === 'es'
      ? `Según ${validSessions.length} entrenamientos analizados, sueles entrenar a las ${primaryTime} (${dayLabels}).`
      : `Com base em ${validSessions.length} treinos analisados, você costuma treinar às ${primaryTime} (${dayLabels}).`;

  const recommendedTitle =
    lang === 'en'
      ? 'Habitual workout time ⚡'
      : lang === 'es'
      ? 'Hora habitual de entreno ⚡'
      : 'Hora do treino habitual ⚡';

  const recommendedMessage =
    lang === 'en'
      ? `We detected your usual workout time (${primaryTime})! Let's hit progressive overload today 💪`
      : lang === 'es'
      ? `¡Detectamos tu horario habitual de entreno (${primaryTime})! Vamos por la sobrecarga progresiva hoy 💪`
      : `Detectamos seu horário habitual de treino (${primaryTime})! Vamos buscar a sobrecarga progressiva hoje 💪`;

  return {
    hasEnoughData: true,
    habitualTimes: topTimes,
    habitualDays,
    primaryTime,
    sampleSize: validSessions.length,
    confidencePercentage,
    summaryText,
    recommendedReminderConfig: {
      enabled: true,
      time: primaryTime,
      times: topTimes,
      days: habitualDays,
      customTitle: recommendedTitle,
      customMessage: recommendedMessage,
      notifiedSlots: [],
    },
  };
}

/**
 * Envia configuração de lembretes habituais diretamente para o Service Worker nativo
 */
export function syncHabitsToServiceWorker(config: DailyReminderConfig, userId?: string): void {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then(async (reg) => {
        if (reg.active) {
          const lang = getCurrentLanguage();
          reg.active.postMessage({
            type: 'SYNC_HABIT_SCHEDULE',
            payload: userId ? { ...config, userId, language: lang } : { ...config, language: lang },
          });
        }

        // Registra Periodic Background Sync quando o navegador suportar (Chrome/Edge PWA instalado)
        const periodicSync = (reg as ServiceWorkerRegistration & {
          periodicSync?: {
            register: (tag: string, options?: { minInterval?: number }) => Promise<void>;
            unregister: (tag: string) => Promise<void>;
          };
        }).periodicSync;

        if (periodicSync) {
          try {
            if (config.enabled) {
              await periodicSync.register('meutreino-habit-reminder', {
                minInterval: 15 * 60 * 1000,
              });
            } else {
              await periodicSync.unregister('meutreino-habit-reminder');
            }
          } catch {
            // Navegador/SO pode restringir periodicSync sem permissão ou engajamento PWA
          }
        }
      })
      .catch((err) => {
        logger.warn('[SW] Erro ao sincronizar horários habituais com Service Worker:', err);
      });
  }
}

/**
 * Remove o agendamento de lembretes em segundo plano do Service Worker (usado em logout/troca/exclusão de perfil)
 */
export function clearServiceWorkerHabitSchedule(): void {
  if (typeof window !== 'undefined' && 'caches' in window) {
    caches
      .open(HABIT_REMINDERS_CACHE_NAME)
      .then((cache) => cache.delete('/__meutreino_habit_schedule__'))
      .catch(() => {});
  }
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then(async (reg) => {
        if (reg.active) {
          reg.active.postMessage({ type: 'CLEAR_HABIT_SCHEDULE' });
        }
        const periodicSync = (reg as ServiceWorkerRegistration & {
          periodicSync?: {
            unregister: (tag: string) => Promise<void>;
          };
        }).periodicSync;
        if (periodicSync) {
          try {
            await periodicSync.unregister('meutreino-habit-reminder');
          } catch {
            // Ignora restrições do SO
          }
        }
      })
      .catch(() => {});
  }
}

