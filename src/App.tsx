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
import { motion, AnimatePresence } from 'framer-motion';
import { 
  UserProfile, 
  Exercise, 
  SplitOption,
  WorkoutItem,
  WorkoutLogs,
  WorkoutSessionSummary,
  BodyMeasurement,
  MuscleGroup,
  GenderOption,
  LevelOption,
  FocusOption,
  EquipmentRequirement
} from './types/workout';
import { ToastNotification, ToastOptions } from './types/toast';
import { MUSCLE_NAMES } from './data/exerciseDatabase';
import { safeStorage, safeJsonParse } from './utils/storage';
import { authStorage, ALL_MUSCLE_GROUPS, createDefaultBudgets } from './utils/auth';
import { markBiometricSessionUnlocked } from './utils/biometricAuth';
import {
  MAX_BACKUP_FILE_BYTES,
  EncryptedBackupEnvelope,
  isEncryptedBackupEnvelope,
  encryptBackupJson,
  decryptBackupEnvelope,
} from './utils/backupCrypto';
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
import { ActionSheet } from './components/common/ActionSheet';

import {
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
} from './services/dataIntegritySync';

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
  const [pendingEncryptedBackup, setPendingEncryptedBackup] = useState<EncryptedBackupEnvelope | null>(null);
  const [backupDecryptPassword, setBackupDecryptPassword] = useState('');
  const [backupDecryptError, setBackupDecryptError] = useState<string | null>(null);
  const [isDecryptingBackup, setIsDecryptingBackup] = useState(false);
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

    const plainJson = JSON.stringify(backup, null, 2);
    let outputPayload = plainJson;
    let fileSuffix = '';
    if (password && password.trim()) {
      try {
        outputPayload = await encryptBackupJson(plainJson, password.trim());
        fileSuffix = '_protected';
      } catch {
        showToast(t.common.exportError);
        return;
      }
    }
    const blob = new Blob([outputPayload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alex_team_${currentUser.username}_${new Date().toISOString().slice(0, 10)}${fileSuffix}.json`;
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

  const applyRestoredBackupObject = async (parsed: Record<string, any> | null, uid: string) => {
    if (!currentUser) return;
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

        const isPlainObject = (v: unknown): v is Record<string, any> =>
          Boolean(v && typeof v === 'object' && !Array.isArray(v));
        const clampNum = (val: unknown, min: number, max: number, fallback: number): number => {
          const n = Number(val);
          return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
        };

        const VALID_GENDERS: GenderOption[] = ['male', 'female'];
        const VALID_LEVELS: LevelOption[] = ['beginner', 'intermediate', 'advanced'];
        const VALID_FOCUSES: FocusOption[] = ['glutes', 'strength', 'v_taper', 'balanced'];
        const VALID_SPLITS: SplitOption[] = ['fullbody', 'upper_lower', 'ppl', 'abcde', 'upper', 'lower', 'push', 'pull', 'legs'];
        const VALID_EQUIPS: EquipmentRequirement[] = ['full_gym', 'cables_free', 'dumbbells_only'];

        // Captura IDs locais anteriores para reconciliar tombstones corretamente (evita ressurreição na nuvem)
        const prevRoutineIds = safeStorage.get<any[]>(`alex_u_${uid}_routines`, []).map((r) => r?.id).filter(Boolean) as string[];
        const prevSessionIds = safeStorage.get<any[]>(`alex_u_${uid}_sessions`, []).map((s) => s?.id).filter(Boolean) as string[];
        const prevMeasurementIds = safeStorage.get<any[]>(`alex_u_${uid}_measurements`, []).map((m) => m?.id).filter(Boolean) as string[];
        const existingTombstonesRaw = safeStorage.get<Record<string, Record<string, string>>>(`alex_u_${uid}_deleted_tombstones`, {});
        const nextTombstones: { routines: Record<string, string>; sessions: Record<string, string>; measurements: Record<string, string> } = {
          routines: isPlainObject(existingTombstonesRaw?.routines) ? { ...existingTombstonesRaw.routines } : {},
          sessions: isPlainObject(existingTombstonesRaw?.sessions) ? { ...existingTombstonesRaw.sessions } : {},
          measurements: isPlainObject(existingTombstonesRaw?.measurements) ? { ...existingTombstonesRaw.measurements } : {},
        };

        if (isPlainObject(parsed.user)) {
          const rawHeight = Number(parsed.user.heightM);
          const normalizedHeightInput =
            Number.isFinite(rawHeight) && rawHeight > 0 && rawHeight <= 3
              ? Math.round(rawHeight * 100)
              : parsed.user.heightM;
          const safeGender: GenderOption = VALID_GENDERS.includes(parsed.user.gender)
            ? parsed.user.gender
            : currentUser.gender;
          const safeLevel: LevelOption = VALID_LEVELS.includes(parsed.user.level)
            ? parsed.user.level
            : currentUser.level;
          const safeFocus: FocusOption = VALID_FOCUSES.includes(parsed.user.focus)
            ? parsed.user.focus
            : currentUser.focus;
          const safeSplit: SplitOption = VALID_SPLITS.includes(parsed.user.preferredSplit)
            ? parsed.user.preferredSplit
            : currentUser.preferredSplit;
          const safeWeeklyBudget = Math.round(clampNum(parsed.user.weeklyBudget, 20, 300, currentUser.weeklyBudget || 90));
          const safeMuscleBudgets = (() => {
            const base = createDefaultBudgets(safeWeeklyBudget, safeFocus);
            if (isPlainObject(parsed.user.muscleBudgets)) {
              ALL_MUSCLE_GROUPS.forEach((m) => {
                if (parsed.user.muscleBudgets[m] !== undefined) {
                  base[m] = Math.round(clampNum(parsed.user.muscleBudgets[m], 0, 60, base[m]));
                }
              });
            }
            return base;
          })();
          const restoredUser: UserProfile = {
            ...currentUser,
            name:
              typeof parsed.user.name === 'string' && parsed.user.name.trim()
                ? parsed.user.name.trim().slice(0, 80)
                : currentUser.name,
            weightKg: clampNum(parsed.user.weightKg, 20, 300, currentUser.weightKg || 75),
            heightM: clampNum(normalizedHeightInput, 100, 250, currentUser.heightM || 175),
            age:
              parsed.user.age !== undefined && parsed.user.age !== null && String(parsed.user.age).trim() !== ''
                ? Math.round(clampNum(parsed.user.age, 12, 100, currentUser.age || 28))
                : currentUser.age,
            bodyFatPercent:
              parsed.user.bodyFatPercent !== undefined &&
              parsed.user.bodyFatPercent !== null &&
              String(parsed.user.bodyFatPercent).trim() !== ''
                ? clampNum(parsed.user.bodyFatPercent, 2, 70, 15)
                : currentUser.bodyFatPercent,
            gender: safeGender,
            level: safeLevel,
            focus: safeFocus,
            preferredSplit: safeSplit,
            frequency: Math.round(clampNum(parsed.user.frequency, 1, 7, currentUser.frequency || 4)),
            weeklyBudget: safeWeeklyBudget,
            muscleBudgets: safeMuscleBudgets,
            exercisesPerMuscle: (parsed.user.exercisesPerMuscle === 2 ? 2 : 1) as 1 | 2,
            // Preserva identidade e estado de autenticação da conta ativa (nunca rebaixa conta Google para visitante)
            id: uid,
            username: currentUser.username,
            email: currentUser.email,
            isVisitor: currentUser.isVisitor,
            password: '',
            updatedAt: nowIso,
          };
          authStorage.updateUserPreservingPassword(restoredUser);
        }
        if (isPlainObject(parsed.settings)) {
          if (VALID_SPLITS.includes(parsed.settings.split)) safeStorage.set(`alex_u_${uid}_split`, parsed.settings.split);
          if (typeof parsed.settings.strategy === 'string' && parsed.settings.strategy.trim()) {
            safeStorage.set(`alex_u_${uid}_strategy`, parsed.settings.strategy);
          }
          if (VALID_LEVELS.includes(parsed.settings.level)) safeStorage.set(`alex_u_${uid}_level`, parsed.settings.level);
          if (VALID_EQUIPS.includes(parsed.settings.equip)) safeStorage.set(`alex_u_${uid}_equip`, parsed.settings.equip);
          if (typeof parsed.settings.restSeconds === 'number' && parsed.settings.restSeconds > 0) {
            safeStorage.set(`alex_u_${uid}_rest_seconds`, Math.round(clampNum(parsed.settings.restSeconds, 15, 600, 60)));
          }
          if (typeof parsed.settings.weeklyBudget === 'number' && parsed.settings.weeklyBudget > 0) {
            safeStorage.set(`alex_u_${uid}_weekly_budget`, Math.round(clampNum(parsed.settings.weeklyBudget, 20, 300, 90)));
          }
          if (typeof parsed.settings.exercisesPerMuscle === 'number' && parsed.settings.exercisesPerMuscle > 0) {
            safeStorage.set(`alex_u_${uid}_ex_per_muscle`, parsed.settings.exercisesPerMuscle === 2 ? 2 : 1);
          }
          if (typeof parsed.settings.periodizationStrategy === 'string' && parsed.settings.periodizationStrategy.trim()) {
            safeStorage.set(`alex_u_${uid}_periodization_strategy`, parsed.settings.periodizationStrategy);
          }
        }
        if (Array.isArray(parsed.customExercises)) {
          const validCustom = parsed.customExercises.filter(
            (ex: unknown) => isPlainObject(ex) && typeof ex.id === 'string' && typeof ex.name === 'string'
          );
          safeStorage.set(`alex_u_${uid}_custom_exercises`, validCustom);
        }

        const sanitizeWorkoutLogsMap = (raw: unknown): WorkoutLogs | null => {
          if (!isPlainObject(raw)) return null;
          const clean: WorkoutLogs = {};
          for (const [k, v] of Object.entries(raw)) {
            if (!isPlainObject(v)) continue;
            const w = v.weight !== undefined && v.weight !== null ? String(v.weight).slice(0, 20) : '';
            const r = v.reps !== undefined && v.reps !== null ? String(v.reps).slice(0, 20) : '';
            const ts = typeof v.timestamp === 'number' && Number.isFinite(v.timestamp) ? v.timestamp : undefined;
            clean[k] = {
              weight: w,
              reps: r,
              done: Boolean(v.done),
              ...(ts !== undefined ? { timestamp: ts } : {}),
            };
          }
          return clean;
        };

        const sanitizeWeeklyVolumeMap = (raw: unknown): Record<MuscleGroup, number> | null => {
          if (!isPlainObject(raw)) return null;
          const validSet = new Set<string>(ALL_MUSCLE_GROUPS);
          const clean: Record<string, number> = {};
          let hasAnyValid = false;
          for (const [k, v] of Object.entries(raw)) {
            if (!validSet.has(k)) continue;
            const n = Number(v);
            if (Number.isFinite(n) && n >= 0) {
              clean[k] = Math.min(200, Math.round(n));
              hasAnyValid = true;
            }
          }
          return hasAnyValid || Object.keys(raw).length === 0 ? (clean as Record<MuscleGroup, number>) : null;
        };

        const cleanCurrentLogs = sanitizeWorkoutLogsMap(parsed.currentLogs);
        if (cleanCurrentLogs) {
          safeStorage.set(`alex_u_${uid}_current_logs`, cleanCurrentLogs);
        }

        let restoredRoutines: any[] = [];
        if (Array.isArray(parsed.routines)) {
          restoredRoutines = parsed.routines
            .filter((r: unknown) => isPlainObject(r) && typeof r.id === 'string' && Array.isArray(r.items))
            .map((r: any) => ({ ...r, updatedAt: nowIso }));
          safeStorage.set(`alex_u_${uid}_routines`, restoredRoutines);
          if (restoredRoutines.length > 0) {
            safeStorage.set(`alex_u_${uid}_has_init_routines`, true);
          }
          const restoredRoutineIds = new Set(restoredRoutines.map((r) => r.id));
          restoredRoutineIds.forEach((id) => { delete nextTombstones.routines[id]; });
          prevRoutineIds.forEach((id) => {
            if (!restoredRoutineIds.has(id)) nextTombstones.routines[id] = nowIso;
          });
        }

        let stampedSessions: WorkoutSessionSummary[] = [];
        if (Array.isArray(parsed.sessions)) {
          stampedSessions = parsed.sessions
            .filter((s: unknown) => isPlainObject(s) && typeof s.id === 'string')
            .map((s: any) => ({ ...s, updatedAt: nowIso }))
            .sort((a: any, b: any) => {
              const ta = new Date(a?.date || 0).getTime();
              const tb = new Date(b?.date || 0).getTime();
              return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
            });
          safeStorage.set(`alex_u_${uid}_sessions`, stampedSessions);
          const restoredSessionIds = new Set(stampedSessions.map((s) => s.id));
          restoredSessionIds.forEach((id) => { delete nextTombstones.sessions[id]; });
          prevSessionIds.forEach((id) => {
            if (!restoredSessionIds.has(id)) nextTombstones.sessions[id] = nowIso;
          });
        }

        const cleanHistoryLogs = sanitizeWorkoutLogsMap(parsed.historyLogs);
        if (cleanHistoryLogs && (Object.keys(cleanHistoryLogs).length > 0 || stampedSessions.length === 0)) {
          safeStorage.set(`alex_u_${uid}_history_logs`, cleanHistoryLogs);
        } else if (stampedSessions.length > 0) {
          const rebuiltHistory = rebuildHistoryLogsFromSessions(stampedSessions, restoredRoutines, uid);
          safeStorage.set(`alex_u_${uid}_history_logs`, rebuiltHistory);
        }

        const cleanWeeklyVolume = sanitizeWeeklyVolumeMap(parsed.weeklyVolume);
        if (cleanWeeklyVolume && (Object.keys(cleanWeeklyVolume).length > 0 || stampedSessions.length === 0)) {
          safeStorage.set(`alex_u_${uid}_weekly_volume`, cleanWeeklyVolume);
        } else if (stampedSessions.length > 0) {
          const rebuiltWeekly = recalculateWeeklyVolumeFromSessions(stampedSessions);
          safeStorage.set(`alex_u_${uid}_weekly_volume`, rebuiltWeekly);
        }

        if (Array.isArray(parsed.measurements)) {
          const stampedMeasurements = parsed.measurements
            .filter((m: unknown) => isPlainObject(m) && typeof m.id === 'string')
            .map((m: any) => ({ ...m, updatedAt: nowIso }))
            .sort((a: any, b: any) => {
              const ta = new Date(a?.date || 0).getTime();
              const tb = new Date(b?.date || 0).getTime();
              return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
            });
          safeStorage.set(`alex_u_${uid}_measurements`, stampedMeasurements);
          const restoredMeasurementIds = new Set(stampedMeasurements.map((m: any) => m.id));
          restoredMeasurementIds.forEach((id) => { delete nextTombstones.measurements[id]; });
          prevMeasurementIds.forEach((id) => {
            if (!restoredMeasurementIds.has(id)) nextTombstones.measurements[id] = nowIso;
          });
        }

        safeStorage.set(`alex_u_${uid}_deleted_tombstones`, nextTombstones);

        const validWorkoutItems = Array.isArray(parsed.workoutItems)
          ? parsed.workoutItems.filter((it: unknown) => isPlainObject(it) && isPlainObject(it.exercise))
          : null;
        if (validWorkoutItems) {
          safeStorage.set(`alex_u_${uid}_workout`, validWorkoutItems);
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
        } else if (validWorkoutItems && validWorkoutItems.length > 0 && restoredRoutines.length > 0) {
          // Compatibilidade com backups v4.2 sem activeRoutineId: tenta casar pela lista de exercícios
          const itemExIds = new Set(validWorkoutItems.map((it: any) => it?.exercise?.id).filter(Boolean));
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
          if (!validWorkoutItems || validWorkoutItems.length === 0) {
            safeStorage.set(`alex_u_${uid}_workout`, []);
            if (!cleanCurrentLogs) safeStorage.set(`alex_u_${uid}_current_logs`, {});
          }
        }

        await safeStorage.flush();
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
    const uid = currentUser.id;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parsed = safeJsonParse<Record<string, any>>(
          event.target?.result as string
        );
        if (isEncryptedBackupEnvelope(parsed)) {
          setPendingEncryptedBackup(parsed);
          setBackupDecryptPassword('');
          setBackupDecryptError(null);
          return;
        }
        await applyRestoredBackupObject(parsed, uid);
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
      const plainJson = await decryptBackupEnvelope(pendingEncryptedBackup, backupDecryptPassword);
      const parsed = safeJsonParse<Record<string, any>>(plainJson);
      setPendingEncryptedBackup(null);
      setBackupDecryptPassword('');
      await applyRestoredBackupObject(parsed, currentUser.id);
    } catch (err: any) {
      setBackupDecryptError(
        err?.message ||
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
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            role="status"
            aria-live="polite"
            className="fixed top-[calc(1rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[70] bg-emerald-500 text-slate-950 font-bold text-xs sm:text-sm pl-4 pr-3 py-2.5 rounded-xl shadow-xl shadow-emerald-500/25 border border-emerald-400/50 max-w-[calc(100vw-2rem)] flex items-center gap-3"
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
        {/* Banner Rápido de Retorno ao Treino Ativo (oculto na Home, que já destaca o CTA principal) */}
        {activeRoutine && activeTab !== 'treino_ativo' && activeTab !== 'inicio' && (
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
                  routines={routines}
                  completedSetsByMuscle={completedSetsByMuscle}
                  activeWorkoutMuscles={activeWorkoutMuscles}
                  totalSetsInWorkout={totalSetsInWorkout}
                  totalCompletedSetsInWorkout={totalCompletedSetsInWorkout}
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
        showToast('Nova versão pronta — será aplicada ao finalizar o treino.');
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
