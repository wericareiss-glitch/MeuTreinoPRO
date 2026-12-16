/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { UserProfile, MuscleGroup } from '../types/workout';
import { authStorage } from '../utils/auth';
import { getCurrentLanguage, pickLang } from '../utils/i18n';
import {
  auth,
  syncUserProfileToCloud,
  logoutFirebase,
  deleteAllUserDataFromCloud,
} from '../services/firebase';
import { verifyAndMergeDatabase, setupIntegrityAutoSync } from '../services/dataIntegritySync';
import { onAuthStateChanged } from 'firebase/auth';
import {
  checkAndTriggerScheduledNotification,
  checkAndTriggerQuickReminder,
  getQuickReminderTarget,
  getReminderConfig,
  syncHabitsToServiceWorker,
  clearServiceWorkerHabitSchedule,
} from '../utils/notifications';
import {
  isBiometricAppLockEnabled,
  isBiometricSessionUnlocked,
  markBiometricSessionUnlocked,
  getAppLockTimeoutMinutes,
  onBiometricChange,
} from '../utils/biometricAuth';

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
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{
  children: React.ReactNode;
  onShowToast: (msg: string) => void;
}> = ({ children, onShowToast }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => authStorage.getActiveUser());
  const [isAuthOpen, setIsAuthOpen] = useState<boolean>(() => !authStorage.getActiveUser());
  const [isBudgetOpen, setIsBudgetOpen] = useState(false);
  const [firebaseAuthUid, setFirebaseAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [isBiometricLocked, setIsBiometricLocked] = useState<boolean>(() => {
    const u = authStorage.getActiveUser();
    if (!u) return false;
    return isBiometricAppLockEnabled(u.id) && !isBiometricSessionUnlocked(u.id);
  });

  const currentUserRef = useRef<UserProfile | null>(currentUser);
  currentUserRef.current = currentUser;
  const lastSyncedUidRef = useRef<string | null>(null);
  const backgroundHiddenAtRef = useRef<number | null>(null);

  // Sync biometrics & PIN lock
  useEffect(() => {
    const syncBiometricLock = () => {
      if (!currentUser) {
        setIsBiometricLocked(false);
        return;
      }
      setIsBiometricLocked(
        isBiometricAppLockEnabled(currentUser.id) &&
          !isBiometricSessionUnlocked(currentUser.id)
      );
    };
    syncBiometricLock();
    return onBiometricChange(syncBiometricLock);
  }, [currentUser?.id]);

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

  // Push notifications check (lembretes diários + timer rápido persistido em qualquer aba)
  useEffect(() => {
    if (!currentUser?.id) return;
    const uid = currentUser.id;
    const athleteName = currentUser.name || 'Atleta';
    let quickTimeout: ReturnType<typeof setTimeout> | null = null;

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

    checkNow();
    const interval = setInterval(checkNow, 25000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkNow();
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
    return () => {
      clearInterval(interval);
      if (quickTimeout) clearTimeout(quickTimeout);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('meutreino:quick-reminder-updated', handleQuickUpdated);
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

  // Sincronização bidirecional única por sessão autenticada + auto-sync em segundo plano (online / visibilitychange)
  useEffect(() => {
    const uid = currentUser?.id;
    if (
      uid &&
      !currentUser.isVisitor &&
      !uid.startsWith('user_guest_') &&
      firebaseAuthUid === uid
    ) {
      if (lastSyncedUidRef.current !== uid) {
        lastSyncedUidRef.current = uid;
        verifyAndMergeDatabase(uid, { silent: true }).catch(() => {});
      }
      return setupIntegrityAutoSync(uid, undefined, { skipInitial: true });
    }
    return undefined;
  }, [currentUser?.id, currentUser?.isVisitor, firebaseAuthUid]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseAuthUid(fbUser?.uid || null);
      if (!fbUser) {
        lastSyncedUidRef.current = null;
      }
    });
    return () => unsubscribe();
  }, []);

  const handleAuthSuccess = useCallback((user: UserProfile) => {
    setCurrentUser(user);
    setIsAuthOpen(false);
    authStorage.setActiveUserId(user.id);
    const userReminderCfg = getReminderConfig(user.id);
    if (userReminderCfg.enabled) {
      syncHabitsToServiceWorker(userReminderCfg, user.id);
    } else {
      clearServiceWorkerHabitSchedule();
    }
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
    clearServiceWorkerHabitSchedule();
    lastSyncedUidRef.current = null;
    authStorage.logout();
    logoutFirebase().catch(() => {});
    setCurrentUser(null);
    setIsAuthOpen(true);
    const lang = getCurrentLanguage();
    onShowToast(pickLang(lang, 'Sessão encerrada.', 'Signed out.', 'Sesión cerrada.'));
  }, [onShowToast]);

  const handleDeleteProfile = useCallback((userId: string) => {
    const prevUid = currentUserRef.current?.id;
    if (prevUid) {
      markBiometricSessionUnlocked(prevUid, false);
    }
    markBiometricSessionUnlocked(userId, false);
    clearServiceWorkerHabitSchedule();
    lastSyncedUidRef.current = null;

    const shouldDeleteCloud = Boolean(auth.currentUser && auth.currentUser.uid === userId);
    authStorage.deleteUser(userId);
    authStorage.logout();
    setCurrentUser(null);
    setIsAuthOpen(true);

    if (shouldDeleteCloud) {
      deleteAllUserDataFromCloud(userId)
        .catch(() => {})
        .finally(() => {
          logoutFirebase().catch(() => {});
        });
    } else {
      logoutFirebase().catch(() => {});
    }
    const lang = getCurrentLanguage();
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
    clearServiceWorkerHabitSchedule();
    lastSyncedUidRef.current = null;
    authStorage.logout();
    logoutFirebase().catch(() => {});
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
    if (!saved.isVisitor && auth.currentUser?.uid === saved.id) {
      syncUserProfileToCloud(saved).catch(() => {});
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
      if (!updated.isVisitor && auth.currentUser?.uid === updated.id) {
        syncUserProfileToCloud(updated).catch(() => {});
      }
    }
    setIsBudgetOpen(false);
  }, [currentUser, onShowToast]);

  return (
    <AuthContext.Provider
      value={{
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
      }}
    >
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
