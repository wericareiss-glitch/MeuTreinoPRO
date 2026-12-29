/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useCallback, useRef } from 'react';
import {
  SplitOption,
  StrategyOption,
  PeriodizationStrategy,
  LevelOption,
  EquipmentRequirement,
  WorkoutItem,
  WorkoutLogs,
  GeneratedWorkoutRoutine,
  UserProfile,
} from '../../types/workout';
import { safeStorage, waitForIdbHydration } from '../../utils/storage';
import { soundManager } from '../../utils/audio';

interface UseWorkoutPersistenceParams {
  uid: string | undefined;
  currentUser: UserProfile | null;
  currentUserRef: React.MutableRefObject<UserProfile | null>;
  hydratedUid: string | null;
  setHydratedUid: React.Dispatch<React.SetStateAction<string | null>>;

  split: SplitOption;
  setSplit: React.Dispatch<React.SetStateAction<SplitOption>>;
  strategy: StrategyOption;
  setStrategy: React.Dispatch<React.SetStateAction<StrategyOption>>;
  periodizationStrategy: PeriodizationStrategy;
  setPeriodizationStrategy: React.Dispatch<React.SetStateAction<PeriodizationStrategy>>;
  exercisesPerMuscle: 1;
  weeklyBudget: number;
  setWeeklyBudget: React.Dispatch<React.SetStateAction<number>>;
  level: LevelOption;
  setLevel: React.Dispatch<React.SetStateAction<LevelOption>>;
  equip: EquipmentRequirement;
  setEquip: React.Dispatch<React.SetStateAction<EquipmentRequirement>>;
  restSeconds: number;
  setRestSeconds: React.Dispatch<React.SetStateAction<number>>;
  setTimerRestSeconds: React.Dispatch<React.SetStateAction<number>>;

  routines: GeneratedWorkoutRoutine[];
  setRoutines: React.Dispatch<React.SetStateAction<GeneratedWorkoutRoutine[]>>;
  routinesRef: React.MutableRefObject<GeneratedWorkoutRoutine[]>;

  setActiveRoutineId: React.Dispatch<React.SetStateAction<string | null>>;
  activeRoutineIdRef: React.MutableRefObject<string | null>;
  setActiveRoutineStartedAt: React.Dispatch<React.SetStateAction<number | null>>;
  activeRoutineStartedAtRef: React.MutableRefObject<number | null>;

  workoutItems: WorkoutItem[];
  setWorkoutItems: React.Dispatch<React.SetStateAction<WorkoutItem[]>>;
  workoutItemsRef: React.MutableRefObject<WorkoutItem[]>;

  logs: WorkoutLogs;
  setLogs: React.Dispatch<React.SetStateAction<WorkoutLogs>>;
  logsRef: React.MutableRefObject<WorkoutLogs>;

  workoutNotes: string;
  setWorkoutNotes: React.Dispatch<React.SetStateAction<string>>;
  workoutNotesRef: React.MutableRefObject<string>;

  isMuted: boolean;
  setIsMuted: React.Dispatch<React.SetStateAction<boolean>>;

  setIsAddExerciseOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setWarmupData: React.Dispatch<React.SetStateAction<{ isOpen: boolean; name: string; weight: string; itemIndex?: number }>>;
  setSwapData: React.Dispatch<
    React.SetStateAction<{ isOpen: boolean; index: number | null; currentExerciseId: string; muscleKey: string }>
  >;
  setEditingRoutine: React.Dispatch<React.SetStateAction<GeneratedWorkoutRoutine | null>>;
  setIsManualWorkoutOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useWorkoutPersistence({
  uid,
  currentUser,
  currentUserRef,
  hydratedUid,
  setHydratedUid,
  split,
  setSplit,
  strategy,
  setStrategy,
  periodizationStrategy,
  setPeriodizationStrategy,
  exercisesPerMuscle,
  weeklyBudget,
  setWeeklyBudget,
  level,
  setLevel,
  equip,
  setEquip,
  restSeconds,
  setRestSeconds,
  setTimerRestSeconds,
  routines,
  setRoutines,
  routinesRef,
  setActiveRoutineId,
  activeRoutineIdRef,
  setActiveRoutineStartedAt,
  activeRoutineStartedAtRef,
  workoutItems,
  setWorkoutItems,
  workoutItemsRef,
  logs,
  setLogs,
  logsRef,
  workoutNotes,
  setWorkoutNotes,
  workoutNotesRef,
  isMuted,
  setIsMuted,
  setIsAddExerciseOpen,
  setWarmupData,
  setSwapData,
  setEditingRoutine,
  setIsManualWorkoutOpen,
}: UseWorkoutPersistenceParams): void {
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
  }, [setIsMuted]);

  // Synchronize workout state ONLY when active user ID changes (not on every profile field edit)
  useEffect(() => {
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
    const defaultSplit: SplitOption =
      activeUser.preferredSplit ||
      (activeUser.focus === 'glutes'
        ? 'lower'
        : activeUser.frequency === 3 || activeUser.frequency === 6
        ? 'ppl'
        : activeUser.frequency === 5
        ? 'abcde'
        : 'upper_lower');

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
      waitForIdbHydration().then(async () => {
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

          const { generateWeeklyRoutines } = await import('../../utils/routineGenerator');
          if (cancelled) return;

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
  }, [
    uid,
    currentUserRef,
    setHydratedUid,
    setIsAddExerciseOpen,
    setWarmupData,
    setSwapData,
    setEditingRoutine,
    setIsManualWorkoutOpen,
    setSplit,
    setStrategy,
    setWeeklyBudget,
    setLevel,
    setEquip,
    setRestSeconds,
    setTimerRestSeconds,
    setPeriodizationStrategy,
    routinesRef,
    setRoutines,
    activeRoutineIdRef,
    setActiveRoutineId,
    setActiveRoutineStartedAt,
    workoutItemsRef,
    setWorkoutItems,
    logsRef,
    setLogs,
    workoutNotesRef,
    setWorkoutNotes,
  ]);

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

  const hasCurrentUser = Boolean(currentUser);
  const userWeeklyBudget = currentUser?.weeklyBudget;
  const userLevel = currentUser?.level;
  const userPreferredSplit = currentUser?.preferredSplit;
  const userEquip = currentUser?.equip;
  const userRestSeconds = currentUser?.restSeconds;
  const userPeriodizationStrategy = currentUser?.periodizationStrategy;

  useEffect(() => {
    if (!uid || !hasCurrentUser || hydratedUid !== uid) return;
    const prev = prevProfilePrefsRef.current;
    if (prev.uid !== uid) {
      prevProfilePrefsRef.current = {
        uid,
        weeklyBudget: userWeeklyBudget,
        level: userLevel,
        preferredSplit: userPreferredSplit,
        equip: userEquip,
        restSeconds: userRestSeconds,
        periodizationStrategy: userPeriodizationStrategy,
      };
      return;
    }

    if (userWeeklyBudget && userWeeklyBudget !== prev.weeklyBudget) {
      setWeeklyBudget(userWeeklyBudget);
    }
    if (userLevel && userLevel !== prev.level) {
      setLevel(userLevel);
    }
    if (userPreferredSplit && userPreferredSplit !== prev.preferredSplit) {
      setSplit(userPreferredSplit);
    }
    if (userEquip && userEquip !== prev.equip) {
      setEquip(userEquip);
    }
    if (userRestSeconds && userRestSeconds !== prev.restSeconds) {
      setRestSeconds(userRestSeconds);
      setTimerRestSeconds(userRestSeconds);
    }
    if (userPeriodizationStrategy && userPeriodizationStrategy !== prev.periodizationStrategy) {
      setPeriodizationStrategy(userPeriodizationStrategy);
    }

    prevProfilePrefsRef.current = {
      uid,
      weeklyBudget: userWeeklyBudget,
      level: userLevel,
      preferredSplit: userPreferredSplit,
      equip: userEquip,
      restSeconds: userRestSeconds,
      periodizationStrategy: userPeriodizationStrategy,
    };
  }, [
    uid,
    hasCurrentUser,
    hydratedUid,
    userWeeklyBudget,
    userLevel,
    userPreferredSplit,
    userEquip,
    userRestSeconds,
    userPeriodizationStrategy,
    setWeeklyBudget,
    setLevel,
    setSplit,
    setEquip,
    setRestSeconds,
    setTimerRestSeconds,
    setPeriodizationStrategy,
  ]);

  // Escuta sincronização remota da nuvem e hidratação do IndexedDB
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
        const hydratedStartedAt = safeStorage.get<number | null>(`alex_u_${uid}_active_routine_started_at`, null);
        activeRoutineStartedAtRef.current = hydratedStartedAt;
        setActiveRoutineStartedAt(hydratedStartedAt);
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
          workoutNotesRef.current = hydratedNotes;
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
  }, [
    uid,
    setWeeklyBudget,
    setLevel,
    setSplit,
    setEquip,
    setRestSeconds,
    setTimerRestSeconds,
    setPeriodizationStrategy,
    routinesRef,
    setRoutines,
    activeRoutineIdRef,
    setActiveRoutineId,
    activeRoutineStartedAtRef,
    setActiveRoutineStartedAt,
    workoutItemsRef,
    setWorkoutItems,
    logsRef,
    setLogs,
    workoutNotesRef,
    setWorkoutNotes,
  ]);

  // Persist settings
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
  }, [split, strategy, exercisesPerMuscle, weeklyBudget, level, equip, restSeconds, periodizationStrategy, uid, hydratedUid]);

  // Persist routines locally
  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    safeStorage.set(`alex_u_${uid}_routines`, routines);
  }, [routines, uid, hydratedUid]);

  // Persist active workout items
  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    safeStorage.set(`alex_u_${uid}_workout`, workoutItems);
  }, [workoutItems, uid, hydratedUid]);

  // Debounced persistence for high-frequency logs & notes with guaranteed flush on hide/unmount
  const logsPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notesPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyLogsUidRef = useRef<string | null>(null);
  const dirtyNotesUidRef = useRef<string | null>(null);

  const flushPendingWorkoutDrafts = useCallback((targetUid?: string) => {
    if (logsPersistTimerRef.current) {
      clearTimeout(logsPersistTimerRef.current);
      logsPersistTimerRef.current = null;
    }
    if (notesPersistTimerRef.current) {
      clearTimeout(notesPersistTimerRef.current);
      notesPersistTimerRef.current = null;
    }
    const logsUid = dirtyLogsUidRef.current;
    if (logsUid && (!targetUid || logsUid === targetUid)) {
      dirtyLogsUidRef.current = null;
      if (activeRoutineIdRef.current || Object.keys(logsRef.current).length > 0) {
        safeStorage.set(`alex_u_${logsUid}_current_logs`, logsRef.current);
      } else {
        safeStorage.remove(`alex_u_${logsUid}_current_logs`);
      }
    }
    const notesUid = dirtyNotesUidRef.current;
    if (notesUid && (!targetUid || notesUid === targetUid)) {
      dirtyNotesUidRef.current = null;
      if (activeRoutineIdRef.current || workoutNotesRef.current) {
        safeStorage.set(`alex_u_${notesUid}_workout_notes`, workoutNotesRef.current);
      } else {
        safeStorage.remove(`alex_u_${notesUid}_workout_notes`);
      }
    }
  }, [activeRoutineIdRef, logsRef, workoutNotesRef]);

  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    dirtyLogsUidRef.current = uid;
    if (logsPersistTimerRef.current) {
      clearTimeout(logsPersistTimerRef.current);
    }
    logsPersistTimerRef.current = setTimeout(() => {
      logsPersistTimerRef.current = null;
      if (dirtyLogsUidRef.current === uid) {
        dirtyLogsUidRef.current = null;
        if (activeRoutineIdRef.current || Object.keys(logsRef.current).length > 0) {
          safeStorage.set(`alex_u_${uid}_current_logs`, logsRef.current);
        } else {
          safeStorage.remove(`alex_u_${uid}_current_logs`);
        }
      }
    }, 350);
  }, [logs, uid, hydratedUid, activeRoutineIdRef, logsRef]);

  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    dirtyNotesUidRef.current = uid;
    if (notesPersistTimerRef.current) {
      clearTimeout(notesPersistTimerRef.current);
    }
    notesPersistTimerRef.current = setTimeout(() => {
      notesPersistTimerRef.current = null;
      if (dirtyNotesUidRef.current === uid) {
        dirtyNotesUidRef.current = null;
        if (activeRoutineIdRef.current || workoutNotesRef.current) {
          safeStorage.set(`alex_u_${uid}_workout_notes`, workoutNotesRef.current);
        } else {
          safeStorage.remove(`alex_u_${uid}_workout_notes`);
        }
      }
    }, 350);
  }, [workoutNotes, uid, hydratedUid, activeRoutineIdRef, workoutNotesRef]);

  useEffect(() => {
    if (!uid || hydratedUid !== uid) return;
    const handleVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingWorkoutDrafts(uid);
      }
    };
    const handlePageHide = () => {
      flushPendingWorkoutDrafts(uid);
    };
    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('pagehide', handlePageHide);
      flushPendingWorkoutDrafts(uid);
    };
  }, [uid, hydratedUid, flushPendingWorkoutDrafts]);
}
