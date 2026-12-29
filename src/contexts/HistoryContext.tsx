/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { WorkoutSessionSummary, WorkoutLogs, BodyMeasurement, MuscleGroup, GeneratedWorkoutRoutine } from '../types/workout';
import { ToastOptions } from '../types/toast';
import { safeStorage } from '../utils/storage';
import { getCurrentLanguage, pickLang } from '../utils/i18n';
import { recalculateSessionSummary, recomputeWeeklyVolumeFromSessions } from '../utils/sessionEditor';
import { useAuth } from './AuthContext';
import { rebuildHistoryLogsFromSessions } from '../utils/sessionRebuilder';
import {
  recordDeletedTombstone,
  recordDeletedTombstones,
  clearDeletedTombstone,
  recordDirtySyncItem,
  clearDirtySyncItem,
} from '../utils/syncQueue';
export interface HistoryDataContextType {
  sessions: WorkoutSessionSummary[];
  history: WorkoutLogs;
  weeklyCompletedSets: Record<MuscleGroup, number>;
  measurements: BodyMeasurement[];
}

export interface HistoryUIContextType {
  isHistoryOpen: boolean;
  isAnalyticsOpen: boolean;
  analyticsExerciseName: string | undefined;
  isMeasurementsOpen: boolean;
  summaryModalSession: WorkoutSessionSummary | null;
  summaryInitialEditMode: boolean;
}

export interface HistoryActionsContextType {
  setIsHistoryOpen: (open: boolean) => void;
  setIsAnalyticsOpen: (open: boolean) => void;
  setAnalyticsExerciseName: (name: string | undefined) => void;
  setIsMeasurementsOpen: (open: boolean) => void;
  setSummaryModalSession: (sess: WorkoutSessionSummary | null) => void;
  openSessionSummary: (sess: WorkoutSessionSummary, editMode?: boolean) => void;
  closeSessionSummary: () => void;
  handleUpdateSession: (updatedSession: WorkoutSessionSummary) => void;
  handleDeleteSession: (sessionId: string) => void;
  handleSaveMeasurement: (item: BodyMeasurement) => void;
  handleDeleteMeasurement: (id: string) => void;
  handleOpenAnalytics: (exerciseName?: string) => void;
  clearHistory: () => void;
  addCompletedSession: (
    session: WorkoutSessionSummary,
    newHistory: WorkoutLogs,
    newWeeklyVolume: Record<MuscleGroup, number>
  ) => void;
  importWorkoutSessions: (newSessions: WorkoutSessionSummary[]) => Promise<{ importedCount: number }>;
}

export type HistoryContextType = HistoryDataContextType & HistoryUIContextType & HistoryActionsContextType;

const HistoryDataContext = createContext<HistoryDataContextType | undefined>(undefined);
const HistoryUIContext = createContext<HistoryUIContextType | undefined>(undefined);
const HistoryActionsContext = createContext<HistoryActionsContextType | undefined>(undefined);

interface PendingCloudDelete {
  timer: ReturnType<typeof setTimeout>;
  flush: () => void;
}

const hasAnyPhotoField = (list: BodyMeasurement[]): boolean =>
  list.some((m) => Boolean(m.photoFront || m.photoBack || m.photoSide));

const hasInlinePhotoData = (list: BodyMeasurement[]): boolean =>
  list.some(
    (m) =>
      Boolean(m.photoFront?.startsWith('data:image/')) ||
      Boolean(m.photoBack?.startsWith('data:image/')) ||
      Boolean(m.photoSide?.startsWith('data:image/'))
  );

export const HistoryProvider: React.FC<{
  children: React.ReactNode;
  onShowToast: (msg: string, options?: ToastOptions) => void;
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
    return safeStorage.get<BodyMeasurement[]>(`alex_u_${uid}_measurements`, []);
  });

  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [analyticsExerciseName, setAnalyticsExerciseName] = useState<string | undefined>(undefined);
  const [isMeasurementsOpen, setIsMeasurementsOpen] = useState(false);
  const [summaryModalSession, setSummaryModalSession] = useState<WorkoutSessionSummary | null>(null);
  const [summaryInitialEditMode, setSummaryInitialEditMode] = useState(false);

  const uidRef = useRef<string | undefined>(uid);
  uidRef.current = uid;
  const sessionsRef = useRef<WorkoutSessionSummary[]>(sessions);
  sessionsRef.current = sessions;
  const historyRef = useRef<WorkoutLogs>(history);
  historyRef.current = history;
  const measurementsRef = useRef<BodyMeasurement[]>(measurements);
  measurementsRef.current = measurements;

  const pendingSessionDeletesRef = useRef<Map<string, PendingCloudDelete>>(new Map());
  const pendingMeasurementDeletesRef = useRef<Map<string, PendingCloudDelete>>(new Map());

  const flushAllPendingDeletes = useCallback(() => {
    const sessionEntries = Array.from(pendingSessionDeletesRef.current.values());
    pendingSessionDeletesRef.current.clear();
    sessionEntries.forEach(({ timer, flush }) => {
      clearTimeout(timer);
      flush();
    });

    const measurementEntries = Array.from(pendingMeasurementDeletesRef.current.values());
    pendingMeasurementDeletesRef.current.clear();
    measurementEntries.forEach(({ timer, flush }) => {
      clearTimeout(timer);
      flush();
    });
  }, []);

  // Flush delayed cloud deletions if the user closes/leaves the page or unmounts before Undo expires
  useEffect(() => {
    window.addEventListener('pagehide', flushAllPendingDeletes);
    return () => {
      window.removeEventListener('pagehide', flushAllPendingDeletes);
      flushAllPendingDeletes();
    };
  }, [flushAllPendingDeletes]);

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

  const persistMeasurementsList = useCallback(
    (targetUid: string, list: BodyMeasurement[], itemToSavePhotos?: BodyMeasurement) => {
      if (!hasInlinePhotoData(list)) {
        safeStorage.set(`alex_u_${targetUid}_measurements`, list);
        if (itemToSavePhotos && (itemToSavePhotos.photoFront || itemToSavePhotos.photoBack || itemToSavePhotos.photoSide)) {
          void import('../utils/photoVaultIdb')
            .then(({ saveMeasurementPhotosToIdb }) => saveMeasurementPhotosToIdb(targetUid, itemToSavePhotos))
            .catch(() => {});
        }
        return;
      }
      void import('../utils/photoVaultIdb')
        .then(({ stripMeasurementsPhotosForStorageSync, saveMeasurementPhotosToIdb }) => {
          const lightweight = stripMeasurementsPhotosForStorageSync(targetUid, list);
          safeStorage.set(`alex_u_${targetUid}_measurements`, lightweight);
          if (itemToSavePhotos) {
            void saveMeasurementPhotosToIdb(targetUid, itemToSavePhotos).catch(() => {});
          }
        })
        .catch(() => {
          safeStorage.set(`alex_u_${targetUid}_measurements`, list);
        });
    },
    []
  );

  const hydrateAndMigrateMeasurements = useCallback(
    (targetUid: string, rawList: BodyMeasurement[]) => {
      const sortedRaw = sortMeasurementsDesc(rawList);
      measurementsRef.current = sortedRaw;
      setMeasurements(sortedRaw);

      if (!hasAnyPhotoField(sortedRaw)) return;

      void import('../utils/photoVaultIdb')
        .then(({ hydrateMeasurementsSyncFromCache, hydrateMeasurementsWithIdbPhotos }) => {
          if (uidRef.current !== targetUid) return;
          const syncHydrated = hydrateMeasurementsSyncFromCache(targetUid, sortedRaw);
          measurementsRef.current = syncHydrated;
          setMeasurements(syncHydrated);

          return hydrateMeasurementsWithIdbPhotos(targetUid, sortedRaw).then(
            ({ hydrated, strippedForStorage, migratedCount, resolvedFromIdbCount }) => {
              if (uidRef.current !== targetUid) return;
              if (migratedCount > 0) {
                safeStorage.set(`alex_u_${targetUid}_measurements`, strippedForStorage);
              }
              if (resolvedFromIdbCount > 0 || migratedCount > 0) {
                const currentById = new Map(hydrated.map((m) => [m.id, m]));
                const merged = measurementsRef.current.map((curr) => {
                  const resolved = currentById.get(curr.id);
                  if (!resolved) return curr;
                  return {
                    ...curr,
                    photoFront: curr.photoFront?.startsWith('data:image/')
                      ? curr.photoFront
                      : resolved.photoFront,
                    photoBack: curr.photoBack?.startsWith('data:image/')
                      ? curr.photoBack
                      : resolved.photoBack,
                    photoSide: curr.photoSide?.startsWith('data:image/')
                      ? curr.photoSide
                      : resolved.photoSide,
                  };
                });
                measurementsRef.current = merged;
                setMeasurements(merged);
              }
            }
          );
        })
        .catch(() => {});
    },
    [sortMeasurementsDesc]
  );

  // Re-sync on user switch & close transient modals
  useEffect(() => {
    flushAllPendingDeletes();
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
    const rawMeasurements = safeStorage.get<BodyMeasurement[]>(`alex_u_${uid}_measurements`, []);

    sessionsRef.current = nextSessions;
    historyRef.current = nextHistory;
    setSessions(nextSessions);
    setHistory(nextHistory);
    setWeeklyCompletedSets(nextWeekly);
    hydrateAndMigrateMeasurements(uid, rawMeasurements);
  }, [uid, hydrateAndMigrateMeasurements, flushAllPendingDeletes]);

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
          setSummaryModalSession((curr) => {
            if (!curr) return null;
            return detail.sessions.find((s: WorkoutSessionSummary) => s.id === curr.id) || null;
          });
        }
        if (detail.measurements) {
          hydrateAndMigrateMeasurements(uid, detail.measurements);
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
      const rawMeasurements = safeStorage.get<BodyMeasurement[]>(`alex_u_${uid}_measurements`, []);
      sessionsRef.current = nextSessions;
      historyRef.current = nextHistory;
      setSessions(nextSessions);
      setHistory(nextHistory);
      setWeeklyCompletedSets(nextWeekly);
      hydrateAndMigrateMeasurements(uid, rawMeasurements);
    };
    window.addEventListener('meutreino:idb-hydrated', handleIdbHydrated);

    return () => {
      window.removeEventListener('meutreino:remote-sync-applied', handleRemoteSync);
      window.removeEventListener('meutreino:idb-hydrated', handleIdbHydrated);
    };
  }, [uid, hydrateAndMigrateMeasurements]);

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
    persistMeasurementsList(uid, updated, stampedItem);

    if (currentUser && !currentUser.isVisitor) {
      recordDirtySyncItem(uid, 'measurements', stampedItem.id);
      void import('../services/firebase')
        .then(({ syncMeasurementToCloud }) => syncMeasurementToCloud(uid, stampedItem))
        .then((synced) => {
          if (synced) clearDirtySyncItem(uid, 'measurements', stampedItem.id);
        })
        .catch(() => {});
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
  }, [uid, currentUser, onShowToast, sortMeasurementsDesc, persistMeasurementsList]);

  const handleDeleteMeasurement = useCallback((id: string) => {
    if (!uid) return;
    const currentList = measurementsRef.current;
    const deletedIndex = currentList.findIndex((m) => m.id === id);
    if (deletedIndex === -1) return;

    const deletedMeasurement = currentList[deletedIndex];
    const deleteUid = uid;
    const isCloudEligible = Boolean(currentUser && !currentUser.isVisitor);

    recordDeletedTombstone(deleteUid, 'measurements', id);
    clearDirtySyncItem(deleteUid, 'measurements', id);
    const updated = currentList.filter((m) => m.id !== id);
    measurementsRef.current = updated;
    setMeasurements(updated);
    persistMeasurementsList(deleteUid, updated);

    const existingPending = pendingMeasurementDeletesRef.current.get(id);
    if (existingPending) {
      clearTimeout(existingPending.timer);
      pendingMeasurementDeletesRef.current.delete(id);
    }

    const flushMeasurementDelete = () => {
      pendingMeasurementDeletesRef.current.delete(id);
      if (deletedMeasurement.photoFront || deletedMeasurement.photoBack || deletedMeasurement.photoSide) {
        void import('../utils/photoVaultIdb')
          .then(({ deleteMeasurementPhotosFromIdb }) => deleteMeasurementPhotosFromIdb(deleteUid, id))
          .catch(() => {});
      }
      if (isCloudEligible) {
        void import('../services/firebase')
          .then(({ deleteMeasurementFromCloud }) => deleteMeasurementFromCloud(deleteUid, id))
          .catch(() => {});
      }
    };
    const timer = setTimeout(flushMeasurementDelete, 5500);
    pendingMeasurementDeletesRef.current.set(id, { timer, flush: flushMeasurementDelete });

    const lang = getCurrentLanguage();
    let undoApplied = false;
    onShowToast(
      pickLang(
        lang,
        'Registro de medição removido.',
        'Measurement record removed.',
        'Registro de medición eliminado.'
      ),
      {
        actionLabel: pickLang(lang, 'Desfazer', 'Undo', 'Deshacer'),
        durationMs: 5000,
        onAction: () => {
          if (undoApplied || uidRef.current !== deleteUid) return;
          undoApplied = true;

          const pending = pendingMeasurementDeletesRef.current.get(id);
          if (pending) {
            clearTimeout(pending.timer);
            pendingMeasurementDeletesRef.current.delete(id);
          }

          clearDeletedTombstone(deleteUid, 'measurements', id);

          const latestList = measurementsRef.current;
          if (!latestList.some((m) => m.id === id)) {
            const restoredItem: BodyMeasurement = {
              ...deletedMeasurement,
              updatedAt: new Date().toISOString(),
            };
            const restoredList = sortMeasurementsDesc([restoredItem, ...latestList]);
            measurementsRef.current = restoredList;
            setMeasurements(restoredList);
            persistMeasurementsList(deleteUid, restoredList, restoredItem);

            if (isCloudEligible) {
              recordDirtySyncItem(deleteUid, 'measurements', restoredItem.id);
              void import('../services/firebase')
                .then(({ syncMeasurementToCloud }) => syncMeasurementToCloud(deleteUid, restoredItem))
                .then((synced) => {
                  if (synced) clearDirtySyncItem(deleteUid, 'measurements', restoredItem.id);
                })
                .catch(() => {});
            }
          }

          const undoLang = getCurrentLanguage();
          onShowToast(
            pickLang(
              undoLang,
              'Registro de medição restaurado!',
              'Measurement record restored!',
              '¡Registro de medición restaurado!'
            )
          );
        },
      }
    );
  }, [uid, currentUser, onShowToast, sortMeasurementsDesc, persistMeasurementsList]);

  const handleDeleteSession = useCallback((sessionId: string) => {
    if (!uid) return;
    const currentList = sessionsRef.current;
    const deletedIndex = currentList.findIndex((s) => s.id === sessionId);
    if (deletedIndex === -1) return;

    const deletedSession = currentList[deletedIndex];
    const deleteUid = uid;
    const isCloudEligible = Boolean(currentUser && !currentUser.isVisitor);

    const updatedSessions = currentList.filter((s) => s.id !== sessionId);
    sessionsRef.current = updatedSessions;
    setSessions(updatedSessions);
    safeStorage.set(`alex_u_${deleteUid}_sessions`, updatedSessions);
    recordDeletedTombstone(deleteUid, 'sessions', sessionId);
    clearDirtySyncItem(deleteUid, 'sessions', sessionId);

    const nextWeekly = recomputeWeeklyVolumeFromSessions(updatedSessions);
    setWeeklyCompletedSets(nextWeekly);
    safeStorage.set(`alex_u_${deleteUid}_weekly_volume`, nextWeekly);

    const userRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${deleteUid}_routines`, []);
    const rebuiltHistory = rebuildHistoryLogsFromSessions(updatedSessions, userRoutines, deleteUid);
    historyRef.current = rebuiltHistory;
    setHistory(rebuiltHistory);
    safeStorage.set(`alex_u_${deleteUid}_history_logs`, rebuiltHistory);

    setSummaryModalSession((curr) => (curr && curr.id === sessionId ? null : curr));

    const existingPending = pendingSessionDeletesRef.current.get(sessionId);
    if (existingPending) {
      clearTimeout(existingPending.timer);
      pendingSessionDeletesRef.current.delete(sessionId);
    }

    if (isCloudEligible) {
      const flushCloudDelete = () => {
        pendingSessionDeletesRef.current.delete(sessionId);
        void import('../services/firebase')
          .then(({ deleteSessionFromCloud }) => deleteSessionFromCloud(deleteUid, sessionId))
          .catch(() => {});
      };
      const timer = setTimeout(flushCloudDelete, 5500);
      pendingSessionDeletesRef.current.set(sessionId, { timer, flush: flushCloudDelete });
    }

    const lang = getCurrentLanguage();
    const sessionLabel = deletedSession.splitName || pickLang(lang, 'Sessão', 'Session', 'Sesión');
    let undoApplied = false;
    onShowToast(
      pickLang(
        lang,
        `Sessão "${sessionLabel}" removida.`,
        `Session "${sessionLabel}" removed.`,
        `Sesión "${sessionLabel}" eliminada.`
      ),
      {
        actionLabel: pickLang(lang, 'Desfazer', 'Undo', 'Deshacer'),
        durationMs: 5000,
        onAction: () => {
          if (undoApplied || uidRef.current !== deleteUid) return;
          undoApplied = true;

          const pending = pendingSessionDeletesRef.current.get(sessionId);
          if (pending) {
            clearTimeout(pending.timer);
            pendingSessionDeletesRef.current.delete(sessionId);
          }

          clearDeletedTombstone(deleteUid, 'sessions', sessionId);

          const latestList = sessionsRef.current;
          if (!latestList.some((s) => s.id === sessionId)) {
            const restoredList = [...latestList];
            const insertAt = Math.min(deletedIndex, restoredList.length);
            const restoredSession: WorkoutSessionSummary = {
              ...deletedSession,
              updatedAt: new Date().toISOString(),
            };
            restoredList.splice(insertAt, 0, restoredSession);
            sessionsRef.current = restoredList;
            setSessions(restoredList);
            safeStorage.set(`alex_u_${deleteUid}_sessions`, restoredList);

            const restoredWeekly = recomputeWeeklyVolumeFromSessions(restoredList);
            setWeeklyCompletedSets(restoredWeekly);
            safeStorage.set(`alex_u_${deleteUid}_weekly_volume`, restoredWeekly);

            const latestRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${deleteUid}_routines`, []);
            const restoredHistory = rebuildHistoryLogsFromSessions(restoredList, latestRoutines, deleteUid);
            historyRef.current = restoredHistory;
            setHistory(restoredHistory);
            safeStorage.set(`alex_u_${deleteUid}_history_logs`, restoredHistory);

            if (isCloudEligible) {
              recordDirtySyncItem(deleteUid, 'sessions', restoredSession.id);
              void import('../services/firebase')
                .then(({ syncSessionToCloud }) => syncSessionToCloud(deleteUid, restoredSession))
                .then((synced) => {
                  if (synced) clearDirtySyncItem(deleteUid, 'sessions', restoredSession.id);
                })
                .catch(() => {});
            }
          }

          const undoLang = getCurrentLanguage();
          onShowToast(
            pickLang(
              undoLang,
              `Sessão "${sessionLabel}" restaurada!`,
              `Session "${sessionLabel}" restored!`,
              `¡Sesión "${sessionLabel}" restaurada!`
            )
          );
        },
      }
    );
  }, [uid, currentUser, onShowToast]);

  const handleOpenAnalytics = useCallback((exerciseName?: string) => {
    setAnalyticsExerciseName(exerciseName);
    setIsAnalyticsOpen(true);
  }, []);

  const clearHistory = useCallback(() => {
    if (!uid) return;
    // Cancel pending individual session deletes since full history wipe supersedes them
    pendingSessionDeletesRef.current.forEach(({ timer }) => clearTimeout(timer));
    pendingSessionDeletesRef.current.clear();

    const removedIds = sessionsRef.current.map((s) => s.id).filter(Boolean);
    if (removedIds.length > 0) {
      recordDeletedTombstones(uid, 'sessions', removedIds);
      removedIds.forEach((removedId) => clearDirtySyncItem(uid, 'sessions', removedId));
    }
    sessionsRef.current = [];
    historyRef.current = {};
    setSessions([]);
    setHistory({});
    setWeeklyCompletedSets({} as Record<MuscleGroup, number>);
    setSummaryModalSession(null);
    safeStorage.remove(`alex_u_${uid}_sessions`);
    safeStorage.remove(`alex_u_${uid}_history_logs`);
    safeStorage.remove(`alex_u_${uid}_weekly_volume`);
    if (currentUser && !currentUser.isVisitor) {
      void import('../services/firebase')
        .then(({ clearAllSessionsFromCloud }) => clearAllSessionsFromCloud(uid))
        .catch(() => {});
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
    const stampedSession: WorkoutSessionSummary = {
      ...newSession,
      updatedAt: newSession.updatedAt || new Date().toISOString(),
    };
    const updatedSessions = [
      stampedSession,
      ...sessionsRef.current.filter((s) => s.id !== stampedSession.id),
    ].sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));
    sessionsRef.current = updatedSessions;
    historyRef.current = newHistory;
    setSessions(updatedSessions);
    safeStorage.set(`alex_u_${uid}_sessions`, updatedSessions);

    setHistory(newHistory);
    safeStorage.set(`alex_u_${uid}_history_logs`, newHistory);

    setWeeklyCompletedSets(newWeeklyVolume);
    safeStorage.set(`alex_u_${uid}_weekly_volume`, newWeeklyVolume);

    setSummaryInitialEditMode(false);
    setSummaryModalSession(stampedSession);

    if (currentUser && !currentUser.isVisitor) {
      recordDirtySyncItem(uid, 'sessions', stampedSession.id);
      void import('../services/firebase')
        .then(({ syncSessionToCloud }) => syncSessionToCloud(uid, stampedSession))
        .then((synced) => {
          if (synced) clearDirtySyncItem(uid, 'sessions', stampedSession.id);
        })
        .catch(() => {});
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
    const normalized: WorkoutSessionSummary = {
      ...recalculateSessionSummary(updatedSession),
      updatedAt: new Date().toISOString(),
    };
    const nextSessions = sessionsRef.current
      .map((s) => (s.id === normalized.id ? normalized : s))
      .sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));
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
      recordDirtySyncItem(uid, 'sessions', normalized.id);
      void import('../services/firebase')
        .then(({ syncSessionToCloud }) => syncSessionToCloud(uid, normalized))
        .then((synced) => {
          if (synced) clearDirtySyncItem(uid, 'sessions', normalized.id);
        })
        .catch(() => {});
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

  const importWorkoutSessions = useCallback(
    async (incoming: WorkoutSessionSummary[]): Promise<{ importedCount: number }> => {
      if (!uid || !Array.isArray(incoming) || incoming.length === 0) {
        return { importedCount: 0 };
      }

      const existingIds = new Set(sessionsRef.current.map((s) => s.id));
      const nowIso = new Date().toISOString();
      const uniqueNew = incoming
        .filter((s) => s?.id && !existingIds.has(s.id))
        .map((s) => ({
          ...s,
          updatedAt: s.updatedAt || nowIso,
        }));

      if (uniqueNew.length === 0) {
        return { importedCount: 0 };
      }

      const mergedSessions = [...uniqueNew, ...sessionsRef.current].sort(
        (a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0)
      );
      sessionsRef.current = mergedSessions;
      setSessions(mergedSessions);
      safeStorage.set(`alex_u_${uid}_sessions`, mergedSessions);

      const nextWeekly = recomputeWeeklyVolumeFromSessions(mergedSessions);
      setWeeklyCompletedSets(nextWeekly);
      safeStorage.set(`alex_u_${uid}_weekly_volume`, nextWeekly);

      const userRoutines = safeStorage.get<GeneratedWorkoutRoutine[]>(`alex_u_${uid}_routines`, []);
      const rebuiltHistory = rebuildHistoryLogsFromSessions(mergedSessions, userRoutines, uid);
      historyRef.current = rebuiltHistory;
      setHistory(rebuiltHistory);
      safeStorage.set(`alex_u_${uid}_history_logs`, rebuiltHistory);

      if (currentUser && !currentUser.isVisitor) {
        uniqueNew.forEach((s) => recordDirtySyncItem(uid, 'sessions', s.id));
        try {
          const { buildSessionCloudOp, commitBatchWrites } = await import('../services/firebase');
          const ops = uniqueNew.map((s) => buildSessionCloudOp(uid, s));
          const res = await commitBatchWrites(ops);
          if (res.failed === 0) {
            uniqueNew.forEach((s) => clearDirtySyncItem(uid, 'sessions', s.id));
          }
        } catch {
          // Mantém na fila dirty para próxima sincronização automática
        }
      }

      const lang = getCurrentLanguage();
      onShowToast(
        pickLang(
          lang,
          `${uniqueNew.length} treino(s) importado(s) para seus gráficos e recordes!`,
          `${uniqueNew.length} workout(s) imported into your charts and PRs!`,
          `¡${uniqueNew.length} entreno(s) importado(s) a tus gráficos y récords!`
        )
      );

      return { importedCount: uniqueNew.length };
    },
    [uid, currentUser, onShowToast]
  );

  const dataValue = useMemo<HistoryDataContextType>(
    () => ({
      sessions,
      history,
      weeklyCompletedSets,
      measurements,
    }),
    [sessions, history, weeklyCompletedSets, measurements]
  );

  const uiValue = useMemo<HistoryUIContextType>(
    () => ({
      isHistoryOpen,
      isAnalyticsOpen,
      analyticsExerciseName,
      isMeasurementsOpen,
      summaryModalSession,
      summaryInitialEditMode,
    }),
    [
      isHistoryOpen,
      isAnalyticsOpen,
      analyticsExerciseName,
      isMeasurementsOpen,
      summaryModalSession,
      summaryInitialEditMode,
    ]
  );

  const actionsValue = useMemo<HistoryActionsContextType>(
    () => ({
      setIsHistoryOpen,
      setIsAnalyticsOpen,
      setAnalyticsExerciseName,
      setIsMeasurementsOpen,
      setSummaryModalSession,
      openSessionSummary,
      closeSessionSummary,
      handleUpdateSession,
      handleDeleteSession,
      handleSaveMeasurement,
      handleDeleteMeasurement,
      handleOpenAnalytics,
      clearHistory,
      addCompletedSession,
      importWorkoutSessions,
    }),
    [
      openSessionSummary,
      closeSessionSummary,
      handleUpdateSession,
      handleDeleteSession,
      handleSaveMeasurement,
      handleDeleteMeasurement,
      handleOpenAnalytics,
      clearHistory,
      addCompletedSession,
      importWorkoutSessions,
    ]
  );

  return (
    <HistoryDataContext.Provider value={dataValue}>
      <HistoryUIContext.Provider value={uiValue}>
        <HistoryActionsContext.Provider value={actionsValue}>
          {children}
        </HistoryActionsContext.Provider>
      </HistoryUIContext.Provider>
    </HistoryDataContext.Provider>
  );
};

export const useHistoryData = (): HistoryDataContextType => {
  const context = useContext(HistoryDataContext);
  if (!context) {
    throw new Error('useHistoryData deve ser usado dentro de um HistoryProvider');
  }
  return context;
};

export const useHistoryUI = (): HistoryUIContextType => {
  const context = useContext(HistoryUIContext);
  if (!context) {
    throw new Error('useHistoryUI deve ser usado dentro de um HistoryProvider');
  }
  return context;
};

export const useHistoryActions = (): HistoryActionsContextType => {
  const context = useContext(HistoryActionsContext);
  if (!context) {
    throw new Error('useHistoryActions deve ser usado dentro de um HistoryProvider');
  }
  return context;
};

export const useHistory = (): HistoryContextType => {
  const data = useHistoryData();
  const ui = useHistoryUI();
  const actions = useHistoryActions();
  return useMemo(
    () => ({
      ...data,
      ...ui,
      ...actions,
    }),
    [data, ui, actions]
  );
};
