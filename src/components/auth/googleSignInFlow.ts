/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UserProfile } from '../../types/workout';
import { authStorage, calculateDefaultBudget, createDefaultBudgets } from '../../utils/auth';
import { safeStorage } from '../../utils/storage';
import { loginWithGoogle } from '../../services/firebaseAuth';
import {
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
} from '../../utils/sessionRebuilder';
import { markBiometricSessionUnlocked } from '../../utils/biometricAuth';
import { logger } from '../../utils/logger';

export interface GoogleSignInFlowResult {
  user?: UserProfile;
  error?: string;
}

type TranslateFn = (pt: string, en: string, es: string) => string;

export async function executeGoogleSignInFlow(tr: TranslateFn): Promise<GoogleSignInFlowResult> {
  try {
    const res = await loginWithGoogle();

    if (res.error || !res.user) {
      return {
        error:
          res.error ||
          tr(
            'Não foi possível entrar com o Google agora.',
            'Could not sign in with Google right now.',
            'No se pudo iniciar sesión con Google ahora.'
          ),
      };
    }

    const [{ fetchUserDataFromFirebase, syncUserProfileToCloud }, { extractTimestamp }] = await Promise.all([
      import('../../services/firebase'),
      import('../../services/dataIntegritySync'),
    ]);

    const gUser = res.user;
    const allUsers = authStorage.getUsers();
    const existing = allUsers.find(
      (u) => u.id === gUser.uid || (u.email && u.email.toLowerCase() === gUser.email?.toLowerCase())
    );

    if (existing) {
      const wasVisitor = Boolean(existing.isVisitor);
      const preLinkLocalTs = extractTimestamp(existing);
      const linked =
        existing.id !== gUser.uid
          ? authStorage.linkGoogleAccount(existing.id, gUser)
          : existing;
      authStorage.setActiveUserId(linked.id);
      markBiometricSessionUnlocked(linked.id, true);

      // Busca o perfil mais recente da nuvem ANTES de sobrescrever no Firestore
      let remoteExisting = null;
      try {
        remoteExisting = await fetchUserDataFromFirebase(linked.id);
      } catch (cloudErr) {
        logger.warn('Falha ao consultar perfil remoto no login Google:', cloudErr);
      }

      if (remoteExisting?.profile) {
        const remoteTs = extractTimestamp(remoteExisting.profile);
        if (wasVisitor || remoteTs >= preLinkLocalTs) {
          const mergedProfile: UserProfile = {
            ...linked,
            ...remoteExisting.profile,
            id: linked.id,
            email: gUser.email || remoteExisting.profile.email || linked.email,
            isVisitor: false,
            password: '',
          };
          authStorage.updateUserPreservingPassword(mergedProfile);
          return { user: mergedProfile };
        }
      }

      try {
        await syncUserProfileToCloud({
          ...linked,
          updatedAt: new Date().toISOString(),
        });
      } catch (syncErr) {
        logger.warn('Falha ao enviar perfil ao Firestore durante login Google:', syncErr);
      }
      return { user: linked };
    }

    // Tenta carregar dados do Firestore caso o usuário já tenha treinos no banco online
    let remoteData = null;
    try {
      remoteData = await fetchUserDataFromFirebase(gUser.uid);
    } catch (cloudErr) {
      logger.warn('Falha ao buscar dados remotos no login Google:', cloudErr);
    }

    if (remoteData?.profile) {
      const normalizedProfile: UserProfile = {
        ...remoteData.profile,
        id: gUser.uid,
        password: '',
      };
      const rawUsers = authStorage._getRawUsers().filter((u) => u.id !== gUser.uid);
      rawUsers.push(normalizedProfile);
      authStorage.saveUsers(rawUsers);
      authStorage.setActiveUserId(normalizedProfile.id);
      markBiometricSessionUnlocked(normalizedProfile.id, true);

      const restoredRoutines = remoteData.routines || [];
      if (restoredRoutines.length > 0) {
        safeStorage.set(`alex_u_${normalizedProfile.id}_routines`, restoredRoutines);
        safeStorage.set(`alex_u_${normalizedProfile.id}_has_init_routines`, true);
      }
      const restoredSessions = remoteData.sessions || [];
      if (restoredSessions.length > 0) {
        safeStorage.set(`alex_u_${normalizedProfile.id}_sessions`, restoredSessions);
        const rebuiltHistory = rebuildHistoryLogsFromSessions(restoredSessions, restoredRoutines, normalizedProfile.id);
        safeStorage.set(`alex_u_${normalizedProfile.id}_history_logs`, rebuiltHistory);
        const rebuiltWeeklyVol = recalculateWeeklyVolumeFromSessions(restoredSessions);
        safeStorage.set(`alex_u_${normalizedProfile.id}_weekly_volume`, rebuiltWeeklyVol);
      }
      if (remoteData.measurements && remoteData.measurements.length > 0) {
        safeStorage.set(`alex_u_${normalizedProfile.id}_measurements`, remoteData.measurements);
      }

      return { user: normalizedProfile };
    }

    // Cria novo perfil vinculado à conta Google do usuário
    const budget = calculateDefaultBudget('intermediate', 'male');
    const nowIso = new Date().toISOString();
    const newUser: UserProfile = {
      id: gUser.uid,
      name: gUser.displayName || 'Atleta',
      username: (gUser.email?.split('@')[0] || `user_${Date.now()}`).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30),
      email: gUser.email || '',
      password: '',
      weightKg: 75,
      heightM: 175,
      gender: 'male',
      level: 'intermediate',
      focus: 'balanced',
      frequency: 4,
      preferredSplit: 'upper_lower',
      exercisesPerMuscle: 1,
      weeklyBudget: budget,
      muscleBudgets: createDefaultBudgets(budget, 'balanced'),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const rawUsers = authStorage._getRawUsers().filter((u) => u.id !== newUser.id);
    rawUsers.push(newUser);
    authStorage.saveUsers(rawUsers);
    authStorage.setActiveUserId(newUser.id);
    markBiometricSessionUnlocked(newUser.id, true);
    try {
      await syncUserProfileToCloud(newUser);
    } catch (syncErr) {
      logger.warn('Falha ao salvar novo perfil no Firestore:', syncErr);
    }
    return { user: newUser };
  } catch (err) {
    logger.error('Erro inesperado no login com Google:', err);
    return {
      error: tr(
        'Não foi possível concluir o login com Google agora. Tente novamente.',
        'Could not complete Google sign-in right now. Please try again.',
        'No se pudo completar el inicio de sesión con Google ahora. Inténtalo de nuevo.'
      ),
    };
  }
}
