/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useCallback, useMemo } from 'react';
import { WorkoutSessionSummary } from '../../types/workout';
import { recalculateSessionSummary } from '../../utils/sessionEditor';
import { isConditioningExercise, isConditioningSession } from '../../utils/conditioningFilter';
import { displayToKg, formatWeightValue, WeightUnit } from '../../utils/weightUnit';
import { EditableExerciseDraft } from './summaryShareHelpers';

type TrFn = (pt: string, en: string, es: string) => string;

interface UseSessionEditDraftParams {
  session: WorkoutSessionSummary | null;
  weightUnit: WeightUnit;
  initialEditMode: boolean;
  onUpdateSession?: (updated: WorkoutSessionSummary) => void;
  showShareFeedback: (message: string, durationMs?: number, type?: 'success' | 'error') => void;
  onEnterEditResetTab: () => void;
  tr: TrFn;
}

export function useSessionEditDraft({
  session,
  weightUnit,
  initialEditMode,
  onUpdateSession,
  showShareFeedback,
  onEnterEditResetTab,
  tr,
}: UseSessionEditDraftParams) {
  const [isEditing, setIsEditing] = useState<boolean>(Boolean(initialEditMode && onUpdateSession));
  const [draftNotes, setDraftNotes] = useState<string>('');
  const [draftExercises, setDraftExercises] = useState<EditableExerciseDraft[]>([]);
  const [editError, setEditError] = useState<string | null>(null);

  const hydrateEditDraft = useCallback(
    (target: WorkoutSessionSummary | null) => {
      if (!target) {
        setDraftNotes('');
        setDraftExercises([]);
        setEditError(null);
        return;
      }
      setDraftNotes(target.notes || '');
      const targetCompleted = target.completedExercises || [];
      const expandLegacyHiit =
        targetCompleted.length === 1 &&
        isConditioningExercise(targetCompleted[0]) &&
        (target.totalSets || 0) > (targetCompleted[0].sets?.length || 0);

      setDraftExercises(
        targetCompleted.map((ex, idx) => {
          const baseSets = (ex.sets || []).map((st) => ({
            weight: formatWeightValue(st.weight ?? 0, weightUnit, 2),
            reps: String(st.reps ?? 0),
            ...(st.setType && st.setType !== 'working' ? { setType: st.setType } : {}),
          }));
          if (expandLegacyHiit && idx === 0 && baseSets.length > 0) {
            const template = baseSets[baseSets.length - 1];
            const targetLen = Math.min(200, target.totalSets);
            while (baseSets.length < targetLen) {
              baseSets.push({ ...template });
            }
          }
          return {
            exerciseId: ex.exerciseId,
            name: ex.name,
            muscleKey: ex.muscleKey,
            muscleGroup: ex.muscleGroup,
            sets: baseSets,
          };
        })
      );
      setEditError(null);
    },
    [weightUnit]
  );

  const liveDraftSummary = useMemo(() => {
    if (!session) return null;
    return recalculateSessionSummary({
      ...session,
      notes: draftNotes,
      completedExercises: draftExercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        name: ex.name,
        muscleKey: ex.muscleKey,
        muscleGroup: ex.muscleGroup,
        sets: ex.sets.map((st) => ({
          weight: displayToKg(Math.max(0, parseFloat(st.weight.replace(',', '.')) || 0), weightUnit),
          reps: Math.max(0, parseInt(st.reps, 10) || 0),
          ...(st.setType && st.setType !== 'working' ? { setType: st.setType } : {}),
        })),
      })),
    });
  }, [session, draftNotes, draftExercises, weightUnit]);

  const totalDraftSets = useMemo(
    () => draftExercises.reduce((sum, ex) => sum + ex.sets.length, 0),
    [draftExercises]
  );

  const totalDraftWorkingSets = useMemo(
    () =>
      draftExercises.reduce(
        (sum, ex) =>
          sum +
          (isConditioningExercise(ex)
            ? ex.sets.length
            : ex.sets.filter((st) => st.setType !== 'warmup').length),
        0
      ),
    [draftExercises]
  );

  const handleEnterEditMode = useCallback(() => {
    if (!session || !onUpdateSession) return;
    hydrateEditDraft(session);
    onEnterEditResetTab();
    setIsEditing(true);
  }, [session, onUpdateSession, hydrateEditDraft, onEnterEditResetTab]);

  const handleCancelEdit = useCallback(() => {
    hydrateEditDraft(session);
    setIsEditing(false);
  }, [session, hydrateEditDraft]);

  const handleUpdateDraftSet = useCallback(
    (exIdx: number, setIdx: number, field: 'weight' | 'reps', value: string) => {
      setEditError(null);
      setDraftExercises((prev) =>
        prev.map((ex, eI) =>
          eI !== exIdx
            ? ex
            : { ...ex, sets: ex.sets.map((st, sI) => (sI === setIdx ? { ...st, [field]: value } : st)) }
        )
      );
    },
    []
  );

  const handleAddDraftSet = useCallback((exIdx: number) => {
    setEditError(null);
    setDraftExercises((prev) =>
      prev.map((ex, eI) => {
        if (eI !== exIdx) return ex;
        const last = ex.sets[ex.sets.length - 1] || { weight: '0', reps: '10' };
        return { ...ex, sets: [...ex.sets, { weight: last.weight, reps: last.reps }] };
      })
    );
  }, []);

  const handleRemoveDraftSet = useCallback(
    (exIdx: number, setIdx: number) => {
      if (totalDraftSets <= 1) {
        setEditError(
          tr(
            'A sessão precisa manter pelo menos 1 série registrada.',
            'The session must keep at least 1 logged set.',
            'La sesión debe mantener al menos 1 serie registrada.'
          )
        );
        return;
      }
      const targetEx = draftExercises[exIdx];
      const targetSet = targetEx?.sets?.[setIdx];
      if (
        targetEx &&
        !isConditioningExercise(targetEx) &&
        targetSet &&
        targetSet.setType !== 'warmup' &&
        totalDraftWorkingSets <= 1
      ) {
        setEditError(
          tr(
            'A sessão precisa manter pelo menos 1 série efetiva (não aquecimento).',
            'The session must keep at least 1 working set (non-warmup).',
            'La sesión debe mantener al menos 1 serie efectiva (no calentamiento).'
          )
        );
        return;
      }
      setEditError(null);
      setDraftExercises((prev) =>
        prev.map((ex, eI) => (eI !== exIdx ? ex : { ...ex, sets: ex.sets.filter((_, sI) => sI !== setIdx) }))
      );
    },
    [totalDraftSets, totalDraftWorkingSets, draftExercises, tr]
  );

  const handleSaveEditedSession = useCallback(() => {
    if (!onUpdateSession || !liveDraftSummary || !session) return;
    const isCondDraft = isConditioningSession(liveDraftSummary);
    if (!isCondDraft && liveDraftSummary.totalSets <= 0) {
      setEditError(
        tr(
          'Adicione pelo menos 1 série efetiva antes de salvar.',
          'Add at least 1 working set before saving.',
          'Agrega al menos 1 serie efectiva antes de guardar.'
        )
      );
      return;
    }
    if (isCondDraft && liveDraftSummary.completedExercises.length === 0) {
      setEditError(
        tr(
          'Adicione pelo menos 1 bloco/round antes de salvar.',
          'Add at least 1 round/block before saving.',
          'Agrega al menos 1 ronda/bloque antes de guardar.'
        )
      );
      return;
    }
    onUpdateSession(liveDraftSummary);
    setIsEditing(false);
    showShareFeedback(
      tr('Alterações salvas com sucesso!', 'Changes saved successfully!', '¡Cambios guardados con éxito!')
    );
  }, [onUpdateSession, liveDraftSummary, session, showShareFeedback, tr]);

  return {
    isEditing,
    setIsEditing,
    draftNotes,
    setDraftNotes,
    draftExercises,
    editError,
    setEditError,
    hydrateEditDraft,
    liveDraftSummary,
    totalDraftSets,
    totalDraftWorkingSets,
    handleEnterEditMode,
    handleCancelEdit,
    handleUpdateDraftSet,
    handleAddDraftSet,
    handleRemoveDraftSet,
    handleSaveEditedSession,
  };
}
