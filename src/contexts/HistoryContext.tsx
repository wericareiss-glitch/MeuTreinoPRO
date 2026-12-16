/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { WorkoutSessionSummary, WorkoutLogs, BodyMeasurement, MuscleGroup, GeneratedWorkoutRoutine } from '../types/workout';
import { safeStorage } from '../utils/storage';
import { getCurrentLanguage, pickLang } from '../utils/i18n';
import { recalculateSessionSummary, recomputeWeeklyVolumeFromSessions } from '../utils/sessionEditor';
import { useAuth } from './AuthContext';
import {
  syncSessionToCloud,
  clearAllSessionsFromCloud,
  syncMeasurementToCloud,
  deleteMeasurementFromCloud,
} from '../services/firebase';
import {
  rebuildHistoryLogsFromSessions,
  recordDeletedTombstone,
  recordDeletedTombstones,
} from '../services/dataIntegritySync';

export interface HistoryContextType {
  sessions: WorkoutSessionSummary[];
  history: WorkoutLogs;
  weeklyCompletedSets: Record<MuscleGroup, number>;
  measurements: BodyMeasurement[];
  isHistoryOpen: boolean;
  setIsHistoryOpen: (open: boolean) => void;
  isAnalyticsOpen: boolean;
  setIsAnalyticsOpen: (open: boolean) => void;
  analyticsExerciseName: string | undefined;
  setAnalyticsExerciseName: (name: string | undefined) => void;
  isMeasurementsOpen: boolean;
  setIsMeasurementsOpen: (open: boolean) => void;
  summaryModalSession: WorkoutSessionSummary | null;
  setSummaryModalSession: (sess: WorkoutSessionSummary | null) => void;
  summaryInitialEditMode: boolean;
  openSessionSummary: (sess: WorkoutSessionSummary, editMode?: boolean) => void;
  closeSessionSummary: () => void;
  handleUpdateSession: (updatedSession: WorkoutSessionSummary) => void;
  handleSaveMeasurement: (item: BodyMeasurement) => void;
  handleDeleteMeasurement: (id: string) => void;
  handleOpenAnalytics: (exerciseName?: string) => void;
  clearHistory: () => void;
  addCompletedSession: (
    session: WorkoutSessionSummary,
    newHistory: WorkoutLogs,
    newWeeklyVolume: Record<MuscleGroup, number>
  ) => void;
}

const HistoryContext = createContext<HistoryContextType | undefined>(undefined);

export const HistoryProvider: React.FC<{
  children: React.ReactNode;
  onShowToast: (msg: string) => void;
}> = ({ children, onShowToast }) => {
  const { currentUser } = useAuth();
  const uid = currentUser?.id;

  const [sessions, setSessions] = useState<WorkoutSessionSummary[]>(() => {
    if (!uid) return [];
    return safeStorage.get(`alex_u_${uid}_sessions`, []);
  });

  const [history, setHistory] = useState<WorkoutLogs>(() => {
    if (!uid) return {};
    return safeStorage.get(`alex_u_${uid}_history_logs`, {});
  });

  const [weeklyCompletedSets, setWeeklyCompletedSets] = useState<Record<MuscleGroup, number>>(() => {
    if (!uid) return {} as Record<MuscleGroup, number>;
    const initialSessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${uid}_sessions`, []);
    return recomputeWeeklyVolumeFromSessions(initialSessions);
  });

  const [measurements, setMeasurements] = useState<BodyMeasurement[]>(() => {
    if (!uid) return [];
    return safeStorage.get(`alex_u_${uid}_measurements`, []);
  });

  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [analyticsExerciseName, setAnalyticsExerciseName] = useState<string | undefined>(undefined);
  const [isMeasurementsOpen, setIsMeasurementsOpen] = useState(false);
  const [summaryModalSession, setSummaryModalSession] = useState<WorkoutSessionSummary | null>(null);
  const [summaryInitialEditMode, setSummaryInitialEditMode] = useState(false);

  const sessionsRef = useRef<WorkoutSessionSummary[]>(sessions);
  sessionsRef.current = sessions;
  const historyRef = useRef<WorkoutLogs>(history);
  historyRef.current = history;
  const measurementsRef = useRef<BodyMeasurement[]>(measurements);
  measurementsRef.current = measurements;

  const sortMeasurementsDesc = useCallback((list: BodyMeasurement[]): BodyMeasurement[] => {
    return [...list].sort((a, b) => {
      const timeA = new Date(a.date).getTime() || 0;
      const timeB = new Date(b.date).getTime() || 0;
      if (timeB !== timeA) return timeB - timeA;
      const updA = new Date(a.updatedAt || 0).getTime() || 0;
      const updB = new Date(b.updatedAt || 0).getTime() || 0;
      return updB - updA;
    });
  }, []);

  // Re-sync on user switch & close transient modals
  useEffect(() => {
    setIsHistoryOpen(false);
    setIsAnalyticsOpen(false);
    setAnalyticsExerciseName(undefined);
    setIsMeasurementsOpen(false);
    setSummaryModalSession(null);
    setSummaryInitialEditMode(false);

    if (!uid) {
      sessionsRef.current = [];
      historyRef.current = {};
      measurementsRef.current = [];
      setSessions([]);
      setHistory({});
      setWeeklyCompletedSets({} as Record<MuscleGroup, number>);
      setMeasurements([]);
      return;
    }
    const nextSessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${uid}_sessions`, []);
    const nextHistory = safeStorage.get<WorkoutLogs>(`alex_u_${uid}_history_logs`, {});
    const nextWeekly = recomputeWeeklyVolumeFromSessions(nextSessions);
    safeStorage.set(`alex_u_${uid}_weekly_volume`, nextWeekly);
    const nextMeasurements = sortMeasurementsDesc(safeStorage.get<BodyMeasurement[]>(`alex_u_${uid}_measurements`, []));

    sessionsRef.current = nextSessions;
    historyRef.current = nextHistory;
    measurementsRef.current = nextMeasurements;
    setSessions(nextSessions);
    setHistory(nextHistory);
    setWeeklyCompletedSets(nextWeekly);
    setMeasurements(nextMeasurements);
  }, [uid, sortMeasurementsDesc]);

  // Listen to remote sync events
  useEffect(() => {
    if (!uid) return;
    const handleRemoteSync = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail && customEvent.detail.userId === uid) {
        const detail = customEvent.detail;
        if (detail.sessions) {
          sessionsRef.current = detail.sessions;
          setSessions(detail.sessions);
        }
        if (detail.measurements) {
          const sortedM = sortMeasurementsDesc(detail.measurements);
          measurementsRef.current = sortedM;
          setMeasurements(sortedM);
        }
        const effectiveSessions = detail.sessions || sessionsRef.current;
        const nextHistory = safeStorage.get<WorkoutLogs>(`alex_u_${uid}_history_logs`, {});
        const recomputedWeekly = recomputeWeeklyVolumeFromSessions(effectiveSessions);
        safeStorage.set(`alex_u_${uid}_weekly_volume`, recomputedWeekly);
        historyRef.current = nextHistory;
        setHistory(nextHistory);
        setWeeklyCompletedSets(recomputedWeekly);
      }
    };
    window.addEventListener('meutreino:remote-sync-applied', handleRemoteSync);

    const handleIdbHydrated = () => {
      const nextSessions = safeStorage.get<WorkoutSessionSummary[]>(`alex_u_${uid}_sessions`, []);
      const nextHistory = safeStorage.get<WorkoutLogs>(`alex_u_${uid}_history_logs`, {});
      const nextWeekly = recomputeWeeklyVolumeFromSessions(nextSessions);
      safeStorage.set(`alex_u_${uid}_weekly_volume`, nextWeekly);
      const nextMeasurements = sortMeasurementsDesc(safeStorage.get<BodyMeasurement[]>(`alex_u_${uid}_measurements`, []));
      sessionsRef.current = nextSessions;
      historyRef.current = nextHistory;
      measurementsRef.current = nextMeasurements;
      setSessions(nextSessions);
      setHistory(nextHistory);
      setWeeklyCompletedSets(nextWeekly);
      setMeasurements(nextMeasurements);
    };
    window.addEventListener('meutreino:idb-hydrated', handleIdbHydrated);

    return () => {
      window.removeEventListener('meutreino:remote-sync-applied', handleRemoteSync);
      window.removeEventListener('meutreino:idb-hydrated', handleIdbHydrated);
    };
  }, [uid, sortMeasurementsDesc]);

  const handleSaveMeasurement = useCallback((item: BodyMeasurement) => {
    if (!uid) return;
    const stampedItem: BodyMeasurement = {
      ...item,
      updatedAt: new Date().toISOString(),
    };
    const prev = measurementsRef.current;
    const existingIdx = prev.findIndex((m) => m.id === stampedItem.id);
    let updated: BodyMeasurement[];
    if (existingIdx >= 0) {
      updated = [...prev];
      updated[existingIdx] = stampedItem;
    } else {
      updated = [stampedItem, ...prev];
    }
    updated = sortMeasurementsDesc(updated);
    measurementsRef.current = updated;
    setMeasurements(updated);
    safeStorage.set(`alex_u_${uid}_measurements`, updated);

    if (currentUser && !currentUser.isVisitor) {
      syncMeasurementToCloud(uid, stampedItem).catch(() => {});
    }
    const lang = getCurrentLanguage();
    onShowToast(
      pickLang(
        lang,
        'Check-in corporal salvo com sucesso!',
        'Body check-in saved successfully!',
        '¡Check-in corporal guardado con éxito!'
      )
    );
  }, [uid, currentUser, onShowToast, sortMeasurementsDesc]);

  const handleDeleteMeasurement = useCallback((id: string) => {
    if (!uid) return;
    recordDeletedTombstone(uid, 'measurements', id);
    const updated = measurementsRef.current.filter((m) => m.id !== id);
    measurementsRef.current = updated;
    setMeasurements(updated);
    safeStorage.set(`alex_u_${uid}_measurements`, updated);

    if (currentUser && !currentUser.isVisitor) {
      deleteMeasurementFromCloud(uid, id).catch(() => {});
    }
    const lang = getCurrentLanguage();
    onShowToast(
      pickLang(
        lang,
        'Registro de medição removido.',
        'Measurement record removed.',
        'Registro de medición eliminado.'
      )
    );
  }, [uid, currentUser, onShowToast]);

  const handleOpenAnalytics = useCallback((exerciseName?: string) => {
    setAnalyticsExerciseName(exerciseName);
    setIsAnalyticsOpen(true);
  }, []);

  const clearHistory = useCallback(() => {
    if (!uid) return;
    const removedIds = sessionsRef.current.map((s) => s.id).filter(Boolean);
    if (removedIds.length > 0) {
      recordDeletedTombstones(uid, 'sessions', removedIds);
    }
    sessionsRef.current = [];
    historyRef.current = {};
    setSessions([]);
    setHistory({});
    setWeeklyCompletedSets({} as Record<MuscleGroup, number>);
    safeStorage.remove(`alex_u_${uid}_sessions`);
    safeStorage.remove(`alex_u_${uid}_history_logs`);
    safeStorage.remove(`alex_u_${uid}_weekly_volume`);
    if (currentUser && !currentUser.isVisitor) {
      clearAllSessionsFromCloud(uid).catch(() => {});
    }
    const lang = getCurrentLanguage();
    onShowToast(
      pickLang(
        lang,
        'Histórico deste perfil foi apagado.',
        'History for this profile has been cleared.',
        'El historial de este perfil fue borrado.'
      )
    );
  }, [uid, currentUser, onShowToast]);

  const addCompletedSession = useCallback((
    newSession: WorkoutSessionSummary,
    newHistory: WorkoutLogs,
    newWeeklyVolume: Record<MuscleGroup, number>
  ) => {
    if (!uid) return;
    const updatedSessions = [newSession, ...sessionsRef.current];
    sessionsRef.current = updatedSessions;
    historyRef.current = newHistory;
    setSessions(updatedSessions);
    safeStorage.set(`alex_u_${uid}_sessions`, updatedSessions);

    setHistory(newHistory);
    safeStorage.set(`alex_u_${uid}_history_logs`, newHistory);

    setWeeklyCompletedSets(newWeeklyVolume);
    safeStorage.set(`alex_u_${uid}_weekly_volume`, newWeeklyVolume);

    setSummaryInitialEditMode(false);
    setSummaryModalSession(newSession);

    if (currentUser && !currentUser.isVisitor) {
      syncSessionToCloud(uid, newSession).catch(() => {});
    }
  }, [uid, currentUser]);

  const openSessionSummary = useCallback((sess: WorkoutSessionSummary, editMode = false) => {
    setSummaryInitialEditMode(editMode);
    setSummaryModalSession(sess);
  }, []);

  const closeSessionSummary = useCallback(() => {
    setSummaryModalSession(null);
    setSummaryInitialEditMode(false);
  }, []);

  const handleUpdateSession = useCallback((updatedSession: WorkoutSessionSummary) => {
    if (!uid) return;
    const normalized = recalculateSessionSummary(updatedSession);
    const nextSessions = sessionsRef.current.map((s) => (s.id === normalized.id ? normalized : s));
    sessionsRef.current = nextSessions;

    setSessions(nextSessions);
    safeStorage.set(`alex_u_${uid}_sessions`, nextSessions);

    const nextWeekly = recomputeWeeklyVolumeFromSessions(nextSessions);
    setWeeklyCompletedSets(nextWeekly);
    safeStorage.set(`alex_u_${uid}_weekly_volume`, nextWeekly);

    const userRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${uid}_routines`, []);
    const rebuiltHistory = rebuildHistoryLogsFromSessions(nextSessions, userRoutines, uid);
    historyRef.current = rebuiltHistory;
    setHistory(rebuiltHistory);
    safeStorage.set(`alex_u_${uid}_history_logs`, rebuiltHistory);

    setSummaryModalSession((curr) => (curr && curr.id === normalized.id ? normalized : curr));
    setSummaryInitialEditMode(false);

    if (currentUser && !currentUser.isVisitor) {
      syncSessionToCloud(uid, normalized).catch(() => {});
    }

    const lang = getCurrentLanguage();
    onShowToast(
      pickLang(
        lang,
        'Registro da sessão atualizado com sucesso!',
        'Session record updated successfully!',
        '¡Registro de sesión actualizado con éxito!'
      )
    );
  }, [uid, currentUser, onShowToast]);

  return (
    <HistoryContext.Provider
      value={{
        sessions,
        history,
        weeklyCompletedSets,
        measurements,
        isHistoryOpen,
        setIsHistoryOpen,
        isAnalyticsOpen,
        setIsAnalyticsOpen,
        analyticsExerciseName,
        setAnalyticsExerciseName,
        isMeasurementsOpen,
        setIsMeasurementsOpen,
        summaryModalSession,
        setSummaryModalSession,
        summaryInitialEditMode,
        openSessionSummary,
        closeSessionSummary,
        handleUpdateSession,
        handleSaveMeasurement,
        handleDeleteMeasurement,
        handleOpenAnalytics,
        clearHistory,
        addCompletedSession,
      }}
    >
      {children}
    </HistoryContext.Provider>
  );
};

export const useHistory = (): HistoryContextType => {
  const context = useContext(HistoryContext);
  if (!context) {
    throw new Error('useHistory deve ser usado dentro de um HistoryProvider');
  }
  return context;
};
