/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState, useEffect } from 'react';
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
} from '../utils/conditioningFilter';
import { RecentSessionsList } from './home/RecentSessionsList';
import { soundManager } from '../utils/audio';
import { suggestNextRoutine } from '../utils/homeRoutineRotation';
import { useHomeReminders } from '../hooks/useHomeReminders';
import { getWeeklyMicrocycleStatus } from '../utils/notifications';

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
  const suggestedNextRoutine = useMemo<GeneratedWorkoutRoutine | null>(
    () => suggestNextRoutine(routines, sessions),
    [routines, sessions]
  );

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

  const [isMonthlyRecapOpen, setIsMonthlyRecapOpen] = useState(false);
  const {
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
  } = useHomeReminders(user, tr);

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
      {(() => {
        const homeSubTabs = isEssential
          ? ([
              { id: 'historico', label: t.historyBtn, count: sessions.length, icon: History },
              { id: 'consistencia', label: t.home.tabCalendar, count: null, icon: CalendarDays },
            ] as const)
          : ([
              { id: 'historico', label: t.historyBtn, count: sessions.length, icon: History },
              { id: 'volume', label: t.home.weeklyVolumeBtn, count: null, icon: BarChart3 },
              { id: 'analytics', label: t.home.tabAnalytics, count: null, icon: TrendingUp },
              { id: 'consistencia', label: t.home.tabCalendar, count: null, icon: CalendarDays },
            ] as const);
        const activeSubIdx = Math.max(
          0,
          homeSubTabs.findIndex((item) => item.id === activeSubTab)
        );
        return (
          <div
            role="tablist"
            aria-label={t.home.tabOverview}
            className={`relative grid ${
              isEssential ? 'grid-cols-2' : 'grid-cols-4'
            } items-center gap-1 p-1 rounded-2xl bg-[#0c1322] border border-slate-800/80`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1 left-1 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform"
              style={{
                width: `calc((100% - 0.5rem) / ${homeSubTabs.length})`,
                transform: `translate3d(${activeSubIdx * 100}%, 0, 0)`,
              }}
            >
              <div className="w-full h-full rounded-xl bg-emerald-500 shadow-sm" />
            </div>

            {homeSubTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    if (activeSubTab !== tab.id) {
                      soundManager.vibrate(8);
                    }
                    handleChangeSubTab(tab.id);
                  }}
                  className={`relative z-10 min-h-[46px] sm:min-h-[40px] px-1 sm:px-3.5 py-1.5 sm:py-0 rounded-xl text-[11px] sm:text-xs font-semibold select-none flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-colors duration-200 cursor-pointer active:scale-[0.97] touch-manipulation min-w-0 ${
                    isActive
                      ? 'text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-slate-100'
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
        );
      })()}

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
