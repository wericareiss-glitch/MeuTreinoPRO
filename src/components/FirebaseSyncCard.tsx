/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Cloud, 
  RefreshCw, 
  Check, 
  AlertCircle, 
  ShieldCheck, 
  DownloadCloud, 
  UploadCloud, 
  UserCheck,
  ChevronDown,
  ChevronUp,
  Smartphone,
  Layers,
  History,
  Activity,
  User
} from 'lucide-react';
import { UserProfile } from '../types/workout';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { auth } from '../services/firebaseAuth';
import type { IntegrityReport } from '../services/dataIntegritySync';
import {
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
} from '../utils/sessionRebuilder';
import { safeStorage } from '../utils/storage';
import { authStorage } from '../utils/auth';
import { soundManager } from '../utils/audio';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useI18n } from '../utils/i18n';
import { useSyncStatus } from '../utils/syncStatus';
import type { SyncConflictResolution } from '../utils/syncConflict';
import { CUSTOM_EXERCISES_UPDATED_EVENT } from '../utils/customExercisesStorage';
import {
  ACHIEVED_GOALS_UPDATED_EVENT,
  EXERCISE_GOALS_UPDATED_EVENT,
} from '../utils/exerciseGoals';
import { syncWeightUnitFromProfile } from '../utils/weightUnit';

interface FirebaseSyncCardProps {
  user: UserProfile;
  onRefreshData?: () => void;
}

export const FirebaseSyncCard: React.FC<FirebaseSyncCardProps> = ({ user, onRefreshData }) => {
  const { tr, dateLocale } = useI18n();
  const syncStatus = useSyncStatus(user.id);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isVerifyingIntegrity, setIsVerifyingIntegrity] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(() => {
    return safeStorage.get<string | null>(`firebase_last_sync_${user.id}`, null);
  });

  const [integrityReport, setIntegrityReport] = useState<IntegrityReport | null>(() => {
    return safeStorage.get<IntegrityReport | null>(`firebase_last_integrity_report_${user.id}`, null);
  });

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info' | 'loading'; message: string } | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const activeUserIdRef = useRef(user.id);
  activeUserIdRef.current = user.id;
  const [firebaseAuthUser, setFirebaseAuthUser] = useState<FirebaseUser | null>(() => auth.currentUser);

  const scheduleClearFeedback = useCallback((onlyInfo = false, ms = 5000) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      if (!isMountedRef.current) return;
      setFeedback((prev) => (onlyInfo ? (prev?.type === 'info' ? null : prev) : null));
    }, ms);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseAuthUser(fbUser);
    });
    return () => unsubscribe();
  }, []);

  const isCloudConnected = Boolean(
    firebaseAuthUser &&
      firebaseAuthUser.uid === user.id &&
      !user.isVisitor &&
      !user.id.startsWith('user_guest_')
  );
  // Email ou ID da conta autenticada
  const activeEmail =
    (isCloudConnected ? firebaseAuthUser?.email : null) ||
    (user.isVisitor
      ? tr('Atleta Visitante (Local)', 'Guest Athlete (Local)', 'Atleta Invitado (Local)')
      : user.email || user.name);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setLastSyncTime(safeStorage.get<string | null>(`firebase_last_sync_${user.id}`, null));
    setIntegrityReport(safeStorage.get<IntegrityReport | null>(`firebase_last_integrity_report_${user.id}`, null));
    setFeedback(null);
    setConfirmRestore(false);
    setIsSyncing(false);
    setIsRestoring(false);
    setIsVerifyingIntegrity(false);

    const handleSyncApplied = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.userId === user.id) {
        setLastSyncTime(safeStorage.get<string | null>(`firebase_last_sync_${user.id}`, null));
        if (detail.report) {
          setIntegrityReport(detail.report);
        }
      }
    };
    window.addEventListener('meutreino:remote-sync-applied', handleSyncApplied);
    return () => window.removeEventListener('meutreino:remote-sync-applied', handleSyncApplied);
  }, [user.id]);

  const formatLastSync = (isoString: string | null) => {
    if (!isoString) return tr('Ainda não sincronizado', 'Not synced yet', 'Aún no sincronizado');
    try {
      const d = new Date(isoString);
      const dateStr = d.toLocaleDateString(dateLocale);
      const timeStr = d.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
      return tr(
        `Última verificação: ${dateStr} às ${timeStr}`,
        `Last check: ${dateStr} at ${timeStr}`,
        `Última verificación: ${dateStr} a las ${timeStr}`
      );
    } catch {
      return tr('Sincronizado recentemente', 'Synced recently', 'Sincronizado recientemente');
    }
  };

  // 1. Verificação de integridade e merge automático com Firestore
  const handleVerifyAndMerge = async (resolution?: SyncConflictResolution) => {
    if (isVerifyingIntegrity || !isOnline) return;
    if (!auth.currentUser || auth.currentUser.uid !== user.id || user.isVisitor || user.id.startsWith('user_guest_')) {
      setFeedback({
        type: 'info',
        message: tr(
          'Modo visitante / local ativo. Seus dados estão salvos com segurança no aparelho. Conecte sua conta Google para sincronizar com a nuvem.',
          'Guest / local mode active. Your data is safely saved on this device. Connect your Google account to sync with the cloud.',
          'Modo invitado / local activo. Tus datos están seguros en este dispositivo. Conecta tu cuenta de Google para sincronizar con la nube.'
        ),
      });
      scheduleClearFeedback(true);
      return;
    }
    const targetUserId = user.id;
    setIsVerifyingIntegrity(true);
    setFeedback({
      type: 'loading',
      message: tr(
        'Comparando seus dados locais com a nuvem...',
        'Comparing your local data with the cloud...',
        'Comparando tus datos locales con la nube...'
      ),
    });
    soundManager.vibrate(20);

    try {
      const { verifyAndMergeDatabase } = await import('../services/dataIntegritySync');
      const report = await verifyAndMergeDatabase(targetUserId, {
        force: true,
        ...(resolution ? { resolution } : {}),
      });
      if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
      setIntegrityReport(report);

      if (report.status === 'error') {
        setFeedback({
          type: 'error',
          message: tr(
            'Não foi possível completar a verificação. Verifique sua conexão.',
            'Could not complete verification. Check your connection.',
            'No se pudo completar la verificación. Revisa tu conexión.'
          ),
        });
      } else {
        setLastSyncTime(report.timestamp);
        if (report.discrepanciesResolved > 0) {
          setFeedback({
            type: 'success',
            message: tr(
              `Integridade restaurada! ${report.discrepanciesResolved} item(ns) foram mesclados automaticamente entre seus dispositivos.`,
              `Integrity restored! ${report.discrepanciesResolved} item(s) were automatically merged across your devices.`,
              `¡Integridad restaurada! ${report.discrepanciesResolved} elemento(s) se fusionaron automáticamente entre tus dispositivos.`
            ),
          });
          soundManager.vibrate([40, 60, 40]);
          setShowDetails(true);
        } else {
          setFeedback({
            type: 'success',
            message: tr(
              'Tudo sincronizado! Todos os seus treinos, rotinas e medidas estão salvos na nuvem.',
              'All synced! All your workouts, routines and measurements are saved in the cloud.',
              '¡Todo sincronizado! Todos tus entrenos, rutinas y medidas están guardados en la nube.'
            ),
          });
          soundManager.vibrate(30);
        }
      }

      if (onRefreshData) {
        onRefreshData();
      }
    } catch {
      if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
      setFeedback({
        type: 'error',
        message: tr(
          'Erro inesperado na verificação de integridade.',
          'Unexpected error during integrity check.',
          'Error inesperado durante la verificación de integridad.'
        ),
      });
    } finally {
      if (isMountedRef.current && activeUserIdRef.current === targetUserId) {
        setIsVerifyingIntegrity(false);
        scheduleClearFeedback(true);
      }
    }
  };

  // 2. Envio manual direto de todos os dados locais
  const handleSyncNow = async () => {
    if (isSyncing || !isOnline) return;
    if (!auth.currentUser || auth.currentUser.uid !== user.id || user.isVisitor || user.id.startsWith('user_guest_')) {
      setFeedback({
        type: 'info',
        message: tr(
          'Conecte sua conta Google no perfil ou na tela de login para salvar seus dados na nuvem.',
          'Connect your Google account in Profile or on the login screen to save your data to the cloud.',
          'Conecta tu cuenta de Google en el perfil o en la pantalla de inicio para guardar tus datos en la nube.'
        ),
      });
      scheduleClearFeedback(true);
      return;
    }
    const targetUserId = user.id;
    const targetUser = user;
    setIsSyncing(true);
    setFeedback(null);
    try {
      const { syncAllToFirebase } = await import('../services/firebase');
      const success = await syncAllToFirebase(targetUserId, targetUser);
      if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
      if (success) {
        const nowIso = new Date().toISOString();
        safeStorage.set(`firebase_last_sync_${targetUserId}`, nowIso);
        setLastSyncTime(nowIso);
        setFeedback({
          type: 'success',
          message: tr(
            'Backup completo enviado para a nuvem com sucesso!',
            'Full backup uploaded to the cloud successfully!',
            '¡Copia de seguridad completa enviada a la nube con éxito!'
          ),
        });
        soundManager.vibrate([30, 50, 30]);
      } else {
        setFeedback({
          type: 'error',
          message: tr(
            'Não foi possível enviar agora. Verifique sua conexão.',
            'Could not upload right now. Check your connection.',
            'No se pudo subir ahora. Revisa tu conexión.'
          ),
        });
      }
    } catch {
      if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
      setFeedback({
        type: 'error',
        message: tr(
          'Erro inesperado no envio de dados.',
          'Unexpected error uploading data.',
          'Error inesperado al subir los datos.'
        ),
      });
    } finally {
      if (isMountedRef.current && activeUserIdRef.current === targetUserId) {
        setIsSyncing(false);
        scheduleClearFeedback(false);
      }
    }
  };

  // 3. Download completo da nuvem
  const handleRestoreFromCloud = async () => {
    if (isRestoring || !isOnline) return;
    if (!auth.currentUser || auth.currentUser.uid !== user.id || user.isVisitor || user.id.startsWith('user_guest_')) {
      setFeedback({
        type: 'info',
        message: tr(
          'Conecte sua conta Google para restaurar seus treinos salvos na nuvem.',
          'Connect your Google account to restore your workouts saved in the cloud.',
          'Conecta tu cuenta de Google para restaurar tus entrenamientos guardados en la nube.'
        ),
      });
      scheduleClearFeedback(true);
      return;
    }
    const targetUserId = user.id;
    const targetUser = user;
    setIsRestoring(true);
    setFeedback(null);
    try {
      const { fetchUserDataFromFirebase } = await import('../services/firebase');
      const remoteData = await fetchUserDataFromFirebase(targetUserId);
      if (!isMountedRef.current || activeUserIdRef.current !== targetUserId || auth.currentUser?.uid !== targetUserId) {
        return;
      }
      if (remoteData) {
        const hasProfile = Boolean(remoteData.profile);
        const restoredRoutines = remoteData.routines || [];
        const restoredSessions = remoteData.sessions || [];
        const restoredMeasurements = remoteData.measurements || [];

        if (!hasProfile && restoredRoutines.length === 0 && restoredSessions.length === 0 && restoredMeasurements.length === 0) {
          setFeedback({
            type: 'info',
            message: tr(
              'Nenhum dado salvo foi encontrado na nuvem para esta conta. Seus dados locais foram preservados.',
              'No saved data was found in the cloud for this account. Your local data was preserved.',
              'No se encontraron datos guardados en la nube para esta cuenta. Tus datos locales se conservaron.'
            ),
          });
          return;
        }

        // Limpa tombstones locais, fila offline e qualquer treino em andamento órfão para alinhar com a nuvem
        safeStorage.remove(`alex_u_${targetUserId}_deleted_tombstones`);
        safeStorage.remove(`alex_u_${targetUserId}_dirty_sync_queue`);
        safeStorage.remove(`alex_u_${targetUserId}_active_routine_id`);
        safeStorage.remove(`alex_u_${targetUserId}_active_routine_started_at`);
        safeStorage.remove(`alex_u_${targetUserId}_workout`);
        safeStorage.remove(`alex_u_${targetUserId}_current_logs`);
        safeStorage.remove(`alex_u_${targetUserId}_workout_notes`);

        let restoredProfile: UserProfile | undefined = undefined;
        if (remoteData.profile) {
          restoredProfile = {
            ...targetUser,
            ...remoteData.profile,
            id: targetUserId,
            password: '',
          };
          restoredProfile = authStorage.updateUserPreservingPassword(restoredProfile, {
            preserveUpdatedAt: true,
          });
          const restoredCustomEx = Array.isArray(restoredProfile.customExercises)
            ? restoredProfile.customExercises
            : [];
          const restoredGoals =
            restoredProfile.exerciseGoals && typeof restoredProfile.exerciseGoals === 'object'
              ? restoredProfile.exerciseGoals
              : {};
          const restoredAchieved = Array.isArray(restoredProfile.achievedGoals)
            ? restoredProfile.achievedGoals
            : [];
          safeStorage.set(`alex_u_${targetUserId}_custom_exercises`, restoredCustomEx);
          safeStorage.set(`alex_u_${targetUserId}_exercise_goals`, restoredGoals);
          safeStorage.set(`alex_u_${targetUserId}_achieved_goals`, restoredAchieved);
          syncWeightUnitFromProfile(restoredProfile.weightUnit);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent(CUSTOM_EXERCISES_UPDATED_EVENT, {
                detail: { userId: targetUserId, exercises: restoredCustomEx },
              })
            );
            window.dispatchEvent(
              new CustomEvent(EXERCISE_GOALS_UPDATED_EVENT, {
                detail: { userId: targetUserId, goals: restoredGoals },
              })
            );
            window.dispatchEvent(
              new CustomEvent(ACHIEVED_GOALS_UPDATED_EVENT, {
                detail: { userId: targetUserId, milestones: restoredAchieved },
              })
            );
          }
        }
        safeStorage.set(`alex_u_${targetUserId}_routines`, restoredRoutines);
        safeStorage.set(`alex_u_${targetUserId}_has_init_routines`, true);
        safeStorage.set(`alex_u_${targetUserId}_sessions`, restoredSessions);
        safeStorage.set(
          `alex_u_${targetUserId}_history_logs`,
          rebuildHistoryLogsFromSessions(restoredSessions, restoredRoutines, targetUserId)
        );
        safeStorage.set(
          `alex_u_${targetUserId}_weekly_volume`,
          recalculateWeeklyVolumeFromSessions(restoredSessions)
        );
        const { saveMeasurementsPhotosBatchToIdb } = await import('../utils/photoVaultIdb');
        const strippedMeasurements = await saveMeasurementsPhotosBatchToIdb(
          targetUserId,
          restoredMeasurements
        );
        safeStorage.set(`alex_u_${targetUserId}_measurements`, strippedMeasurements);

        const nowIso = new Date().toISOString();
        safeStorage.set(`firebase_last_sync_${targetUserId}`, nowIso);
        safeStorage.set(`firebase_last_incremental_sync_${targetUserId}`, nowIso);
        setLastSyncTime(nowIso);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('meutreino:remote-sync-applied', {
              detail: {
                userId: targetUserId,
                hasLocalUpdates: true,
                clearActiveWorkout: true,
                profileUpdated: hasProfile,
                ...(restoredProfile ? { profile: restoredProfile } : {}),
                routines: restoredRoutines,
                sessions: restoredSessions,
                measurements: restoredMeasurements,
              },
            })
          );
        }
        setFeedback({
          type: 'success',
          message: tr(
            'Dados restaurados da nuvem para este aparelho com sucesso!',
            'Data restored from the cloud to this device successfully!',
            '¡Datos restaurados desde la nube a este dispositivo con éxito!'
          ),
        });
        soundManager.vibrate([40, 60, 40]);
        if (onRefreshData) {
          onRefreshData();
        }
      } else {
        setFeedback({
          type: 'error',
          message: tr(
            'Nenhum dado encontrado na nuvem para esta conta.',
            'No data found in the cloud for this account.',
            'No se encontraron datos en la nube para esta cuenta.'
          ),
        });
      }
    } catch {
      if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
      setFeedback({
        type: 'error',
        message: tr(
          'Erro ao baixar dados da nuvem.',
          'Error downloading data from the cloud.',
          'Error al descargar datos de la nube.'
        ),
      });
    } finally {
      if (isMountedRef.current && activeUserIdRef.current === targetUserId) {
        setIsRestoring(false);
        scheduleClearFeedback(false);
      }
    }
  };

  return (
    <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-400 border border-emerald-500/25 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
              {tr('Backup & Sincronização na Nuvem', 'Cloud Backup & Sync', 'Copia y Sincronización en la Nube')}
            </h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mt-0.5">
              <span className={isCloudConnected ? 'text-emerald-400 font-semibold' : 'text-slate-300 font-medium'}>
                {isCloudConnected
                  ? tr('Nuvem conectada', 'Cloud connected', 'Nube conectada')
                  : tr('Salvo no aparelho', 'Saved on device', 'Guardado en el dispositivo')}
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <span>
                  {isOnline
                    ? tr('Online', 'Online', 'En línea')
                    : tr('Offline (salva local)', 'Offline (local save)', 'Sin conexión (local)')}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Informações da Conta e Sincronismo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-800/75">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-800/80 flex items-center justify-center text-slate-300 shrink-0">
            <UserCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-medium text-slate-400 block">
              {tr('Conta do atleta', 'Athlete account', 'Cuenta del atleta')}
            </span>
            <span className="text-xs font-semibold text-slate-200 truncate block">
              {activeEmail || user.name || tr('Atleta Autenticado', 'Authenticated Athlete', 'Atleta Autenticado')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-800/80 flex items-center justify-center text-slate-300 shrink-0">
            <RefreshCw className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-medium text-slate-400 block">
              {tr('Integridade dos dados', 'Data integrity', 'Integridad de datos')}
            </span>
            <span className="text-xs text-slate-300 truncate block">
              {formatLastSync(lastSyncTime)}
            </span>
          </div>
        </div>
      </div>

      {/* Mensagem de Feedback */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live={feedback.type === 'error' ? 'assertive' : 'polite'}
          aria-atomic="true"
          className={`mb-4 p-3 rounded-2xl border text-xs flex items-center gap-2.5 transition-colors animate-fadeIn ${
            feedback.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
              : feedback.type === 'info' || feedback.type === 'loading'
              ? 'bg-slate-900/80 border-slate-700 text-slate-200'
              : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : feedback.type === 'loading' ? (
            <RefreshCw className="w-4 h-4 shrink-0 text-emerald-400 animate-spin" />
          ) : feedback.type === 'info' ? (
            <Cloud className="w-4 h-4 shrink-0 text-slate-300" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Aviso de conflito pendente entre dispositivos */}
      {syncStatus.pendingConflict && syncStatus.pendingConflict.userId === user.id && (
        <div className="p-3.5 rounded-2xl bg-amber-950/30 border border-amber-500/40 space-y-2.5 animate-fadeIn">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-amber-200">
              {tr(
                'Alterações locais pendentes e novidades na nuvem',
                'Pending local changes & newer cloud data',
                'Cambios locales pendientes y novedades en la nube'
              )}
            </p>
            <p className="text-[11px] text-amber-100/80 font-mono tabular-nums">
              {tr(
                `${syncStatus.pendingConflict.localPendingCount} pendente(s) aqui · ${syncStatus.pendingConflict.remoteNewerCount} mais novo(s) na nuvem`,
                `${syncStatus.pendingConflict.localPendingCount} pending here · ${syncStatus.pendingConflict.remoteNewerCount} newer in cloud`,
                `${syncStatus.pendingConflict.localPendingCount} pendiente(s) aquí · ${syncStatus.pendingConflict.remoteNewerCount} más nuevo(s) en la nube`
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isVerifyingIntegrity || !isOnline}
              onClick={() => handleVerifyAndMerge('smart_merge')}
              className="flex-1 min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation"
            >
              {tr('Mesclar com segurança', 'Smart Merge', 'Combinar con seguridad')}
            </button>
            <button
              type="button"
              disabled={isVerifyingIntegrity || !isOnline}
              onClick={() => handleVerifyAndMerge('keep_local')}
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation"
            >
              {tr('Manter local', 'Keep local', 'Mantener local')}
            </button>
            <button
              type="button"
              disabled={isVerifyingIntegrity || !isOnline}
              onClick={() => handleVerifyAndMerge('use_cloud')}
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation"
            >
              {tr('Usar nuvem', 'Use cloud', 'Usar nube')}
            </button>
          </div>
        </div>
      )}

      {/* Botão Principal: Verificar Integridade & Mesclar */}
      <div className="space-y-2.5 mb-4">
        <button
          type="button"
          onClick={() => handleVerifyAndMerge('smart_merge')}
          disabled={isVerifyingIntegrity || !isOnline}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-2xl font-bold text-xs sm:text-sm bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 shadow-lg shadow-emerald-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-[background-color,border-color,color,transform,opacity] cursor-pointer touch-manipulation"
        >
          <ShieldCheck className={`w-5 h-5 ${isVerifyingIntegrity ? 'animate-spin' : ''}`} />
          <span>
            {isVerifyingIntegrity
              ? tr('Sincronizando Dados...', 'Syncing Data...', 'Sincronizando Datos...')
              : tr('Sincronizar e Verificar Dados', 'Sync & Verify Data', 'Sincronizar y Verificar Datos')}
          </span>
        </button>

        {/* Ações Secundárias */}
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={isSyncing || !isOnline}
            className="flex-1 min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-50 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.98] touch-manipulation"
            title={tr('Enviar todos os treinos e registros para a nuvem', 'Upload all workouts and logs to the cloud', 'Subir todos los entrenamientos y registros a la nube')}
          >
            <UploadCloud className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? tr('Enviando...', 'Uploading...', 'Subiendo...') : tr('Enviar para a Nuvem', 'Upload to Cloud', 'Subir a la Nube')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isCloudConnected) {
                handleRestoreFromCloud();
                return;
              }
              setConfirmRestore(true);
            }}
            disabled={isRestoring || !isOnline}
            className="flex-1 min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-50 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.98] touch-manipulation"
            title={tr('Restaurar dados salvos na nuvem para este aparelho', 'Restore cloud-saved data to this device', 'Restaurar datos guardados en la nube a este dispositivo')}
          >
            <DownloadCloud className={`w-4 h-4 ${isRestoring ? 'animate-spin' : ''}`} />
            <span>{isRestoring ? tr('Baixando...', 'Downloading...', 'Descargando...') : tr('Restaurar da Nuvem', 'Restore from Cloud', 'Restaurar desde la Nube')}</span>
          </button>
        </div>

        {confirmRestore && (
          <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 space-y-2.5 animate-fadeIn">
            <p className="text-xs text-amber-200 leading-relaxed">
              {tr(
                'Atenção: restaurar da nuvem substituirá seus treinos, histórico e medidas locais pela cópia da nuvem e encerrará qualquer treino em andamento neste aparelho. Para unir alterações sem perder nada, use "Sincronizar e Verificar Dados".',
                'Warning: restoring from the cloud will replace your local routines, history, and measurements with the cloud copy and close any active workout on this device. To merge changes without losing anything, use "Sync & Verify Data".',
                'Atención: restaurar desde la nube reemplazará tus rutinas, historial y medidas locales por la copia en la nube y cerrará cualquier entreno en curso en este dispositivo. Para unir cambios sin perder nada, usa "Sincronizar y Verificar Datos".'
              )}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRestore(false)}
                className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer active:scale-95 touch-manipulation"
              >
                {tr('Cancelar', 'Cancel', 'Cancelar')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmRestore(false);
                  handleRestoreFromCloud();
                }}
                disabled={isRestoring || !isOnline}
                className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors disabled:opacity-50 cursor-pointer active:scale-95 touch-manipulation"
              >
                {tr('Confirmar Restauração', 'Confirm Restore', 'Confirmar Restauración')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Botão de Expansão do Relatório de Sincronização */}
      <button
        type="button"
        onClick={() => setShowDetails((prev) => !prev)}
        className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/50 hover:bg-slate-900 border border-slate-800/80 text-xs text-slate-400 hover:text-slate-200 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.99] touch-manipulation"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{tr('Resumo da Sincronização', 'Sync Summary', 'Resumen de Sincronización')}</span>
          {integrityReport && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span
                className={`text-[11px] font-mono tabular-nums font-semibold ${
                  integrityReport.status === 'error'
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                }`}
              >
                {integrityReport.status === 'error'
                  ? tr('Erro', 'Error', 'Error')
                  : integrityReport.status === 'healthy'
                  ? tr('Sincronizado', 'Synced', 'Sincronizado')
                  : tr(
                      `${integrityReport.discrepanciesResolved} atualizados`,
                      `${integrityReport.discrepanciesResolved} updated`,
                      `${integrityReport.discrepanciesResolved} actualizados`
                    )}
              </span>
            </>
          )}
        </span>
        {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {/* Painel Expansível de Detalhes da Integridade */}
      {showDetails && (
        <div className="mt-3 p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-3 animate-fadeIn text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {/* Sessões / Histórico */}
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <History className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-semibold text-[11px]">{tr('Treinos', 'Workouts', 'Entrenos')}</span>
              </div>
              <div className="text-slate-200 font-mono tabular-nums text-xs">
                {integrityReport?.details.sessions.mergedTotal ?? '—'}
                <span className="text-[11px] text-slate-400 block">
                  {integrityReport?.details.sessions.localCount ?? 0} loc / {integrityReport?.details.sessions.remoteCount ?? 0} {tr('nuvem', 'cloud', 'nube')}
                </span>
              </div>
            </div>

            {/* Rotinas */}
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Layers className="w-3.5 h-3.5 text-slate-300" />
                <span className="font-semibold text-[11px]">{tr('Rotinas', 'Routines', 'Rutinas')}</span>
              </div>
              <div className="text-slate-200 font-mono tabular-nums text-xs">
                {integrityReport?.details.routines.mergedTotal ?? '—'}
                <span className="text-[11px] text-slate-400 block">
                  {integrityReport?.details.routines.localCount ?? 0} loc / {integrityReport?.details.routines.remoteCount ?? 0} {tr('nuvem', 'cloud', 'nube')}
                </span>
              </div>
            </div>

            {/* Medidas */}
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Activity className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-semibold text-[11px]">{tr('Medidas', 'Measures', 'Medidas')}</span>
              </div>
              <div className="text-slate-200 font-mono tabular-nums text-xs">
                {integrityReport?.details.measurements.mergedTotal ?? '—'}
                <span className="text-[11px] text-slate-400 block">
                  {integrityReport?.details.measurements.localCount ?? 0} loc / {integrityReport?.details.measurements.remoteCount ?? 0} {tr('nuvem', 'cloud', 'nube')}
                </span>
              </div>
            </div>

            {/* Perfil */}
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <User className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-semibold text-[11px]">{tr('Perfil', 'Profile', 'Perfil')}</span>
              </div>
              <div className="text-emerald-400 font-medium text-[11px]">
                {!integrityReport
                  ? '—'
                  : integrityReport.details.profile.status === 'in_sync'
                  ? tr('Sincronizado', 'Synced', 'Sincronizado')
                  : integrityReport.details.profile.status === 'merged_to_local'
                  ? tr('Atualizado', 'Updated', 'Actualizado')
                  : tr('Alinhado', 'Aligned', 'Alineado')}
              </div>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
            <Smartphone className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-slate-200 font-semibold block mb-0.5">
                {isCloudConnected
                  ? tr('Sincronização Multi-Dispositivo Ativa', 'Multi-Device Sync Active', 'Sincronización Multidispositivo Activa')
                  : tr('Armazenamento Local Ativo', 'Local Storage Active', 'Almacenamiento Local Activo')}
              </span>
              {isCloudConnected
                ? tr(
                    'O aplicativo sincroniza automaticamente seus treinos ao reconectar à internet, permitindo usar o celular na academia e o computador em casa sem perder nenhuma série.',
                    'The app automatically syncs your workouts when reconnecting to the internet, letting you train on mobile and review on desktop without losing a single set.',
                    'La app sincroniza automáticamente tus entrenamientos al reconectarte a internet, permitiéndote entrenar en el móvil y revisar en el ordenador sin perder ninguna serie.'
                  )
                : tr(
                    'Seus treinos estão salvos com segurança neste aparelho. Conecte uma conta Google para ativar a sincronização automática na nuvem.',
                    'Your workouts are safely saved on this device. Connect a Google account to enable automatic cloud sync.',
                    'Tus entrenamientos están guardados de forma segura en este dispositivo. Conecta una cuenta de Google para activar la sincronización automática en la nube.'
                  )}
            </div>
          </div>
        </div>
      )}

      <p className="text-[11px] text-slate-500 text-center mt-3">
        {isCloudConnected
          ? tr(
              '✓ Sincronização automática entre este aparelho e a nuvem ativada',
              '✓ Automatic sync between this device and the cloud is active',
              '✓ Sincronización automática entre este dispositivo y la nube activada'
            )
          : tr(
              'Modo local ativo · Conecte sua conta Google para backup automático na nuvem',
              'Local mode active · Connect your Google account for automatic cloud backup',
              'Modo local activo · Conecta tu cuenta de Google para copia automática en la nube'
            )}
      </p>
    </div>
  );
};
