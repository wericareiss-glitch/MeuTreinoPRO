/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  Dumbbell,
  ArrowRight,
  TrendingUp,
  Bell,
  Camera,
  Flame,
  BarChart3,
  History,
  CalendarDays,
  Sparkles,
} from 'lucide-react';
import {
  UserProfile,
  WorkoutSessionSummary,
  MuscleGroup,
  GeneratedWorkoutRoutine,
  WorkoutItem,
  WorkoutLogs,
} from '../types/workout';
import { useI18n } from '../utils/i18n';
import { useExperienceMode } from '../utils/experienceMode';
import { safeStorage } from '../utils/storage';
import { formatTonnage, formatWeight, kgToDisplay, useWeightUnit } from '../utils/weightUnit';
import {
  computeWeeklyConditioningStats,
  isConditioningExercise,
  isConditioningSession,
} from '../utils/conditioningFilter';
import { RecentSessionsList } from './home/RecentSessionsList';

const ReminderSettingsPanel = React.lazy(() =>
  import('./home/ReminderSettingsPanel').then((m) => ({ default: m.ReminderSettingsPanel }))
);
const VolumeDashboard = React.lazy(() =>
  import('./VolumeDashboard').then((m) => ({ default: m.VolumeDashboard }))
);
const HomeAnalyticsDashboard = React.lazy(() =>
  import('./HomeAnalyticsDashboard').then((m) => ({ default: m.HomeAnalyticsDashboard }))
);
const ConsistencyCalendar = React.lazy(() =>
  import('./ConsistencyCalendar').then((m) => ({ default: m.ConsistencyCalendar }))
);
const MonthlyRecapModal = React.lazy(() =>
  import('./MonthlyRecapModal').then((m) => ({ default: m.MonthlyRecapModal }))
);
import {
  getWeeklyMicrocycleStatus,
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

type HomeSubTab = 'historico' | 'volume' | 'analytics' | 'consistencia';

interface HomeViewProps {
  user: UserProfile | null;
  sessions: WorkoutSessionSummary[];
  routines?: GeneratedWorkoutRoutine[];
  completedSetsByMuscle: Record<MuscleGroup, number>;
  activeWorkoutMuscles: MuscleGroup[];
  activeWorkoutItems?: WorkoutItem[];
  activeWorkoutLogs?: WorkoutLogs;
  totalSetsInWorkout: number;
  totalCompletedSetsInWorkout: number;
  activeRoutineName?: string;
  onOpenVolumeBudget: () => void;
  onAdjustRoutineItemSets?: (routineId: string, itemId: string, delta: number) => void;
  onStartRoutine?: (routine: GeneratedWorkoutRoutine) => void;
  onGoToWorkout: () => void;
  onViewSummary: (session: WorkoutSessionSummary) => void;
  onEditSession?: (session: WorkoutSessionSummary) => void;
  onOpenAnalytics?: (exerciseName?: string) => void;
  onOpenMeasurements?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  sessions,
  routines = [],
  completedSetsByMuscle,
  activeWorkoutMuscles,
  activeWorkoutItems,
  activeWorkoutLogs,
  totalSetsInWorkout,
  totalCompletedSetsInWorkout,
  activeRoutineName,
  onOpenVolumeBudget,
  onAdjustRoutineItemSets,
  onStartRoutine,
  onGoToWorkout,
  onViewSummary,
  onEditSession,
  onOpenAnalytics,
  onOpenMeasurements,
}) => {
  const { t, tr, language, dateLocale } = useI18n();
  const { isEssential } = useExperienceMode();
  const [weightUnit] = useWeightUnit();

  // Sugere automaticamente o próximo treino na sequência (rotação após o último concluído)
  const suggestedNextRoutine = useMemo<GeneratedWorkoutRoutine | null>(() => {
    if (!routines || routines.length === 0) return null;
    const lastSession = sessions.find((s) => !isConditioningSession(s));
    if (!lastSession) return routines[0];

    // 1. Correspondência exata por routineId salvo na sessão
    if (lastSession.routineId) {
      const byIdIdx = routines.findIndex((r) => r.id === lastSession.routineId);
      if (byIdIdx >= 0) {
        return routines[(byIdIdx + 1) % routines.length];
      }
    }

    const lastSplit = lastSession.splitName?.trim().toLowerCase() || '';
    if (!lastSplit) return routines[0];

    // 2. Correspondência exata pelo rótulo completo ("A — Peito") ou nome exato da rotina
    let matchedIdx = routines.findIndex((r) => {
      const nameLower = r.name.trim().toLowerCase();
      const fullDash = `${r.letter} — ${r.name}`.trim().toLowerCase();
      const fullHyphen = `${r.letter} - ${r.name}`.trim().toLowerCase();
      return lastSplit === fullDash || lastSplit === fullHyphen || lastSplit === nameLower;
    });

    // 3. Correspondência exata por prefixo de letra com separador (evita que "A" case com "AB")
    if (matchedIdx < 0) {
      matchedIdx = routines.findIndex((r) => {
        const letterEsc = r.letter.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (!letterEsc) return false;
        const prefixRegex = new RegExp(`^(?:(?:treino|workout|entreno)\\s+)?${letterEsc}(?:\\s*[—–\\-:]|$)`, 'i');
        return prefixRegex.test(lastSplit);
      });
    }

    // 4. Fallback legado por nome contido apenas para nomes específicos (>= 3 caracteres)
    if (matchedIdx < 0) {
      matchedIdx = routines.findIndex((r) => {
        const nameLower = r.name.trim().toLowerCase();
        return nameLower.length >= 3 && lastSplit.includes(nameLower);
      });
    }

    if (matchedIdx >= 0) {
      return routines[(matchedIdx + 1) % routines.length];
    }
    return routines[0];
  }, [routines, sessions]);

  const microcycle = useMemo(
    () => getWeeklyMicrocycleStatus(sessions, user?.frequency || 4),
    [sessions, user?.frequency]
  );

  const [activeSubTab, setActiveSubTab] = useState<HomeSubTab>(() => {
    const saved = safeStorage.get<string>('meutreino_home_subtab', 'historico');
    if (saved === 'volume' || saved === 'analytics' || saved === 'consistencia') {
      return saved;
    }
    return 'historico';
  });

  const handleChangeSubTab = (tab: HomeSubTab) => {
    setActiveSubTab(tab);
    safeStorage.set('meutreino_home_subtab', tab);
  };

  useEffect(() => {
    if (isEssential && (activeSubTab === 'volume' || activeSubTab === 'analytics')) {
      setActiveSubTab('historico');
    }
  }, [isEssential, activeSubTab]);

  const [notifStatus, setNotifStatus] = useState<'idle' | 'success' | 'blocked'>('idle');
  const [permStatus, setPermStatus] = useState<NotificationPermission>(() =>
    getNotificationPermissionStatus()
  );
  const [showReminderSettings, setShowReminderSettings] = useState(false);
  const [isMonthlyRecapOpen, setIsMonthlyRecapOpen] = useState(false);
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
    return user
      ? getReminderConfig(user.id)
      : { enabled: false, time: '18:00', times: ['18:00'], days: [1, 2, 3, 4, 5], customMessage: '' };
  });

  useEffect(() => {
    setShowReminderSettings(false);
    if (user) {
      setReminderConfig(getReminderConfig(user.id));
    } else {
      setReminderConfig({
        enabled: false,
        time: '18:00',
        times: ['18:00'],
        days: [1, 2, 3, 4, 5],
        customMessage: '',
      });
    }
    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<{ userId: string; config: DailyReminderConfig }>;
      if (user && customEvent.detail && customEvent.detail.userId === user.id) {
        setReminderConfig(customEvent.detail.config);
      }
    };
    window.addEventListener('meutreino:reminder-updated', handleSync);
    return () => window.removeEventListener('meutreino:reminder-updated', handleSync);
  }, [user?.id]);

  useEffect(() => {
    setPermStatus(getNotificationPermissionStatus());
  }, []);

  const configuredTimes = useMemo(() => normalizeReminderTimes(reminderConfig), [reminderConfig]);
  const nextReminderInfo = useMemo(() => getNextScheduledReminderInfo(reminderConfig), [reminderConfig]);

  const userId = user?.id;
  const userName = user?.name;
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

  const stats = useMemo(() => {
    let totalTonnage = 0;
    let highestWeight = 0;

    sessions.forEach((s) => {
      totalTonnage += s.totalVolumeLoadKg || 0;
      (s.completedExercises || []).forEach((ex) => {
        if (isConditioningExercise(ex)) return;
        (ex.sets || []).forEach((set) => {
          if (set.setType === 'warmup') return;
          if (set.weight > highestWeight) highestWeight = set.weight;
        });
      });
    });

    const totalWeeklyTarget = user?.weeklyBudget || 90;
    const weeklyCompleted = Object.values(completedSetsByMuscle).reduce((a, b) => a + b, 0);
    const weeklyPercent =
      totalWeeklyTarget > 0 ? Math.min(100, Math.round((weeklyCompleted / totalWeeklyTarget) * 100)) : 0;

    return {
      totalTonnage,
      highestWeight,
      weeklyCompleted,
      totalWeeklyTarget,
      weeklyPercent,
    };
  }, [sessions, completedSetsByMuscle, user?.weeklyBudget]);

  const profileSummaryLine = useMemo(() => {
    if (!user) return t.homeSubtitle;
    const levelLabel =
      user.level === 'beginner'
        ? t.nav.levelBeginner
        : user.level === 'intermediate'
        ? t.nav.levelIntermediate
        : t.nav.levelAdvanced;
    const focusLabel =
      user.focus === 'glutes'
        ? t.nav.focusGlutes
        : user.focus === 'strength'
        ? t.nav.focusStrength
        : user.focus === 'v_taper'
        ? t.nav.focusVTaper
        : t.nav.focusBalanced;
    return `${levelLabel} · ${focusLabel} · ${user.frequency || 4}x/${t.nav.perWeek}`;
  }, [user, t]);

  const formattedTonnage = useMemo(() => {
    if (weightUnit === 'lb') {
      return formatTonnage(stats.totalTonnage, 'lb');
    }
    if (stats.totalTonnage >= 10000) {
      return `${(stats.totalTonnage / 1000).toFixed(1)}t`;
    }
    return `${Math.round(kgToDisplay(stats.totalTonnage, 'kg')).toLocaleString(dateLocale)}kg`;
  }, [stats.totalTonnage, dateLocale, weightUnit]);

  const weeklyConditioning = useMemo(
    () => computeWeeklyConditioningStats(sessions),
    [sessions]
  );

  return (
    <div className="space-y-2.5 sm:space-y-5 animate-fadeIn pb-[max(6.5rem,calc(5rem+env(safe-area-inset-bottom)))] sm:pb-16 w-full max-w-full min-w-0 touch-pan-y">
      {/* 1. Card Principal "Treino de Hoje" + Ações Rápidas (enxuto acima da dobra no mobile) */}
      <section className="rounded-2xl sm:rounded-3xl bg-[#0e1628] border border-slate-800/80 p-3 sm:p-6 shadow-sm space-y-2.5 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight truncate">
              {t.homeGreeting}, {user?.name || tr('Atleta', 'Athlete', 'Atleta')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5 truncate">
              {totalSetsInWorkout > 0 && activeRoutineName
                ? `${t.home.activeWorkoutBannerTitle} · ${activeRoutineName}`
                : suggestedNextRoutine && totalSetsInWorkout === 0
                ? `${tr('Próximo sugerido', 'Suggested next', 'Siguiente sugerido')}: ${suggestedNextRoutine.name}${suggestedNextRoutine.subtitle ? ` · ${suggestedNextRoutine.subtitle}` : ''}`
                : profileSummaryLine}
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                if (totalSetsInWorkout === 0 && suggestedNextRoutine && onStartRoutine) {
                  onStartRoutine(suggestedNextRoutine);
                } else {
                  onGoToWorkout();
                }
              }}
              className="min-h-[44px] sm:min-h-[46px] flex-1 sm:flex-none px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl font-bold text-sm bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-[background-color,border-color,color,transform,opacity] cursor-pointer whitespace-nowrap touch-manipulation"
            >
              <Dumbbell className="w-4 h-4 stroke-[2.4] shrink-0" />
              <span className="truncate">
                {totalSetsInWorkout > 0
                  ? `${t.continueWorkoutCta} · ${totalCompletedSetsInWorkout}/${totalSetsInWorkout}`
                  : suggestedNextRoutine && onStartRoutine
                  ? tr(
                      `Iniciar Treino ${suggestedNextRoutine.letter}`,
                      `Start Workout ${suggestedNextRoutine.letter}`,
                      `Iniciar Entreno ${suggestedNextRoutine.letter}`
                    )
                  : t.startWorkoutCta}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            {totalSetsInWorkout === 0 && suggestedNextRoutine && onStartRoutine && routines.length > 1 && (
              <button
                type="button"
                onClick={onGoToWorkout}
                className="min-h-[44px] sm:min-h-[46px] px-3.5 py-2 sm:py-2.5 rounded-xl font-semibold text-xs text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700/70 transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 touch-manipulation"
                title={tr('Escolher outra ficha de treino', 'Choose another workout routine', 'Elegir otra rutina')}
              >
                {tr('Trocar', 'Switch', 'Cambiar')}
              </button>
            )}
          </div>
        </div>

        {/* Barra de Atalhos Rápidos (limpa com divisor hairline no mobile, sem caixas aninhadas) */}
        <div className="grid grid-cols-3 divide-x divide-slate-800/75 sm:divide-x-0 sm:gap-2 pt-2 sm:pt-3 border-t border-slate-800/75">
          <button
            type="button"
            onClick={() => onOpenMeasurements?.()}
            disabled={!onOpenMeasurements}
            className="min-h-[44px] px-1.5 sm:px-3 sm:rounded-xl sm:bg-[#090f1d]/90 hover:bg-slate-800/50 sm:hover:bg-[#131f37] sm:border sm:border-slate-800/80 sm:hover:border-slate-700 flex items-center justify-center gap-1.5 sm:gap-2 text-xs font-semibold text-slate-200 transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap disabled:opacity-50 touch-manipulation rounded-l-xl"
          >
            <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">{t.home.bodyMeasurementsBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMonthlyRecapOpen(true)}
            className="min-h-[44px] px-1.5 sm:px-3 sm:rounded-xl sm:bg-[#090f1d]/90 hover:bg-slate-800/50 sm:hover:bg-[#131f37] sm:border sm:border-slate-800/80 sm:hover:border-slate-700 flex items-center justify-center gap-1.5 sm:gap-2 text-xs font-semibold text-slate-200 transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap touch-manipulation"
            title={tr('Ver retrospectiva visual do mês', 'View visual monthly recap', 'Ver resumen visual del mes')}
          >
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate sm:hidden">{tr('Resumo', 'Recap', 'Resumen')}</span>
            <span className="truncate hidden sm:inline">{tr('Resumo do Mês', 'Monthly Recap', 'Resumen del Mes')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowReminderSettings((prev) => !prev)}
            className={`min-h-[44px] px-1.5 sm:px-3 sm:rounded-xl sm:border flex items-center justify-center gap-1.5 sm:gap-2 text-xs font-semibold transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap touch-manipulation rounded-r-xl ${
              reminderConfig.enabled
                ? 'text-amber-300 sm:bg-amber-500/12 sm:border-amber-500/35'
                : 'text-slate-200 hover:bg-slate-800/50 sm:bg-[#090f1d]/90 sm:hover:bg-[#131f37] sm:border-slate-800/80 sm:hover:border-slate-700'
            }`}
          >
            <Bell className={`w-4 h-4 shrink-0 ${reminderConfig.enabled ? 'text-amber-400' : 'text-slate-400'}`} />
            <span className="truncate font-mono tabular-nums">
              {reminderConfig.enabled ? configuredTimes[0] : t.notifications.title}
            </span>
          </button>
        </div>

        {notifStatus === 'blocked' && (
          <p className="text-xs text-rose-400 font-medium">
            {t.notifications.blockedNotice}
          </p>
        )}
      </section>

      {/* Painel Expansível de Lembretes (carregado sob demanda) */}
      {showReminderSettings && (
        <React.Suspense fallback={null}>
          <ReminderSettingsPanel
            reminderConfig={reminderConfig}
            configuredTimes={configuredTimes}
            nextReminderInfo={nextReminderInfo}
            permStatus={permStatus}
            testNotifSuccess={testNotifSuccess}
            onToggleReminder={handleToggleReminder}
            onUpdatePrimaryTime={handleUpdatePrimaryTime}
            onAddReminderTime={handleAddReminderTime}
            onRemoveReminderTime={handleRemoveReminderTime}
            onToggleDay={handleToggleDay}
            onUpdateCustomMessage={handleUpdateCustomMessage}
            onSendTestNotification={handleSendTestNotification}
            onClose={() => setShowReminderSettings(false)}
          />
        </React.Suspense>
      )}

      {/* 2. Painel Unificado de Métricas (grade 2×2 respirável no mobile, 4 colunas no tablet/desktop) + Microciclo Semanal */}
      <section className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-3 sm:p-4 shadow-sm space-y-2.5 sm:space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5 sm:gap-0 sm:divide-x sm:divide-slate-800/75 text-left sm:text-center">
          <div className="px-1 sm:px-1.5 py-0.5 min-w-0">
            <span className="text-xs font-medium text-slate-400 block truncate">
              <span className="sm:hidden">{tr('Treinos', 'Workouts', 'Entrenos')}</span>
              <span className="hidden sm:inline">{t.kpiCompletedWorkouts}</span>
            </span>
            <strong className="text-lg sm:text-xl font-extrabold font-mono text-white tabular-nums tracking-tight mt-0.5 block">
              {sessions.length}
            </strong>
          </div>

          <div className="px-1 sm:px-1.5 py-0.5 min-w-0">
            <span className="text-xs font-medium text-slate-400 block truncate">
              <span className="sm:hidden">{tr('Volume total', 'Total volume', 'Volumen total')}</span>
              <span className="hidden sm:inline">{t.kpiTotalTonnage}</span>
            </span>
            <strong className="text-lg sm:text-xl font-extrabold font-mono text-emerald-400 tabular-nums tracking-tight mt-0.5 block truncate">
              {formattedTonnage}
            </strong>
          </div>

          <div className="px-1 sm:px-1.5 py-0.5 min-w-0">
            <span className="text-xs font-medium text-slate-400 block truncate">
              <span className="sm:hidden">{tr('Meta semanal', 'Weekly target', 'Meta semanal')}</span>
              <span className="hidden sm:inline">{t.kpiWeeklyTarget}</span>
            </span>
            <strong className="text-lg sm:text-xl font-extrabold font-mono text-slate-100 tabular-nums tracking-tight mt-0.5 block">
              {stats.weeklyPercent}%
            </strong>
          </div>

          <div className="px-1 sm:px-1.5 py-0.5 min-w-0">
            <span className="text-xs font-medium text-slate-400 block truncate">
              <span className="sm:hidden">{tr('Maior carga', 'Max PR', 'Carga máx.')}</span>
              <span className="hidden sm:inline">{t.kpiMaxLoadPR}</span>
            </span>
            <strong className="text-lg sm:text-xl font-extrabold font-mono text-amber-300 tabular-nums tracking-tight mt-0.5 block truncate">
              {formatWeight(stats.highestWeight, weightUnit)}
            </strong>
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-800/75 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold text-slate-300 truncate">
                {t.home.microcycleTitle}
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="font-mono font-semibold text-slate-200 tabular-nums whitespace-nowrap">
                {microcycle.completedThisWeek}/{microcycle.targetFrequency} ({microcycle.percentage}%)
              </span>
            </div>

            {microcycle.consecutiveWeeksStreak > 0 && (
              <span className="text-xs font-mono font-bold text-amber-300 inline-flex items-center gap-1 shrink-0 whitespace-nowrap tabular-nums">
                <Flame className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                {microcycle.consecutiveWeeksStreak}{' '}
                {language === 'en'
                  ? microcycle.consecutiveWeeksStreak === 1
                    ? 'wk'
                    : 'wks'
                  : 'sem.'}
              </span>
            )}
          </div>

          <div className="w-full bg-[#080d19] h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-400 h-full rounded-full transition-[width] duration-500"
              style={{ width: `${microcycle.percentage}%` }}
            />
          </div>

          {weeklyConditioning.sessionsCount > 0 && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 pt-0.5">
              <span className="truncate">
                {tr('Cardio & HIIT na semana', 'Weekly Cardio & HIIT', 'Cardio y HIIT semanal')}
              </span>
              <span className="font-mono font-semibold text-amber-300 tabular-nums whitespace-nowrap">
                {weeklyConditioning.sessionsCount}{' '}
                {weeklyConditioning.sessionsCount === 1
                  ? tr('sessão', 'session', 'sesión')
                  : tr('sessões', 'sessions', 'sesiones')}{' '}
                · {weeklyConditioning.totalMinutes} min
              </span>
            </div>
          )}
        </div>
      </section>

      {/* 4. Navegação Segmentada dos Módulos da Home (100% visível sem rolagem horizontal em 360px) */}
      <div
        role="tablist"
        aria-label={t.home.tabOverview}
        className={`grid ${
          isEssential ? 'grid-cols-2' : 'grid-cols-4'
        } items-center gap-1 p-1 rounded-2xl bg-[#0c1322] border border-slate-800/80`}
      >
        {(
          isEssential
            ? ([
                { id: 'historico', label: t.historyBtn, count: sessions.length, icon: History },
                { id: 'consistencia', label: t.home.tabCalendar, count: null, icon: CalendarDays },
              ] as const)
            : ([
                { id: 'historico', label: t.historyBtn, count: sessions.length, icon: History },
                { id: 'volume', label: t.home.weeklyVolumeBtn, count: null, icon: BarChart3 },
                { id: 'analytics', label: t.home.tabAnalytics, count: null, icon: TrendingUp },
                { id: 'consistencia', label: t.home.tabCalendar, count: null, icon: CalendarDays },
              ] as const)
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleChangeSubTab(tab.id)}
              className={`min-h-[46px] sm:min-h-[40px] px-1 sm:px-3.5 py-1.5 sm:py-0 rounded-xl text-[11px] sm:text-xs font-semibold select-none flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.98] touch-manipulation min-w-0 ${
                isActive
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-full leading-tight">
                {tab.label}
                {tab.count !== null && (
                  <span className="hidden sm:inline tabular-nums"> ({tab.count})</span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Conteúdo da Sub-Aba Ativa */}
      <div className="animate-fadeIn">
        {activeSubTab === 'historico' && (
          <RecentSessionsList
            sessions={sessions}
            onGoToWorkout={onGoToWorkout}
            onViewSummary={onViewSummary}
            onEditSession={onEditSession}
          />
        )}

        {activeSubTab === 'volume' && (
          <React.Suspense
            fallback={
              <div className="rounded-2xl bg-[#0e1628] border border-slate-800/80 p-6 min-h-[220px] flex items-center justify-center text-xs text-slate-400">
                {tr('Carregando painel de volume...', 'Loading volume dashboard...', 'Cargando panel de volumen...')}
              </div>
            }
          >
            <VolumeDashboard
              completedSetsByMuscle={completedSetsByMuscle}
              activeWorkoutMuscles={activeWorkoutMuscles}
              routines={routines}
              sessions={sessions}
              activeWorkoutItems={activeWorkoutItems}
              activeWorkoutLogs={activeWorkoutLogs}
              muscleBudgets={user?.muscleBudgets}
              totalWeeklyBudget={user?.weeklyBudget}
              userLevel={user?.level}
              onOpenVolumeBudget={onOpenVolumeBudget}
              onAdjustRoutineItemSets={onAdjustRoutineItemSets}
            />
          </React.Suspense>
        )}

        {activeSubTab === 'analytics' && (
          <React.Suspense
            fallback={
              <div className="rounded-2xl bg-[#0e1628] border border-slate-800/80 p-6 min-h-[260px] flex items-center justify-center text-xs text-slate-400">
                {tr('Carregando gráficos e evolução...', 'Loading charts & analytics...', 'Cargando gráficos y evolución...')}
              </div>
            }
          >
            <HomeAnalyticsDashboard
              sessions={sessions}
              onGoToWorkout={onGoToWorkout}
              onOpenAnalyticsModal={onOpenAnalytics}
            />
          </React.Suspense>
        )}

        {activeSubTab === 'consistencia' && (
          <React.Suspense
            fallback={
              <div className="rounded-2xl bg-[#0e1628] border border-slate-800/80 p-6 min-h-[240px] flex items-center justify-center text-xs text-slate-400">
                {tr('Carregando calendário...', 'Loading calendar...', 'Cargando calendario...')}
              </div>
            }
          >
            <ConsistencyCalendar
              sessions={sessions}
              weeklyFrequencyGoal={user?.frequency || 4}
            />
          </React.Suspense>
        )}
      </div>

      {isMonthlyRecapOpen && (
        <React.Suspense fallback={null}>
          <MonthlyRecapModal
            isOpen={isMonthlyRecapOpen}
            onClose={() => setIsMonthlyRecapOpen(false)}
            sessions={sessions}
            athleteName={user?.name || 'Atleta'}
            weeklyFrequencyGoal={user?.frequency || 4}
          />
        </React.Suspense>
      )}
    </div>
  );
};
