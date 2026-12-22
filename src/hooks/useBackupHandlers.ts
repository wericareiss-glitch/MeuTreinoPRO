/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useState } from 'react';
import {
  BodyMeasurement,
  EquipmentRequirement,
  Exercise,
  GeneratedWorkoutRoutine,
  LevelOption,
  MuscleGroup,
  PeriodizationStrategy,
  SplitOption,
  StrategyOption,
  UserProfile,
  WorkoutLogs,
  WorkoutSessionSummary,
} from '../types/workout';
import type { EncryptedBackupEnvelope } from '../utils/backupCrypto';
import type { WorkoutLiveSnapshot } from '../contexts/WorkoutContext';
import { safeJsonParse, safeStorage } from '../utils/storage';
import { authStorage } from '../utils/auth';
import { getStoredAchievedGoals, getStoredExerciseGoals } from '../utils/exerciseGoals';
import { getWeightUnit } from '../utils/weightUnit';
import { useI18n } from '../utils/i18n';
import { ToastOptions } from '../types/toast';

const MAX_BACKUP_FILE_BYTES = 25 * 1024 * 1024;

interface UseBackupHandlersParams {
  currentUser: UserProfile | null;
  split: SplitOption;
  strategy: StrategyOption;
  level: LevelOption;
  equip: EquipmentRequirement;
  restSeconds: number;
  weeklyBudget: number;
  periodizationStrategy: PeriodizationStrategy;
  exercisesPerMuscle: 1;
  routines: GeneratedWorkoutRoutine[];
  measurements: BodyMeasurement[];
  activeRoutineId: string | null;
  history: WorkoutLogs;
  sessions: WorkoutSessionSummary[];
  weeklyCompletedSets: Record<MuscleGroup, number>;
  getLiveWorkoutSnapshot: () => WorkoutLiveSnapshot;
  showToast: (msg: string, options?: ToastOptions) => void;
}

export function useBackupHandlers(params: UseBackupHandlersParams) {
  const { t, tr } = useI18n();
  const [pendingEncryptedBackup, setPendingEncryptedBackup] =
    useState<EncryptedBackupEnvelope | null>(null);
  const [backupDecryptPassword, setBackupDecryptPassword] = useState('');
  const [backupDecryptError, setBackupDecryptError] = useState<string | null>(null);
  const [isDecryptingBackup, setIsDecryptingBackup] = useState(false);

  const resetDecryptState = useCallback(() => {
    setPendingEncryptedBackup(null);
    setBackupDecryptPassword('');
    setBackupDecryptError(null);
  }, []);

  const handleExportBackup = useCallback(
    async (password?: string) => {
      const { currentUser } = params;
      if (!currentUser) return;
      const activeWeightUnit = currentUser.weightUnit || getWeightUnit();
      const customExercises = safeStorage.get<Exercise[]>(
        `alex_u_${currentUser.id}_custom_exercises`,
        currentUser.customExercises || []
      );
      const exerciseGoals = getStoredExerciseGoals(currentUser.id);
      const achievedGoals = getStoredAchievedGoals(currentUser.id);
      const sanitizedUser: UserProfile = {
        ...currentUser,
        weightUnit: activeWeightUnit,
        customExercises,
        exerciseGoals: Object.keys(exerciseGoals).length > 0 ? exerciseGoals : currentUser.exerciseGoals,
        achievedGoals: achievedGoals.length > 0 ? achievedGoals : currentUser.achievedGoals,
        password: '',
      };
      const liveSnapshot = params.getLiveWorkoutSnapshot();
      const activeRoutineStartedAt =
        liveSnapshot.activeRoutineStartedAt ??
        safeStorage.get<number | null>(`alex_u_${currentUser.id}_active_routine_started_at`, null);
      const { resolveSingleMeasurementPhotosFromIdb } = await import('../utils/photoVaultIdb');
      const hydratedMeasurements = await Promise.all(
        params.measurements.map((m) => resolveSingleMeasurementPhotosFromIdb(currentUser.id, m))
      );
      const backup = {
        app: 'MeuTreinoPro',
        version: '4.5',
        exportedAt: new Date().toISOString(),
        user: sanitizedUser,
        settings: {
          split: params.split,
          strategy: params.strategy,
          level: params.level,
          equip: params.equip,
          restSeconds: params.restSeconds,
          weeklyBudget: params.weeklyBudget,
          periodizationStrategy: params.periodizationStrategy,
          exercisesPerMuscle: params.exercisesPerMuscle,
          weightUnit: activeWeightUnit,
        },
        customExercises,
        exerciseGoals,
        achievedGoals,
        routines: params.routines,
        measurements: hydratedMeasurements,
        activeRoutineId: params.activeRoutineId || null,
        activeRoutineStartedAt: params.activeRoutineId ? activeRoutineStartedAt : null,
        workoutItems: liveSnapshot.workoutItems,
        currentLogs: liveSnapshot.logs,
        historyLogs: params.history,
        sessions: params.sessions,
        weeklyVolume: params.weeklyCompletedSets,
        workoutNotes: liveSnapshot.workoutNotes,
      };

      const plainJson = JSON.stringify(backup, null, 2);
      let outputPayload = plainJson;
      let fileSuffix = '';
      if (password && password.trim()) {
        try {
          const { encryptBackupJson } = await import('../utils/backupCrypto');
          outputPayload = await encryptBackupJson(plainJson, password.trim());
          fileSuffix = '_protected';
        } catch {
          params.showToast(t.common.exportError);
          return;
        }
      }
      const blob = new Blob([outputPayload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const now = new Date();
      const localDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const safeUserSlug =
        (currentUser.username || 'atleta')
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
      params.showToast(
        fileSuffix
          ? tr(
              'Backup criptografado baixado com sucesso!',
              'Encrypted backup downloaded!',
              '¡Respaldo cifrado descargado!'
            )
          : t.backupSuccess
      );
    },
    [params, t, tr]
  );

  const applyRestoredBackupObject = useCallback(
    async (parsed: unknown) => {
      const { currentUser } = params;
      if (!currentUser) return;
      const { applyRestoredBackup } = await import('../utils/backupRestore');
      await applyRestoredBackup(parsed, currentUser);
      if (!currentUser.isVisitor && typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const { reconcileBackupToFirebase } = await import('../services/firebase');
          const refreshedUser = authStorage.getActiveUser() || currentUser;
          await reconcileBackupToFirebase(currentUser.id, refreshedUser);
        } catch {
          // Offline or transient error: dirty queue and cleared incremental cursor will reconcile on next sync
        }
      }
      params.showToast(t.backupRestored);
      window.location.reload();
    },
    [params, t.backupRestored]
  );

  const handleImportBackup = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const inputEl = e.target;
      const file = inputEl.files?.[0];
      if (!file || !params.currentUser) return;
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        params.showToast(
          tr(
            'Arquivo de backup muito grande (máximo 25 MB).',
            'Backup file too large (max 25 MB).',
            'Archivo de respaldo demasiado grande (máx. 25 MB).'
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
          const { isEncryptedBackupEnvelope } = await import('../utils/backupCrypto');
          if (isEncryptedBackupEnvelope(parsed)) {
            setPendingEncryptedBackup(parsed);
            setBackupDecryptPassword('');
            setBackupDecryptError(null);
            return;
          }
          await applyRestoredBackupObject(parsed);
        } catch {
          params.showToast(t.common.importInvalidError);
        } finally {
          inputEl.value = '';
        }
      };
      reader.onerror = () => {
        params.showToast(t.common.importInvalidError);
        inputEl.value = '';
      };
      reader.readAsText(file);
    },
    [params, applyRestoredBackupObject, t.common.importInvalidError, tr]
  );

  const handleConfirmDecryptBackup = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!pendingEncryptedBackup || !params.currentUser) return;
      setBackupDecryptError(null);
      setIsDecryptingBackup(true);
      try {
        const { decryptBackupEnvelope } = await import('../utils/backupCrypto');
        const plainJson = await decryptBackupEnvelope(
          pendingEncryptedBackup,
          backupDecryptPassword
        );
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
    },
    [pendingEncryptedBackup, params.currentUser, backupDecryptPassword, applyRestoredBackupObject, tr]
  );

  return {
    pendingEncryptedBackup,
    backupDecryptPassword,
    setBackupDecryptPassword,
    backupDecryptError,
    isDecryptingBackup,
    resetDecryptState,
    handleExportBackup,
    handleImportBackup,
    handleConfirmDecryptBackup,
  };
}
