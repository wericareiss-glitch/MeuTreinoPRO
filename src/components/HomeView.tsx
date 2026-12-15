/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState, useEffect } from 'react';
import {
  Trophy,
  Dumbbell,
  Calendar,
  Award,
  ArrowRight,
  TrendingUp,
  Target,
  Bell,
  Camera,
  Flame,
  BarChart3,
  History,
  CalendarDays,
} from 'lucide-react';
import {
  UserProfile,
  WorkoutSessionSummary,
  MuscleGroup,
} from '../types/workout';
import { ConsistencyCalendar } from './ConsistencyCalendar';
import { useI18n } from '../utils/i18n';
import { safeStorage } from '../utils/storage';
import { VolumeDashboard } from './VolumeDashboard';
import { HomeAnalyticsDashboard } from './HomeAnalyticsDashboard';
import { ReminderSettingsPanel } from './home/ReminderSettingsPanel';
import { RecentSessionsList } from './home/RecentSessionsList';
import {
  getWeeklyMicrocycleStatus,
  requestNotificationPermission,
  sendAppNotification,
  getReminderConfig,
  saveReminderConfig,
  checkAndTriggerScheduledNotification,
  getNotificationPermissionStatus,
  normalizeReminderTimes,
  getNextScheduledReminderInfo,
  DailyReminderConfig,
} from '../utils/notifications';

type HomeSubTab = 'historico' | 'volume' | 'analytics' | 'consistencia';

interface HomeViewProps {
  user: UserProfile | null;
  sessions: WorkoutSessionSummary[];
  completedSetsByMuscle: Record<MuscleGroup, number>;
  activeWorkoutMuscles: MuscleGroup[];
  totalSetsInWorkout: number;
  totalCompletedSetsInWorkout: number;
  activeRoutineName?: string;
  onOpenVolumeBudget: () => void;
  onGoToWorkout: () => void;
  onViewSummary: (session: WorkoutSessionSummary) => void;
  onEditSession?: (session: WorkoutSessionSummary) => void;
  onOpenAnalytics?: (exerciseName?: string) => void;
  onOpenMeasurements?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  sessions,
  completedSetsByMuscle,
  activeWorkoutMuscles,
  totalSetsInWorkout,
  totalCompletedSetsInWorkout,
  activeRoutineName,
  onOpenVolumeBudget,
  onGoToWorkout,
  onViewSummary,
  onEditSession,
  onOpenAnalytics,
  onOpenMeasurements,
}) => {
  const { t, language } = useI18n();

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

  const [notifStatus, setNotifStatus] = useState<'idle' | 'success' | 'blocked'>('idle');
  const [permStatus, setPermStatus] = useState<NotificationPermission>(() =>
    getNotificationPermissionStatus()
  );
  const [showReminderSettings, setShowReminderSettings] = useState(false);
  const [testNotifSuccess, setTestNotifSuccess] = useState(false);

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
          setTimeout(() => setNotifStatus('idle'), 4000);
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
        'MeuTreino Pro ⚡ • Lembretes Ativos',
        `Lembretes agendados para: ${times.join(', ')} nos dias selecionados!`
      );
      setNotifStatus('success');
      setTimeout(() => setNotifStatus('idle'), 3000);
    } else {
      const nextConfig = { ...reminderConfig, enabled: false };
      setReminderConfig(nextConfig);
      saveReminderConfig(user.id, nextConfig);
    }
  };

  const handleUpdatePrimaryTime = (index: number, newTime: string) => {
    if (!user || !newTime) return;
    const currentList = [...configuredTimes];
    currentList[index] = newTime;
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
    if (!/^\d{2}:\d{2}$/.test(target)) return;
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
      : [...reminderConfig.days, day].sort();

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
        : `Hora do treino! Seus horários definidos (${configuredTimes.join(', ')}) estão ativos`;
    const sent = await sendAppNotification('MeuTreino Pro • Aviso de Teste', msg);
    if (sent) {
      setTestNotifSuccess(true);
      setTimeout(() => setTestNotifSuccess(false), 3000);
    }
  };

  const stats = useMemo(() => {
    let totalTonnage = 0;
    let highestWeight = 0;

    sessions.forEach((s) => {
      totalTonnage += s.totalVolumeLoadKg || 0;
      (s.completedExercises || []).forEach((ex) => {
        (ex.sets || []).forEach((set) => {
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

  const ringRadius = 15;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - stats.weeklyPercent / 100);

  return (
    <div className="space-y-4 sm:space-y-5 animate-fadeIn pb-[max(6.5rem,calc(5rem+env(safe-area-inset-bottom)))] sm:pb-16 w-full max-w-full min-w-0 touch-pan-y">
      {/* 1. Card Principal "Treino de Hoje" + Ações Rápidas */}
      <section className="relative overflow-hidden rounded-3xl bg-[#0e1628] border border-slate-800/80 p-5 sm:p-6 shadow-xl space-y-4">
        <div className="absolute -top-16 -right-16 w-64 h-64 bg-emerald-500/[0.08] rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight truncate">
              {t.homeGreeting}, {user?.name || 'Atleta'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 truncate">
              {profileSummaryLine}
            </p>
          </div>

          <button
            type="button"
            onClick={onGoToWorkout}
            className="min-h-[46px] w-full sm:w-auto px-5 py-2.5 rounded-xl font-bold text-sm bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 active:scale-[0.98] transition-all cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Dumbbell className="w-4 h-4 stroke-[2.4] shrink-0" />
            <span>
              {totalSetsInWorkout > 0
                ? activeRoutineName
                  ? `${t.continueWorkoutCta} · ${totalCompletedSetsInWorkout}/${totalSetsInWorkout}`
                  : `${t.continueWorkoutCta} (${totalCompletedSetsInWorkout}/${totalSetsInWorkout})`
                : t.startWorkoutCta}
            </span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>

        {/* Barra de Atalhos Rápidos */}
        <div className="relative z-10 grid grid-cols-3 gap-2.5 pt-3.5 border-t border-slate-800/75">
          <button
            type="button"
            onClick={() => (onOpenAnalytics ? onOpenAnalytics() : handleChangeSubTab('analytics'))}
            className="min-h-[44px] px-3 rounded-xl bg-[#090f1d]/90 hover:bg-[#131f37] border border-slate-800/80 hover:border-slate-700 flex items-center justify-center gap-2 text-xs font-semibold text-slate-200 transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap"
          >
            <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">{t.home.exerciseAnalyticsBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenMeasurements?.()}
            disabled={!onOpenMeasurements}
            className="min-h-[44px] px-3 rounded-xl bg-[#090f1d]/90 hover:bg-[#131f37] border border-slate-800/80 hover:border-slate-700 flex items-center justify-center gap-2 text-xs font-semibold text-slate-200 transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap disabled:opacity-50"
          >
            <Camera className="w-4 h-4 text-teal-400 shrink-0" />
            <span className="truncate">{t.home.bodyMeasurementsBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowReminderSettings((prev) => !prev)}
            className={`min-h-[44px] px-3 rounded-xl border flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap ${
              reminderConfig.enabled
                ? 'bg-amber-500/12 border-amber-500/35 text-amber-300'
                : 'bg-[#090f1d]/90 hover:bg-[#131f37] border-slate-800/80 hover:border-slate-700 text-slate-200'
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

      {/* Painel Expansível de Lembretes (sob demanda) */}
      {showReminderSettings && (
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
      )}

      {/* 2. Grade de Métricas Principais */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 flex flex-col justify-between gap-2 shadow-sm">
          <div className="flex items-center justify-between gap-2 text-slate-400">
            <span className="text-xs font-medium truncate">
              {t.kpiCompletedWorkouts}
            </span>
            <Calendar className="w-4 h-4 text-sky-400 shrink-0" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-[26px] font-extrabold font-mono text-white tabular-nums tracking-tight">
              {sessions.length}
            </span>
            <span className="text-xs text-slate-400 truncate">
              {sessions.length === 1 ? t.home.workoutSingular : t.home.workoutPlural}
            </span>
          </div>
        </div>

        <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 flex flex-col justify-between gap-2 shadow-sm">
          <div className="flex items-center justify-between gap-2 text-slate-400">
            <span className="text-xs font-medium truncate">
              {t.kpiTotalTonnage}
            </span>
            <Award className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-2xl sm:text-[26px] font-extrabold font-mono text-emerald-400 tabular-nums tracking-tight truncate">
              {stats.totalTonnage.toLocaleString()}
            </span>
            <span className="text-xs font-mono text-slate-400 shrink-0">kg</span>
          </div>
        </div>

        <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-sm">
          <div className="min-w-0 flex flex-col justify-between gap-2">
            <span className="text-xs font-medium text-slate-400 truncate">
              {t.kpiWeeklyTarget}
            </span>
            <div className="flex items-baseline gap-1">
              <span className="text-2xl sm:text-[26px] font-extrabold font-mono text-teal-300 tabular-nums tracking-tight">
                {stats.weeklyCompleted}
              </span>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                / {stats.totalWeeklyTarget}s
              </span>
            </div>
          </div>
          <div className="relative w-11 h-11 shrink-0 flex items-center justify-center" aria-hidden="true">
            <svg className="w-11 h-11 -rotate-90" viewBox="0 0 38 38">
              <circle
                cx="19"
                cy="19"
                r={ringRadius}
                fill="none"
                strokeWidth="3.5"
                className="stroke-slate-800"
              />
              <circle
                cx="19"
                cy="19"
                r={ringRadius}
                fill="none"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="stroke-emerald-400 transition-all duration-500"
              />
            </svg>
            <span className="absolute text-[10px] font-mono font-bold text-slate-200 tabular-nums">
              {stats.weeklyPercent}%
            </span>
          </div>
        </div>

        <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 flex flex-col justify-between gap-2 shadow-sm">
          <div className="flex items-center justify-between gap-2 text-slate-400">
            <span className="text-xs font-medium truncate">
              {t.kpiMaxLoadPR}
            </span>
            <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-[26px] font-extrabold font-mono text-amber-300 tabular-nums tracking-tight">
              {stats.highestWeight}
            </span>
            <span className="text-xs font-mono text-slate-400">kg</span>
          </div>
        </div>
      </section>

      {/* 3. Barra de Microciclo Semanal */}
      <section className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <Target className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-white truncate">
              {t.home.microcycleTitle}
            </span>
            <span aria-hidden="true" className="text-slate-600 hidden xs:inline">·</span>
            <span className="text-xs font-mono font-semibold text-slate-300 tabular-nums whitespace-nowrap">
              {microcycle.completedThisWeek}/{microcycle.targetFrequency} {t.home.microcycleWorkouts} ({microcycle.percentage}%)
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

        <div className="w-full bg-[#080d19] h-2 rounded-full overflow-hidden">
          <div
            className="bg-gradient-to-r from-sky-500 via-teal-400 to-emerald-400 h-full rounded-full transition-all duration-500"
            style={{ width: `${microcycle.percentage}%` }}
          />
        </div>
        <p className="text-xs text-slate-400 mt-2 truncate">
          {microcycle.statusMessage}
        </p>
      </section>

      {/* 4. Navegação Segmentada dos Módulos da Home */}
      <div
        role="tablist"
        aria-label={t.home.tabOverview}
        className="flex items-center gap-1 p-1 rounded-2xl bg-[#0c1322] border border-slate-800/80 overflow-x-auto no-scrollbar"
      >
        {(
          [
            { id: 'historico', label: `${t.historyBtn} (${sessions.length})`, icon: History },
            { id: 'volume', label: t.home.weeklyVolumeBtn, icon: BarChart3 },
            { id: 'analytics', label: t.home.tabAnalytics, icon: TrendingUp },
            { id: 'consistencia', label: t.home.tabCalendar, icon: CalendarDays },
          ] as const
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
              className={`min-h-[40px] flex-1 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98] ${
                isActive
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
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
          <VolumeDashboard
            completedSetsByMuscle={completedSetsByMuscle}
            activeWorkoutMuscles={activeWorkoutMuscles}
            muscleBudgets={user?.muscleBudgets}
            totalWeeklyBudget={user?.weeklyBudget}
            userLevel={user?.level}
            onOpenVolumeBudget={onOpenVolumeBudget}
          />
        )}

        {activeSubTab === 'analytics' && (
          <HomeAnalyticsDashboard
            sessions={sessions}
            onGoToWorkout={onGoToWorkout}
            onOpenAnalyticsModal={onOpenAnalytics}
          />
        )}

        {activeSubTab === 'consistencia' && (
          <ConsistencyCalendar
            sessions={sessions}
            weeklyFrequencyGoal={user?.frequency || 4}
          />
        )}
      </div>
    </div>
  );
};
