/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  SplitOption,
  StrategyOption,
  PeriodizationStrategy,
  PERIODIZATION_PHASES,
  LevelOption,
  EquipmentRequirement,
  WorkoutItem,
  WorkoutLogs,
  MuscleGroup,
  Exercise,
  GeneratedWorkoutRoutine,
  UserProfile
} from '../types/workout';
import {
  safeStorage,
  calculateVolumeLoad,
  getStartOfCurrentWeekMs,
  waitForIdbHydration,
  parseDecimalNumber,
} from '../utils/storage';
import { soundManager } from '../utils/audio';
import { generateWeeklyRoutines, generateQuickWorkoutRoutine } from '../utils/routineGenerator';
import { duplicateWorkoutRoutine, insertDuplicatedRoutine } from '../utils/routineDuplication';
import { syncRoutinesToCloud, syncRoutineToCloud, deleteRoutineFromCloud } from '../services/firebase';
import { recordDeletedTombstone } from '../services/dataIntegritySync';
import { MUSCLE_NAMES } from '../data/exerciseDatabase';
import { resolveExerciseMuscleKey } from '../utils/sessionEditor';
import {
  getWorkoutSetLogKey,
  getLegacySetLogKey,
  getWorkoutSetLog,
  findWorkoutItemIndexByLogKey,
} from '../utils/workoutLogKeys';
import { useAuth } from './AuthContext';
import { useHistory } from './HistoryContext';
import { useI18n } from '../utils/i18n';
import { ToastOptions } from '../types/toast';

export interface WorkoutContextType {
  // Config
  split: SplitOption;
  setSplit: (s: SplitOption) => void;
  strategy: StrategyOption;
  setStrategy: (s: StrategyOption) => void;
  periodizationStrategy: PeriodizationStrategy;
  setPeriodizationStrategy: (p: PeriodizationStrategy) => void;
  weeklyBudget: number;
  setWeeklyBudget: (b: number) => void;
  level: LevelOption;
  setLevel: (l: LevelOption) => void;
  equip: EquipmentRequirement;
  setEquip: (e: EquipmentRequirement) => void;
  restSeconds: number;
  setRestSeconds: (s: number) => void;
  exercisesPerMuscle: 1;

  // Routines list
  routines: GeneratedWorkoutRoutine[];
  setRoutines: React.Dispatch<React.SetStateAction<GeneratedWorkoutRoutine[]>>;
  editingRoutine: GeneratedWorkoutRoutine | null;
  setEditingRoutine: (r: GeneratedWorkoutRoutine | null) => void;
  isManualWorkoutOpen: boolean;
  setIsManualWorkoutOpen: (open: boolean) => void;

  // Active workout
  activeRoutineId: string | null;
  activeRoutineStartedAt: number | null;
  activeRoutine: GeneratedWorkoutRoutine | null;
  workoutItems: WorkoutItem[];
  setWorkoutItems: React.Dispatch<React.SetStateAction<WorkoutItem[]>>;
  logs: WorkoutLogs;
  workoutNotes: string;
  setWorkoutNotes: (notes: string) => void;
  isAddExerciseOpen: boolean;
  setIsAddExerciseOpen: (open: boolean) => void;
  warmupData: { isOpen: boolean; name: string; weight: string };
  setWarmupData: React.Dispatch<React.SetStateAction<{ isOpen: boolean; name: string; weight: string }>>;
  swapData: { isOpen: boolean; index: number | null; currentExerciseId: string; muscleKey: string };
  setSwapData: React.Dispatch<React.SetStateAction<{ isOpen: boolean; index: number | null; currentExerciseId: string; muscleKey: string }>>;

  // Rest Timer HUD & Audio
  isMuted: boolean;
  setIsMuted: (m: boolean) => void;
  timerTriggerKey: number;
  timerResetKey: number;
  timerRestSeconds: number;
  activeExerciseName: string | undefined;

  // KPIs & Counts
  completedSetsByMuscle: Record<MuscleGroup, number>;
  totalSetsInWorkout: number;
  totalCompletedSetsInWorkout: number;
  activeWorkoutMuscles: MuscleGroup[];

  // Handlers
  handleStartWorkout: (routine: GeneratedWorkoutRoutine, onStartNav?: () => void) => void;
  handleDiscardActiveWorkout: (onCancelNav?: () => void) => void;
  finishAndSaveSession: (onFinishedNav?: () => void) => void;
  handleUpdateLog: (key: string, field: 'weight' | 'reps', val: string) => void;
  handleToggleSet: (key: string, restSec: number) => void;
  handleAddSet: (itemIndex: number) => void;
  handleRemoveSet: (itemIndex: number) => void;
  handleDeleteSet: (itemIndex: number, targetSetNum: number) => void;
  handleMoveUp: (index: number) => void;
  handleMoveDown: (index: number) => void;
  handleReorderExercises: (fromIndex: number, toIndex: number) => void;
  handleReorderRoutines: (fromIndex: number, toIndex: number) => void;
  handleDeleteExercise: (index: number) => void;
  handleSelectSwapExercise: (index: number, newExercise: Exercise) => void;
  handleAddCustomExercise: (newItem: WorkoutItem) => void;
  handleUpdateRest: (index: number, newRest: number) => void;
  handleSelectPeriodizationStrategy: (phase: PeriodizationStrategy) => void;
  handleGenerateWeeklyRoutines: (forcedSplit?: SplitOption, overrideUser?: UserProfile) => void;
  handleGenerateQuickWorkout: () => void;
  handleShareRoutine: (routine: GeneratedWorkoutRoutine) => void;
  handleSaveManualRoutine: (routine: GeneratedWorkoutRoutine) => void;
  handleDuplicateRoutine: (routine: GeneratedWorkoutRoutine) => GeneratedWorkoutRoutine;
  handleDeleteRoutine: (routineId: string) => void;
  handleOpenCreateManualRoutine: () => void;
  handleEditRoutine: (routine: GeneratedWorkoutRoutine) => void;
}

const WorkoutContext = createContext<WorkoutContextType | undefined>(undefined);

export const WorkoutProvider: React.FC<{
  children: React.ReactNode;
  onShowToast: (msg: string, options?: ToastOptions) => void;
}> = ({ children, onShowToast }) => {
  const { currentUser, updateUser } = useAuth();
  const { sessions, history, addCompletedSession } = useHistory();
  const uid = currentUser?.id;
  // Estado reativo que só iguala `uid` APÓS o commit dos states carregados para este usuário
  const [hydratedUid, setHydratedUid] = useState<string | null>(null);
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const { tr } = useI18n();
  const trRef = useRef(tr);
  trRef.current = tr;

  // Config state
  const [split, setSplit] = useState<SplitOption>(() => {
    if (!uid) return 'upper_lower';
    return safeStorage.get(`alex_u_${uid}_split`, currentUser?.preferredSplit || 'upper_lower');
  });

  const [strategy, setStrategy] = useState<StrategyOption>(() => {
    if (!uid) return 'synergy';
    return safeStorage.get<StrategyOption>(`alex_u_${uid}_strategy`, 'synergy');
  });

  const [periodizationStrategy, setPeriodizationStrategy] = useState<PeriodizationStrategy>(() => {
    if (!uid) return 'hypertrophy';
    return safeStorage.get<PeriodizationStrategy>(
      `alex_u_${uid}_periodization_strategy`,
      currentUser?.periodizationStrategy || (currentUser?.focus === 'strength' ? 'strength' : 'hypertrophy')
    );
  });

  const exercisesPerMuscle: 1 = 1;

  const [weeklyBudget, setWeeklyBudget] = useState<number>(() => {
    if (!uid) return 90;
    return safeStorage.get(`alex_u_${uid}_weekly_budget`, currentUser?.weeklyBudget || 90);
  });

  const [level, setLevel] = useState<LevelOption>(() => {
    if (!uid) return currentUser?.level || 'intermediate';
    return safeStorage.get<LevelOption>(`alex_u_${uid}_level`, currentUser?.level || 'intermediate');
  });
  const [equip, setEquip] = useState<EquipmentRequirement>(() => {
    if (!uid) return currentUser?.equip || 'full_gym';
    return safeStorage.get<EquipmentRequirement>(`alex_u_${uid}_equip`, currentUser?.equip || 'full_gym');
  });
  const [restSeconds, setRestSeconds] = useState<number>(() => {
    if (!uid) return currentUser?.restSeconds || 60;
    return safeStorage.get<number>(`alex_u_${uid}_rest_seconds`, currentUser?.restSeconds || 60);
  });

  // Routines state
  const [routines, setRoutines] = useState<GeneratedWorkoutRoutine[]>(() => {
    if (!uid) return [];
    return safeStorage.get(`alex_u_${uid}_routines`, []);
  });

  const [activeRoutineId, setActiveRoutineId] = useState<string | null>(() => {
    if (!uid) return null;
    return safeStorage.get(`alex_u_${uid}_active_routine_id`, null);
  });

  const [activeRoutineStartedAt, setActiveRoutineStartedAt] = useState<number | null>(() => {
    if (!uid) return null;
    return safeStorage.get(`alex_u_${uid}_active_routine_started_at`, null);
  });

  // Active workout execution
  const [workoutItems, setWorkoutItems] = useState<WorkoutItem[]>(() => {
    if (!uid) return [];
    return safeStorage.get(`alex_u_${uid}_workout`, []);
  });

  const [logs, setLogs] = useState<WorkoutLogs>(() => {
    if (!uid) return {};
    return safeStorage.get(`alex_u_${uid}_current_logs`, {});
  });

  const [workoutNotes, setWorkoutNotes] = useState<string>(() => {
    if (!uid) return '';
    return safeStorage.get(`alex_u_${uid}_workout_notes`, '');
  });

  // Floating Rest Timer & Audio
  const [isMuted, setIsMuted] = useState<boolean>(() => safeStorage.get('alex_muted', false));
  const [timerTriggerKey, setTimerTriggerKey] = useState(0);
  const [timerResetKey, setTimerResetKey] = useState(0);
  const [timerRestSeconds, setTimerRestSeconds] = useState<number>(() => restSeconds || 60);

  // Refs para ler estado mais recente sem disparar efeitos colaterais dentro de updaters do React
  const routinesRef = useRef(routines);
  routinesRef.current = routines;
  const workoutItemsRef = useRef(workoutItems);
  workoutItemsRef.current = workoutItems;
  const logsRef = useRef(logs);
  logsRef.current = logs;
  const workoutNotesRef = useRef(workoutNotes);
  workoutNotesRef.current = workoutNotes;
  const activeRoutineIdRef = useRef(activeRoutineId);
  activeRoutineIdRef.current = activeRoutineId;
  const activeRoutineStartedAtRef = useRef(activeRoutineStartedAt);
  activeRoutineStartedAtRef.current = activeRoutineStartedAt;

  const handleSetWorkoutNotes = useCallback((notes: string) => {
    workoutNotesRef.current = notes;
    setWorkoutNotes(notes);
  }, []);

  // Modals inside workout scope
  const [isAddExerciseOpen, setIsAddExerciseOpen] = useState(false);
  const [warmupData, setWarmupData] = useState<{ isOpen: boolean; name: string; weight: string }>({
    isOpen: false,
    name: '',
    weight: '60',
  });
  const [swapData, setSwapData] = useState<{
    isOpen: boolean;
    index: number | null;
    currentExerciseId: string;
    muscleKey: string;
  }>({
    isOpen: false,
    index: null,
    currentExerciseId: '',
    muscleKey: '',
  });
  const [editingRoutine, setEditingRoutine] = useState<GeneratedWorkoutRoutine | null>(null);
  const [isManualWorkoutOpen, setIsManualWorkoutOpen] = useState(false);

  // Update sound manager mute state and stay synced with external toggles (e.g., JointMobilityModal)
  useEffect(() => {
    soundManager.setMuted(isMuted);
    safeStorage.set('alex_muted', isMuted);
  }, [isMuted]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleMuteChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ muted?: boolean }>).detail;
      if (typeof detail?.muted === 'boolean') {
        setIsMuted((prev) => (prev === detail.muted ? prev : Boolean(detail.muted)));
      }
    };
    window.addEventListener('meutreino:mute-changed', handleMuteChanged);
    return () => window.removeEventListener('meutreino:mute-changed', handleMuteChanged);
  }, []);

  // Synchronize workout state ONLY when active user ID changes (not on every profile field edit)
  useEffect(() => {
    // Fecha todos os modais/editores transitórios ao trocar ou sair de conta
    setIsAddExerciseOpen(false);
    setWarmupData({ isOpen: false, name: '', weight: '60' });
    setSwapData({ isOpen: false, index: null, currentExerciseId: '', muscleKey: '' });
    setEditingRoutine(null);
    setIsManualWorkoutOpen(false);

    const activeUser = currentUserRef.current;
    if (!uid || !activeUser) {
      setHydratedUid(null);
      routinesRef.current = [];
      activeRoutineIdRef.current = null;
      workoutItemsRef.current = [];
      logsRef.current = {};
      setRoutines([]);
      setActiveRoutineId(null);
      setActiveRoutineStartedAt(null);
      setWorkoutItems([]);
      setLogs({});
      setWorkoutNotes('');
      return;
    }

    let cancelled = false;
    setHydratedUid(null);

    const currentUid = uid;
    const defaultSplit: SplitOption = activeUser.preferredSplit || (
      activeUser.focus === 'glutes'
        ? 'lower'
        : activeUser.frequency === 3 || activeUser.frequency === 6
        ? 'ppl'
        : activeUser.frequency === 5
        ? 'abcde'
        : 'upper_lower'
    );

    const applyLoadedUserState = (storedRoutines: GeneratedWorkoutRoutine[]) => {
      if (cancelled) return;
      const resolvedSplit = safeStorage.get(`alex_u_${currentUid}_split`, defaultSplit);
      const resolvedStrategy = safeStorage.get<StrategyOption>(`alex_u_${currentUid}_strategy`, 'synergy');
      const resolvedBudget = safeStorage.get(`alex_u_${currentUid}_weekly_budget`, activeUser.weeklyBudget || 90);
      const resolvedLevel = safeStorage.get<LevelOption>(`alex_u_${currentUid}_level`, activeUser.level || 'beginner');
      const resolvedEquip = safeStorage.get<EquipmentRequirement>(`alex_u_${currentUid}_equip`, activeUser.equip || 'full_gym');
      const resolvedRest = safeStorage.get<number>(`alex_u_${currentUid}_rest_seconds`, activeUser.restSeconds || 60);
      const resolvedPeriodization = safeStorage.get<PeriodizationStrategy>(
        `alex_u_${currentUid}_periodization_strategy`,
        activeUser.periodizationStrategy || (activeUser.focus === 'strength' ? 'strength' : 'hypertrophy')
      );

      setSplit(resolvedSplit);
      setStrategy(resolvedStrategy);
      setWeeklyBudget(resolvedBudget);
      setLevel(resolvedLevel);
      setEquip(resolvedEquip);
      setRestSeconds(resolvedRest);
      setTimerRestSeconds(resolvedRest || 60);
      setPeriodizationStrategy(resolvedPeriodization);

      routinesRef.current = storedRoutines;
      setRoutines(storedRoutines);

      const storedActiveId = safeStorage.get<string | null>(`alex_u_${currentUid}_active_routine_id`, null);
      const validActiveId = storedActiveId && storedRoutines.some((r) => r.id === storedActiveId) ? storedActiveId : null;
      if (validActiveId) {
        const nextItems = safeStorage.get<WorkoutItem[]>(`alex_u_${currentUid}_workout`, []);
        const nextLogs = safeStorage.get<WorkoutLogs>(`alex_u_${currentUid}_current_logs`, {});
        const nextNotes = safeStorage.get<string>(`alex_u_${currentUid}_workout_notes`, '');
        activeRoutineIdRef.current = validActiveId;
        workoutItemsRef.current = nextItems;
        logsRef.current = nextLogs;
        workoutNotesRef.current = nextNotes;
        setActiveRoutineId(validActiveId);
        setActiveRoutineStartedAt(safeStorage.get(`alex_u_${currentUid}_active_routine_started_at`, null));
        setWorkoutItems(nextItems);
        setLogs(nextLogs);
        setWorkoutNotes(nextNotes);
      } else {
        if (storedActiveId) {
          safeStorage.remove(`alex_u_${currentUid}_active_routine_id`);
          safeStorage.remove(`alex_u_${currentUid}_active_routine_started_at`);
        }
        safeStorage.remove(`alex_u_${currentUid}_workout`);
        safeStorage.remove(`alex_u_${currentUid}_current_logs`);
        safeStorage.remove(`alex_u_${currentUid}_workout_notes`);
        activeRoutineIdRef.current = null;
        workoutItemsRef.current = [];
        logsRef.current = {};
        workoutNotesRef.current = '';
        setActiveRoutineId(null);
        setActiveRoutineStartedAt(null);
        setWorkoutItems([]);
        setLogs({});
        setWorkoutNotes('');
      }

      setHydratedUid(currentUid);
    };

    const initialRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${currentUid}_routines`, []);
    const initialHasInit = safeStorage.get<boolean>(`alex_u_${currentUid}_has_init_routines`, false);

    if (initialRoutines.length > 0 || initialHasInit) {
      if (initialRoutines.length > 0 && !initialHasInit) {
        safeStorage.set(`alex_u_${currentUid}_has_init_routines`, true);
      }
      applyLoadedUserState(initialRoutines);
    } else {
      // Aguarda hidratação do IndexedDB antes de assumir que o atleta não possui rotinas salvas
      waitForIdbHydration().then(() => {
        if (cancelled) return;
        let storedRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${currentUid}_routines`, []);
        const hasInit = safeStorage.get<boolean>(`alex_u_${currentUid}_has_init_routines`, false);
        if (storedRoutines.length === 0 && !hasInit) {
          const resolvedSplit = safeStorage.get(`alex_u_${currentUid}_split`, defaultSplit);
          const resolvedStrategy = safeStorage.get<StrategyOption>(`alex_u_${currentUid}_strategy`, 'synergy');
          const resolvedBudget = safeStorage.get(`alex_u_${currentUid}_weekly_budget`, activeUser.weeklyBudget || 90);
          const resolvedLevel = safeStorage.get<LevelOption>(`alex_u_${currentUid}_level`, activeUser.level || 'beginner');
          const resolvedEquip = safeStorage.get<EquipmentRequirement>(`alex_u_${currentUid}_equip`, activeUser.equip || 'full_gym');
          const resolvedRest = safeStorage.get<number>(`alex_u_${currentUid}_rest_seconds`, activeUser.restSeconds || 60);
          const resolvedPeriodization = safeStorage.get<PeriodizationStrategy>(
            `alex_u_${currentUid}_periodization_strategy`,
            activeUser.periodizationStrategy || (activeUser.focus === 'strength' ? 'strength' : 'hypertrophy')
          );

          safeStorage.set(`alex_u_${currentUid}_has_init_routines`, true);
          const nowTs = Date.now();
          const nowIso = new Date(nowTs).toISOString();
          storedRoutines = generateWeeklyRoutines({
            user: activeUser,
            split: resolvedSplit,
            strategy: resolvedStrategy,
            manualWeeklySets: resolvedBudget,
            level: resolvedLevel,
            equip: resolvedEquip,
            restSeconds: resolvedRest,
            periodizationStrategy: resolvedPeriodization,
          }).map((r, idx) => ({
            ...r,
            id: `${r.id}_v1_${nowTs}_${idx}`,
            version: 1,
            createdAt: new Date(nowTs + idx).toISOString(),
            updatedAt: nowIso,
          }));
          safeStorage.set(`alex_u_${currentUid}_routines`, storedRoutines);
        } else if (storedRoutines.length > 0 && !hasInit) {
          safeStorage.set(`alex_u_${currentUid}_has_init_routines`, true);
        }
        applyLoadedUserState(storedRoutines);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [uid]);

  // Mantém preferências de treino sincronizadas quando o perfil é editado (Perfil, Modal de Metas ou Sync Remoto)
  const prevProfilePrefsRef = useRef<{
    uid?: string;
    weeklyBudget?: number;
    level?: LevelOption;
    preferredSplit?: SplitOption;
    equip?: EquipmentRequirement;
    restSeconds?: number;
    periodizationStrategy?: PeriodizationStrategy;
  }>({});

  useEffect(() => {
    if (!uid || !currentUser || hydratedUid !== uid) return;
    const prev = prevProfilePrefsRef.current;
    if (prev.uid !== uid) {
      prevProfilePrefsRef.current = {
        uid,
        weeklyBudget: currentUser.weeklyBudget,
        level: currentUser.level,
        preferredSplit: currentUser.preferredSplit,
        equip: currentUser.equip,
        restSeconds: currentUser.restSeconds,
        periodizationStrategy: currentUser.periodizationStrategy,
      };
      return;
    }

    if (currentUser.weeklyBudget && currentUser.weeklyBudget !== prev.weeklyBudget) {
      setWeeklyBudget(currentUser.weeklyBudget);
    }
    if (currentUser.level && currentUser.level !== prev.level) {
      setLevel(currentUser.level);
    }
    if (currentUser.preferredSplit && currentUser.preferredSplit !== prev.preferredSplit) {
      setSplit(currentUser.preferredSplit);
    }
    if (currentUser.equip && currentUser.equip !== prev.equip) {
      setEquip(currentUser.equip);
    }
    if (currentUser.restSeconds && currentUser.restSeconds !== prev.restSeconds) {
      setRestSeconds(currentUser.restSeconds);
      setTimerRestSeconds(currentUser.restSeconds);
    }
    if (currentUser.periodizationStrategy && currentUser.periodizationStrategy !== prev.periodizationStrategy) {
      setPeriodizationStrategy(currentUser.periodizationStrategy);
    }

    prevProfilePrefsRef.current = {
      uid,
      weeklyBudget: currentUser.weeklyBudget,
      level: currentUser.level,
      preferredSplit: currentUser.preferredSplit,
      equip: currentUser.equip,
      restSeconds: currentUser.restSeconds,
      periodizationStrategy: currentUser.periodizationStrategy,
    };
  }, [
    uid,
    hydratedUid,
    currentUser?.weeklyBudget,
    currentUser?.level,
    currentUser?.preferredSplit,
    currentUser?.equip,
    currentUser?.restSeconds,
    currentUser?.periodizationStrategy,
  ]);

  // Escuta sincronização remota da nuvem e hidratação do IndexedDB (Bug 9)
  useEffect(() => {
    if (!uid) return;
    const handleRemoteSync = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail && detail.userId === uid) {
        if (detail.profile) {
          const p = detail.profile as Partial<UserProfile>;
          if (typeof p.weeklyBudget === 'number' && p.weeklyBudget > 0) setWeeklyBudget(p.weeklyBudget);
          if (p.level) setLevel(p.level);
          if (p.preferredSplit) setSplit(p.preferredSplit);
          if (p.equip) setEquip(p.equip);
          if (typeof p.restSeconds === 'number' && p.restSeconds > 0) {
            setRestSeconds(p.restSeconds);
            setTimerRestSeconds(p.restSeconds);
          }
          if (p.periodizationStrategy) setPeriodizationStrategy(p.periodizationStrategy);
        }

        const syncedRoutines: GeneratedWorkoutRoutine[] = Array.isArray(detail.routines)
          ? detail.routines
          : safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${uid}_routines`, []);
        routinesRef.current = syncedRoutines;
        setRoutines(syncedRoutines);

        // Se a rotina atualmente ativa foi excluída em outro dispositivo ou uma restauração completa solicitou limpeza, limpa o estado órfão
        const currentActiveId = activeRoutineIdRef.current;
        if (detail.clearActiveWorkout || (currentActiveId && !syncedRoutines.some((r) => r.id === currentActiveId))) {
          activeRoutineIdRef.current = null;
          activeRoutineStartedAtRef.current = null;
          workoutItemsRef.current = [];
          logsRef.current = {};
          workoutNotesRef.current = '';
          setActiveRoutineId(null);
          setActiveRoutineStartedAt(null);
          setWorkoutItems([]);
          setLogs({});
          setWorkoutNotes('');
          safeStorage.remove(`alex_u_${uid}_active_routine_id`);
          safeStorage.remove(`alex_u_${uid}_active_routine_started_at`);
          safeStorage.remove(`alex_u_${uid}_workout`);
          safeStorage.remove(`alex_u_${uid}_current_logs`);
          safeStorage.remove(`alex_u_${uid}_workout_notes`);
        }
      }
    };

    const handleIdbHydrated = () => {
      const hydratedRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${uid}_routines`, []);
      if (hydratedRoutines.length > 0) {
        routinesRef.current = hydratedRoutines;
        setRoutines(hydratedRoutines);
      }
      const effectiveRoutines = hydratedRoutines.length > 0 ? hydratedRoutines : routinesRef.current;
      const hydratedActiveId = safeStorage.get<string | null>(`alex_u_${uid}_active_routine_id`, null);
      const hasValidActiveRoutine = Boolean(
        hydratedActiveId && effectiveRoutines.some((r) => r.id === hydratedActiveId)
      );
      if (hasValidActiveRoutine && hydratedActiveId) {
        activeRoutineIdRef.current = hydratedActiveId;
        setActiveRoutineId(hydratedActiveId);
        setActiveRoutineStartedAt(safeStorage.get(`alex_u_${uid}_active_routine_started_at`, null));
        const hydratedWorkout = safeStorage.get<WorkoutItem[]>(`alex_u_${uid}_workout`, []);
        if (hydratedWorkout.length > 0) {
          workoutItemsRef.current = hydratedWorkout;
          setWorkoutItems(hydratedWorkout);
        }
        const hydratedLogs = safeStorage.get<WorkoutLogs>(`alex_u_${uid}_current_logs`, {});
        if (Object.keys(hydratedLogs).length > 0) {
          logsRef.current = hydratedLogs;
          setLogs(hydratedLogs);
        }
        const hydratedNotes = safeStorage.get<string>(`alex_u_${uid}_workout_notes`, '');
        if (hydratedNotes) {
          setWorkoutNotes(hydratedNotes);
        }
      }
    };

    window.addEventListener('meutreino:remote-sync-applied', handleRemoteSync);
    window.addEventListener('meutreino:idb-hydrated', handleIdbHydrated);
    return () => {
      window.removeEventListener('meutreino:remote-sync-applied', handleRemoteSync);
      window.removeEventListener('meutreino:idb-hydrated', handleIdbHydrated);
    };
  }, [uid]);

  // Persist settings (including restSeconds)
  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    safeStorage.set(`alex_u_${uid}_split`, split);
    safeStorage.set(`alex_u_${uid}_strategy`, strategy);
    safeStorage.set(`alex_u_${uid}_ex_per_muscle`, exercisesPerMuscle);
    safeStorage.set(`alex_u_${uid}_weekly_budget`, weeklyBudget);
    safeStorage.set(`alex_u_${uid}_level`, level);
    safeStorage.set(`alex_u_${uid}_equip`, equip);
    safeStorage.set(`alex_u_${uid}_rest_seconds`, restSeconds);
    safeStorage.set(`alex_u_${uid}_periodization_strategy`, periodizationStrategy);
  }, [split, strategy, weeklyBudget, level, equip, restSeconds, periodizationStrategy, uid, hydratedUid]);

  // Persist routines locally (cloud mutations are synced directly per action to avoid blind overwrites & ghost deletions)
  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    safeStorage.set(`alex_u_${uid}_routines`, routines);
  }, [routines, uid, hydratedUid]);

  // Persist active workout items
  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    safeStorage.set(`alex_u_${uid}_workout`, workoutItems);
  }, [workoutItems, uid, hydratedUid]);

  // Persist active logs
  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    safeStorage.set(`alex_u_${uid}_current_logs`, logs);
  }, [logs, uid, hydratedUid]);

  // Persist workout notes
  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    safeStorage.set(`alex_u_${uid}_workout_notes`, workoutNotes);
  }, [workoutNotes, uid, hydratedUid]);

  // Active routine identification (strict match — never fall back to routines[0] if deleted/missing)
  const activeRoutine = useMemo(() => {
    if (!activeRoutineId) return null;
    return routines.find((r) => r.id === activeRoutineId) || null;
  }, [routines, activeRoutineId]);

  // Muscle Volume & Progress KPIs
  const activeWorkoutMuscles = useMemo(() => {
    return Array.from(new Set(workoutItems.map((item) => item.muscleKey))) as MuscleGroup[];
  }, [workoutItems]);

  const completedSetsByMuscle = useMemo(() => {
    const startOfWeekMs = getStartOfCurrentWeekMs();
    const counts: Record<MuscleGroup, number> = {} as Record<MuscleGroup, number>;

    const thisWeekSessions = sessions.filter((s) => new Date(s.date).getTime() >= startOfWeekMs);
    thisWeekSessions.forEach((sess) => {
      sess.completedExercises?.forEach((ex) => {
        const mKey = resolveExerciseMuscleKey(ex);
        if (mKey) {
          counts[mKey] = (counts[mKey] || 0) + (ex.sets?.length || 0);
        }
      });
    });

    workoutItems.forEach((item) => {
      for (let s = 1; s <= item.sets; s++) {
        if (getWorkoutSetLog(logs, item, s, workoutItems)?.done) {
          counts[item.muscleKey] = (counts[item.muscleKey] || 0) + 1;
        }
      }
    });

    return counts;
  }, [sessions, workoutItems, logs]);

  const totalSetsInWorkout = useMemo(() => {
    return workoutItems.reduce((acc, item) => acc + item.sets, 0);
  }, [workoutItems]);

  const totalCompletedSetsInWorkout = useMemo(() => {
    let count = 0;
    workoutItems.forEach((item) => {
      for (let s = 1; s <= item.sets; s++) {
        if (getWorkoutSetLog(logs, item, s, workoutItems)?.done) count++;
      }
    });
    return count;
  }, [workoutItems, logs]);

  const activeExerciseName = useMemo(() => {
    if (!activeRoutine) return undefined;
    const pendingItem =
      workoutItems.find((it) => {
        for (let s = 1; s <= it.sets; s++) {
          if (!getWorkoutSetLog(logs, it, s, workoutItems)?.done) return true;
        }
        return false;
      }) || workoutItems[0];
    return pendingItem?.exercise.name || activeRoutine.name;
  }, [activeRoutine, workoutItems, logs]);

  // Reorder / mutation sync helper (computes outside React state updater to avoid StrictMode side effects)
  const syncActiveRoutineItems = useCallback((updatedItems: WorkoutItem[], nextPhase?: PeriodizationStrategy) => {
    const targetRoutineId = activeRoutineIdRef.current;
    if (!targetRoutineId) return;
    const nowIso = new Date().toISOString();
    let updatedRoutineForCloud: GeneratedWorkoutRoutine | null = null;
    const nextRoutines = routinesRef.current.map((r) => {
      if (r.id !== targetRoutineId) return r;
      const totalDurationSec = updatedItems.reduce(
        (acc, it) => acc + it.sets * (45 + (it.rest || 60)),
        0
      );
      const updatedRoutine: GeneratedWorkoutRoutine = {
        ...r,
        items: updatedItems,
        totalSets: updatedItems.reduce((acc, it) => acc + it.sets, 0),
        estimatedMinutes: Math.max(20, Math.round(totalDurationSec / 60)),
        ...(nextPhase ? { periodizationStrategy: nextPhase } : {}),
        version: (r.version || 1) + 1,
        updatedAt: nowIso,
      };
      updatedRoutineForCloud = updatedRoutine;
      return updatedRoutine;
    });
    routinesRef.current = nextRoutines;
    setRoutines(nextRoutines);
    if (uid) {
      safeStorage.set(`alex_u_${uid}_routines`, nextRoutines);
      if (currentUserRef.current && !currentUserRef.current.isVisitor && updatedRoutineForCloud) {
        syncRoutineToCloud(uid, updatedRoutineForCloud).catch(() => {});
      }
    }
  }, [uid]);

  // Workout execution handlers
  const handleStartWorkout = useCallback((routine: GeneratedWorkoutRoutine, onStartNav?: () => void) => {
    if (!uid) return;
    const now = Date.now();
    activeRoutineIdRef.current = routine.id;
    workoutItemsRef.current = routine.items;
    logsRef.current = {};
    workoutNotesRef.current = '';
    setActiveRoutineId(routine.id);
    setActiveRoutineStartedAt(now);
    setWorkoutItems(routine.items);
    setLogs({});
    setWorkoutNotes('');
    setTimerResetKey((prev) => prev + 1);
    safeStorage.set(`alex_u_${uid}_active_routine_id`, routine.id);
    safeStorage.set(`alex_u_${uid}_active_routine_started_at`, now);
    safeStorage.set(`alex_u_${uid}_workout`, routine.items);
    safeStorage.set(`alex_u_${uid}_current_logs`, {});
    safeStorage.remove(`alex_u_${uid}_workout_notes`);
    onShowToast(
      trRef.current(
        `Treino ${routine.letter} iniciado! Bom treino!`,
        `Workout ${routine.letter} started! Have a great session!`,
        `¡Entreno ${routine.letter} iniciado! ¡Buen entrenamiento!`
      )
    );
    onStartNav?.();
  }, [uid, onShowToast]);

  const handleDiscardActiveWorkout = useCallback((onCancelNav?: () => void) => {
    if (!uid) return;
    activeRoutineIdRef.current = null;
    activeRoutineStartedAtRef.current = null;
    workoutItemsRef.current = [];
    logsRef.current = {};
    workoutNotesRef.current = '';
    setActiveRoutineId(null);
    setActiveRoutineStartedAt(null);
    setWorkoutItems([]);
    setLogs({});
    setWorkoutNotes('');
    setTimerResetKey((prev) => prev + 1);
    safeStorage.remove(`alex_u_${uid}_active_routine_id`);
    safeStorage.remove(`alex_u_${uid}_active_routine_started_at`);
    safeStorage.remove(`alex_u_${uid}_workout`);
    safeStorage.remove(`alex_u_${uid}_current_logs`);
    safeStorage.remove(`alex_u_${uid}_workout_notes`);
    onShowToast(
      trRef.current(
        'Treino em andamento cancelado.',
        'Active workout discarded.',
        'Entrenamiento en curso cancelado.'
      )
    );
    onCancelNav?.();
  }, [uid, onShowToast]);

  const finishAndSaveSession = useCallback((onFinishedNav?: () => void) => {
    if (!uid) return;
    const storedLogs = safeStorage.get<WorkoutLogs>(`alex_u_${uid}_current_logs`, {});
    const currentWorkoutItems = workoutItemsRef.current;
    const currentLogs = logsRef.current;

    // Considera SOMENTE as séries pertencentes aos exercícios ativos do treino atual,
    // usando chave única por item para suportar exercícios repetidos na mesma sessão.
    const completedLogsByItemKey: WorkoutLogs = {};
    const historyPatchByExerciseKey: WorkoutLogs = {};
    currentWorkoutItems.forEach((item) => {
      for (let s = 1; s <= item.sets; s++) {
        const itemKey = getWorkoutSetLogKey(item, s);
        const histKey = getLegacySetLogKey(item.exercise.id, s);
        const liveLog = getWorkoutSetLog(currentLogs, item, s, currentWorkoutItems);
        const fallbackLog = getWorkoutSetLog(storedLogs, item, s, currentWorkoutItems);
        const resolved = liveLog !== undefined ? { ...liveLog } : fallbackLog ? { ...fallbackLog } : undefined;
        if (!resolved) continue;

        if (!resolved.done && parseDecimalNumber(resolved.weight) > 0) {
          const repsVal = parseInt(resolved.reps, 10) || parseInt(item.reps, 10) || 10;
          const autoDone = { ...resolved, reps: repsVal.toString(), done: true };
          completedLogsByItemKey[itemKey] = autoDone;
          historyPatchByExerciseKey[histKey] = autoDone;
        } else if (resolved.done) {
          completedLogsByItemKey[itemKey] = resolved;
          historyPatchByExerciseKey[histKey] = resolved;
        }
      }
    });

    const completedKeys = Object.keys(completedLogsByItemKey);
    if (completedKeys.length === 0) {
      soundManager.vibrate([80, 50, 80]);
      onShowToast(
        trRef.current(
          'Preencha ao menos uma série com carga e repetições antes de salvar a sessão.',
          'Fill in at least one set with weight and reps before saving the session.',
          'Completa al menos una serie con peso y repeticiones antes de guardar la sesión.'
        )
      );
      return;
    }

    const totalVolumeLoad = calculateVolumeLoad(completedLogsByItemKey);

    const completedExercisesSummary = currentWorkoutItems
      .map((item) => {
        const itemSets: { weight: number; reps: number }[] = [];
        for (let s = 1; s <= item.sets; s++) {
          const itemKey = getWorkoutSetLogKey(item, s);
          if (completedLogsByItemKey[itemKey]?.done) {
            itemSets.push({
              weight: parseDecimalNumber(completedLogsByItemKey[itemKey].weight) || 0,
              reps: parseInt(completedLogsByItemKey[itemKey].reps, 10) || 0,
            });
          }
        }
        return {
          exerciseId: item.exercise.id,
          name: item.exercise.name,
          muscleKey: item.muscleKey,
          muscleGroup: MUSCLE_NAMES[item.muscleKey],
          sets: itemSets,
        };
      })
      .filter((ex) => ex.sets.length > 0);

    const actualTotalSets = completedExercisesSummary.reduce((acc, ex) => acc + ex.sets.length, 0);

    const resolvedSplitName = activeRoutine
      ? `${activeRoutine.letter} — ${activeRoutine.name}`
      : split.toUpperCase();

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const startedAtMs = activeRoutineStartedAtRef.current;
    const computedDurationMinutes =
      typeof startedAtMs === 'number' && Number.isFinite(startedAtMs) && startedAtMs > 0 && nowMs >= startedAtMs
        ? Math.max(1, Math.min(1440, Math.round((nowMs - startedAtMs) / 60000)))
        : undefined;
    const resolvedNotes = (workoutNotesRef.current || '').trim();
    const newSession = {
      id: `session_${nowMs}`,
      date: nowIso,
      updatedAt: nowIso,
      splitName: resolvedSplitName,
      routineId: activeRoutine?.id || activeRoutineIdRef.current || undefined,
      durationMinutes: computedDurationMinutes,
      totalSets: actualTotalSets,
      totalVolumeLoadKg: totalVolumeLoad,
      notes: resolvedNotes || undefined,
      completedExercises: completedExercisesSummary,
    };

    // Mescla SOMENTE séries efetivamente concluídas usando chave por exerciseId no histórico inter-sessões
    const updatedHistory = { ...history, ...historyPatchByExerciseKey };

    // Recalcula volume semanal incluindo as séries auto-concluídas nesta sessão
    const startOfWeekMs = getStartOfCurrentWeekMs();
    const newWeeklyVolume: Record<MuscleGroup, number> = {} as Record<MuscleGroup, number>;
    [newSession, ...sessions].forEach((sess) => {
      if (new Date(sess.date).getTime() < startOfWeekMs) return;
      sess.completedExercises?.forEach((ex) => {
        const mKey = resolveExerciseMuscleKey(ex);
        if (mKey) {
          newWeeklyVolume[mKey] = (newWeeklyVolume[mKey] || 0) + (ex.sets?.length || 0);
        }
      });
    });

    addCompletedSession(newSession, updatedHistory, newWeeklyVolume);

    activeRoutineIdRef.current = null;
    workoutItemsRef.current = [];
    logsRef.current = {};
    workoutNotesRef.current = '';
    setActiveRoutineId(null);
    setActiveRoutineStartedAt(null);
    setWorkoutItems([]);
    setLogs({});
    setWorkoutNotes('');
    setTimerResetKey((prev) => prev + 1);
    safeStorage.remove(`alex_u_${uid}_active_routine_id`);
    safeStorage.remove(`alex_u_${uid}_active_routine_started_at`);
    safeStorage.remove(`alex_u_${uid}_workout`);
    safeStorage.remove(`alex_u_${uid}_current_logs`);
    safeStorage.remove(`alex_u_${uid}_workout_notes`);

    soundManager.playCelebration();
    soundManager.vibrate([100, 60, 120, 60, 250]);
    onShowToast(
      trRef.current(
        `🏆 Parabéns! Sessão Concluída — Volume: ${totalVolumeLoad.toLocaleString()} kg.`,
        `🏆 Congrats! Session Complete — Volume: ${totalVolumeLoad.toLocaleString()} kg.`,
        `🏆 ¡Felicidades! Sesión Completada — Volumen: ${totalVolumeLoad.toLocaleString()} kg.`
      )
    );

    onFinishedNav?.();
  }, [uid, activeRoutine, split, history, sessions, addCompletedSession, onShowToast]);

  const handleUpdateLog = useCallback((key: string, field: 'weight' | 'reps', val: string) => {
    const prev = logsRef.current;
    const matchIdx = findWorkoutItemIndexByLogKey(workoutItemsRef.current, key);
    const matchItem = matchIdx >= 0 ? workoutItemsRef.current[matchIdx] : undefined;
    const lastUnderscore = key.lastIndexOf('_');
    const setNum = lastUnderscore > 0 ? parseInt(key.slice(lastUnderscore + 1), 10) : NaN;
    const legacyKey =
      matchItem && Number.isFinite(setNum) ? getLegacySetLogKey(matchItem.exercise.id, setNum) : null;
    const hasDuplicateExercise = Boolean(
      matchItem &&
        workoutItemsRef.current.some((it, i) => i !== matchIdx && it.exercise.id === matchItem.exercise.id)
    );

    const current =
      prev[key] ??
      (legacyKey && !hasDuplicateExercise ? prev[legacyKey] : undefined) ??
      { weight: '', reps: '', done: false };
    const updated = { ...current, [field]: val };
    const next: WorkoutLogs = {
      ...prev,
      [key]: updated,
    };
    if (legacyKey && legacyKey !== key && !hasDuplicateExercise && legacyKey in next) {
      delete next[legacyKey];
    }
    logsRef.current = next;
    setLogs(next);
  }, []);

  const handleToggleSet = useCallback((key: string, restSec?: number) => {
    const prevLogs = logsRef.current;
    const matchIdx = findWorkoutItemIndexByLogKey(workoutItemsRef.current, key);
    const matchItem = matchIdx >= 0 ? workoutItemsRef.current[matchIdx] : undefined;
    const lastUnderscore = key.lastIndexOf('_');
    const setNum = lastUnderscore > 0 ? parseInt(key.slice(lastUnderscore + 1), 10) : NaN;
    const legacyKey =
      matchItem && Number.isFinite(setNum) ? getLegacySetLogKey(matchItem.exercise.id, setNum) : null;
    const hasDuplicateExercise = Boolean(
      matchItem &&
        workoutItemsRef.current.some((it, i) => i !== matchIdx && it.exercise.id === matchItem.exercise.id)
    );

    const resolvedCurrent =
      prevLogs[key] ??
      (legacyKey && !hasDuplicateExercise ? prevLogs[legacyKey] : undefined) ??
      { weight: '', reps: '', done: false };
    const nextDone = !resolvedCurrent.done;

    const nextEntry = {
      ...resolvedCurrent,
      done: nextDone,
      timestamp: Date.now(),
    };
    const nextLogs: WorkoutLogs = {
      ...prevLogs,
      [key]: nextEntry,
    };
    if (legacyKey && legacyKey !== key && !hasDuplicateExercise && legacyKey in nextLogs) {
      delete nextLogs[legacyKey];
    }
    logsRef.current = nextLogs;
    setLogs(nextLogs);

    if (nextDone) {
      const restDuration = restSec && restSec > 0 ? restSec : (matchItem?.rest || restSeconds || 60);
      setTimerRestSeconds(restDuration);
      setTimerTriggerKey((prevKey) => prevKey + 1);
    }
  }, [restSeconds]);

  const handleAddSet = useCallback((itemIndex: number) => {
    const prev = workoutItemsRef.current;
    if (!prev[itemIndex]) return;
    const copy = [...prev];
    copy[itemIndex] = { ...copy[itemIndex], sets: copy[itemIndex].sets + 1 };
    workoutItemsRef.current = copy;
    setWorkoutItems(copy);
    syncActiveRoutineItems(copy);
    onShowToast(trRef.current('Série adicional adicionada.', 'Extra set added.', 'Serie adicional agregada.'));
  }, [syncActiveRoutineItems, onShowToast]);

  const handleRemoveSet = useCallback((itemIndex: number) => {
    const prev = workoutItemsRef.current;
    const target = prev[itemIndex];
    if (!target || target.sets <= 1) return;

    const removedItemKey = getWorkoutSetLogKey(target, target.sets);
    const removedLegacyKey = getLegacySetLogKey(target.exercise.id, target.sets);
    const hasDuplicateExercise = prev.some((it, i) => i !== itemIndex && it.exercise.id === target.exercise.id);
    if (removedItemKey in logsRef.current || (!hasDuplicateExercise && removedLegacyKey in logsRef.current)) {
      const nextLogs = { ...logsRef.current };
      delete nextLogs[removedItemKey];
      if (!hasDuplicateExercise) {
        delete nextLogs[removedLegacyKey];
      }
      logsRef.current = nextLogs;
      setLogs(nextLogs);
    }

    const copy = [...prev];
    copy[itemIndex] = { ...target, sets: target.sets - 1 };
    workoutItemsRef.current = copy;
    setWorkoutItems(copy);
    syncActiveRoutineItems(copy);
  }, [syncActiveRoutineItems]);

  const handleDeleteSet = useCallback((itemIndex: number, targetSetNum: number) => {
    const prev = workoutItemsRef.current;
    const target = prev[itemIndex];
    if (!target || target.sets <= 1) return;
    const totalSets = target.sets;
    const hasDuplicateExercise = prev.some((it, i) => i !== itemIndex && it.exercise.id === target.exercise.id);
    const routineSnapshotId = activeRoutineIdRef.current;
    const targetItemId = target.id;

    // Captura somente o log da série excluída para restaurar de forma cirúrgica sem perder edições feitas em outros exercícios
    const prevLogs = { ...logsRef.current };
    const deletedPrimaryKey = getWorkoutSetLogKey(target, targetSetNum);
    const deletedSetLog =
      prevLogs[deletedPrimaryKey] ??
      (!hasDuplicateExercise ? prevLogs[getLegacySetLogKey(target.exercise.id, targetSetNum)] : undefined);
    const deletedSetLogCopy = deletedSetLog ? { ...deletedSetLog } : undefined;

    // Desloca TODOS os campos (weight, reps, done, timestamp) das séries posteriores e limpa a última chave
    const nextLogs: WorkoutLogs = { ...prevLogs };
    for (let s = targetSetNum; s < totalSets; s++) {
      const fromItemKey = getWorkoutSetLogKey(target, s + 1);
      const toItemKey = getWorkoutSetLogKey(target, s);
      const resolvedNext = prevLogs[fromItemKey] ?? (!hasDuplicateExercise ? prevLogs[getLegacySetLogKey(target.exercise.id, s + 1)] : undefined);
      if (resolvedNext) {
        nextLogs[toItemKey] = { ...resolvedNext };
      } else {
        delete nextLogs[toItemKey];
      }
      if (!hasDuplicateExercise) {
        delete nextLogs[getLegacySetLogKey(target.exercise.id, s)];
      }
    }
    delete nextLogs[getWorkoutSetLogKey(target, totalSets)];
    if (!hasDuplicateExercise) {
      delete nextLogs[getLegacySetLogKey(target.exercise.id, totalSets)];
    }
    logsRef.current = nextLogs;
    setLogs(nextLogs);

    const copy = [...prev];
    copy[itemIndex] = { ...target, sets: totalSets - 1 };
    workoutItemsRef.current = copy;
    setWorkoutItems(copy);
    syncActiveRoutineItems(copy);
    soundManager.vibrate(25);
    let undoApplied = false;
    onShowToast(trRef.current('Série removida.', 'Set removed.', 'Serie eliminada.'), {
      actionLabel: trRef.current('Desfazer', 'Undo', 'Deshacer'),
      durationMs: 5000,
      onAction: () => {
        if (undoApplied || activeRoutineIdRef.current !== routineSnapshotId) return;
        const currentItems = workoutItemsRef.current;
        const currentIdx = currentItems.findIndex((it) => it.id === targetItemId);
        if (currentIdx === -1) return;
        undoApplied = true;

        const currentTarget = currentItems[currentIdx];
        const currentTotalSets = currentTarget.sets;
        const restorePos = Math.min(Math.max(1, targetSetNum), currentTotalSets + 1);

        const mergedLogs: WorkoutLogs = { ...logsRef.current };
        for (let s = currentTotalSets; s >= restorePos; s--) {
          const fromKey = getWorkoutSetLogKey(currentTarget, s);
          const toKey = getWorkoutSetLogKey(currentTarget, s + 1);
          if (mergedLogs[fromKey]) {
            mergedLogs[toKey] = { ...mergedLogs[fromKey] };
          } else {
            delete mergedLogs[toKey];
          }
        }
        const restoreKey = getWorkoutSetLogKey(currentTarget, restorePos);
        if (deletedSetLogCopy) {
          mergedLogs[restoreKey] = { ...deletedSetLogCopy };
        } else {
          delete mergedLogs[restoreKey];
        }

        const restoredItems = [...currentItems];
        restoredItems[currentIdx] = { ...currentTarget, sets: currentTotalSets + 1 };

        workoutItemsRef.current = restoredItems;
        setWorkoutItems(restoredItems);
        logsRef.current = mergedLogs;
        setLogs(mergedLogs);
        syncActiveRoutineItems(restoredItems);
        soundManager.vibrate(15);
      },
    });
  }, [syncActiveRoutineItems, onShowToast]);

  const handleMoveUp = useCallback((index: number) => {
    const prev = workoutItemsRef.current;
    if (index <= 0 || index >= prev.length) return;
    const copy = [...prev];
    const temp = copy[index];
    copy[index] = copy[index - 1];
    copy[index - 1] = temp;
    workoutItemsRef.current = copy;
    setWorkoutItems(copy);
    syncActiveRoutineItems(copy);
  }, [syncActiveRoutineItems]);

  const handleMoveDown = useCallback((index: number) => {
    const prev = workoutItemsRef.current;
    if (index < 0 || index >= prev.length - 1) return;
    const copy = [...prev];
    const temp = copy[index];
    copy[index] = copy[index + 1];
    copy[index + 1] = temp;
    workoutItemsRef.current = copy;
    setWorkoutItems(copy);
    syncActiveRoutineItems(copy);
  }, [syncActiveRoutineItems]);

  const handleReorderExercises = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    const prev = workoutItemsRef.current;
    if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) return;
    const copy = [...prev];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);
    workoutItemsRef.current = copy;
    setWorkoutItems(copy);
    syncActiveRoutineItems(copy);
    onShowToast(
      trRef.current(
        'Ordem dos exercícios atualizada!',
        'Exercise order updated!',
        '¡Orden de los ejercicios actualizado!'
      )
    );
  }, [syncActiveRoutineItems, onShowToast]);

  const handleReorderRoutines = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    const prev = routinesRef.current;
    if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) return;
    const copy = [...prev];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);
    const nowIso = new Date().toISOString();
    const stamped = copy.map((r, idx) => {
      const orderChanged = r.order !== idx;
      return {
        ...r,
        order: idx,
        version: orderChanged ? (r.version || 1) + 1 : (r.version || 1),
        updatedAt: orderChanged ? nowIso : (r.updatedAt || nowIso),
      };
    });
    routinesRef.current = stamped;
    setRoutines(stamped);
    if (uid) {
      safeStorage.set(`alex_u_${uid}_routines`, stamped);
      if (currentUserRef.current && !currentUserRef.current.isVisitor) {
        syncRoutinesToCloud(uid, stamped).catch(() => {});
      }
    }
    onShowToast(
      trRef.current(
        'Ordem dos treinos atualizada!',
        'Workout order updated!',
        '¡Orden de los entrenamientos actualizado!'
      )
    );
  }, [uid, onShowToast]);

  const handleDeleteExercise = useCallback((index: number) => {
    const prev = workoutItemsRef.current;
    if (index < 0 || index >= prev.length) return;
    const removed = prev[index];
    const routineSnapshotId = activeRoutineIdRef.current;
    const hasDuplicateExercise = prev.some((it, i) => i !== index && it.exercise.id === removed.exercise.id);
    const nextLogs = { ...logsRef.current };
    const removedLogs: WorkoutLogs = {};
    let logsChanged = false;
    for (let s = 1; s <= removed.sets; s++) {
      const k = getWorkoutSetLogKey(removed, s);
      if (k in nextLogs) {
        removedLogs[k] = { ...nextLogs[k] };
        delete nextLogs[k];
        logsChanged = true;
      }
      if (!hasDuplicateExercise) {
        const legacyKey = getLegacySetLogKey(removed.exercise.id, s);
        if (legacyKey in nextLogs) {
          removedLogs[legacyKey] = { ...nextLogs[legacyKey] };
          delete nextLogs[legacyKey];
          logsChanged = true;
        }
      }
    }
    if (logsChanged) {
      logsRef.current = nextLogs;
      setLogs(nextLogs);
    }
    const next = prev.filter((_, i) => i !== index);
    workoutItemsRef.current = next;
    setWorkoutItems(next);
    syncActiveRoutineItems(next);
    let undoApplied = false;
    onShowToast(
      trRef.current(
        `${removed.exercise.name} removido.`,
        `${removed.exercise.name} removed.`,
        `${removed.exercise.name} eliminado.`
      ),
      {
        actionLabel: trRef.current('Desfazer', 'Undo', 'Deshacer'),
        durationMs: 5000,
        onAction: () => {
          if (undoApplied || activeRoutineIdRef.current !== routineSnapshotId) return;
          const currentItems = workoutItemsRef.current;
          if (currentItems.some((it) => it.id === removed.id)) return;
          undoApplied = true;

          const restoredItems = [...currentItems];
          const insertAt = Math.min(index, restoredItems.length);
          restoredItems.splice(insertAt, 0, removed);

          const mergedLogs: WorkoutLogs = { ...logsRef.current, ...removedLogs };

          workoutItemsRef.current = restoredItems;
          setWorkoutItems(restoredItems);
          logsRef.current = mergedLogs;
          setLogs(mergedLogs);
          syncActiveRoutineItems(restoredItems);
          soundManager.vibrate(15);
        },
      }
    );
  }, [syncActiveRoutineItems, onShowToast]);

  const handleSelectSwapExercise = useCallback((index: number, newExercise: Exercise) => {
    const prev = workoutItemsRef.current;
    if (!prev[index]) return;
    const target = prev[index];
    const hasDuplicateExercise = prev.some((it, i) => i !== index && it.exercise.id === target.exercise.id);
    const nextLogs = { ...logsRef.current };
    let logsChanged = false;
    for (let s = 1; s <= target.sets; s++) {
      const k = getWorkoutSetLogKey(target, s);
      if (k in nextLogs) {
        delete nextLogs[k];
        logsChanged = true;
      }
      if (!hasDuplicateExercise) {
        const legacyKey = getLegacySetLogKey(target.exercise.id, s);
        if (legacyKey in nextLogs) {
          delete nextLogs[legacyKey];
          logsChanged = true;
        }
      }
    }
    if (logsChanged) {
      logsRef.current = nextLogs;
      setLogs(nextLogs);
    }
    const copy = [...prev];
    copy[index] = { ...copy[index], exercise: newExercise, muscleKey: newExercise.muscleKey || copy[index].muscleKey };
    workoutItemsRef.current = copy;
    setWorkoutItems(copy);
    syncActiveRoutineItems(copy);
    onShowToast(
      trRef.current(
        `Substituído para ${newExercise.name}`,
        `Swapped to ${newExercise.name}`,
        `Reemplazado por ${newExercise.name}`
      )
    );
  }, [syncActiveRoutineItems, onShowToast]);

  const handleAddCustomExercise = useCallback((newItem: WorkoutItem) => {
    const next = [...workoutItemsRef.current, newItem];
    workoutItemsRef.current = next;
    setWorkoutItems(next);
    syncActiveRoutineItems(next);
    onShowToast(
      trRef.current(
        `Exercício "${newItem.exercise.name}" adicionado ao treino!`,
        `Exercise "${newItem.exercise.name}" added to workout!`,
        `¡Ejercicio "${newItem.exercise.name}" añadido al entreno!`
      )
    );
  }, [syncActiveRoutineItems, onShowToast]);

  const handleUpdateRest = useCallback((index: number, newRest: number) => {
    const prev = workoutItemsRef.current;
    if (!prev[index]) return;
    const updated = [...prev];
    updated[index] = {
      ...updated[index],
      rest: Math.max(5, newRest),
    };
    workoutItemsRef.current = updated;
    setWorkoutItems(updated);
    syncActiveRoutineItems(updated);
  }, [syncActiveRoutineItems]);

  const handleSelectPeriodizationStrategy = useCallback((phase: PeriodizationStrategy) => {
    const phaseCfg = PERIODIZATION_PHASES[phase] || PERIODIZATION_PHASES.hypertrophy;
    const prev = workoutItemsRef.current;
    const isRoutineScoped = Boolean(activeRoutineIdRef.current && prev.length > 0);

    if (isRoutineScoped) {
      // Escopo por rotina ativa: ajusta repetições e descanso sugerido da fase sem sobrescrever o perfil global
      const updated = prev.map((item) => ({
        ...item,
        reps: phaseCfg.repRange,
        rest: phaseCfg.restRecommended,
      }));
      workoutItemsRef.current = updated;
      setWorkoutItems(updated);
      setTimerRestSeconds(phaseCfg.restRecommended);
      syncActiveRoutineItems(updated, phase);
    } else {
      setPeriodizationStrategy(phase);
      if (uid) {
        safeStorage.set(`alex_u_${uid}_periodization_strategy`, phase);
      }
      if (currentUserRef.current && currentUserRef.current.periodizationStrategy !== phase) {
        updateUser({ ...currentUserRef.current, periodizationStrategy: phase });
      }
    }

    const localizedPhaseLabel =
      phase === 'strength'
        ? trRef.current('Fase de Força Pura', 'Pure Strength Phase', 'Fase de Fuerza Pura')
        : phase === 'metabolic'
        ? trRef.current('Fase Metabólica', 'Metabolic Phase', 'Fase Metabólica')
        : trRef.current('Fase de Hipertrofia', 'Hypertrophy Phase', 'Fase de Hipertrofia');

    onShowToast(
      trRef.current(
        `Fase ajustada: ${localizedPhaseLabel} (${phaseCfg.repBadge} · ${phaseCfg.restRecommended}s descanso)`,
        `Phase updated: ${localizedPhaseLabel} (${phaseCfg.repBadge} · ${phaseCfg.restRecommended}s rest)`,
        `Fase actualizada: ${localizedPhaseLabel} (${phaseCfg.repBadge} · ${phaseCfg.restRecommended}s descanso)`
      )
    );
  }, [uid, updateUser, syncActiveRoutineItems, onShowToast]);

  const handleGenerateWeeklyRoutines = useCallback((forcedSplit?: SplitOption, overrideUser?: UserProfile) => {
    const targetUser = overrideUser || currentUserRef.current;
    if (!targetUser) return;
    const splitToUse: SplitOption = forcedSplit || split || targetUser.preferredSplit || 'upper_lower';
    const budgetToUse = overrideUser?.weeklyBudget ?? weeklyBudget;
    const levelToUse = overrideUser?.level ?? level;
    const equipToUse = overrideUser?.equip ?? equip;
    const restToUse = overrideUser?.restSeconds ?? restSeconds;
    const periodizationToUse = overrideUser?.periodizationStrategy ?? periodizationStrategy;

    const newRoutines = generateWeeklyRoutines({
      user: targetUser,
      split: splitToUse,
      strategy,
      manualWeeklySets: budgetToUse,
      level: levelToUse,
      equip: equipToUse,
      restSeconds: restToUse,
      customMuscleBudgets: targetUser.muscleBudgets,
      periodizationStrategy: periodizationToUse,
    });

    const stored = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${targetUser.id}_routines`, []);
    const mergedMap = new Map<string, GeneratedWorkoutRoutine>();
    stored.forEach((r) => mergedMap.set(r.id, r));
    routinesRef.current.forEach((r) => mergedMap.set(r.id, r));
    const existingRoutines = Array.from(mergedMap.values());

    const nextVersion = existingRoutines.reduce((maxV, r) => Math.max(maxV, r.version || 1), 0) + 1;
    const nowTs = Date.now();
    const nowIso = new Date(nowTs).toISOString();
    const hasExisting = existingRoutines.length > 0;
    const baseOrder = existingRoutines.length;

    const stampedNewRoutines: GeneratedWorkoutRoutine[] = newRoutines.map((r, idx) => ({
      ...r,
      id: `routine_${r.letter.toLowerCase()}_v${nextVersion}_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      name: hasExisting ? `${r.name} • v${nextVersion}` : r.name,
      order: baseOrder + idx,
      version: nextVersion,
      createdAt: new Date(nowTs + idx).toISOString(),
      updatedAt: nowIso,
    }));

    const updated = [...existingRoutines, ...stampedNewRoutines];
    routinesRef.current = updated;
    setRoutines(updated);
    safeStorage.set(`alex_u_${targetUser.id}_routines`, updated);
    if (!targetUser.isVisitor) {
      syncRoutinesToCloud(targetUser.id, updated).catch(() => {});
    }
    onShowToast(
      trRef.current(
        `+${newRoutines.length} novos treinos acumulados na sua lista (${budgetToUse} séries/sem)!`,
        `+${newRoutines.length} new workouts added to your list (${budgetToUse} sets/wk)!`,
        `+${newRoutines.length} nuevos entrenos añadidos a tu lista (${budgetToUse} series/sem)!`
      )
    );
  }, [split, strategy, weeklyBudget, level, equip, restSeconds, periodizationStrategy, onShowToast]);

  const handleGenerateQuickWorkout = useCallback(() => {
    const targetUser = currentUserRef.current;
    if (!targetUser) return;
    const quickRoutine = generateQuickWorkoutRoutine({
      user: targetUser,
      equip,
      restSeconds,
      periodizationStrategy,
    });

    const stored = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${targetUser.id}_routines`, []);
    const mergedMap = new Map<string, GeneratedWorkoutRoutine>();
    stored.forEach((r) => mergedMap.set(r.id, r));
    routinesRef.current.forEach((r) => mergedMap.set(r.id, r));
    const existingRoutines = Array.from(mergedMap.values());

    const nextVersion = existingRoutines.reduce((maxV, r) => Math.max(maxV, r.version || 1), 0) + 1;
    const nowTs = Date.now();
    const nowIso = new Date(nowTs).toISOString();
    const stampedQuick: GeneratedWorkoutRoutine = {
      ...quickRoutine,
      id: `quick_routine_v${nextVersion}_${nowTs}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${quickRoutine.name} #${nextVersion}`,
      order: existingRoutines.length,
      version: nextVersion,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const updated = [...existingRoutines, stampedQuick];
    routinesRef.current = updated;
    setRoutines(updated);
    safeStorage.set(`alex_u_${targetUser.id}_routines`, updated);
    if (!targetUser.isVisitor) {
      syncRoutinesToCloud(targetUser.id, updated).catch(() => {});
    }
    onShowToast(
      trRef.current(
        '⚡ Treino Rápido acumulado na sua lista de treinos!',
        '⚡ Quick Workout added to your workout list!',
        '⚡ ¡Entreno Rápido añadido a tu lista de entrenamientos!'
      )
    );
  }, [equip, restSeconds, periodizationStrategy, onShowToast]);

  const handleShareRoutine = useCallback((routine: GeneratedWorkoutRoutine) => {
    const workoutLabel = trRef.current('Treino', 'Workout', 'Entreno');
    const setsLabel = trRef.current('séries', 'sets', 'series');
    const createdBy = trRef.current('Criado no MeuTreino Pro', 'Created with MeuTreino Pro', 'Creado en MeuTreino Pro');
    const shareText = `🏋️ ${workoutLabel} ${routine.letter} - ${routine.name}\n` +
      routine.items.map(i => `• ${i.exercise.name}: ${i.sets} ${setsLabel} × ${i.reps} reps`).join('\n') +
      `\n\n${createdBy}`;
    if (navigator.share) {
      navigator.share({ title: routine.name, text: shareText }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(shareText).then(() => {
        onShowToast(
          trRef.current(
            'Treino copiado para a área de transferência!',
            'Workout copied to clipboard!',
            '¡Entreno copiado al portapapeles!'
          )
        );
      }).catch(() => {});
    }
  }, [onShowToast]);

  const handleSaveManualRoutine = useCallback((routine: GeneratedWorkoutRoutine) => {
    const nowIso = new Date().toISOString();
    const stored = uid
      ? safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${uid}_routines`, [])
      : [];
    const baseList = routinesRef.current.length >= stored.length ? routinesRef.current : stored;
    const existingIdx = baseList.findIndex((r) => r.id === routine.id);
    let updated: GeneratedWorkoutRoutine[];
    let savedRoutine: GeneratedWorkoutRoutine;

    if (existingIdx >= 0) {
      updated = [...baseList];
      const nextVersion = Math.max(
        (baseList[existingIdx].version || 1) + 1,
        routine.version || 1
      );
      savedRoutine = {
        ...routine,
        order: routine.order ?? baseList[existingIdx].order ?? existingIdx,
        version: nextVersion,
        createdAt: routine.createdAt || baseList[existingIdx].createdAt || nowIso,
        updatedAt: nowIso,
      };
      updated[existingIdx] = savedRoutine;
    } else {
      const nextVersion = baseList.reduce((maxV, r) => Math.max(maxV, r.version || 1), 0) + 1;
      const nowTs = Date.now();
      savedRoutine = {
        ...routine,
        id: routine.id ? `${routine.id}_v${nextVersion}` : `custom_routine_${nowTs}_v${nextVersion}`,
        order: baseList.length,
        version: nextVersion,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      updated = [...baseList, savedRoutine];
    }

    routinesRef.current = updated;
    setRoutines(updated);
    if (uid) {
      safeStorage.set(`alex_u_${uid}_routines`, updated);
      if (currentUserRef.current && !currentUserRef.current.isVisitor) {
        syncRoutineToCloud(uid, savedRoutine).catch(() => {});
      }
    }

    // Se a rotina editada for a que está atualmente em andamento, atualiza o treino aberto imediatamente e remove logs órfãos
    if (activeRoutineIdRef.current && routine.id === activeRoutineIdRef.current) {
      const validKeys = new Set<string>();
      const exerciseCounts = new Map<string, number>();
      routine.items.forEach((it) => {
        exerciseCounts.set(it.exercise.id, (exerciseCounts.get(it.exercise.id) || 0) + 1);
      });
      routine.items.forEach((it) => {
        const hasDup = (exerciseCounts.get(it.exercise.id) || 0) > 1;
        for (let s = 1; s <= it.sets; s++) {
          validKeys.add(getWorkoutSetLogKey(it, s));
          if (!hasDup) {
            validKeys.add(getLegacySetLogKey(it.exercise.id, s));
          }
        }
      });

      const currentLogs = logsRef.current;
      const prunedLogs: WorkoutLogs = {};
      let logsChanged = false;
      Object.entries(currentLogs).forEach(([k, v]) => {
        if (validKeys.has(k)) {
          prunedLogs[k] = v;
        } else {
          logsChanged = true;
        }
      });

      workoutItemsRef.current = routine.items;
      setWorkoutItems(routine.items);
      if (logsChanged) {
        logsRef.current = prunedLogs;
        setLogs(prunedLogs);
      }
      if (uid) {
        safeStorage.set(`alex_u_${uid}_workout`, routine.items);
        if (logsChanged) {
          safeStorage.set(`alex_u_${uid}_current_logs`, prunedLogs);
        }
      }
    }

    onShowToast(
      trRef.current(
        `Treino "${routine.name}" salvo e acumulado na sua lista!`,
        `Workout "${routine.name}" saved to your list!`,
        `¡Entreno "${routine.name}" guardado en tu lista!`
      )
    );
  }, [uid, onShowToast]);

  const handleDeleteRoutine = useCallback((routineId: string) => {
    const updated = routinesRef.current.filter((r) => r.id !== routineId);
    routinesRef.current = updated;
    setRoutines(updated);
    if (uid) {
      safeStorage.set(`alex_u_${uid}_routines`, updated);
      recordDeletedTombstone(uid, 'routines', routineId);
      if (currentUserRef.current && !currentUserRef.current.isVisitor) {
        deleteRoutineFromCloud(uid, routineId).catch(() => {});
      }
    } else {
      safeStorage.set('alex_guest_routines', updated);
    }

    if (activeRoutineIdRef.current === routineId) {
      activeRoutineIdRef.current = null;
      activeRoutineStartedAtRef.current = null;
      workoutItemsRef.current = [];
      logsRef.current = {};
      workoutNotesRef.current = '';
      setActiveRoutineId(null);
      setActiveRoutineStartedAt(null);
      setWorkoutItems([]);
      setLogs({});
      setWorkoutNotes('');
      setTimerResetKey((prev) => prev + 1);
      if (uid) {
        safeStorage.remove(`alex_u_${uid}_active_routine_id`);
        safeStorage.remove(`alex_u_${uid}_active_routine_started_at`);
        safeStorage.remove(`alex_u_${uid}_workout`);
        safeStorage.remove(`alex_u_${uid}_current_logs`);
        safeStorage.remove(`alex_u_${uid}_workout_notes`);
      }
    }

    onShowToast(
      trRef.current(
        'Treino removido da lista com sucesso.',
        'Workout removed from your list.',
        'Entreno eliminado de tu lista con éxito.'
      )
    );
  }, [uid, onShowToast]);

  const handleOpenCreateManualRoutine = useCallback(() => {
    setEditingRoutine(null);
    setIsManualWorkoutOpen(true);
  }, []);

  const handleEditRoutine = useCallback((routine: GeneratedWorkoutRoutine) => {
    setEditingRoutine(routine);
    setIsManualWorkoutOpen(true);
  }, []);

  const handleDuplicateRoutine = useCallback((routine: GeneratedWorkoutRoutine): GeneratedWorkoutRoutine => {
    const prev = routinesRef.current;
    const nowIso = new Date().toISOString();
    const duplicated = duplicateWorkoutRoutine(routine, prev);
    const updated = insertDuplicatedRoutine(prev, routine.id, duplicated).map((r, idx) => ({
      ...r,
      order: idx,
      updatedAt: r.id === duplicated.id || r.order !== idx ? nowIso : r.updatedAt,
    }));
    routinesRef.current = updated;
    setRoutines(updated);
    if (uid) {
      safeStorage.set(`alex_u_${uid}_routines`, updated);
      if (currentUserRef.current && !currentUserRef.current.isVisitor) {
        // Bug #13: Sincroniza todas as rotinas cuja ordem mudou após inserção da cópia
        syncRoutinesToCloud(uid, updated).catch(() => {});
      }
    } else {
      safeStorage.set('alex_guest_routines', updated);
    }
    soundManager.vibrate(15);
    onShowToast(
      trRef.current(
        `Treino "${duplicated.name}" duplicado com sucesso!`,
        `Workout "${duplicated.name}" duplicated successfully!`,
        `¡Entreno "${duplicated.name}" duplicado con éxito!`
      )
    );
    return duplicated;
  }, [uid, onShowToast]);

  return (
    <WorkoutContext.Provider
      value={{
        split,
        setSplit,
        strategy,
        setStrategy,
        periodizationStrategy,
        setPeriodizationStrategy,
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
        setEditingRoutine,
        isManualWorkoutOpen,
        setIsManualWorkoutOpen,
        activeRoutineId,
        activeRoutineStartedAt,
        activeRoutine,
        workoutItems,
        setWorkoutItems,
        logs,
        workoutNotes,
        setWorkoutNotes: handleSetWorkoutNotes,
        isAddExerciseOpen,
        setIsAddExerciseOpen,
        warmupData,
        setWarmupData,
        swapData,
        setSwapData,
        isMuted,
        setIsMuted,
        timerTriggerKey,
        timerResetKey,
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
      }}
    >
      {children}
    </WorkoutContext.Provider>
  );
};

export const useWorkout = (): WorkoutContextType => {
  const context = useContext(WorkoutContext);
  if (!context) {
    throw new Error('useWorkout deve ser usado dentro de um WorkoutProvider');
  }
  return context;
};
