/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { UserProfile, MuscleGroup, Exercise, ExerciseGoal, AchievedGoalMilestone, WeightUnit } from '../types/workout';
import { authStorage } from '../utils/auth';
import {
  saveCustomExercise as saveCustomExerciseLocal,
  deleteCustomExercise as deleteCustomExerciseLocal,
  syncCustomExercisesFromProfile,
} from '../utils/customExercisesStorage';
import {
  saveExerciseGoal as saveExerciseGoalLocal,
  deleteExerciseGoal as deleteExerciseGoalLocal,
  syncExerciseGoalsFromProfile,
  recordAchievedGoalMilestone as recordAchievedGoalMilestoneLocal,
  deleteAchievedGoalMilestone as deleteAchievedGoalMilestoneLocal,
  syncAchievedGoalsFromProfile,
} from '../utils/exerciseGoals';
import { setWeightUnit as setWeightUnitLocal, syncWeightUnitFromProfile } from '../utils/weightUnit';
import { getCurrentLanguage, pickLang } from '../utils/i18n';
import {
  isBiometricAppLockEnabled,
  isBiometricSessionUnlocked,
  markBiometricSessionUnlocked,
  getAppLockTimeoutMinutes,
  onBiometricChange,
} from '../utils/biometricSession';

export interface AuthContextType {
  currentUser: UserProfile | null;
  isAuthOpen: boolean;
  setIsAuthOpen: (open: boolean) => void;
  isBudgetOpen: boolean;
  setIsBudgetOpen: (open: boolean) => void;
  isBiometricLocked: boolean;
  setIsBiometricLocked: (locked: boolean) => void;
  handleAuthSuccess: (user: UserProfile) => void;
  handleLogout: () => void;
  handleDeleteProfile: (userId: string) => void;
  handleSwitchProfile: () => void;
  updateUser: (updatedUser: UserProfile) => void;
  handleSaveBudgets: (weekly: number, muscleBudgets: Record<MuscleGroup, number>) => void;
  saveUserCustomExercise: (exercise: Exercise) => Exercise[];
  removeUserCustomExercise: (exerciseId: string) => Exercise[];
  saveUserExerciseGoal: (goal: Omit<ExerciseGoal, 'updatedAt'> & { updatedAt?: string }) => Record<string, ExerciseGoal>;
  removeUserExerciseGoal: (exerciseName: string) => Record<string, ExerciseGoal>;
  recordUserGoalMilestone: (input: {
    exerciseName: string;
    goal: ExerciseGoal;
    achievedWeightKg?: number;
    achievedReps?: number;
    achievedAt?: string;
  }) => { list: AchievedGoalMilestone[]; added: boolean };
  removeUserGoalMilestone: (milestoneId: string) => AchievedGoalMilestone[];
  setUserWeightUnit: (unit: WeightUnit) => WeightUnit;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{
  children: React.ReactNode;
  onShowToast: (msg: string) => void;
}> = ({ children, onShowToast }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => authStorage.getActiveUser());
  const [isAuthOpen, setIsAuthOpen] = useState<boolean>(() => !authStorage.getActiveUser());
  const [isBudgetOpen, setIsBudgetOpen] = useState(false);
  const [firebaseAuthUid, setFirebaseAuthUid] = useState<string | null>(null);
  const firebaseAuthUidRef = useRef<string | null>(null);
  firebaseAuthUidRef.current = firebaseAuthUid;
  const [isBiometricLocked, setIsBiometricLocked] = useState<boolean>(() => {
    const u = authStorage.getActiveUser();
    if (!u) return false;
    return isBiometricAppLockEnabled(u.id) && !isBiometricSessionUnlocked(u.id);
  });

  const currentUserRef = useRef<UserProfile | null>(currentUser);
  currentUserRef.current = currentUser;
  const lastSyncedUidRef = useRef<string | null>(null);
  const backgroundHiddenAtRef = useRef<number | null>(null);

  const activeUserId = currentUser?.id;

  // Sync biometrics & PIN lock
  useEffect(() => {
    const syncBiometricLock = () => {
      if (!activeUserId) {
        setIsBiometricLocked(false);
        return;
      }
      setIsBiometricLocked(
        isBiometricAppLockEnabled(activeUserId) &&
          !isBiometricSessionUnlocked(activeUserId)
      );
    };
    syncBiometricLock();
    return onBiometricChange(syncBiometricLock);
  }, [activeUserId]);

  // Espelha exercícios customizados, metas, marcos e unidade de peso do perfil para o dispositivo
  useEffect(() => {
    if (!currentUser?.id) return;
    syncCustomExercisesFromProfile(currentUser.id, currentUser.customExercises);
    syncExerciseGoalsFromProfile(currentUser.id, currentUser.exerciseGoals);
    syncAchievedGoalsFromProfile(currentUser.id, currentUser.achievedGoals);
    if (currentUser.weightUnit) {
      syncWeightUnitFromProfile(currentUser.weightUnit);
    }
  }, [
    currentUser?.id,
    currentUser?.customExercises,
    currentUser?.exerciseGoals,
    currentUser?.achievedGoals,
    currentUser?.weightUnit,
  ]);

  // Auto-lock ao retornar do segundo plano conforme tempo configurado
  useEffect(() => {
    if (typeof document === 'undefined' || !currentUser?.id) return;
    const uid = currentUser.id;
    const handleVisibilityAutoLock = () => {
      if (document.visibilityState === 'hidden') {
        backgroundHiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const hiddenAt = backgroundHiddenAtRef.current;
        backgroundHiddenAtRef.current = null;
        if (hiddenAt === null) return;
        if (!isBiometricAppLockEnabled(uid) || !isBiometricSessionUnlocked(uid)) return;
        const timeoutMin = getAppLockTimeoutMinutes(uid);
        const elapsedMs = Date.now() - hiddenAt;
        if (timeoutMin === 0 || elapsedMs >= timeoutMin * 60 * 1000) {
          markBiometricSessionUnlocked(uid, false);
          setIsBiometricLocked(true);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityAutoLock);
    return () => document.removeEventListener('visibilitychange', handleVisibilityAutoLock);
  }, [currentUser?.id]);

  // Push notifications check (carregado sob demanda para não pesar no boot inicial)
  useEffect(() => {
    if (!currentUser?.id) return;
    const uid = currentUser.id;
    const athleteName = currentUser.name || 'Atleta';
    let cancelled = false;
    let quickTimeout: ReturnType<typeof setTimeout> | null = null;
    let interval: ReturnType<typeof setInterval> | null = null;
    let cleanupListeners: (() => void) | null = null;
    let idleHandle: number | null = null;
    let bootTimeout: ReturnType<typeof setTimeout> | null = null;

    const startNotificationsWatcher = () => {
      if (cancelled) return;
      void import('../utils/notifications')
        .then(({ checkAndTriggerScheduledNotification, checkAndTriggerQuickReminder, getQuickReminderTarget }) => {
          if (cancelled) return;

          const scheduleExactQuickCheck = () => {
            if (quickTimeout) {
              clearTimeout(quickTimeout);
              quickTimeout = null;
            }
            const target = getQuickReminderTarget(uid);
            if (!target) return;
            const delay = Math.max(0, target.targetAt - Date.now());
            quickTimeout = setTimeout(() => {
              quickTimeout = null;
              checkAndTriggerQuickReminder(uid).catch(() => {});
            }, Math.min(delay, 2147483647));
          };

          const checkNow = () => {
            checkAndTriggerScheduledNotification(uid, athleteName).catch(() => {});
            checkAndTriggerQuickReminder(uid).catch(() => {});
            scheduleExactQuickCheck();
          };

          const startInterval = () => {
            if (interval !== null) return;
            interval = setInterval(checkNow, 25000);
          };

          const stopInterval = () => {
            if (interval !== null) {
              clearInterval(interval);
              interval = null;
            }
          };

          if (typeof document === 'undefined' || document.visibilityState === 'visible') {
            checkNow();
            startInterval();
          } else {
            scheduleExactQuickCheck();
          }

          const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
              checkNow();
              startInterval();
            } else {
              stopInterval();
            }
          };
          const handleQuickUpdated = (e: Event) => {
            const detail = (e as CustomEvent<{ userId?: string }>)?.detail;
            if (!detail || detail.userId === uid) {
              scheduleExactQuickCheck();
            }
          };

          document.addEventListener('visibilitychange', handleVisibility);
          window.addEventListener('meutreino:quick-reminder-updated', handleQuickUpdated);
          cleanupListeners = () => {
            stopInterval();
            if (quickTimeout) clearTimeout(quickTimeout);
            document.removeEventListener('visibilitychange', handleVisibility);
            window.removeEventListener('meutreino:quick-reminder-updated', handleQuickUpdated);
          };
        })
        .catch(() => {});
    };

    const win =
      typeof window !== 'undefined'
        ? (window as Window & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
            cancelIdleCallback?: (id: number) => void;
          })
        : null;

    if (win && typeof win.requestIdleCallback === 'function') {
      idleHandle = win.requestIdleCallback(startNotificationsWatcher, { timeout: 1500 });
    } else {
      bootTimeout = setTimeout(startNotificationsWatcher, 300);
    }

    return () => {
      cancelled = true;
      if (idleHandle !== null && win && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleHandle);
      }
      if (bootTimeout !== null) clearTimeout(bootTimeout);
      if (quickTimeout) clearTimeout(quickTimeout);
      if (interval) clearInterval(interval);
      cleanupListeners?.();
    };
  }, [currentUser?.id, currentUser?.name]);

  // Atualiza perfil em memória caso um merge remoto tenha atualizado o usuário localmente
  useEffect(() => {
    const handleRemoteSync = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      const active = currentUserRef.current;
      if (
        active &&
        detail?.userId === active.id &&
        (detail?.report?.details?.profile?.status === 'merged_to_local' || detail?.profileUpdated)
      ) {
        const refreshed = authStorage.getActiveUser();
        if (refreshed && refreshed.id === active.id) {
          setCurrentUser(refreshed);
        }
      }
    };
    window.addEventListener('meutreino:remote-sync-applied', handleRemoteSync);
    return () => window.removeEventListener('meutreino:remote-sync-applied', handleRemoteSync);
  }, []);

  // Sincronização bidirecional única por sessão autenticada + auto-sync em segundo plano (carregado sob demanda após o primeiro frame)
  useEffect(() => {
    const uid = currentUser?.id;
    if (
      !uid ||
      currentUser.isVisitor ||
      uid.startsWith('user_guest_') ||
      firebaseAuthUid !== uid
    ) {
      return undefined;
    }

    let cancelled = false;
    let stopAutoSync: (() => void) | undefined;
    let idleHandle: number | null = null;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    const startSync = () => {
      if (cancelled) return;
      void import('../services/dataIntegritySync')
        .then(({ verifyAndMergeDatabase, setupIntegrityAutoSync }) => {
          if (cancelled) return;
          if (lastSyncedUidRef.current !== uid) {
            lastSyncedUidRef.current = uid;
            verifyAndMergeDatabase(uid, { silent: true }).catch(() => {});
          }
          stopAutoSync = setupIntegrityAutoSync(uid, undefined, { skipInitial: true });
        })
        .catch(() => {});
    };

    const win = typeof window !== 'undefined' ? (window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    }) : null;

    if (win && typeof win.requestIdleCallback === 'function') {
      idleHandle = win.requestIdleCallback(startSync, { timeout: 600 });
    } else {
      timeoutHandle = setTimeout(startSync, 120);
    }

    return () => {
      cancelled = true;
      if (idleHandle !== null && win && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleHandle);
      }
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
      stopAutoSync?.();
    };
  }, [currentUser?.id, currentUser?.isVisitor, firebaseAuthUid]);

  // Carrega Firebase Auth sob demanda após o primeiro render (evita ~428 KB no bundle inicial para visitantes/offline)
  const shouldConnectFirebaseAuth = Boolean(
    currentUser && !currentUser.isVisitor && !currentUser.id.startsWith('user_guest_')
  );

  useEffect(() => {
    if (!shouldConnectFirebaseAuth) {
      setFirebaseAuthUid(null);
      return undefined;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    let idleHandle: number | null = null;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    const attachAuthListener = () => {
      if (cancelled) return;
      void import('../services/firebaseAuth')
        .then(({ auth, subscribeToFirebaseAuth }) => {
          if (cancelled) return;
          if (auth.currentUser?.uid) {
            setFirebaseAuthUid(auth.currentUser.uid);
          }
          unsubscribe = subscribeToFirebaseAuth((fbUser) => {
            if (cancelled) return;
            setFirebaseAuthUid(fbUser?.uid || null);
            if (!fbUser) {
              lastSyncedUidRef.current = null;
            }
          });
        })
        .catch(() => {});
    };

    const win =
      typeof window !== 'undefined'
        ? (window as Window & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
            cancelIdleCallback?: (id: number) => void;
          })
        : null;

    if (win && typeof win.requestIdleCallback === 'function') {
      idleHandle = win.requestIdleCallback(attachAuthListener, { timeout: 250 });
    } else {
      timeoutHandle = setTimeout(attachAuthListener, 50);
    }

    return () => {
      cancelled = true;
      if (idleHandle !== null && win && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleHandle);
      }
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
      unsubscribe?.();
    };
  }, [shouldConnectFirebaseAuth]);

  const handleAuthSuccess = useCallback((user: UserProfile) => {
    setCurrentUser(user);
    setIsAuthOpen(false);
    authStorage.setActiveUserId(user.id);
    void import('../utils/notifications')
      .then(({ getReminderConfig, syncHabitsToServiceWorker, clearServiceWorkerHabitSchedule }) => {
        const userReminderCfg = getReminderConfig(user.id);
        if (userReminderCfg.enabled) {
          syncHabitsToServiceWorker(userReminderCfg, user.id);
        } else {
          clearServiceWorkerHabitSchedule();
        }
      })
      .catch(() => {});
    const lang = getCurrentLanguage();
    onShowToast(
      pickLang(
        lang,
        `Bem-vindo, ${user.name}!`,
        `Welcome, ${user.name}!`,
        `¡Bienvenido, ${user.name}!`
      )
    );
  }, [onShowToast]);

  const handleLogout = useCallback(() => {
    const prevUid = currentUserRef.current?.id;
    if (prevUid) {
      markBiometricSessionUnlocked(prevUid, false);
    }
    void import('../utils/notifications')
      .then(({ clearServiceWorkerHabitSchedule }) => clearServiceWorkerHabitSchedule())
      .catch(() => {});
    lastSyncedUidRef.current = null;
    authStorage.logout();
    if (firebaseAuthUidRef.current || (prevUid && !prevUid.startsWith('user_guest_'))) {
      void import('../services/firebaseAuth')
        .then(({ logoutFirebase }) => logoutFirebase())
        .catch(() => {});
    }
    setFirebaseAuthUid(null);
    setCurrentUser(null);
    setIsAuthOpen(true);
    const lang = getCurrentLanguage();
    onShowToast(pickLang(lang, 'Sessão encerrada.', 'Signed out.', 'Sesión cerrada.'));
  }, [onShowToast]);

  const handleDeleteProfile = useCallback(async (userId: string) => {
    const lang = getCurrentLanguage();
    let shouldDeleteCloud = firebaseAuthUidRef.current === userId;
    if (!shouldDeleteCloud && !userId.startsWith('user_guest_')) {
      try {
        const { auth } = await import('../services/firebaseAuth');
        shouldDeleteCloud = Boolean(auth.currentUser && auth.currentUser.uid === userId);
      } catch {
        shouldDeleteCloud = false;
      }
    }

    if (shouldDeleteCloud) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        onShowToast(
          pickLang(
            lang,
            'Conecte-se à internet para excluir sua conta e apagar seus dados da nuvem com segurança.',
            'Connect to the internet to delete your account and erase your cloud data safely.',
            'Conéctate a internet para eliminar tu cuenta y borrar tus datos en la nube con seguridad.'
          )
        );
        return;
      }

      try {
        const { deleteAllUserDataFromCloud } = await import('../services/firebase');
        const cloudDeleted = await deleteAllUserDataFromCloud(userId);
        if (!cloudDeleted) {
          onShowToast(
            pickLang(
              lang,
              'Não foi possível apagar os dados da nuvem agora. Verifique sua conexão e tente novamente.',
              'Could not erase your cloud data right now. Check your connection and try again.',
              'No se pudieron borrar los datos de la nube ahora. Verifica tu conexión e inténtalo de nuevo.'
            )
          );
          return;
        }
      } catch {
        onShowToast(
          pickLang(
            lang,
            'Falha ao excluir os dados na nuvem. Tente novamente em instantes.',
            'Failed to delete cloud data. Please try again shortly.',
            'Error al eliminar los datos en la nube. Inténtalo de nuevo en un momento.'
          )
        );
        return;
      }
    }

    const prevUid = currentUserRef.current?.id;
    if (prevUid) {
      markBiometricSessionUnlocked(prevUid, false);
    }
    markBiometricSessionUnlocked(userId, false);
    void import('../utils/notifications')
      .then(({ clearServiceWorkerHabitSchedule }) => clearServiceWorkerHabitSchedule())
      .catch(() => {});
    lastSyncedUidRef.current = null;

    authStorage.deleteUser(userId);
    void import('../utils/photoVaultIdb')
      .then(({ clearUserPhotosFromIdb }) => clearUserPhotosFromIdb(userId))
      .catch(() => {});
    authStorage.logout();
    setCurrentUser(null);
    setIsAuthOpen(true);

    if (shouldDeleteCloud || firebaseAuthUidRef.current) {
      void import('../services/firebaseAuth')
        .then(({ logoutFirebase }) => logoutFirebase())
        .catch(() => {});
    }
    setFirebaseAuthUid(null);

    onShowToast(
      pickLang(
        lang,
        'Perfil excluído e sessão encerrada com segurança.',
        'Profile deleted and session securely ended.',
        'Perfil eliminado y sesión cerrada con seguridad.'
      )
    );
  }, [onShowToast]);

  const handleSwitchProfile = useCallback(() => {
    const prevUid = currentUserRef.current?.id;
    if (prevUid) {
      markBiometricSessionUnlocked(prevUid, false);
    }
    void import('../utils/notifications')
      .then(({ clearServiceWorkerHabitSchedule }) => clearServiceWorkerHabitSchedule())
      .catch(() => {});
    lastSyncedUidRef.current = null;
    authStorage.logout();
    if (firebaseAuthUidRef.current || (prevUid && !prevUid.startsWith('user_guest_'))) {
      void import('../services/firebaseAuth')
        .then(({ logoutFirebase }) => logoutFirebase())
        .catch(() => {});
    }
    setFirebaseAuthUid(null);
    setCurrentUser(null);
    setIsAuthOpen(true);
    const lang = getCurrentLanguage();
    onShowToast(
      pickLang(
        lang,
        'Sessão bloqueada. Faça login para acessar outro perfil.',
        'Session locked. Sign in to access another profile.',
        'Sesión bloqueada. Inicia sesión para acceder a otro perfil.'
      )
    );
  }, [onShowToast]);

  const updateUser = useCallback((updated: UserProfile) => {
    const saved = authStorage.updateUserPreservingPassword(updated);
    setCurrentUser(saved);
    if (!saved.isVisitor && firebaseAuthUidRef.current === saved.id) {
      void import('../services/firebase')
        .then(({ syncUserProfileToCloud }) => syncUserProfileToCloud(saved))
        .catch(() => {});
    }
  }, []);

  const handleSaveBudgets = useCallback((weekly: number, muscleBudgets: Record<MuscleGroup, number>) => {
    if (!currentUser) return;
    const updated = authStorage.updateProfile(currentUser.id, {
      weeklyBudget: weekly,
      muscleBudgets,
    });
    if (updated) {
      setCurrentUser(updated);
      const lang = getCurrentLanguage();
      onShowToast(
        pickLang(
          lang,
          `Metas de volume atualizadas para ${weekly} séries/semana!`,
          `Volume targets updated to ${weekly} sets/week!`,
          `¡Metas de volumen actualizadas a ${weekly} series/semana!`
        )
      );
      if (!updated.isVisitor && firebaseAuthUidRef.current === updated.id) {
        void import('../services/firebase')
          .then(({ syncUserProfileToCloud }) => syncUserProfileToCloud(updated))
          .catch(() => {});
      }
    }
    setIsBudgetOpen(false);
  }, [currentUser, onShowToast]);

  const saveUserCustomExercise = useCallback(
    (exercise: Exercise): Exercise[] => {
      const active = currentUserRef.current;
      const updatedList = saveCustomExerciseLocal(exercise, active?.id);
      if (active) {
        updateUser({
          ...active,
          customExercises: updatedList,
          updatedAt: new Date().toISOString(),
        });
      }
      return updatedList;
    },
    [updateUser]
  );

  const removeUserCustomExercise = useCallback(
    (exerciseId: string): Exercise[] => {
      const active = currentUserRef.current;
      const updatedList = deleteCustomExerciseLocal(exerciseId, active?.id);
      if (active) {
        updateUser({
          ...active,
          customExercises: updatedList,
          updatedAt: new Date().toISOString(),
        });
      }
      return updatedList;
    },
    [updateUser]
  );

  const saveUserExerciseGoal = useCallback(
    (goal: Omit<ExerciseGoal, 'updatedAt'> & { updatedAt?: string }): Record<string, ExerciseGoal> => {
      const active = currentUserRef.current;
      const updatedMap = saveExerciseGoalLocal(goal, active?.id);
      if (active) {
        updateUser({
          ...active,
          exerciseGoals: updatedMap,
          updatedAt: new Date().toISOString(),
        });
      }
      return updatedMap;
    },
    [updateUser]
  );

  const removeUserExerciseGoal = useCallback(
    (exerciseName: string): Record<string, ExerciseGoal> => {
      const active = currentUserRef.current;
      const updatedMap = deleteExerciseGoalLocal(exerciseName, active?.id);
      if (active) {
        updateUser({
          ...active,
          exerciseGoals: updatedMap,
          updatedAt: new Date().toISOString(),
        });
      }
      return updatedMap;
    },
    [updateUser]
  );

  const recordUserGoalMilestone = useCallback(
    (input: {
      exerciseName: string;
      goal: ExerciseGoal;
      achievedWeightKg?: number;
      achievedReps?: number;
      achievedAt?: string;
    }): { list: AchievedGoalMilestone[]; added: boolean } => {
      const active = currentUserRef.current;
      const result = recordAchievedGoalMilestoneLocal(input, active?.id);
      if (active && result.added) {
        updateUser({
          ...active,
          achievedGoals: result.list,
          updatedAt: new Date().toISOString(),
        });
      }
      return result;
    },
    [updateUser]
  );

  const removeUserGoalMilestone = useCallback(
    (milestoneId: string): AchievedGoalMilestone[] => {
      const active = currentUserRef.current;
      const updatedList = deleteAchievedGoalMilestoneLocal(milestoneId, active?.id);
      if (active) {
        updateUser({
          ...active,
          achievedGoals: updatedList,
          updatedAt: new Date().toISOString(),
        });
      }
      return updatedList;
    },
    [updateUser]
  );

  const setUserWeightUnit = useCallback(
    (unit: WeightUnit): WeightUnit => {
      const applied = setWeightUnitLocal(unit);
      const active = currentUserRef.current;
      if (active && active.weightUnit !== applied) {
        updateUser({
          ...active,
          weightUnit: applied,
          updatedAt: new Date().toISOString(),
        });
      }
      return applied;
    },
    [updateUser]
  );

  const contextValue = useMemo<AuthContextType>(
    () => ({
      currentUser,
      isAuthOpen,
      setIsAuthOpen,
      isBudgetOpen,
      setIsBudgetOpen,
      isBiometricLocked,
      setIsBiometricLocked,
      handleAuthSuccess,
      handleLogout,
      handleDeleteProfile,
      handleSwitchProfile,
      updateUser,
      handleSaveBudgets,
      saveUserCustomExercise,
      removeUserCustomExercise,
      saveUserExerciseGoal,
      removeUserExerciseGoal,
      recordUserGoalMilestone,
      removeUserGoalMilestone,
      setUserWeightUnit,
    }),
    [
      currentUser,
      isAuthOpen,
      isBudgetOpen,
      isBiometricLocked,
      handleAuthSuccess,
      handleLogout,
      handleDeleteProfile,
      handleSwitchProfile,
      updateUser,
      handleSaveBudgets,
      saveUserCustomExercise,
      removeUserCustomExercise,
      saveUserExerciseGoal,
      removeUserExerciseGoal,
      recordUserGoalMilestone,
      removeUserGoalMilestone,
      setUserWeightUnit,
    ]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  }
  return context;
};

export const useOptionalAuth = (): AuthContextType | null => {
  return useContext(AuthContext) ?? null;
};

