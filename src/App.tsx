/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Zap, 
  ArrowRight,
  Lock
} from 'lucide-react';
import { 
  UserProfile, 
  Exercise, 
  SplitOption,
  WorkoutItem,
  WorkoutLogs,
  WorkoutSessionSummary,
  BodyMeasurement,
  MuscleGroup,
  LevelOption,
  EquipmentRequirement,
  GeneratedWorkoutRoutine,
  PeriodizationStrategy
} from './types/workout';
import { ToastNotification, ToastOptions } from './types/toast';
import { MUSCLE_NAMES } from './data/muscleNames';
import { safeStorage, safeJsonParse } from './utils/storage';
import { authStorage } from './utils/auth';
import { markBiometricSessionUnlocked } from './utils/biometricSession';
import type { EncryptedBackupEnvelope } from './utils/backupCrypto';
const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;
import { getWorkoutSetLog } from './utils/workoutLogKeys';
import { TabType } from './types/navigation';
import { getPersistedTab, persistActiveTab, getTabFromUrlQuery } from './utils/navigationState';
import { useI18n, getCurrentLanguage, pickLang } from './utils/i18n';
import { useTheme } from './utils/theme';

import { AuthProvider, useAuth } from './contexts/AuthContext';
import { HistoryProvider, useHistory } from './contexts/HistoryContext';
import { WorkoutProvider, useWorkoutState, useWorkoutLive, useWorkoutActions } from './contexts/WorkoutContext';

import { Header } from './components/Header';
import { RestTimerDock } from './components/RestTimerDock';
import { NavigationTabs } from './components/NavigationTabs';
import { HomeView } from './components/HomeView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SectionErrorBoundary } from './components/SectionErrorBoundary';
import { ActionSheet } from './components/common/ActionSheet';

const AuthModal = React.lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const BiometricLockScreen = React.lazy(() =>
  import('./components/BiometricLockScreen').then((m) => ({ default: m.BiometricLockScreen }))
);

const WorkoutListView = React.lazy(() =>
  import('./components/WorkoutListView').then((m) => ({ default: m.WorkoutListView }))
);
const ActiveWorkoutView = React.lazy(() =>
  import('./components/ActiveWorkoutView').then((m) => ({ default: m.ActiveWorkoutView }))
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
import { hasCompletedOnboarding, markOnboardingCompleted } from './utils/onboarding';

// Slots isolados para estado de alta frequência do treino ativo (evitam re-renders no AppContent e modais)
const HeaderSlot: React.FC<{
  user: UserProfile | null;
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onOpenProfile: () => void;
  onOpenHistory: () => void;
  onOpenAnalytics: () => void;
  onOpenMeasurements: () => void;
  onOpenVolumeBudget: () => void;
  onShare: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  hasActiveWorkout: boolean;
}> = React.memo((props) => {
  const { totalSetsInWorkout, totalCompletedSetsInWorkout } = useWorkoutLive();
  return (
    <Header
      {...props}
      activeSetsCount={totalSetsInWorkout}
      completedSetsCount={totalCompletedSetsInWorkout}
    />
  );
});

const NavigationTabsSlot: React.FC<{
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onLogout: () => void;
  sessionsCount: number;
  hasActiveWorkout: boolean;
}> = React.memo((props) => {
  const { totalSetsInWorkout, totalCompletedSetsInWorkout } = useWorkoutLive();
  return (
    <NavigationTabs
      {...props}
      activeSetsCount={totalSetsInWorkout}
      completedSetsCount={totalCompletedSetsInWorkout}
    />
  );
});

const ActiveWorkoutBannerSlot: React.FC<{
  routineName: string;
  bannerTitle: string;
  microcycleOf: string;
  bannerSetsLabel: string;
  resumeLabel: string;
  onResume: () => void;
}> = React.memo(({ routineName, bannerTitle, microcycleOf, bannerSetsLabel, resumeLabel, onResume }) => {
  const { totalSetsInWorkout, totalCompletedSetsInWorkout } = useWorkoutLive();
  return (
    <div className="mb-5 px-4 py-3 rounded-2xl bg-[#11192c] border border-amber-400/35 shadow-lg flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
          <Zap className="w-4 h-4 fill-amber-400" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold text-white truncate">
            <span className="truncate">{routineName}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5 flex-wrap">
            <span className="text-amber-300 font-medium">{bannerTitle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">
              {totalCompletedSetsInWorkout} {microcycleOf} {totalSetsInWorkout} {bannerSetsLabel}
            </span>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onResume}
        className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
      >
        <span>{resumeLabel}</span>
        <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
      </button>
    </div>
  );
});

const HomeViewSlot: React.FC<{
  user: UserProfile | null;
  sessions: WorkoutSessionSummary[];
  routines: GeneratedWorkoutRoutine[];
  completedSetsByMuscle: Record<MuscleGroup, number>;
  activeRoutineName?: string;
  onOpenVolumeBudget: () => void;
  onStartRoutine: (routine: GeneratedWorkoutRoutine) => void;
  onGoToWorkout: () => void;
  onViewSummary: (sess: WorkoutSessionSummary) => void;
  onEditSession: (sess: WorkoutSessionSummary) => void;
  onOpenAnalytics: () => void;
  onOpenMeasurements: () => void;
}> = React.memo((props) => {
  const { activeWorkoutMuscles, totalSetsInWorkout, totalCompletedSetsInWorkout } = useWorkoutLive();
  return (
    <HomeView
      {...props}
      activeWorkoutMuscles={activeWorkoutMuscles}
      totalSetsInWorkout={totalSetsInWorkout}
      totalCompletedSetsInWorkout={totalCompletedSetsInWorkout}
    />
  );
});

const ActiveWorkoutTabSlot: React.FC<{
  routine: GeneratedWorkoutRoutine;
  history: WorkoutLogs;
  sessions: WorkoutSessionSummary[];
  periodizationStrategy: PeriodizationStrategy;
  userFocus?: UserProfile['focus'];
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenAnalytics: (exerciseName?: string) => void;
  onFinishSession: () => void;
  onDiscardSession: () => void;
  onBackToList: () => void;
}> = React.memo(({
  routine,
  history,
  sessions,
  periodizationStrategy,
  userFocus,
  isMuted,
  onToggleMute,
  onOpenAnalytics,
  onFinishSession,
  onDiscardSession,
  onBackToList,
}) => {
  const { workoutItems, logs, workoutNotes, activeRoutineStartedAt } = useWorkoutLive();
  const {
    setWorkoutNotes,
    setIsAddExerciseOpen,
    setWarmupData,
    setSwapData,
    handleMoveUp,
    handleMoveDown,
    handleReorderExercises,
    handleDeleteExercise,
    handleUpdateLog,
    handleUpdateSetType,
    handleToggleSuperset,
    handleToggleSet,
    handleUpdateRest,
    handleAddSet,
    handleRemoveSet,
    handleDeleteSet,
    handleSelectPeriodizationStrategy,
  } = useWorkoutActions();

  const fallbackStartedAtRef = useRef<number>(Date.now());
  useEffect(() => {
    fallbackStartedAtRef.current = activeRoutineStartedAt || Date.now();
  }, [routine.id, activeRoutineStartedAt]);

  return (
    <ActiveWorkoutView
      routine={routine}
      workoutItems={workoutItems}
      logs={logs}
      history={history}
      sessions={sessions}
      onOpenAnalytics={onOpenAnalytics}
      startedAt={activeRoutineStartedAt || fallbackStartedAtRef.current}
      workoutNotes={workoutNotes}
      onUpdateWorkoutNotes={setWorkoutNotes}
      onOpenAddExercise={() => setIsAddExerciseOpen(true)}
      onMoveUp={handleMoveUp}
      onMoveDown={handleMoveDown}
      onReorderExercises={handleReorderExercises}
      onDeleteExercise={handleDeleteExercise}
      onUpdateLog={handleUpdateLog}
      onUpdateSetType={handleUpdateSetType}
      onToggleSuperset={handleToggleSuperset}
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
      periodizationStrategy={routine.periodizationStrategy || periodizationStrategy}
      userFocus={userFocus}
      onSelectPeriodizationStrategy={handleSelectPeriodizationStrategy}
      isMuted={isMuted}
      onToggleMute={onToggleMute}
      onFinishSession={onFinishSession}
      onDiscardSession={onDiscardSession}
      onBackToList={onBackToList}
    />
  );
});

const RestTimerSlot: React.FC<{
  timerResetKey: number;
  isMuted: boolean;
  onToggleMute: () => void;
  hasBottomNav: boolean;
}> = React.memo(({ timerResetKey, isMuted, onToggleMute, hasBottomNav }) => {
  const { timerRestSeconds, timerTriggerKey, timerResetKey: workoutTimerResetKey, activeExerciseName } = useWorkoutLive();
  return (
    <RestTimerDock
      initialSeconds={timerRestSeconds}
      triggerKey={timerTriggerKey}
      resetKey={timerResetKey + workoutTimerResetKey}
      isMuted={isMuted}
      onToggleMute={onToggleMute}
      activeExerciseName={activeExerciseName}
      hasBottomNav={hasBottomNav}
    />
  );
});

interface AppContentProps {
  toast: ToastNotification | null;
  dismissToast: () => void;
  showToast: (msg: string, options?: ToastOptions) => void;
}

function AppContent({ toast, dismissToast, showToast }: AppContentProps) {
  const { t, tr } = useI18n();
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
    handleDeleteSession,
    handleSaveMeasurement,
    handleDeleteMeasurement,
    handleOpenAnalytics,
    clearHistory,
    addCompletedSession,
  } = useHistory();

  // Workout Context (somente estado estável + ações — alta frequência isolada em slots dedicados)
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
    setRoutines,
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
    handleSelectPeriodizationStrategy,
    handleGenerateWeeklyRoutines,
    handleGenerateQuickWorkout,
    handleSaveManualRoutine,
    handleDuplicateRoutine,
    handleDeleteRoutine,
    handleOpenCreateManualRoutine,
    handleEditRoutine,
  } = useWorkoutActions();

  // Navigation tab state: 'inicio' | 'treino' | 'treino_ativo' | 'perfil' (persisted across reloads)
  const [activeTab, setActiveTabState] = useState<TabType>(() =>
    getPersistedTab(currentUser?.id, !!activeRoutineId)
  );
  const [timerResetKey, setTimerResetKey] = useState(0);
  const [pendingEncryptedBackup, setPendingEncryptedBackup] = useState<EncryptedBackupEnvelope | null>(null);
  const [backupDecryptPassword, setBackupDecryptPassword] = useState('');
  const [backupDecryptError, setBackupDecryptError] = useState<string | null>(null);
  const [isDecryptingBackup, setIsDecryptingBackup] = useState(false);
  const [isHiitTimerOpen, setIsHiitTimerOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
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
      persistActiveTab(targetTab, currentUserIdRef.current);
      url.searchParams.delete('action');
      shouldReplace = true;
    } else if (urlTab) {
      persistActiveTab(
        urlTab === 'treino_ativo' && !activeRoutineIdRef.current ? 'treino' : urlTab,
        currentUserIdRef.current
      );
      url.searchParams.delete('tab');
      shouldReplace = true;
    }

    const sharedRoutineParam = url.searchParams.get('importRoutine');
    if (sharedRoutineParam) {
      url.searchParams.delete('importRoutine');
      shouldReplace = true;
      void import('./utils/routineShare').then(({ decodeRoutineShareToken }) => {
        const decoded = decodeRoutineShareToken(sharedRoutineParam);
        if (decoded) {
          setPendingUrlImportedRoutine(decoded);
        }
      });
    }

    if (shouldReplace && window.history?.replaceState) {
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  }, []);

  // Abre o preview de importação assim que houver um perfil ativo logado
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
    setIsHiitTimerOpen(false);
    setPendingEncryptedBackup(null);
    setBackupDecryptPassword('');
    setBackupDecryptError(null);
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
  }, [currentUser?.id]);

  // Ensure active tab redirects to treino if active routine is cleared
  useEffect(() => {
    if (activeTab === 'treino_ativo' && !activeRoutineId) {
      setActiveTab('treino');
    }
  }, [activeTab, activeRoutineId, setActiveTab]);

  // Exibe onboarding rápido apenas na primeira experiência de usuários novos sem sessões salvas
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

  // Export and Share Helpers
  const buildExportText = () => {
    const { workoutItems, logs, workoutNotes } = getLiveWorkoutSnapshot();
    if (!workoutItems.length) {
      return tr('Nenhum treino gerado.', 'No workout generated.', 'Ningún entrenamiento generado.');
    }
    const lines = [
      `⚡ *MeuTreino Pro — ${tr('Hipertrofia Individualizada', 'Individualized Hypertrophy', 'Hipertrofia Individualizada')}*`,
      `${tr('Atleta', 'Athlete', 'Atleta')}: ${currentUser?.name || tr('Atleta', 'Athlete', 'Atleta')} | ${tr('Divisão', 'Split', 'División')}: ${split.toUpperCase()}`,
      '',
    ];

    if (workoutNotes.trim()) {
      lines.push(`📝 ${tr('Observações', 'Notes', 'Notas')}: ${workoutNotes.trim()}`);
      lines.push('');
    }

    workoutItems.forEach((item, idx) => {
      const muscleLabel = t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey;
      lines.push(`${idx + 1}. *${item.exercise.name}* (${muscleLabel})`);
      lines.push(`• ${tr('Séries', 'Sets', 'Series')}: ${item.sets} x ${item.reps} | ${tr('Descanso', 'Rest', 'Descanso')}: ${item.rest}s`);
      
      const loggedSets: string[] = [];
      for (let s = 1; s <= item.sets; s++) {
        const entry = getWorkoutSetLog(logs, item, s, workoutItems);
        if (entry?.done) {
          loggedSets.push(`S${s}: ${entry.weight || 0}kg x ${entry.reps || 0}`);
        }
      }
      if (loggedSets.length > 0) {
        lines.push(`• ${tr('Registrado', 'Logged', 'Registrado')}: ${loggedSets.join(' | ')}`);
      }

      lines.push(`• ${tr('Perfil', 'Profile', 'Perfil')}: ${item.exercise.profile} | ${tr('Alvo', 'Target', 'Objetivo')}: ${item.exercise.target}`);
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

  const handleExportBackup = async (password?: string) => {
    if (!currentUser) return;
    const sanitizedUser: UserProfile = {
      ...currentUser,
      password: '',
    };
    const customExercises = safeStorage.get<Exercise[]>(
      `alex_u_${currentUser.id}_custom_exercises`,
      []
    );
    const liveSnapshot = getLiveWorkoutSnapshot();
    const activeRoutineStartedAt =
      liveSnapshot.activeRoutineStartedAt ??
      safeStorage.get<number | null>(`alex_u_${currentUser.id}_active_routine_started_at`, null);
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
      workoutItems: liveSnapshot.workoutItems,
      currentLogs: liveSnapshot.logs,
      historyLogs: history,
      sessions,
      weeklyVolume: weeklyCompletedSets,
      workoutNotes: liveSnapshot.workoutNotes,
    };

    const plainJson = JSON.stringify(backup, null, 2);
    let outputPayload = plainJson;
    let fileSuffix = '';
    if (password && password.trim()) {
      try {
        const { encryptBackupJson } = await import('./utils/backupCrypto');
        outputPayload = await encryptBackupJson(plainJson, password.trim());
        fileSuffix = '_protected';
      } catch {
        showToast(t.common.exportError);
        return;
      }
    }
    const blob = new Blob([outputPayload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const localDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const safeUserSlug = (currentUser.username || 'atleta')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'atleta';
    const a = document.createElement('a');
    a.href = url;
    a.download = `alex_team_${safeUserSlug}_${localDateStr}${fileSuffix}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(
      fileSuffix
        ? tr('Backup criptografado baixado com sucesso!', 'Encrypted backup downloaded!', '¡Respaldo cifrado descargado!')
        : t.backupSuccess
    );
  };

  const applyRestoredBackupObject = async (parsed: unknown) => {
    if (!currentUser) return;
    const { applyRestoredBackup } = await import('./utils/backupRestore');
    await applyRestoredBackup(parsed, currentUser);
    showToast(t.backupRestored);
    window.location.reload();
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file || !currentUser) return;
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      showToast(
        tr(
          'Arquivo de backup muito grande (máximo 5 MB).',
          'Backup file too large (max 5 MB).',
          'Archivo de respaldo demasiado grande (máx. 5 MB).'
        )
      );
      inputEl.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parsed = safeJsonParse<Record<string, unknown>>(
          event.target?.result as string
        );
        const { isEncryptedBackupEnvelope } = await import('./utils/backupCrypto');
        if (isEncryptedBackupEnvelope(parsed)) {
          setPendingEncryptedBackup(parsed);
          setBackupDecryptPassword('');
          setBackupDecryptError(null);
          return;
        }
        await applyRestoredBackupObject(parsed);
      } catch {
        showToast(t.common.importInvalidError);
      } finally {
        inputEl.value = '';
      }
    };
    reader.onerror = () => {
      showToast(t.common.importInvalidError);
      inputEl.value = '';
    };
    reader.readAsText(file);
  };

  const handleConfirmDecryptBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncryptedBackup || !currentUser) return;
    setBackupDecryptError(null);
    setIsDecryptingBackup(true);
    try {
      const { decryptBackupEnvelope } = await import('./utils/backupCrypto');
      const plainJson = await decryptBackupEnvelope(pendingEncryptedBackup, backupDecryptPassword);
      const parsed = safeJsonParse<Record<string, unknown>>(plainJson);
      await applyRestoredBackupObject(parsed);
      setPendingEncryptedBackup(null);
      setBackupDecryptPassword('');
    } catch (err: unknown) {
      setBackupDecryptError(
        (err instanceof Error ? err.message : '') ||
          tr(
            'Senha incorreta ou arquivo de backup inválido.',
            'Incorrect passphrase or invalid backup file.',
            'Contraseña incorrecta o archivo inválido.'
          )
      );
    } finally {
      setIsDecryptingBackup(false);
    }
  };

  return (
    <div className="min-h-dvh max-w-full w-full bg-theme-app text-theme-body pb-28 md:pb-16 transition-colors duration-200 touch-pan-y">
      {/* Toast Notification with safe-area & Undo support */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className="fixed top-[calc(1rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[70] bg-emerald-500 text-slate-950 font-bold text-xs sm:text-sm pl-4 pr-3 py-2.5 rounded-xl shadow-xl shadow-emerald-500/25 border border-emerald-400/50 max-w-[calc(100vw-2rem)] flex items-center gap-3 animate-toastIn"
        >
          <span className="truncate">{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onAction;
                dismissToast();
                fn?.();
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-950/90 hover:bg-slate-950 text-emerald-300 font-black text-xs shrink-0 cursor-pointer active:scale-95 transition-transform"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      {/* Offline Connectivity Notification */}
      <OfflineIndicator userId={currentUser?.id} />

      {/* Header with Unified Desktop Navigation and Fast Tools */}
      <HeaderSlot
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
        hasActiveWorkout={!!activeRoutineId}
      />

      {/* Mobile Bottom Navigation Dock */}
      {activeTab !== 'treino_ativo' && (
        <NavigationTabsSlot
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onLogout={handleLogout}
          sessionsCount={sessions.length}
          hasActiveWorkout={!!activeRoutineId}
        />
      )}

      {/* Main Container */}
      <main
        className={`w-full max-w-6xl mx-auto min-w-0 touch-pan-y ${
          activeTab === 'treino_ativo'
            ? 'px-3 sm:px-6 pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-6'
            : 'px-4 sm:px-6 pt-3 sm:pt-6'
        }`}
      >
        {/* Banner Rápido de Retorno ao Treino Ativo (oculto na Home, que já destaca o CTA principal) */}
        {activeRoutine && activeTab !== 'treino_ativo' && activeTab !== 'inicio' && (
          <ActiveWorkoutBannerSlot
            routineName={activeRoutine.name}
            bannerTitle={t.home.activeWorkoutBannerTitle}
            microcycleOf={t.home.microcycleOf}
            bannerSetsLabel={t.home.activeWorkoutBannerSets}
            resumeLabel={t.home.resumeNow}
            onResume={() => setActiveTab('treino_ativo')}
          />
        )}

        {/* Container Principal com Transição Suave via CSS GPU-composited */}
        <div
          key={activeTab}
          className="w-full min-w-0 touch-pan-y animate-tabEnter"
        >
            {/* ABA 1: INÍCIO */}
            {activeTab === 'inicio' && (
              <SectionErrorBoundary sectionName={t.tabHome}>
                <HomeViewSlot
                  user={currentUser}
                  sessions={sessions}
                  routines={routines}
                  completedSetsByMuscle={completedSetsByMuscle}
                  activeRoutineName={activeRoutine?.name}
                  onOpenVolumeBudget={() => setIsBudgetOpen(true)}
                  onStartRoutine={(routine) => handleStartWorkout(routine, () => setActiveTab('treino_ativo'))}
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
                  <ActiveWorkoutTabSlot
                    routine={activeRoutine}
                    history={history}
                    sessions={sessions}
                    periodizationStrategy={periodizationStrategy}
                    userFocus={currentUser?.focus}
                    isMuted={isMuted}
                    onToggleMute={() => setIsMuted(!isMuted)}
                    onOpenAnalytics={handleOpenAnalytics}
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
        </div>
      </main>

      {/* Floating HUD Rest Timer */}
      <RestTimerSlot
        timerResetKey={timerResetKey}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted(!isMuted)}
        hasBottomNav={activeTab !== 'treino_ativo'}
      />

      {/* Modals */}
      {isAuthOpen && (
        <React.Suspense fallback={null}>
          <AuthModal
            isOpen={isAuthOpen}
            onSuccess={handleAuthSuccess}
          />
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

      {/* Encrypted Backup Passphrase Prompt */}
      <ActionSheet
        isOpen={pendingEncryptedBackup !== null}
        onClose={() => {
          setPendingEncryptedBackup(null);
          setBackupDecryptPassword('');
          setBackupDecryptError(null);
        }}
        title={tr('Restaurar Backup Protegido', 'Restore Encrypted Backup', 'Restaurar Respaldo Cifrado')}
        subtitle={tr('Digite a senha usada ao exportar este arquivo.', 'Enter the passphrase used when exporting this file.', 'Ingresa la contraseña usada al exportar este archivo.')}
        icon={<Lock className="w-5 h-5 text-emerald-400" />}
      >
        <form onSubmit={handleConfirmDecryptBackup} className="space-y-3">
          <div className="relative flex items-center">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3" />
            <input
              type="password"
              autoFocus
              value={backupDecryptPassword}
              onChange={(e) => setBackupDecryptPassword(e.target.value)}
              placeholder={tr('Senha do backup...', 'Backup passphrase...', 'Contraseña del respaldo...')}
              className="w-full bg-[#070b14] border border-slate-700 rounded-xl pl-9 pr-3 py-3 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
          {backupDecryptError && (
            <p className="text-xs text-rose-400 font-semibold">{backupDecryptError}</p>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setPendingEncryptedBackup(null);
                setBackupDecryptPassword('');
                setBackupDecryptError(null);
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={isDecryptingBackup || !backupDecryptPassword.trim()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer"
            >
              {isDecryptingBackup
                ? tr('Desbloqueando...', 'Decrypting...', 'Desbloqueando...')
                : tr('Restaurar Backup', 'Restore Backup', 'Restaurar Respaldo')}
            </button>
          </div>
        </form>
      </ActionSheet>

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
            existingLetters={routines.map((r) => r.letter)}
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

        {currentUser && isOnboardingOpen && (
          <QuickOnboardingModal
            isOpen={isOnboardingOpen}
            athleteName={currentUser.name || tr('Atleta', 'Athlete', 'Atleta')}
            initialLevel={currentUser.level}
            onDismiss={() => {
              markOnboardingCompleted(currentUser.id);
              setIsOnboardingOpen(false);
            }}
            onComplete={({ level: chosenLevel, weeklyBudget: chosenBudget, startFirstWorkout }) => {
              markOnboardingCompleted(currentUser.id);
              setIsOnboardingOpen(false);
              const updatedProfile: UserProfile = {
                ...currentUser,
                level: chosenLevel,
                weeklyBudget: chosenBudget,
              };
              setLevel(chosenLevel);
              setWeeklyBudget(chosenBudget);
              updateUser(updatedProfile);
              if (startFirstWorkout) {
                const firstReady = routines[0];
                if (firstReady) {
                  handleStartWorkout(firstReady, () => setActiveTab('treino_ativo'));
                } else {
                  handleGenerateWeeklyRoutines(undefined, updatedProfile);
                  setActiveTab('treino');
                }
              }
            }}
          />
        )}
      </React.Suspense>
    </div>
  );
}

export default function App() {
  const [toast, setToast] = useState<ToastNotification | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastSeqRef = useRef(0);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback((msg: string, options?: ToastOptions) => {
    const id = ++toastSeqRef.current;
    const duration = options?.durationMs ?? (options?.actionLabel ? 5000 : 2800);
    setToast({
      id,
      message: msg,
      actionLabel: options?.actionLabel,
      onAction: options?.onAction,
    });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
      toastTimerRef.current = null;
    }, duration);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  // Detecção e atualização segura do Service Worker unificada com main.tsx (nunca recarrega na primeira instalação nem durante treino ativo)
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let hadController = Boolean(navigator.serviceWorker.controller);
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
        showToast(
          pickLang(
            getCurrentLanguage(),
            'Nova versão pronta — será aplicada ao finalizar o treino.',
            'New version ready — it will apply once you finish your workout.',
            'Nueva versión lista — se aplicará al finalizar el entrenamiento.'
          )
        );
        return;
      }
      hadController = true;
      try {
        worker.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        // Fallback caso postMessage falhe
      }
    };

    const handleControllerChange = () => {
      if (!hadController) {
        hadController = true;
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
          <AppContent toast={toast} dismissToast={dismissToast} showToast={showToast} />
        </WorkoutProvider>
      </HistoryProvider>
    </AuthProvider>
  );
}
