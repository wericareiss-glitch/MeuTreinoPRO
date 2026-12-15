/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Zap, 
  ArrowRight 
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  UserProfile, 
  Exercise, 
  SplitOption,
  WorkoutItem,
  WorkoutLogs,
  WorkoutSessionSummary,
  BodyMeasurement
} from './types/workout';
import { MUSCLE_NAMES } from './data/exerciseDatabase';
import { safeStorage, safeJsonParse } from './utils/storage';
import { authStorage } from './utils/auth';
import { markBiometricSessionUnlocked } from './utils/biometricAuth';
import { getWorkoutSetLog } from './utils/workoutLogKeys';
import { TabType } from './types/navigation';
import { getPersistedTab, persistActiveTab, getTabFromUrlQuery } from './utils/navigationState';
import { useI18n } from './utils/i18n';
import { useTheme } from './utils/theme';

import { AuthProvider, useAuth } from './contexts/AuthContext';
import { HistoryProvider, useHistory } from './contexts/HistoryContext';
import { WorkoutProvider, useWorkout } from './contexts/WorkoutContext';

import { Header } from './components/Header';
import { RestTimerDock } from './components/RestTimerDock';
import { AuthModal } from './components/AuthModal';
import { NavigationTabs } from './components/NavigationTabs';
import { HomeView } from './components/HomeView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { BiometricLockScreen } from './components/BiometricLockScreen';
import { SectionErrorBoundary } from './components/SectionErrorBoundary';

import { WorkoutListView } from './components/WorkoutListView';
import { ActiveWorkoutView } from './components/ActiveWorkoutView';
import { ProfileView } from './components/ProfileView';
import { WarmupModal } from './components/WarmupModal';
import { HistoryModal } from './components/HistoryModal';
import { SwapExerciseModal } from './components/SwapExerciseModal';
import { VolumeBudgetModal } from './components/VolumeBudgetModal';
import { AddExerciseModal } from './components/AddExerciseModal';
import { WorkoutSummaryModal } from './components/WorkoutSummaryModal';
import { ExerciseAnalyticsModal } from './components/ExerciseAnalyticsModal';
import { BodyMeasurementsModal } from './components/BodyMeasurementsModal';
import { ManualWorkoutModal } from './components/ManualWorkoutModal';

interface AppContentProps {
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

function AppContent({ toastMessage, showToast }: AppContentProps) {
  const { t } = useI18n();
  useTheme();

  // Auth Context
  const {
    currentUser,
    isAuthOpen,
    isBudgetOpen,
    setIsBudgetOpen,
    isBiometricLocked,
    setIsBiometricLocked,
    handleAuthSuccess,
    handleLogout,
    updateUser,
    handleSaveBudgets,
  } = useAuth();

  // History Context
  const {
    sessions,
    history,
    weeklyCompletedSets,
    measurements,
    isHistoryOpen,
    setIsHistoryOpen,
    isAnalyticsOpen,
    setIsAnalyticsOpen,
    analyticsExerciseName,
    isMeasurementsOpen,
    setIsMeasurementsOpen,
    summaryModalSession,
    summaryInitialEditMode,
    openSessionSummary,
    closeSessionSummary,
    handleUpdateSession,
    handleSaveMeasurement,
    handleDeleteMeasurement,
    handleOpenAnalytics,
    clearHistory,
  } = useHistory();

  // Workout Context
  const {
    split,
    setSplit,
    strategy,
    setStrategy,
    periodizationStrategy,
    weeklyBudget,
    setWeeklyBudget,
    level,
    setLevel,
    equip,
    setEquip,
    restSeconds,
    setRestSeconds,
    exercisesPerMuscle,
    routines,
    setRoutines,
    editingRoutine,
    isManualWorkoutOpen,
    setIsManualWorkoutOpen,
    activeRoutineId,
    activeRoutineStartedAt,
    activeRoutine,
    workoutItems,
    logs,
    workoutNotes,
    setWorkoutNotes,
    isAddExerciseOpen,
    setIsAddExerciseOpen,
    warmupData,
    setWarmupData,
    swapData,
    setSwapData,
    isMuted,
    setIsMuted,
    timerTriggerKey,
    timerResetKey: workoutTimerResetKey,
    timerRestSeconds,
    activeExerciseName,
    completedSetsByMuscle,
    totalSetsInWorkout,
    totalCompletedSetsInWorkout,
    activeWorkoutMuscles,
    handleStartWorkout,
    handleDiscardActiveWorkout,
    finishAndSaveSession,
    handleUpdateLog,
    handleToggleSet,
    handleAddSet,
    handleRemoveSet,
    handleDeleteSet,
    handleMoveUp,
    handleMoveDown,
    handleReorderExercises,
    handleReorderRoutines,
    handleDeleteExercise,
    handleSelectSwapExercise,
    handleAddCustomExercise,
    handleUpdateRest,
    handleSelectPeriodizationStrategy,
    handleGenerateWeeklyRoutines,
    handleGenerateQuickWorkout,
    handleShareRoutine,
    handleSaveManualRoutine,
    handleDuplicateRoutine,
    handleDeleteRoutine,
    handleOpenCreateManualRoutine,
    handleEditRoutine,
  } = useWorkout();

  // Navigation tab state: 'inicio' | 'treino' | 'treino_ativo' | 'perfil' (persisted across reloads)
  const [activeTab, setActiveTabState] = useState<TabType>(() =>
    getPersistedTab(currentUser?.id, !!activeRoutineId)
  );
  const [timerResetKey, setTimerResetKey] = useState(0);
  const prevUidRef = useRef<string | undefined>(currentUser?.id);
  const activeRoutineIdRef = useRef<string | null>(activeRoutineId);
  activeRoutineIdRef.current = activeRoutineId;

  // Estabiliza startedAt de fallback para evitar re-renders redefinindo Date.now() (Bug #20)
  const fallbackStartedAtRef = useRef<number>(Date.now());
  useEffect(() => {
    fallbackStartedAtRef.current = activeRoutineStartedAt || Date.now();
  }, [activeRoutineId, activeRoutineStartedAt]);

  // Sinaliza ao controlador global do SW se há treino ativo em andamento (Bug #42)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    (window as unknown as { __meutreinoHasActiveWorkout?: boolean }).__meutreinoHasActiveWorkout = Boolean(activeRoutineId);
    if (!activeRoutineId) {
      window.dispatchEvent(new CustomEvent('meutreino:active-workout-ended'));
    }
  }, [activeRoutineId]);

  const setActiveTab = useCallback(
    (nextTab: TabType) => {
      setActiveTabState(nextTab);
      persistActiveTab(nextTab, currentUser?.id);
    },
    [currentUser?.id]
  );

  // Clean up ?tab= and ?action=start-workout query params on initial mount (Bug #44)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const urlAction = url.searchParams.get('action');
    const urlTab = getTabFromUrlQuery();
    let shouldReplace = false;

    if (urlAction === 'start-workout') {
      const targetTab: TabType = activeRoutineIdRef.current ? 'treino_ativo' : 'treino';
      setActiveTabState(targetTab);
      persistActiveTab(targetTab, currentUser?.id);
      url.searchParams.delete('action');
      shouldReplace = true;
    } else if (urlTab) {
      persistActiveTab(urlTab === 'treino_ativo' && !activeRoutineIdRef.current ? 'treino' : urlTab, currentUser?.id);
      url.searchParams.delete('tab');
      shouldReplace = true;
    }

    if (shouldReplace && window.history?.replaceState) {
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Escuta cliques em notificações Push enviados pelo Service Worker (Bug #44)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'NOTIFICATION_CLICK_ACTION') {
        const targetTab: TabType = activeRoutineIdRef.current ? 'treino_ativo' : 'treino';
        setActiveTab(targetTab);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [setActiveTab]);

  // Sync tab when active user switches or logs out (Bug #39 — lê active_routine_id do novo usuário no storage)
  useEffect(() => {
    if (prevUidRef.current === currentUser?.id) return;
    prevUidRef.current = currentUser?.id;
    setTimerResetKey((k) => k + 1);
    if (!currentUser?.id) {
      setActiveTabState('inicio');
      return;
    }
    const persistedActiveRoutineId = safeStorage.get<string | null>(
      `alex_u_${currentUser.id}_active_routine_id`,
      null
    );
    setActiveTabState(getPersistedTab(currentUser.id, Boolean(persistedActiveRoutineId)));
  }, [currentUser?.id]);

  // Ensure active tab redirects to treino if active routine is cleared
  useEffect(() => {
    if (activeTab === 'treino_ativo' && !activeRoutineId) {
      setActiveTab('treino');
    }
  }, [activeTab, activeRoutineId, setActiveTab]);

  // Export and Share Helpers
  const buildExportText = () => {
    if (!workoutItems.length) return 'Nenhum treino gerado.';
    const lines = [
      `⚡ *MeuTreino Pro — Hipertrofia Individualizada*`,
      `Atleta: ${currentUser?.name || 'Atleta'} | Divisão: ${split.toUpperCase()}`,
      '',
    ];

    if (workoutNotes.trim()) {
      lines.push(`📝 Observações: ${workoutNotes.trim()}`);
      lines.push('');
    }

    workoutItems.forEach((item, idx) => {
      lines.push(`${idx + 1}. *${item.exercise.name}* (${MUSCLE_NAMES[item.muscleKey]})`);
      lines.push(`• Séries: ${item.sets} x ${item.reps} | Descanso: ${item.rest}s`);
      
      const loggedSets: string[] = [];
      for (let s = 1; s <= item.sets; s++) {
        const entry = getWorkoutSetLog(logs, item, s);
        if (entry?.done) {
          loggedSets.push(`S${s}: ${entry.weight || 0}kg x ${entry.reps || 0}`);
        }
      }
      if (loggedSets.length > 0) {
        lines.push(`• Registrado: ${loggedSets.join(' | ')}`);
      }

      lines.push(`• Perfil: ${item.exercise.profile} | Alvo: ${item.exercise.target}`);
      lines.push('');
    });

    return lines.join('\n');
  };

  const handleShare = () => {
    const text = buildExportText();
    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator.share({
        title: t.common.shareTitle,
        text: text,
      }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          showToast(t.copiedToClipboard);
        })
        .catch(() => {
          showToast(t.common.exportError);
        });
    }
  };

  const handleExportBackup = () => {
    if (!currentUser) return;
    const sanitizedUser: UserProfile = {
      ...currentUser,
      password: '',
    };
    const customExercises = safeStorage.get<Exercise[]>(
      `alex_u_${currentUser.id}_custom_exercises`,
      []
    );
    const activeRoutineStartedAt = safeStorage.get<number | null>(
      `alex_u_${currentUser.id}_active_routine_started_at`,
      null
    );
    const backup = {
      app: 'MeuTreinoPro',
      version: '4.3',
      exportedAt: new Date().toISOString(),
      user: sanitizedUser,
      settings: {
        split,
        strategy,
        level,
        equip,
        restSeconds,
        weeklyBudget,
        periodizationStrategy,
        exercisesPerMuscle,
      },
      customExercises,
      routines,
      measurements,
      activeRoutineId: activeRoutineId || null,
      activeRoutineStartedAt: activeRoutineId ? activeRoutineStartedAt : null,
      workoutItems,
      currentLogs: logs,
      historyLogs: history,
      sessions,
      weeklyVolume: weeklyCompletedSets,
      workoutNotes,
    };

    const jsonString = JSON.stringify(backup, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alex_team_${currentUser.username}_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(t.backupSuccess);
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file || !currentUser) return;
    const uid = currentUser.id;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parsed = safeJsonParse<Record<string, any>>(
          event.target?.result as string
        );
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Invalid backup structure');
        }

        // Validação estrita: rejeita arquivos JSON genéricos ou vazios como "{}" (Bug #7)
        const hasValidAppTag = parsed.app === 'MeuTreinoPro';
        const hasRecognizedPayload =
          (parsed.user && typeof parsed.user === 'object' && !Array.isArray(parsed.user)) ||
          (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)) ||
          Array.isArray(parsed.routines) ||
          Array.isArray(parsed.sessions) ||
          Array.isArray(parsed.measurements) ||
          Array.isArray(parsed.workoutItems) ||
          Array.isArray(parsed.customExercises);

        if (!hasValidAppTag && !hasRecognizedPayload) {
          throw new Error('Unrecognized backup format');
        }
        if (hasValidAppTag && !hasRecognizedPayload) {
          throw new Error('Empty backup payload');
        }

        const nowIso = new Date().toISOString();

        // Limpa tombstones antigos para evitar que dados restaurados sejam removidos no sync
        safeStorage.remove(`alex_u_${uid}_deleted_tombstones`);

        if (parsed.user && typeof parsed.user === 'object' && !Array.isArray(parsed.user)) {
          const rawHeight = Number(parsed.user.heightM);
          const normalizedHeight =
            Number.isFinite(rawHeight) && rawHeight > 0 && rawHeight <= 3
              ? Math.round(rawHeight * 100)
              : parsed.user.heightM;
          const restoredUser: UserProfile = {
            ...currentUser,
            ...parsed.user,
            heightM: normalizedHeight ?? currentUser.heightM,
            id: uid,
            username: currentUser.username,
            email: currentUser.email,
            password: '',
            updatedAt: nowIso,
          };
          authStorage.updateUserPreservingPassword(restoredUser);
        }
        if (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)) {
          if (parsed.settings.split) safeStorage.set(`alex_u_${uid}_split`, parsed.settings.split);
          if (parsed.settings.strategy) safeStorage.set(`alex_u_${uid}_strategy`, parsed.settings.strategy);
          if (parsed.settings.level) safeStorage.set(`alex_u_${uid}_level`, parsed.settings.level);
          if (parsed.settings.equip) safeStorage.set(`alex_u_${uid}_equip`, parsed.settings.equip);
          if (typeof parsed.settings.restSeconds === 'number' && parsed.settings.restSeconds > 0) {
            safeStorage.set(`alex_u_${uid}_rest_seconds`, parsed.settings.restSeconds);
          }
          if (typeof parsed.settings.weeklyBudget === 'number' && parsed.settings.weeklyBudget > 0) {
            safeStorage.set(`alex_u_${uid}_weekly_budget`, parsed.settings.weeklyBudget);
          }
          if (typeof parsed.settings.exercisesPerMuscle === 'number' && parsed.settings.exercisesPerMuscle > 0) {
            safeStorage.set(`alex_u_${uid}_ex_per_muscle`, parsed.settings.exercisesPerMuscle);
          }
          if (parsed.settings.periodizationStrategy) {
            safeStorage.set(`alex_u_${uid}_periodization_strategy`, parsed.settings.periodizationStrategy);
          }
        }
        if (Array.isArray(parsed.customExercises)) {
          safeStorage.set(`alex_u_${uid}_custom_exercises`, parsed.customExercises);
        }
        if (parsed.currentLogs && typeof parsed.currentLogs === 'object' && !Array.isArray(parsed.currentLogs)) {
          safeStorage.set(`alex_u_${uid}_current_logs`, parsed.currentLogs);
        }
        if (parsed.historyLogs && typeof parsed.historyLogs === 'object' && !Array.isArray(parsed.historyLogs)) {
          safeStorage.set(`alex_u_${uid}_history_logs`, parsed.historyLogs);
        }
        if (Array.isArray(parsed.sessions)) {
          const stampedSessions = parsed.sessions.map((s: any) =>
            s && typeof s === 'object' ? { ...s, updatedAt: nowIso } : s
          );
          safeStorage.set(`alex_u_${uid}_sessions`, stampedSessions);
        }
        if (parsed.weeklyVolume && typeof parsed.weeklyVolume === 'object' && !Array.isArray(parsed.weeklyVolume)) {
          safeStorage.set(`alex_u_${uid}_weekly_volume`, parsed.weeklyVolume);
        }
        let restoredRoutines: any[] = [];
        if (Array.isArray(parsed.routines)) {
          restoredRoutines = parsed.routines.map((r: any) =>
            r && typeof r === 'object' ? { ...r, updatedAt: nowIso } : r
          );
          safeStorage.set(`alex_u_${uid}_routines`, restoredRoutines);
          if (restoredRoutines.length > 0) {
            safeStorage.set(`alex_u_${uid}_has_init_routines`, true);
          }
        }
        if (Array.isArray(parsed.measurements)) {
          const stampedMeasurements = parsed.measurements.map((m: any) =>
            m && typeof m === 'object' ? { ...m, updatedAt: nowIso } : m
          );
          safeStorage.set(`alex_u_${uid}_measurements`, stampedMeasurements);
        }
        if (Array.isArray(parsed.workoutItems)) {
          safeStorage.set(`alex_u_${uid}_workout`, parsed.workoutItems);
        }
        if (typeof parsed.workoutNotes === 'string') {
          safeStorage.set(`alex_u_${uid}_workout_notes`, parsed.workoutNotes);
        }
        // Restaura estado do treino em andamento (activeRoutineId & startedAt) para não ser limpo no reload
        const importedActiveId =
          typeof parsed.activeRoutineId === 'string' && parsed.activeRoutineId.trim()
            ? parsed.activeRoutineId
            : null;
        if (importedActiveId) {
          safeStorage.set(`alex_u_${uid}_active_routine_id`, importedActiveId);
          const startedAt =
            typeof parsed.activeRoutineStartedAt === 'number' && Number.isFinite(parsed.activeRoutineStartedAt)
              ? parsed.activeRoutineStartedAt
              : Date.now();
          safeStorage.set(`alex_u_${uid}_active_routine_started_at`, startedAt);
        } else if (Array.isArray(parsed.workoutItems) && parsed.workoutItems.length > 0 && restoredRoutines.length > 0) {
          // Compatibilidade com backups v4.2 sem activeRoutineId: tenta casar pela lista de exercícios
          const itemExIds = new Set(parsed.workoutItems.map((it: any) => it?.exercise?.id).filter(Boolean));
          const matchedRoutine =
            restoredRoutines.find((r: any) =>
              Array.isArray(r?.items) && r.items.some((it: any) => itemExIds.has(it?.exercise?.id))
            ) || restoredRoutines[0];
          if (matchedRoutine?.id) {
            safeStorage.set(`alex_u_${uid}_active_routine_id`, matchedRoutine.id);
            safeStorage.set(`alex_u_${uid}_active_routine_started_at`, Date.now());
          }
        } else {
          safeStorage.remove(`alex_u_${uid}_active_routine_id`);
          safeStorage.remove(`alex_u_${uid}_active_routine_started_at`);
        }

        await safeStorage.flush();
        showToast(t.backupRestored);
        window.location.reload();
      } catch {
        showToast(t.common.importInvalidError);
      } finally {
        inputEl.value = '';
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="min-h-screen max-w-full w-full bg-theme-app text-theme-body pb-28 md:pb-16 transition-colors duration-200 touch-pan-y">
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] bg-emerald-500 text-slate-950 font-bold text-xs sm:text-sm px-5 py-2.5 rounded-xl shadow-xl shadow-emerald-500/25 border border-emerald-400/50 whitespace-nowrap max-w-[calc(100vw-2rem)] truncate"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Offline Connectivity Notification */}
      <OfflineIndicator />

      {/* Header with Unified Desktop Navigation and Fast Tools */}
      <Header
        user={currentUser}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenProfile={() => setActiveTab('perfil')}
        onOpenHistory={() => setIsHistoryOpen(true)}
        onOpenAnalytics={() => handleOpenAnalytics()}
        onOpenMeasurements={() => setIsMeasurementsOpen(true)}
        onOpenVolumeBudget={() => setIsBudgetOpen(true)}
        onShare={handleShare}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted(!isMuted)}
        activeSetsCount={totalSetsInWorkout}
        completedSetsCount={totalCompletedSetsInWorkout}
        hasActiveWorkout={!!activeRoutineId}
      />

      {/* Mobile Bottom Navigation Dock */}
      {activeTab !== 'treino_ativo' && (
        <NavigationTabs
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onLogout={handleLogout}
          activeSetsCount={totalSetsInWorkout}
          completedSetsCount={totalCompletedSetsInWorkout}
          sessionsCount={sessions.length}
          hasActiveWorkout={!!activeRoutineId}
        />
      )}

      {/* Main Container */}
      <main className="w-full max-w-6xl mx-auto min-w-0 px-4 sm:px-6 pt-4 sm:pt-6 touch-pan-y">
        {/* Banner Rápido de Retorno ao Treino Ativo */}
        {activeRoutine && activeTab !== 'treino_ativo' && (
          <div className="mb-5 px-4 py-3 rounded-2xl bg-[#11192c] border border-amber-400/35 shadow-lg flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4 fill-amber-400" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-bold text-white truncate">
                  <span className="truncate">{activeRoutine.name}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5 flex-wrap">
                  <span className="text-amber-300 font-medium">{t.home.activeWorkoutBannerTitle}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {totalCompletedSetsInWorkout} {t.home.microcycleOf} {totalSetsInWorkout} {t.home.activeWorkoutBannerSets}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('treino_ativo')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <span>{t.home.resumeNow}</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        )}

        {/* Container Principal com Transição Suave via framer-motion */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
            className="w-full min-w-0 touch-pan-y"
          >
            {/* ABA 1: INÍCIO */}
            {activeTab === 'inicio' && (
              <SectionErrorBoundary sectionName={t.tabHome}>
                <HomeView
                  user={currentUser}
                  sessions={sessions}
                  completedSetsByMuscle={completedSetsByMuscle}
                  activeWorkoutMuscles={activeWorkoutMuscles}
                  totalSetsInWorkout={totalSetsInWorkout}
                  totalCompletedSetsInWorkout={totalCompletedSetsInWorkout}
                  activeRoutineName={activeRoutine?.name}
                  onOpenVolumeBudget={() => setIsBudgetOpen(true)}
                  onGoToWorkout={() => {
                    if (activeRoutineId) {
                      setActiveTab('treino_ativo');
                    } else {
                      setActiveTab('treino');
                    }
                  }}
                  onViewSummary={(sess) => openSessionSummary(sess, false)}
                  onEditSession={(sess) => openSessionSummary(sess, true)}
                  onOpenAnalytics={() => handleOpenAnalytics()}
                  onOpenMeasurements={() => setIsMeasurementsOpen(true)}
                />
              </SectionErrorBoundary>
            )}

            {/* Abas Secundárias Carregadas Sob Demanda */}
            <React.Suspense
              fallback={
                <div className="py-16 text-center text-xs text-slate-400 animate-pulse">
                  {t.common.loading}
                </div>
              }
            >
              {/* ABA 2: TREINO */}
              {activeTab === 'treino' && currentUser && (
                <SectionErrorBoundary sectionName={t.tabWorkout}>
                  <WorkoutListView
                    user={currentUser}
                    routines={routines}
                    activeRoutineId={activeRoutineId}
                    onStartWorkout={(r) => handleStartWorkout(r, () => setActiveTab('treino_ativo'))}
                    onCreateManualWorkout={handleOpenCreateManualRoutine}
                    onGenerateQuickWorkout={handleGenerateQuickWorkout}
                    onEditRoutine={handleEditRoutine}
                    onDuplicateRoutine={handleDuplicateRoutine}
                    onDeleteRoutine={handleDeleteRoutine}
                    onShareRoutine={handleShareRoutine}
                    onReorderRoutines={handleReorderRoutines}
                    split={split}
                    setSplit={setSplit}
                    strategy={strategy}
                    setStrategy={setStrategy}
                    weeklyBudget={weeklyBudget}
                    setWeeklyBudget={setWeeklyBudget}
                    level={level}
                    setLevel={setLevel}
                    equip={equip}
                    setEquip={setEquip}
                    restSeconds={restSeconds}
                    setRestSeconds={setRestSeconds}
                    onGenerateRoutines={(overrideUser) => handleGenerateWeeklyRoutines(undefined, overrideUser)}
                    onUpdateUser={updateUser}
                    periodizationStrategy={periodizationStrategy}
                    setPeriodizationStrategy={handleSelectPeriodizationStrategy}
                    onOpenVolumeBudget={() => setIsBudgetOpen(true)}
                  />
                </SectionErrorBoundary>
              )}

              {/* ABA 2.5: TREINO ATIVO */}
              {activeTab === 'treino_ativo' && activeRoutine && (
                <SectionErrorBoundary sectionName={t.tabActiveWorkout}>
                  <ActiveWorkoutView
                    routine={activeRoutine}
                    workoutItems={workoutItems}
                    logs={logs}
                    history={history}
                    sessions={sessions}
                    onOpenAnalytics={handleOpenAnalytics}
                    startedAt={activeRoutineStartedAt || fallbackStartedAtRef.current}
                    workoutNotes={workoutNotes}
                    onUpdateWorkoutNotes={setWorkoutNotes}
                    onOpenAddExercise={() => setIsAddExerciseOpen(true)}
                    onMoveUp={handleMoveUp}
                    onMoveDown={handleMoveDown}
                    onReorderExercises={handleReorderExercises}
                    onDeleteExercise={handleDeleteExercise}
                    onUpdateLog={handleUpdateLog}
                    onToggleSet={handleToggleSet}
                    onUpdateRest={handleUpdateRest}
                    onOpenWarmup={(name, weight) => setWarmupData({ isOpen: true, name, weight })}
                    onOpenSwap={(idx) =>
                      setSwapData({
                        isOpen: true,
                        index: idx,
                        currentExerciseId: workoutItems[idx].exercise.id,
                        muscleKey: workoutItems[idx].muscleKey,
                      })
                    }
                    onAddSet={handleAddSet}
                    onRemoveSet={handleRemoveSet}
                    onDeleteSet={handleDeleteSet}
                    periodizationStrategy={periodizationStrategy}
                    userFocus={currentUser?.focus}
                    onSelectPeriodizationStrategy={handleSelectPeriodizationStrategy}
                    onFinishSession={() => {
                      setTimerResetKey((k) => k + 1);
                      finishAndSaveSession(() => setActiveTab('inicio'));
                    }}
                    onDiscardSession={() => {
                      setTimerResetKey((k) => k + 1);
                      handleDiscardActiveWorkout(() => setActiveTab('treino'));
                    }}
                    onBackToList={() => setActiveTab('treino')}
                  />
                </SectionErrorBoundary>
              )}

              {/* ABA: PERFIL */}
              {activeTab === 'perfil' && currentUser && (
                <SectionErrorBoundary sectionName={t.tabProfile}>
                  <ProfileView
                    user={currentUser}
                    sessions={sessions}
                    onUpdateUser={updateUser}
                    onLogout={handleLogout}
                    onLockAppNow={() => {
                      markBiometricSessionUnlocked(currentUser.id, false);
                      setIsBiometricLocked(true);
                    }}
                    onOpenVolumeBudget={() => setIsBudgetOpen(true)}
                    onExportBackup={handleExportBackup}
                    onImportBackup={handleImportBackup}
                    onViewSummary={(sess) => openSessionSummary(sess, false)}
                    onClearHistory={clearHistory}
                  />
                </SectionErrorBoundary>
              )}
            </React.Suspense>
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Floating HUD Rest Timer */}
      <RestTimerDock
        initialSeconds={timerRestSeconds}
        triggerKey={timerTriggerKey}
        resetKey={timerResetKey + workoutTimerResetKey}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted(!isMuted)}
        activeExerciseName={activeExerciseName}
        hasBottomNav={activeTab !== 'treino_ativo'}
      />

      {/* Modals */}
      <AuthModal
        isOpen={isAuthOpen}
        onSuccess={handleAuthSuccess}
      />

      {currentUser && isBiometricLocked && !isAuthOpen && (
        <BiometricLockScreen
          user={currentUser}
          onUnlocked={() => setIsBiometricLocked(false)}
          onSwitchAccount={handleLogout}
        />
      )}

      <React.Suspense fallback={null}>

        {currentUser && isBudgetOpen && (
          <VolumeBudgetModal
            isOpen={isBudgetOpen}
            onClose={() => setIsBudgetOpen(false)}
            weeklyBudget={currentUser.weeklyBudget}
            muscleBudgets={currentUser.muscleBudgets}
            onSaveBudgets={handleSaveBudgets}
            userFocus={currentUser.focus}
          />
        )}

        {isAddExerciseOpen && (
          <AddExerciseModal
            isOpen={isAddExerciseOpen}
            onClose={() => setIsAddExerciseOpen(false)}
            onAddExercise={handleAddCustomExercise}
          />
        )}

        {warmupData.isOpen && (
          <WarmupModal
            isOpen={warmupData.isOpen}
            onClose={() => setWarmupData((d) => ({ ...d, isOpen: false }))}
            exerciseName={warmupData.name}
            initialWeight={warmupData.weight}
          />
        )}

        {isHistoryOpen && (
          <HistoryModal
            isOpen={isHistoryOpen}
            onClose={() => setIsHistoryOpen(false)}
            sessions={sessions}
            onViewSummary={(sess) => {
              setIsHistoryOpen(false);
              openSessionSummary(sess, false);
            }}
            onEditSession={(sess) => {
              setIsHistoryOpen(false);
              openSessionSummary(sess, true);
            }}
            onClearHistory={clearHistory}
          />
        )}

        {swapData.isOpen && (
          <SwapExerciseModal
            isOpen={swapData.isOpen}
            onClose={() => setSwapData((d) => ({ ...d, isOpen: false }))}
            targetItemIndex={swapData.index}
            currentExerciseId={swapData.currentExerciseId}
            muscleKey={swapData.muscleKey}
            equipmentFilter={equip}
            onSelectExercise={handleSelectSwapExercise}
          />
        )}

        {summaryModalSession !== null && (
          <WorkoutSummaryModal
            isOpen={summaryModalSession !== null}
            onClose={closeSessionSummary}
            session={summaryModalSession}
            athleteName={currentUser?.name || 'Atleta'}
            previousSessions={sessions}
            onUpdateSession={handleUpdateSession}
            initialEditMode={summaryInitialEditMode}
          />
        )}

        {isAnalyticsOpen && (
          <ExerciseAnalyticsModal
            isOpen={isAnalyticsOpen}
            onClose={() => setIsAnalyticsOpen(false)}
            sessions={sessions}
            initialExerciseName={analyticsExerciseName}
            userId={currentUser?.id}
          />
        )}

        {isMeasurementsOpen && (
          <BodyMeasurementsModal
            isOpen={isMeasurementsOpen}
            onClose={() => setIsMeasurementsOpen(false)}
            user={currentUser}
            measurements={measurements}
            onSaveMeasurement={handleSaveMeasurement}
            onDeleteMeasurement={handleDeleteMeasurement}
          />
        )}

        {isManualWorkoutOpen && (
          <ManualWorkoutModal
            isOpen={isManualWorkoutOpen}
            onClose={() => setIsManualWorkoutOpen(false)}
            onSaveRoutine={handleSaveManualRoutine}
            editingRoutine={editingRoutine}
            existingRoutinesCount={routines.length}
            existingLetters={routines.map((r) => r.letter)}
          />
        )}
      </React.Suspense>
    </div>
  );
}

export default function App() {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  // Detecção e atualização segura do Service Worker unificada com main.tsx (nunca recarrega na primeira instalação nem durante treino ativo)
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    let pendingWorker: ServiceWorker | null = null;
    let pendingReloadAfterWorkout = false;
    let cancelled = false;

    const hasActiveWorkout = () =>
      Boolean((window as unknown as { __meutreinoHasActiveWorkout?: boolean }).__meutreinoHasActiveWorkout);

    const triggerSkipWaiting = (worker: ServiceWorker | null | undefined) => {
      if (!worker || cancelled) return;
      if (hasActiveWorkout()) {
        pendingWorker = worker;
        showToast('Nova versão pronta — será aplicada ao finalizar o treino.');
        return;
      }
      try {
        worker.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        // Fallback caso postMessage falhe
      }
    };

    const handleControllerChange = () => {
      if (!hadController) {
        return;
      }
      if (hasActiveWorkout()) {
        pendingReloadAfterWorkout = true;
        return;
      }
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };

    const handleSwUpdateAvailable = (event: Event) => {
      const reg = (event as CustomEvent<{ registration?: ServiceWorkerRegistration }>)?.detail?.registration;
      if (reg?.waiting) {
        triggerSkipWaiting(reg.waiting);
      }
    };

    const handleActiveWorkoutEnded = () => {
      if (pendingWorker) {
        const w = pendingWorker;
        pendingWorker = null;
        triggerSkipWaiting(w);
      } else if (pendingReloadAfterWorkout && !refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    window.addEventListener('meutreino:sw-update-available', handleSwUpdateAvailable);
    window.addEventListener('meutreino:active-workout-ended', handleActiveWorkoutEnded);

    const swRegPromise = (
      window as Window & { __meutreinoSwRegPromise?: Promise<ServiceWorkerRegistration | null> }
    ).__meutreinoSwRegPromise;

    if (swRegPromise) {
      swRegPromise
        .then((registration) => {
          if (cancelled || !registration) return;
          if (registration.waiting && navigator.serviceWorker.controller) {
            triggerSkipWaiting(registration.waiting);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      window.removeEventListener('meutreino:sw-update-available', handleSwUpdateAvailable);
      window.removeEventListener('meutreino:active-workout-ended', handleActiveWorkoutEnded);
    };
  }, [showToast]);

  return (
    <AuthProvider onShowToast={showToast}>
      <HistoryProvider onShowToast={showToast}>
        <WorkoutProvider onShowToast={showToast}>
          <AppContent toastMessage={toastMessage} showToast={showToast} />
        </WorkoutProvider>
      </HistoryProvider>
    </AuthProvider>
  );
}
