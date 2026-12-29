/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Target, Check, X, ArrowUpRight, Trash2 } from 'lucide-react';
import { ExerciseGoal, WeightUnit } from '../../types/workout';
import { parseDecimalNumber } from '../../utils/storage';
import { soundManager } from '../../utils/audio';
import {
  getExerciseGoal,
  saveExerciseGoal,
  deleteExerciseGoal,
  evaluateSetAgainstGoal,
  formatExerciseGoalLabel,
  EXERCISE_GOALS_UPDATED_EVENT,
} from '../../utils/exerciseGoals';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../utils/i18n';
import { displayToKg, formatWeightValue, kgToDisplay } from '../../utils/weightUnit';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp } from '../../utils/mobileInput';

export interface GoalAchievedNotice {
  detailLabel: string;
  goalLabel: string;
}

interface UseExerciseGoalControllerParams {
  exerciseName: string;
  weightUnit: WeightUnit;
  weightStep: number;
  isBodyweight: boolean;
  onExpandCard: () => void;
}

export function useExerciseGoalController({
  exerciseName,
  weightUnit,
  weightStep,
  isBodyweight,
  onExpandCard,
}: UseExerciseGoalControllerParams) {
  const auth = useOptionalAuth();
  const currentUser = auth?.currentUser ?? null;

  const saveUserExerciseGoal = useCallback(
    (goal: Parameters<typeof saveExerciseGoal>[0]) => {
      if (auth) {
        auth.saveUserExerciseGoal(goal);
      } else {
        saveExerciseGoal(goal, currentUser?.id);
      }
    },
    [auth, currentUser?.id]
  );

  const removeUserExerciseGoal = useCallback(
    (targetName: string) => {
      if (auth) {
        auth.removeUserExerciseGoal(targetName);
      } else {
        deleteExerciseGoal(targetName, currentUser?.id);
      }
    },
    [auth, currentUser?.id]
  );

  const [goalRevision, setGoalRevision] = useState(0);
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [goalWeightDraft, setGoalWeightDraft] = useState('');
  const [goalRepsDraft, setGoalRepsDraft] = useState('');
  const [goalAchievedNotice, setGoalAchievedNotice] = useState<GoalAchievedNotice | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onGoalsUpdated = () => setGoalRevision((n) => n + 1);
    window.addEventListener(EXERCISE_GOALS_UPDATED_EVENT, onGoalsUpdated);
    return () => window.removeEventListener(EXERCISE_GOALS_UPDATED_EVENT, onGoalsUpdated);
  }, []);

  const activeGoal = useMemo(() => {
    void goalRevision;
    return getExerciseGoal(exerciseName, currentUser?.id, currentUser?.exerciseGoals);
  }, [exerciseName, currentUser?.id, currentUser?.exerciseGoals, goalRevision]);

  const activeGoalLabel = useMemo(
    () => formatExerciseGoalLabel(activeGoal, weightUnit),
    [activeGoal, weightUnit]
  );

  const handleOpenGoalEditor = useCallback(() => {
    setGoalWeightDraft(
      activeGoal?.targetWeightKg ? formatWeightValue(activeGoal.targetWeightKg, weightUnit, 1) : ''
    );
    setGoalRepsDraft(activeGoal?.targetReps ? String(activeGoal.targetReps) : '');
    setIsEditingGoal(true);
    onExpandCard();
  }, [activeGoal, onExpandCard, weightUnit]);

  const handleSaveInlineGoal = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const parsedW = parseDecimalNumber(goalWeightDraft);
      const parsedR = parseInt(goalRepsDraft, 10);
      const cleanW =
        Number.isFinite(parsedW) && parsedW > 0
          ? Math.round(displayToKg(parsedW, weightUnit) * 10) / 10
          : undefined;
      const cleanR = Number.isFinite(parsedR) && parsedR > 0 ? Math.round(parsedR) : undefined;
      if (!cleanW && !cleanR) {
        removeUserExerciseGoal(exerciseName);
        setGoalAchievedNotice(null);
      } else {
        saveUserExerciseGoal({
          exerciseName,
          targetWeightKg: cleanW,
          targetReps: cleanR,
        });
        setGoalAchievedNotice(null);
      }
      setIsEditingGoal(false);
    },
    [exerciseName, goalRepsDraft, goalWeightDraft, removeUserExerciseGoal, saveUserExerciseGoal, weightUnit]
  );

  const handleRemoveGoal = useCallback(() => {
    removeUserExerciseGoal(exerciseName);
    setGoalAchievedNotice(null);
    setIsEditingGoal(false);
  }, [exerciseName, removeUserExerciseGoal]);

  const handleBumpGoal = useCallback(() => {
    if (!activeGoal) return;
    const bumpKgValue = (kgVal: number) =>
      weightUnit === 'lb'
        ? Math.round(displayToKg(kgToDisplay(kgVal, 'lb') + weightStep, 'lb') * 10) / 10
        : Math.round((kgVal + weightStep) * 10) / 10;
    const nextGoal = {
      exerciseName,
      ...(activeGoal.targetWeightKg
        ? { targetWeightKg: bumpKgValue(activeGoal.targetWeightKg) }
        : {}),
      ...(activeGoal.targetReps
        ? { targetReps: activeGoal.targetWeightKg ? activeGoal.targetReps : activeGoal.targetReps + 1 }
        : {}),
      ...(activeGoal.target1RMKg && !activeGoal.targetWeightKg && !activeGoal.targetReps
        ? { target1RMKg: bumpKgValue(activeGoal.target1RMKg) }
        : {}),
    };
    saveUserExerciseGoal(nextGoal);
    setGoalAchievedNotice(null);
    soundManager.vibrate(15);
  }, [activeGoal, exerciseName, saveUserExerciseGoal, weightStep, weightUnit]);

  const checkAndRecordGoalAchievement = useCallback(
    (numericWeight: number, numericReps: number, isWarmup: boolean): boolean => {
      const goalEval = evaluateSetAgainstGoal(activeGoal, numericWeight, numericReps, {
        isWarmup,
        isBodyweight,
        unit: weightUnit,
      });

      if (goalEval?.achieved && activeGoal) {
        setGoalAchievedNotice({
          detailLabel: goalEval.detailLabel,
          goalLabel: formatExerciseGoalLabel(activeGoal, weightUnit),
        });
        if (!activeGoal.achievedAt) {
          saveUserExerciseGoal({
            ...activeGoal,
            achievedAt: new Date().toISOString(),
          });
        }
        return true;
      }
      return false;
    },
    [activeGoal, isBodyweight, saveUserExerciseGoal, weightUnit]
  );

  return {
    activeGoal,
    activeGoalLabel,
    isEditingGoal,
    setIsEditingGoal,
    goalWeightDraft,
    setGoalWeightDraft,
    goalRepsDraft,
    setGoalRepsDraft,
    goalAchievedNotice,
    setGoalAchievedNotice,
    handleOpenGoalEditor,
    handleSaveInlineGoal,
    handleRemoveGoal,
    handleBumpGoal,
    checkAndRecordGoalAchievement,
  };
}

interface ExerciseGoalSectionProps {
  activeGoal: ExerciseGoal | null;
  isBodyweight: boolean;
  weightUnit: WeightUnit;
  goalAchievedNotice: GoalAchievedNotice | null;
  onDismissNotice: () => void;
  onBumpGoal: () => void;
  isEditingGoal: boolean;
  goalWeightDraft: string;
  onGoalWeightDraftChange: (v: string) => void;
  goalRepsDraft: string;
  onGoalRepsDraftChange: (v: string) => void;
  onCloseEditor: () => void;
  onSaveGoal: (e: React.FormEvent) => void;
  onRemoveGoal: () => void;
}

export const ExerciseGoalSection: React.FC<ExerciseGoalSectionProps> = ({
  activeGoal,
  isBodyweight,
  weightUnit,
  goalAchievedNotice,
  onDismissNotice,
  onBumpGoal,
  isEditingGoal,
  goalWeightDraft,
  onGoalWeightDraftChange,
  goalRepsDraft,
  onGoalRepsDraftChange,
  onCloseEditor,
  onSaveGoal,
  onRemoveGoal,
}) => {
  const { t, tr } = useI18n();

  if (!goalAchievedNotice && !isEditingGoal) return null;

  return (
    <>
      {goalAchievedNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs animate-fadeIn"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Target className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-emerald-200 font-semibold truncate">
              {tr('Meta atingida', 'Goal hit', 'Meta lograda')}
              <span className="text-emerald-400/70 mx-1.5" aria-hidden="true">·</span>
              <strong className="font-mono text-emerald-300 tabular-nums">{goalAchievedNotice.detailLabel}</strong>
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onBumpGoal}
              className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-bold text-xs sm:text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap active:scale-95 touch-manipulation"
              title={tr('Aumentar meta para o próximo objetivo', 'Raise goal for next milestone', 'Subir meta al próximo objetivo')}
            >
              <ArrowUpRight className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
              <span>{tr('Subir meta', 'Raise goal', 'Subir meta')}</span>
            </button>
            <button
              type="button"
              onClick={onDismissNotice}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] rounded-xl sm:rounded-lg text-emerald-300/70 hover:text-emerald-200 hover:bg-emerald-500/15 flex items-center justify-center cursor-pointer active:scale-95 touch-manipulation"
              aria-label={t.common.close}
            >
              <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        </div>
      )}

      {isEditingGoal && (
        <form
          onSubmit={onSaveGoal}
          className="p-2.5 sm:p-3 rounded-xl bg-[#0c1426] border border-emerald-500/30 space-y-2 animate-fadeIn"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-emerald-400" />
              <span>{tr('Meta deste exercício', 'Goal for this exercise', 'Meta de este ejercicio')}</span>
            </span>
            <button
              type="button"
              onClick={onCloseEditor}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] -mr-1.5 flex items-center justify-center rounded-xl sm:rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 cursor-pointer active:scale-95 touch-manipulation"
              aria-label={t.common.close}
            >
              <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isBodyweight && (
              <input
                type="text"
                inputMode="decimal"
                enterKeyHint="next"
                value={goalWeightDraft}
                onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                onMouseUp={preserveFocusSelectionOnMouseUp}
                onChange={(e) => onGoalWeightDraftChange(e.target.value)}
                placeholder={tr(`Carga (${weightUnit})`, `Load (${weightUnit})`, `Carga (${weightUnit})`)}
                className="flex-1 min-w-[96px] min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl sm:rounded-lg px-2.5 py-1.5 text-[16px] sm:text-xs font-mono tabular-nums font-bold text-white focus:outline-none focus:border-emerald-500"
              />
            )}
            <input
              type="number"
              inputMode="numeric"
              enterKeyHint="done"
              min="1"
              max="200"
              value={goalRepsDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => onGoalRepsDraftChange(e.target.value)}
              placeholder={
                isBodyweight
                  ? tr('Reps alvo', 'Target reps', 'Reps objetivo')
                  : tr('Reps (opc.)', 'Reps (opt.)', 'Reps (opc.)')
              }
              className="flex-1 min-w-[90px] min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl sm:rounded-lg px-2.5 py-1.5 text-[16px] sm:text-xs font-mono tabular-nums font-bold text-white focus:outline-none focus:border-emerald-500"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              {activeGoal && (
                <button
                  type="button"
                  onClick={onRemoveGoal}
                  className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] px-2.5 rounded-xl sm:rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 text-xs font-bold flex items-center justify-center cursor-pointer active:scale-95 touch-manipulation"
                  title={tr('Remover meta', 'Remove goal', 'Eliminar meta')}
                  aria-label={tr('Remover meta', 'Remove goal', 'Eliminar meta')}
                >
                  <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                </button>
              )}
              <button
                type="submit"
                className="min-h-[44px] sm:min-h-[40px] px-3.5 sm:px-3 rounded-xl sm:rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95 touch-manipulation"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{t.common.save}</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </>
  );
};
