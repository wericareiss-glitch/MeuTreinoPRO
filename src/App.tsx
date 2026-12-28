/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo, useRef, startTransition } from 'react';
import { GeneratedWorkoutRoutine, UserProfile } from './types/workout';
import { safeStorage, bindPersistentStorageGuard } from './utils/storage';
import { createDefaultBudgets } from './utils/auth';
import { markBiometricSessionUnlocked } from './utils/biometricSession';
import { TabType } from './types/navigation';
import { getPersistedTab, persistActiveTab } from './utils/navigationState';
import { useI18n } from './utils/i18n';
import { useTheme } from './utils/theme';
import { showToast } from './utils/toastManager';
import { scheduleIdleViewPrefetch } from './utils/prefetchViews';
import { hasCompletedOnboarding, markOnboardingCompleted } from './utils/onboarding';

import { AuthProvider, useAuth } from './contexts/AuthContext';
import { HistoryProvider, useHistory } from './contexts/HistoryContext';
import { WorkoutProvider, useWorkoutState, useWorkoutActions } from './contexts/WorkoutContext';

import { OfflineIndicator } from './components/OfflineIndicator';
import { SectionErrorBoundary } from './components/SectionErrorBoundary';
import { ToastHost } from './components/common/ToastHost';
import {
  HeaderSlot,
  NavigationTabsSlot,
  ActiveWorkoutBannerSlot,
  HomeViewSlot,
  ActiveWorkoutTabSlot,
  RestTimerSlot,
} from './components/app/AppSlots';
import { EncryptedBackupSheet } from './components/app/EncryptedBackupSheet';
import { useBackupHandlers } from './hooks/useBackupHandlers';
import { useDeepLinks } from './hooks/useDeepLinks';
import { useServiceWorkerUpdates } from './hooks/useServiceWorkerUpdates';
import { installVirtualKeyboardObserver } from './hooks/useVirtualKeyboard';
import { installBackgroundPauseObserver } from './utils/appLifecycle';
import { registerModalBackHandler } from './utils/mobileBackStack';
import { copyTextToClipboard } from './utils/mobileTransfer';
import { soundManager } from './utils/audio';

const AuthModal = React.lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const BiometricLockScreen = React.lazy(() =>
  import('./components/BiometricLockScreen').then((m) => ({ default: m.BiometricLockScreen }))
);
const WorkoutListView = React.lazy(() =>
  import('./components/WorkoutListView').then((m) => ({ default: m.WorkoutListView }))
);
const ProfileView = React.lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const WarmupModal = React.lazy(() =>
  import('./components/WarmupModal').then((m) => ({ default: m.WarmupModal }))
);
const HistoryModal = React.lazy(() =>
  import('./components/HistoryModal').then((m) => ({ default: m.HistoryModal }))
);
const SwapExerciseModal = React.lazy(() =>
  import('./components/SwapExerciseModal').then((m) => ({ default: m.SwapExerciseModal }))
);
const VolumeBudgetModal = React.lazy(() =>
  import('./components/VolumeBudgetModal').then((m) => ({ default: m.VolumeBudgetModal }))
);
const AddExerciseModal = React.lazy(() =>
  import('./components/AddExerciseModal').then((m) => ({ default: m.AddExerciseModal }))
);
const WorkoutSummaryModal = React.lazy(() =>
  import('./components/WorkoutSummaryModal').then((m) => ({ default: m.WorkoutSummaryModal }))
);
const ExerciseAnalyticsModal = React.lazy(() =>
  import('./components/ExerciseAnalyticsModal').then((m) => ({ default: m.ExerciseAnalyticsModal }))
);
const BodyMeasurementsModal = React.lazy(() =>
  import('./components/BodyMeasurementsModal').then((m) => ({ default: m.BodyMeasurementsModal }))
);
const ManualWorkoutModal = React.lazy(() =>
  import('./components/ManualWorkoutModal').then((m) => ({ default: m.ManualWorkoutModal }))
);
const ShareRoutineModal = React.lazy(() =>
  import('./components/ShareRoutineModal').then((m) => ({ default: m.ShareRoutineModal }))
);
const HiitCardioModal = React.lazy(() =>
  import('./components/HiitCardioModal').then((m) => ({ default: m.HiitCardioModal }))
);
const QuickOnboardingModal = React.lazy(() =>
  import('./components/QuickOnboardingModal').then((m) => ({ default: m.QuickOnboardingModal }))
);
const CsvWorkoutImportModal = React.lazy(() =>
  import('./components/CsvWorkoutImportModal').then((m) => ({ default: m.CsvWorkoutImportModal }))
);

function AppContent() {
  const { t, tr } = useI18n();
  useTheme();

  useEffect(() => {
    const cleanupKeyboard = installVirtualKeyboardObserver();
    const cleanupAudio = soundManager.bindLifecycleUnlock();
    const cleanupBackgroundPause = installBackgroundPauseObserver();
    const cleanupPersistentStorage = bindPersistentStorageGuard();
    return () => {
      cleanupKeyboard();
      cleanupAudio();
      cleanupBackgroundPause();
      cleanupPersistentStorage();
    };
  }, []);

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
    handleDeleteSession,
    handleSaveMeasurement,
    handleDeleteMeasurement,
    handleOpenAnalytics,
    clearHistory,
    addCompletedSession,
  } = useHistory();

  const {
    split,
    strategy,
    periodizationStrategy,
    weeklyBudget,
    level,
    equip,
    restSeconds,
    exercisesPerMuscle,
    routines,
    editingRoutine,
    isManualWorkoutOpen,
    activeRoutineId,
    activeRoutine,
    isAddExerciseOpen,
    warmupData,
    swapData,
    isMuted,
    completedSetsByMuscle,
  } = useWorkoutState();

  const {
    setSplit,
    setStrategy,
    setWeeklyBudget,
    setLevel,
    setEquip,
    setRestSeconds,
    setIsManualWorkoutOpen,
    setIsAddExerciseOpen,
    setWarmupData,
    setSwapData,
    setIsMuted,
    getLiveWorkoutSnapshot,
    handleStartWorkout,
    handleDiscardActiveWorkout,
    finishAndSaveSession,
    handleReorderRoutines,
    handleSelectSwapExercise,
    handleAddCustomExercise,
    handleInjectWarmupSets,
    handleSelectPeriodizationStrategy,
    handleGenerateWeeklyRoutines,
    handleGenerateQuickWorkout,
    handleSaveManualRoutine,
    handleDuplicateRoutine,
    handleDeleteRoutine,
    handleOpenCreateManualRoutine,
    handleEditRoutine,
  } = useWorkoutActions();

  const [activeTab, setActiveTabState] = useState<TabType>(() =>
    getPersistedTab(currentUser?.id, !!activeRoutineId)
  );
  const [timerResetKey, setTimerResetKey] = useState(0);
  const [isHiitTimerOpen, setIsHiitTimerOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isOnboardingCsvImportOpen, setIsOnboardingCsvImportOpen] = useState(false);
  const [shareModalState, setShareModalState] = useState<{
    isOpen: boolean;
    routine: GeneratedWorkoutRoutine | null;
    importedRoutine: GeneratedWorkoutRoutine | null;
    mode: 'share' | 'import';
  }>({
    isOpen: false,
    routine: null,
    importedRoutine: null,
    mode: 'share',
  });
  const [pendingUrlImportedRoutine, setPendingUrlImportedRoutine] =
    useState<GeneratedWorkoutRoutine | null>(null);

  const prevUidRef = useRef<string | undefined>(currentUser?.id);
  const currentUserIdRef = useRef<string | undefined>(currentUser?.id);
  currentUserIdRef.current = currentUser?.id;
  const activeRoutineIdRef = useRef<string | null>(activeRoutineId);
  activeRoutineIdRef.current = activeRoutineId;

  const {
    pendingEncryptedBackup,
    backupDecryptPassword,
    setBackupDecryptPassword,
    backupDecryptError,
    isDecryptingBackup,
    resetDecryptState,
    handleExportBackup,
    handleImportBackup,
    handleConfirmDecryptBackup,
  } = useBackupHandlers({
    currentUser,
    split,
    strategy,
    level,
    equip,
    restSeconds,
    weeklyBudget,
    periodizationStrategy,
    exercisesPerMuscle,
    routines,
    measurements,
    activeRoutineId,
    history,
    sessions,
    weeklyCompletedSets,
    getLiveWorkoutSnapshot,
    showToast,
  });

  // Sinaliza ao controlador global do SW se há treino ativo em andamento
  useEffect(() => {
    if (typeof window === 'undefined') return;
    (window as unknown as { __meutreinoHasActiveWorkout?: boolean }).__meutreinoHasActiveWorkout =
      Boolean(activeRoutineId);
    if (!activeRoutineId) {
      window.dispatchEvent(new CustomEvent('meutreino:active-workout-ended'));
    }
  }, [activeRoutineId]);

  // Pré-carrega chunks das abas secundárias em tempo ocioso (respeitando save-data / 2G)
  useEffect(() => {
    if (!currentUser || isAuthOpen || isBiometricLocked) return;
    return scheduleIdleViewPrefetch(Boolean(activeRoutineId));
  }, [currentUser, isAuthOpen, isBiometricLocked, activeRoutineId]);

  const activeTabRef = useRef<TabType>(activeTab);
  activeTabRef.current = activeTab;
  const tabScrollPositionsRef = useRef<Partial<Record<TabType, number>>>({});
  const isFirstTabRenderRef = useRef(true);

  const setActiveTab = useCallback(
    (nextTab: TabType) => {
      if (typeof window !== 'undefined') {
        if (nextTab === activeTabRef.current) {
          if (window.scrollY > 4) {
            tabScrollPositionsRef.current[nextTab] = 0;
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
          return;
        }
        tabScrollPositionsRef.current[activeTabRef.current] = window.scrollY;
      }
      startTransition(() => {
        setActiveTabState(nextTab);
      });
      persistActiveTab(nextTab, currentUser?.id);
    },
    [currentUser?.id]
  );

  // Restaura instantaneamente a posição de rolagem salva ao alternar entre abas
  useEffect(() => {
    if (isFirstTabRenderRef.current) {
      isFirstTabRenderRef.current = false;
      return;
    }
    if (typeof window === 'undefined') return;

    const targetY = tabScrollPositionsRef.current[activeTab] ?? 0;
    let cancelled = false;
    let rafId: number | null = null;
    let attempts = 0;

    const cancelOnUserInteraction = () => {
      cancelled = true;
    };

    window.addEventListener('touchstart', cancelOnUserInteraction, { passive: true, once: true });
    window.addEventListener('wheel', cancelOnUserInteraction, { passive: true, once: true });

    const applyScroll = () => {
      if (cancelled) return;
      try {
        window.scrollTo({ top: targetY, left: 0, behavior: 'instant' as ScrollBehavior });
      } catch {
        window.scrollTo(0, targetY);
      }
      const maxScrollable = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      if (targetY > 0 && maxScrollable < targetY - 12 && attempts < 6) {
        attempts += 1;
        rafId = window.requestAnimationFrame(applyScroll);
      }
    };

    rafId = window.requestAnimationFrame(applyScroll);

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('touchstart', cancelOnUserInteraction);
      window.removeEventListener('wheel', cancelOnUserInteraction);
    };
  }, [activeTab]);

  // Protege o gesto/botão nativo "Voltar" do Android na tela de treino ativo:
  // retorna com segurança à lista de treinos em vez de minimizar ou fechar o app.
  useEffect(() => {
    if (activeTab !== 'treino_ativo' || !activeRoutineId || isAuthOpen || isBiometricLocked) {
      return;
    }
    return registerModalBackHandler(() => {
      setActiveTab('treino');
    });
  }, [activeTab, activeRoutineId, isAuthOpen, isBiometricLocked, setActiveTab]);

  useDeepLinks({
    currentUserIdRef,
    activeRoutineIdRef,
    setActiveTabState,
    setActiveTab,
    onDecodedSharedRoutine: setPendingUrlImportedRoutine,
  });

  useEffect(() => {
    if (!currentUser || !pendingUrlImportedRoutine) return;
    setShareModalState({
      isOpen: true,
      routine: null,
      importedRoutine: pendingUrlImportedRoutine,
      mode: 'import',
    });
    setPendingUrlImportedRoutine(null);
  }, [currentUser, pendingUrlImportedRoutine]);

  // Sync tab when active user switches or logs out
  useEffect(() => {
    if (prevUidRef.current === currentUser?.id) return;
    prevUidRef.current = currentUser?.id;
    tabScrollPositionsRef.current = {};
    setTimerResetKey((k) => k + 1);
    setIsHiitTimerOpen(false);
    setIsOnboardingCsvImportOpen(false);
    resetDecryptState();
    setShareModalState({ isOpen: false, routine: null, importedRoutine: null, mode: 'share' });
    if (!currentUser?.id) {
      setActiveTabState('inicio');
      return;
    }
    const persistedActiveRoutineId = safeStorage.get<string | null>(
      `alex_u_${currentUser.id}_active_routine_id`,
      null
    );
    setActiveTabState(getPersistedTab(currentUser.id, Boolean(persistedActiveRoutineId)));
  }, [currentUser?.id, resetDecryptState]);

  useEffect(() => {
    if (activeTab === 'treino_ativo' && !activeRoutineId) {
      setActiveTab('treino');
    }
  }, [activeTab, activeRoutineId, setActiveTab]);

  useEffect(() => {
    if (!currentUser || isAuthOpen || isBiometricLocked || activeRoutineId) {
      setIsOnboardingOpen(false);
      return;
    }
    if (sessions.length > 0) {
      if (!hasCompletedOnboarding(currentUser.id)) {
        markOnboardingCompleted(currentUser.id);
      }
      setIsOnboardingOpen(false);
      return;
    }
    if (!hasCompletedOnboarding(currentUser.id)) {
      setIsOnboardingOpen(true);
    }
  }, [currentUser, isAuthOpen, isBiometricLocked, activeRoutineId, sessions.length]);

  const existingRoutineLetters = useMemo(() => routines.map((r) => r.letter), [routines]);

  const handleToggleMute = useCallback(() => {
    setIsMuted(!isMuted);
  }, [isMuted, setIsMuted]);

  const handleShare = useCallback(() => {
    const appUrl =
      typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
    const appSummary = tr(
      '⚡ MeuTreino Pro — Planejador e diário de hipertrofia com progressão inteligente de cargas, controle de volume semanal e timer de descanso.',
      '⚡ MeuTreino Pro — Hypertrophy workout planner and log with smart progressive overload, weekly volume tracking, and rest timer.',
      '⚡ MeuTreino Pro — Planificador y diario de hipertrofia con sobrecarga progresiva inteligente, control de volumen semanal y temporizador de descanso.'
    );
    const clipboardText = appUrl ? `${appSummary}\n${appUrl}` : appSummary;

    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator
        .share({
          title: t.common.shareTitle,
          text: appSummary,
          ...(appUrl ? { url: appUrl } : {}),
        })
        .catch(() => {});
    } else {
      void copyTextToClipboard(clipboardText).then((ok) => {
        showToast(ok ? t.copiedToClipboard : t.common.exportError);
      });
    }
  }, [t.common.exportError, t.common.shareTitle, t.copiedToClipboard, tr]);

  const handleOpenProfile = useCallback(() => setActiveTab('perfil'), [setActiveTab]);
  const handleOpenHistory = useCallback(() => setIsHistoryOpen(true), [setIsHistoryOpen]);
  const handleOpenAnalyticsDefault = useCallback(() => handleOpenAnalytics(), [handleOpenAnalytics]);
  const handleOpenMeasurements = useCallback(() => setIsMeasurementsOpen(true), [setIsMeasurementsOpen]);
  const handleOpenBudget = useCallback(() => setIsBudgetOpen(true), [setIsBudgetOpen]);
  const handleResumeActiveWorkout = useCallback(() => setActiveTab('treino_ativo'), [setActiveTab]);
  const handleBackToWorkouts = useCallback(() => setActiveTab('treino'), [setActiveTab]);

  const handleStartRoutineAndNavigate = useCallback(
    (routine: GeneratedWorkoutRoutine) => {
      handleStartWorkout(routine, () => setActiveTab('treino_ativo'));
    },
    [handleStartWorkout, setActiveTab]
  );

  const handleGoToWorkout = useCallback(() => {
    setActiveTab(activeRoutineId ? 'treino_ativo' : 'treino');
  }, [activeRoutineId, setActiveTab]);

  const handleViewSummary = useCallback(
    (sess: (typeof sessions)[number]) => openSessionSummary(sess, false),
    [openSessionSummary]
  );

  const handleEditSummary = useCallback(
    (sess: (typeof sessions)[number]) => openSessionSummary(sess, true),
    [openSessionSummary]
  );

  const handleFinishActiveSession = useCallback(() => {
    setTimerResetKey((k) => k + 1);
    finishAndSaveSession(() => setActiveTab('inicio'));
  }, [finishAndSaveSession, setActiveTab]);

  const handleDiscardSession = useCallback(() => {
    setTimerResetKey((k) => k + 1);
    handleDiscardActiveWorkout(() => setActiveTab('treino'));
  }, [handleDiscardActiveWorkout, setActiveTab]);

  return (
    <div className="min-h-dvh max-w-full w-full bg-theme-app text-theme-body pb-28 md:pb-16 transition-colors duration-200 touch-pan-y">
      <OfflineIndicator userId={currentUser?.id} />

      <HeaderSlot
        user={currentUser}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenProfile={handleOpenProfile}
        onOpenHistory={handleOpenHistory}
        onOpenAnalytics={handleOpenAnalyticsDefault}
        onOpenMeasurements={handleOpenMeasurements}
        onOpenVolumeBudget={handleOpenBudget}
        onShare={handleShare}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        hasActiveWorkout={!!activeRoutineId}
      />

      {activeTab !== 'treino_ativo' && (
        <NavigationTabsSlot
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onLogout={handleLogout}
          sessionsCount={sessions.length}
          hasActiveWorkout={!!activeRoutineId}
        />
      )}

      <main
        className={`w-full max-w-6xl mx-auto min-w-0 touch-pan-y ${
          activeTab === 'treino_ativo'
            ? 'pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-[max(1.5rem,env(safe-area-inset-top))]'
            : 'pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] pt-3 sm:pt-6'
        }`}
      >
        {activeRoutine && activeTab !== 'treino_ativo' && activeTab !== 'inicio' && (
          <ActiveWorkoutBannerSlot
            routineName={activeRoutine.name}
            bannerTitle={t.home.activeWorkoutBannerTitle}
            microcycleOf={t.home.microcycleOf}
            bannerSetsLabel={t.home.activeWorkoutBannerSets}
            resumeLabel={t.home.resumeNow}
            onResume={handleResumeActiveWorkout}
          />
        )}

        <div key={activeTab} className="w-full min-w-0 touch-pan-y animate-tabEnter">
          {activeTab === 'inicio' && (
            <SectionErrorBoundary sectionName={t.tabHome}>
              <HomeViewSlot
                user={currentUser}
                sessions={sessions}
                routines={routines}
                completedSetsByMuscle={completedSetsByMuscle}
                activeRoutineName={activeRoutine?.name}
                onOpenVolumeBudget={handleOpenBudget}
                onStartRoutine={handleStartRoutineAndNavigate}
                onGoToWorkout={handleGoToWorkout}
                onViewSummary={handleViewSummary}
                onEditSession={handleEditSummary}
                onOpenAnalytics={handleOpenAnalyticsDefault}
                onOpenMeasurements={handleOpenMeasurements}
              />
            </SectionErrorBoundary>
          )}

          <React.Suspense
            fallback={
              <div className="space-y-4 py-2 animate-pulse" aria-label={t.common.loading}>
                <div className="h-28 rounded-3xl bg-slate-800/45 border border-slate-800/70" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="h-32 rounded-2xl bg-slate-800/40 border border-slate-800/60" />
                  <div className="h-32 rounded-2xl bg-slate-800/40 border border-slate-800/60" />
                </div>
                <div className="h-24 rounded-2xl bg-slate-800/35 border border-slate-800/50" />
              </div>
            }
          >
            {activeTab === 'treino' && currentUser && (
              <SectionErrorBoundary sectionName={t.tabWorkout}>
                <WorkoutListView
                  user={currentUser}
                  routines={routines}
                  activeRoutineId={activeRoutineId}
                  onStartWorkout={handleStartRoutineAndNavigate}
                  onCreateManualWorkout={handleOpenCreateManualRoutine}
                  onGenerateQuickWorkout={handleGenerateQuickWorkout}
                  onEditRoutine={handleEditRoutine}
                  onDuplicateRoutine={handleDuplicateRoutine}
                  onDeleteRoutine={handleDeleteRoutine}
                  onShareRoutine={(routine) =>
                    setShareModalState({
                      isOpen: true,
                      routine,
                      importedRoutine: null,
                      mode: 'share',
                    })
                  }
                  onReorderRoutines={handleReorderRoutines}
                  onOpenHiitTimer={() => setIsHiitTimerOpen(true)}
                  onOpenImportRoutine={() =>
                    setShareModalState({
                      isOpen: true,
                      routine: null,
                      importedRoutine: null,
                      mode: 'import',
                    })
                  }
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
                  onGenerateRoutines={(overrideUser) =>
                    handleGenerateWeeklyRoutines(undefined, overrideUser)
                  }
                  onUpdateUser={updateUser}
                  periodizationStrategy={periodizationStrategy}
                  setPeriodizationStrategy={handleSelectPeriodizationStrategy}
                  onOpenVolumeBudget={handleOpenBudget}
                />
              </SectionErrorBoundary>
            )}

            {activeTab === 'treino_ativo' && activeRoutine && (
              <SectionErrorBoundary sectionName={t.tabActiveWorkout}>
                <ActiveWorkoutTabSlot
                  routine={activeRoutine}
                  history={history}
                  sessions={sessions}
                  periodizationStrategy={periodizationStrategy}
                  userFocus={currentUser?.focus}
                  isMuted={isMuted}
                  onToggleMute={handleToggleMute}
                  onOpenAnalytics={handleOpenAnalytics}
                  onFinishSession={handleFinishActiveSession}
                  onDiscardSession={handleDiscardSession}
                  onBackToList={handleBackToWorkouts}
                />
              </SectionErrorBoundary>
            )}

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
                  onOpenVolumeBudget={handleOpenBudget}
                  onExportBackup={handleExportBackup}
                  onImportBackup={handleImportBackup}
                  onViewSummary={handleViewSummary}
                  onClearHistory={clearHistory}
                />
              </SectionErrorBoundary>
            )}
          </React.Suspense>
        </div>
      </main>

      <RestTimerSlot
        timerResetKey={timerResetKey}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        hasBottomNav={activeTab !== 'treino_ativo'}
        hasActiveWorkout={!!activeRoutineId}
      />

      {isAuthOpen && (
        <React.Suspense fallback={null}>
          <AuthModal isOpen={isAuthOpen} onSuccess={handleAuthSuccess} />
        </React.Suspense>
      )}

      {currentUser && isBiometricLocked && !isAuthOpen && (
        <React.Suspense fallback={null}>
          <BiometricLockScreen
            user={currentUser}
            onUnlocked={() => setIsBiometricLocked(false)}
            onSwitchAccount={handleLogout}
          />
        </React.Suspense>
      )}

      <EncryptedBackupSheet
        isOpen={pendingEncryptedBackup !== null}
        password={backupDecryptPassword}
        onPasswordChange={setBackupDecryptPassword}
        error={backupDecryptError}
        isDecrypting={isDecryptingBackup}
        onClose={resetDecryptState}
        onSubmit={handleConfirmDecryptBackup}
      />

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
            periodizationStrategy={activeRoutine?.periodizationStrategy || periodizationStrategy}
            defaultRestSeconds={restSeconds}
          />
        )}

        {warmupData.isOpen && (
          <WarmupModal
            isOpen={warmupData.isOpen}
            onClose={() => setWarmupData((d) => ({ ...d, isOpen: false }))}
            exerciseName={warmupData.name}
            initialWeight={warmupData.weight}
            onInjectWarmupSets={
              typeof warmupData.itemIndex === 'number'
                ? (sets) => handleInjectWarmupSets(warmupData.itemIndex!, sets)
                : undefined
            }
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
            onDeleteSession={handleDeleteSession}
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
            athleteWeightKg={currentUser?.weightKg || 75}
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
            existingLetters={existingRoutineLetters}
          />
        )}

        {shareModalState.isOpen && (
          <ShareRoutineModal
            isOpen={shareModalState.isOpen}
            onClose={() =>
              setShareModalState((prev) => ({
                ...prev,
                isOpen: false,
                importedRoutine: null,
              }))
            }
            routineToShare={shareModalState.routine}
            initialImportedRoutine={shareModalState.importedRoutine}
            initialMode={shareModalState.mode}
            existingLetters={existingRoutineLetters}
            onImportRoutine={(imported) => {
              handleSaveManualRoutine(imported);
              setActiveTab('treino');
              showToast(
                tr(
                  `Ficha "${imported.name}" adicionada às suas rotinas!`,
                  `Routine "${imported.name}" added to your workouts!`,
                  `¡Rutina "${imported.name}" añadida a tus entrenos!`
                )
              );
            }}
            onShowToast={showToast}
          />
        )}

        {isHiitTimerOpen && (
          <HiitCardioModal
            isOpen={isHiitTimerOpen}
            onClose={() => setIsHiitTimerOpen(false)}
            onSaveSession={(hiitSession) => {
              addCompletedSession(hiitSession, history, weeklyCompletedSets);
              showToast(
                tr(
                  'Sessão de Cardio & HIIT registrada no histórico!',
                  'Cardio & HIIT session logged to history!',
                  '¡Sesión de Cardio y HIIT guardada en el historial!'
                )
              );
            }}
          />
        )}

        {currentUser && isOnboardingOpen && !isOnboardingCsvImportOpen && (
          <QuickOnboardingModal
            isOpen={isOnboardingOpen && !isOnboardingCsvImportOpen}
            athleteName={currentUser.name || tr('Atleta', 'Athlete', 'Atleta')}
            initialLevel={currentUser.level}
            onOpenCsvImport={() => setIsOnboardingCsvImportOpen(true)}
            onDismiss={() => {
              markOnboardingCompleted(currentUser.id);
              setIsOnboardingOpen(false);
            }}
            onComplete={({ level: chosenLevel, weeklyBudget: chosenBudget, startFirstWorkout }) => {
              markOnboardingCompleted(currentUser.id);
              setIsOnboardingOpen(false);
              const levelOrBudgetChanged =
                chosenLevel !== currentUser.level || chosenBudget !== currentUser.weeklyBudget;
              const updatedMuscleBudgets = levelOrBudgetChanged
                ? createDefaultBudgets(chosenBudget, currentUser.focus || 'balanced')
                : currentUser.muscleBudgets;
              const updatedProfile: UserProfile = {
                ...currentUser,
                level: chosenLevel,
                weeklyBudget: chosenBudget,
                muscleBudgets: updatedMuscleBudgets,
              };
              setLevel(chosenLevel);
              setWeeklyBudget(chosenBudget);
              updateUser(updatedProfile);

              if (levelOrBudgetChanged || routines.length === 0) {
                handleGenerateWeeklyRoutines(undefined, updatedProfile, {
                  replaceExisting: sessions.length === 0,
                  autoStartFirst: startFirstWorkout,
                  onStartNav: () => setActiveTab('treino_ativo'),
                });
                if (!startFirstWorkout) {
                  setActiveTab('treino');
                }
              } else if (startFirstWorkout) {
                const firstReady = routines[0];
                if (firstReady) {
                  handleStartWorkout(firstReady, () => setActiveTab('treino_ativo'));
                }
              }
            }}
          />
        )}

        {currentUser && isOnboardingCsvImportOpen && (
          <CsvWorkoutImportModal
            isOpen={isOnboardingCsvImportOpen}
            onClose={() => setIsOnboardingCsvImportOpen(false)}
            existingSessions={sessions}
            onImported={(count) => {
              if (count > 0) {
                markOnboardingCompleted(currentUser.id);
                setIsOnboardingOpen(false);
              }
            }}
          />
        )}
      </React.Suspense>
    </div>
  );
}

export default function App() {
  useServiceWorkerUpdates(showToast);

  return (
    <AuthProvider onShowToast={showToast}>
      <HistoryProvider onShowToast={showToast}>
        <WorkoutProvider onShowToast={showToast}>
          <ToastHost />
          <AppContent />
        </WorkoutProvider>
      </HistoryProvider>
    </AuthProvider>
  );
}
