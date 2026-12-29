/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { GeneratedWorkoutRoutine, UserProfile } from '../../types/workout';
import { TabType } from '../../types/navigation';
import { createDefaultBudgets } from '../../utils/auth';
import { useI18n } from '../../utils/i18n';
import { markOnboardingCompleted } from '../../utils/onboarding';
import { useAuth } from '../../contexts/AuthContext';
import { useHistory } from '../../contexts/HistoryContext';
import { useWorkoutState, useWorkoutActions } from '../../contexts/WorkoutContext';

const EncryptedBackupSheet = React.lazy(() =>
  import('./EncryptedBackupSheet').then((m) => ({ default: m.EncryptedBackupSheet }))
);
const AuthModal = React.lazy(() =>
  import('../AuthModal').then((m) => ({ default: m.AuthModal }))
);
const BiometricLockScreen = React.lazy(() =>
  import('../BiometricLockScreen').then((m) => ({ default: m.BiometricLockScreen }))
);
const WarmupModal = React.lazy(() =>
  import('../WarmupModal').then((m) => ({ default: m.WarmupModal }))
);
const HistoryModal = React.lazy(() =>
  import('../HistoryModal').then((m) => ({ default: m.HistoryModal }))
);
const SwapExerciseModal = React.lazy(() =>
  import('../SwapExerciseModal').then((m) => ({ default: m.SwapExerciseModal }))
);
const VolumeBudgetModal = React.lazy(() =>
  import('../VolumeBudgetModal').then((m) => ({ default: m.VolumeBudgetModal }))
);
const AddExerciseModal = React.lazy(() =>
  import('../AddExerciseModal').then((m) => ({ default: m.AddExerciseModal }))
);
const WorkoutSummaryModal = React.lazy(() =>
  import('../WorkoutSummaryModal').then((m) => ({ default: m.WorkoutSummaryModal }))
);
const ExerciseAnalyticsModal = React.lazy(() =>
  import('../ExerciseAnalyticsModal').then((m) => ({ default: m.ExerciseAnalyticsModal }))
);
const BodyMeasurementsModal = React.lazy(() =>
  import('../BodyMeasurementsModal').then((m) => ({ default: m.BodyMeasurementsModal }))
);
const ManualWorkoutModal = React.lazy(() =>
  import('../ManualWorkoutModal').then((m) => ({ default: m.ManualWorkoutModal }))
);
const ShareRoutineModal = React.lazy(() =>
  import('../ShareRoutineModal').then((m) => ({ default: m.ShareRoutineModal }))
);
const HiitCardioModal = React.lazy(() =>
  import('../HiitCardioModal').then((m) => ({ default: m.HiitCardioModal }))
);
const QuickOnboardingModal = React.lazy(() =>
  import('../QuickOnboardingModal').then((m) => ({ default: m.QuickOnboardingModal }))
);
const CsvWorkoutImportModal = React.lazy(() =>
  import('../CsvWorkoutImportModal').then((m) => ({ default: m.CsvWorkoutImportModal }))
);

export interface ShareModalState {
  isOpen: boolean;
  routine: GeneratedWorkoutRoutine | null;
  importedRoutine: GeneratedWorkoutRoutine | null;
  mode: 'share' | 'import';
}

export interface AppModalRegistryProps {
  pendingEncryptedBackup: unknown | null;
  backupDecryptPassword: string;
  setBackupDecryptPassword: (password: string) => void;
  backupDecryptError: string | null;
  isDecryptingBackup: boolean;
  resetDecryptState: () => void;
  handleConfirmDecryptBackup: (e: React.FormEvent) => void;
  shareModalState: ShareModalState;
  setShareModalState: React.Dispatch<React.SetStateAction<ShareModalState>>;
  existingRoutineLetters: string[];
  isHiitTimerOpen: boolean;
  setIsHiitTimerOpen: (open: boolean) => void;
  isOnboardingOpen: boolean;
  setIsOnboardingOpen: (open: boolean) => void;
  isOnboardingCsvImportOpen: boolean;
  setIsOnboardingCsvImportOpen: (open: boolean) => void;
  setActiveTab: (tab: TabType) => void;
  showToast: (message: string) => void;
}

export const AppModalRegistry: React.FC<AppModalRegistryProps> = ({
  pendingEncryptedBackup,
  backupDecryptPassword,
  setBackupDecryptPassword,
  backupDecryptError,
  isDecryptingBackup,
  resetDecryptState,
  handleConfirmDecryptBackup,
  shareModalState,
  setShareModalState,
  existingRoutineLetters,
  isHiitTimerOpen,
  setIsHiitTimerOpen,
  isOnboardingOpen,
  setIsOnboardingOpen,
  isOnboardingCsvImportOpen,
  setIsOnboardingCsvImportOpen,
  setActiveTab,
  showToast,
}) => {
  const { tr } = useI18n();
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
    handleDeleteSession,
    handleSaveMeasurement,
    handleDeleteMeasurement,
    clearHistory,
    addCompletedSession,
  } = useHistory();

  const {
    periodizationStrategy,
    equip,
    restSeconds,
    routines,
    editingRoutine,
    isManualWorkoutOpen,
    activeRoutine,
    isAddExerciseOpen,
    warmupData,
    swapData,
  } = useWorkoutState();

  const {
    setWeeklyBudget,
    setLevel,
    setIsManualWorkoutOpen,
    setIsAddExerciseOpen,
    setWarmupData,
    setSwapData,
    handleStartWorkout,
    handleSelectSwapExercise,
    handleAddCustomExercise,
    handleInjectWarmupSets,
    handleGenerateWeeklyRoutines,
    handleSaveManualRoutine,
  } = useWorkoutActions();

  return (
    <>
      {isAuthOpen && (
        <React.Suspense fallback={null}>
          <AuthModal isOpen={isAuthOpen} onSuccess={handleAuthSuccess} />
        </React.Suspense>
      )}

      {currentUser && isBiometricLocked && !isAuthOpen && (
        <React.Suspense fallback={null}>
          <BiometricLockScreen
            user={currentUser}
            onUnlocked={() => setIsBiometricLocked(false)}
            onSwitchAccount={handleLogout}
          />
        </React.Suspense>
      )}

      {pendingEncryptedBackup !== null && (
        <React.Suspense fallback={null}>
          <EncryptedBackupSheet
            isOpen={true}
            password={backupDecryptPassword}
            onPasswordChange={setBackupDecryptPassword}
            error={backupDecryptError}
            isDecrypting={isDecryptingBackup}
            onClose={resetDecryptState}
            onSubmit={handleConfirmDecryptBackup}
          />
        </React.Suspense>
      )}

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
            onInjectWarmupSets={
              typeof warmupData.itemIndex === 'number'
                ? (sets) => handleInjectWarmupSets(warmupData.itemIndex!, sets)
                : undefined
            }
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
            onDeleteSession={handleDeleteSession}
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
            athleteWeightKg={currentUser?.weightKg || 75}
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
            existingLetters={existingRoutineLetters}
          />
        )}

        {shareModalState.isOpen && (
          <ShareRoutineModal
            isOpen={shareModalState.isOpen}
            onClose={() =>
              setShareModalState((prev) => ({
                ...prev,
                isOpen: false,
                importedRoutine: null,
              }))
            }
            routineToShare={shareModalState.routine}
            initialImportedRoutine={shareModalState.importedRoutine}
            initialMode={shareModalState.mode}
            existingLetters={existingRoutineLetters}
            onImportRoutine={(imported) => {
              handleSaveManualRoutine(imported);
              setActiveTab('treino');
              showToast(
                tr(
                  `Ficha "${imported.name}" adicionada às suas rotinas!`,
                  `Routine "${imported.name}" added to your workouts!`,
                  `¡Rutina "${imported.name}" añadida a tus entrenos!`
                )
              );
            }}
            onShowToast={showToast}
          />
        )}

        {isHiitTimerOpen && (
          <HiitCardioModal
            isOpen={isHiitTimerOpen}
            onClose={() => setIsHiitTimerOpen(false)}
            onSaveSession={(hiitSession) => {
              addCompletedSession(hiitSession, history, weeklyCompletedSets);
              showToast(
                tr(
                  'Sessão de Cardio & HIIT registrada no histórico!',
                  'Cardio & HIIT session logged to history!',
                  '¡Sesión de Cardio y HIIT guardada en el historial!'
                )
              );
            }}
          />
        )}

        {currentUser && isOnboardingOpen && !isOnboardingCsvImportOpen && (
          <QuickOnboardingModal
            isOpen={isOnboardingOpen && !isOnboardingCsvImportOpen}
            athleteName={currentUser.name || tr('Atleta', 'Athlete', 'Atleta')}
            initialLevel={currentUser.level}
            onOpenCsvImport={() => setIsOnboardingCsvImportOpen(true)}
            onDismiss={() => {
              markOnboardingCompleted(currentUser.id);
              setIsOnboardingOpen(false);
            }}
            onComplete={({ level: chosenLevel, weeklyBudget: chosenBudget, startFirstWorkout }) => {
              markOnboardingCompleted(currentUser.id);
              setIsOnboardingOpen(false);
              const levelOrBudgetChanged =
                chosenLevel !== currentUser.level || chosenBudget !== currentUser.weeklyBudget;
              const updatedMuscleBudgets = levelOrBudgetChanged
                ? createDefaultBudgets(chosenBudget, currentUser.focus || 'balanced')
                : currentUser.muscleBudgets;
              const updatedProfile: UserProfile = {
                ...currentUser,
                level: chosenLevel,
                weeklyBudget: chosenBudget,
                muscleBudgets: updatedMuscleBudgets,
              };
              setLevel(chosenLevel);
              setWeeklyBudget(chosenBudget);
              updateUser(updatedProfile);

              if (levelOrBudgetChanged || routines.length === 0) {
                handleGenerateWeeklyRoutines(undefined, updatedProfile, {
                  replaceExisting: sessions.length === 0,
                  autoStartFirst: startFirstWorkout,
                  onStartNav: () => setActiveTab('treino_ativo'),
                });
                if (!startFirstWorkout) {
                  setActiveTab('treino');
                }
              } else if (startFirstWorkout) {
                const firstReady = routines[0];
                if (firstReady) {
                  handleStartWorkout(firstReady, () => setActiveTab('treino_ativo'));
                }
              }
            }}
          />
        )}

        {currentUser && isOnboardingCsvImportOpen && (
          <CsvWorkoutImportModal
            isOpen={isOnboardingCsvImportOpen}
            onClose={() => setIsOnboardingCsvImportOpen(false)}
            existingSessions={sessions}
            onImported={(count) => {
              if (count > 0) {
                markOnboardingCompleted(currentUser.id);
                setIsOnboardingOpen(false);
              }
            }}
          />
        )}
      </React.Suspense>
    </>
  );
};
