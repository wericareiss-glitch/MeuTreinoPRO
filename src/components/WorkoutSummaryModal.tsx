/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Trophy,
  Share2,
  Copy,
  Check,
  X,
  CheckCircle2,
  Image as ImageIcon,
  Eye,
  Loader2,
  MessageCircle,
  FileSpreadsheet,
  FileDown,
  Pencil,
  Save,
  AlertTriangle,
  Activity,
} from 'lucide-react';
import { MuscleGroup, WorkoutSessionSummary } from '../types/workout';
import { generateWorkoutCardImage } from '../utils/generateWorkoutCardImage';
import { extractSessionPRs } from '../utils/prEngine';
import { recalculateSessionSummary, resolveExerciseMuscleKey } from '../utils/sessionEditor';
import { isConditioningExercise, isConditioningSession } from '../utils/conditioningFilter';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { useI18n } from '../utils/i18n';
import { displayToKg, formatWeightValue, useWeightUnit } from '../utils/weightUnit';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { copyTextToClipboard } from '../utils/mobileTransfer';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ActionSheet, ActionSheetItem } from './common/ActionSheet';
import {
  EditableExerciseDraft,
  buildExercisePerformanceHistory,
  buildSessionShareText,
  exportSessionToCsv,
} from './workoutSummary/summaryShareHelpers';
import { SessionEditView } from './workoutSummary/SessionEditView';
import { SessionDetailsView, HISTORY_PAGE_SIZE } from './workoutSummary/SessionDetailsView';
import { SummaryImageCardView } from './workoutSummary/SummaryImageCardView';

const WorkoutPdfExportModal = React.lazy(() =>
  import('./WorkoutPdfExportModal').then((m) => ({ default: m.WorkoutPdfExportModal }))
);

interface WorkoutSummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: WorkoutSessionSummary | null;
  athleteName: string;
  athleteWeightKg?: number;
  previousSessions?: WorkoutSessionSummary[];
  onUpdateSession?: (updated: WorkoutSessionSummary) => void;
  initialEditMode?: boolean;
}

export const WorkoutSummaryModal: React.FC<WorkoutSummaryModalProps> = ({
  isOpen,
  onClose,
  session,
  athleteName,
  athleteWeightKg = 75,
  previousSessions = [],
  onUpdateSession,
  initialEditMode = false,
}) => {
  const { t, tr, dateLocale, language } = useI18n();
  const [weightUnit] = useWeightUnit();
  const getLocalizedMuscleLabel = useCallback(
    (ex: { muscleKey?: MuscleGroup; muscleGroup?: string; exerciseId?: string; name?: string }) => {
      if (isConditioningExercise(ex)) {
        return tr('Cardio & HIIT', 'Cardio & HIIT', 'Cardio y HIIT');
      }
      const mKey =
        ex.muscleKey ||
        resolveExerciseMuscleKey({
          exerciseId: ex.exerciseId,
          name: ex.name || '',
          muscleKey: ex.muscleKey,
          muscleGroup: ex.muscleGroup || '',
          sets: [],
        });
      if (mKey) {
        return t.muscles?.[mKey] || MUSCLE_NAMES[mKey] || ex.muscleGroup || mKey;
      }
      return ex.muscleGroup || '';
    },
    [t.muscles, tr]
  );

  const summaryTitleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: sheetDragProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const [copied, setCopied] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [activeTab, setActiveTab] = useState<'details' | 'image_card'>('details');
  const [cardFormat, setCardFormat] = useState<'story' | 'post'>('story');
  const [cardImage, setCardImage] = useState<{ blob: Blob; dataUrl: string; file: File } | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isPdfPreviewOpen, setIsPdfPreviewOpen] = useState(false);
  const [isShareSheetOpen, setIsShareSheetOpen] = useState(false);
  const [selectedExerciseName, setSelectedExerciseName] = useState<string>('');
  const [isEditing, setIsEditing] = useState<boolean>(Boolean(initialEditMode && onUpdateSession));
  const [draftNotes, setDraftNotes] = useState<string>('');
  const [draftExercises, setDraftExercises] = useState<EditableExerciseDraft[]>([]);
  const [editError, setEditError] = useState<string | null>(null);
  const [visibleHistoryCount, setVisibleHistoryCount] = useState<number>(HISTORY_PAGE_SIZE);
  const shareFeedbackTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const copiedImageTimerRef = useRef<number | null>(null);

  const clearFeedbackTimers = useCallback(() => {
    if (shareFeedbackTimerRef.current !== null) {
      window.clearTimeout(shareFeedbackTimerRef.current);
      shareFeedbackTimerRef.current = null;
    }
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
    if (copiedImageTimerRef.current !== null) {
      window.clearTimeout(copiedImageTimerRef.current);
      copiedImageTimerRef.current = null;
    }
  }, []);

  const showShareFeedback = useCallback(
    (message: string, durationMs = 3000, type: 'success' | 'error' = 'success') => {
      setShareFeedback({ type, text: message });
      if (shareFeedbackTimerRef.current !== null) {
        window.clearTimeout(shareFeedbackTimerRef.current);
      }
      shareFeedbackTimerRef.current = window.setTimeout(() => {
        shareFeedbackTimerRef.current = null;
        setShareFeedback(null);
      }, durationMs);
    },
    []
  );

  const triggerCopied = useCallback(() => {
    setCopied(true);
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      setCopied(false);
    }, 2500);
  }, []);

  const triggerCopiedImage = useCallback(() => {
    setCopiedImage(true);
    if (copiedImageTimerRef.current !== null) window.clearTimeout(copiedImageTimerRef.current);
    copiedImageTimerRef.current = window.setTimeout(() => {
      copiedImageTimerRef.current = null;
      setCopiedImage(false);
    }, 2500);
  }, []);

  useEffect(() => clearFeedbackTimers, [clearFeedbackTimers]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPdfPreviewOpen && !isShareSheetOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPdfPreviewOpen, isShareSheetOpen, onClose]);

  const hydrateEditDraft = useCallback((target: WorkoutSessionSummary | null) => {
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
  }, [weightUnit]);

  useEffect(() => {
    if (!isOpen || !session) {
      clearFeedbackTimers();
      setIsEditing(false);
      setEditError(null);
      setShareFeedback(null);
      setCopied(false);
      setCopiedImage(false);
      setIsPdfPreviewOpen(false);
      setIsShareSheetOpen(false);
      setActiveTab('details');
      return;
    }
    hydrateEditDraft(session);
    setIsEditing(Boolean(initialEditMode && onUpdateSession));
    setIsShareSheetOpen(false);
    setActiveTab('details');
    setShareFeedback(null);
  }, [isOpen, session, initialEditMode, onUpdateSession, hydrateEditDraft, clearFeedbackTimers]);

  useEffect(() => {
    const completed = session?.completedExercises || [];
    if (session && completed.length > 0) {
      setSelectedExerciseName((prev) => (completed.some((e) => e.name === prev) ? prev : completed[0].name));
    } else {
      setSelectedExerciseName('');
    }
  }, [session]);

  useEffect(() => {
    setVisibleHistoryCount(HISTORY_PAGE_SIZE);
  }, [selectedExerciseName, session?.id]);

  const selectedExerciseHistory = useMemo(
    () =>
      session
        ? buildExercisePerformanceHistory(session, previousSessions, selectedExerciseName, dateLocale, tr, weightUnit)
        : [],
    [session, previousSessions, selectedExerciseName, dateLocale, tr, weightUnit]
  );

  const handleSelectExercise = useCallback((name: string) => {
    setSelectedExerciseName(name);
  }, []);

  const handleLoadMoreHistory = useCallback(() => {
    setVisibleHistoryCount((c) => c + HISTORY_PAGE_SIZE);
  }, []);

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
    setActiveTab('details');
    setIsEditing(true);
  }, [session, onUpdateSession, hydrateEditDraft]);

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

  const sessionPRs = useMemo(() => {
    if (!session) return [];
    const currentTs = new Date(session.date).getTime();
    if (Number.isNaN(currentTs)) return [];
    const olderSessions = previousSessions.filter((s) => {
      if (s.id === session.id) return false;
      const ts = new Date(s.date).getTime();
      return !Number.isNaN(ts) && ts < currentTs;
    });
    return extractSessionPRs(session, olderSessions);
  }, [session, previousSessions]);

  useEffect(() => {
    setCardImage(null);
  }, [session?.id, session?.updatedAt, cardFormat, athleteName, weightUnit]);

  const shouldGenerateCardImage = isOpen && Boolean(session) && (activeTab === 'image_card' || isShareSheetOpen);
  useEffect(() => {
    if (!shouldGenerateCardImage || !session) return;
    let isMounted = true;
    setIsGenerating(true);

    generateWorkoutCardImage(session, athleteName, {
      format: cardFormat,
      prsCount: sessionPRs.length,
      durationMinutes: session.durationMinutes,
    })
      .then((res) => {
        if (isMounted) {
          setCardImage(res);
          setIsGenerating(false);
        }
      })
      .catch((err) => {
        console.error('Erro ao gerar imagem do cartão de treino:', err);
        if (isMounted) setIsGenerating(false);
      });

    return () => {
      isMounted = false;
    };
  }, [shouldGenerateCardImage, session, athleteName, cardFormat, sessionPRs.length, weightUnit]);

  if (!isOpen || !session) return null;

  const parsedSessionDate = new Date(session.date);
  const sessionDate = Number.isNaN(parsedSessionDate.getTime())
    ? tr('Data indisponível', 'Date unavailable', 'Fecha no disponible')
    : parsedSessionDate.toLocaleDateString(dateLocale, {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      });

  const safeCompletedExercises = session.completedExercises || [];
  let maxLift = 0;
  safeCompletedExercises.forEach((ex) => {
    if (isConditioningExercise(ex)) return;
    (ex.sets || []).forEach((s) => {
      if (s.setType === 'warmup') return;
      if (s.weight > maxLift) maxLift = s.weight;
    });
  });

  const isCardioHiitSession = isConditioningSession(session);
  const conditioningSetsTotal = safeCompletedExercises.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0);
  const conditioningTotalRounds =
    safeCompletedExercises.length === 1 && typeof session.totalSets === 'number'
      ? session.totalSets
      : conditioningSetsTotal;

  const getShareText = () =>
    buildSessionShareText({
      session,
      athleteName,
      sessionDate,
      sessionPRs,
      maxLift,
      conditioningTotalRounds,
      dateLocale,
      tr,
      weightUnit,
    });

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent(getShareText());
    const a = document.createElement('a');
    a.href = `https://api.whatsapp.com/send?text=${text}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleExportSessionCSV = () => {
    exportSessionToCsv(session, dateLocale, tr, weightUnit);
    showShareFeedback(tr('CSV exportado com sucesso!', 'CSV exported successfully!', '¡CSV exportado con éxito!'));
  };

  const handleDownloadImage = () => {
    if (!cardImage) return;
    const a = document.createElement('a');
    a.href = cardImage.dataUrl;
    a.download = cardImage.file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showShareFeedback(
      tr('Imagem baixada com sucesso!', 'Image downloaded successfully!', '¡Imagen descargada con éxito!')
    );
  };

  const handleCopyImage = async () => {
    if (!cardImage) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        const item = new ClipboardItem({ 'image/png': cardImage.blob });
        await navigator.clipboard.write([item]);
        triggerCopiedImage();
        return;
      }
      handleDownloadImage();
      showShareFeedback(
        tr(
          'Cópia direta indisponível neste navegador — imagem baixada!',
          'Direct copy unavailable in this browser — image downloaded!',
          'Copia directa no disponible — ¡imagen descargada!'
        ),
        3500
      );
    } catch {
      handleDownloadImage();
      showShareFeedback(
        tr(
          'Cópia bloqueada pelo navegador — imagem baixada automaticamente!',
          'Copy blocked by browser — image downloaded automatically!',
          'Copia bloqueada por el navegador — ¡imagen descargada automáticamente!'
        ),
        3500
      );
    }
  };

  const handleCopy = () => {
    const text = getShareText();
    void copyTextToClipboard(text).then((ok) => {
      if (ok) {
        triggerCopied();
      } else {
        showShareFeedback(
          tr(
            'Não foi possível copiar automaticamente. Tente compartilhar pelo WhatsApp.',
            'Could not copy automatically. Try sharing via WhatsApp.',
            'No se pudo copiar automáticamente. Intenta compartir por WhatsApp.'
          ),
          3500,
          'error'
        );
      }
    });
  };

  const handleShare = async () => {
    const fileToShare = cardImage?.file;
    if (fileToShare && typeof navigator !== 'undefined' && navigator.share) {
      try {
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [fileToShare] })) {
          await navigator.share({
            files: [fileToShare],
          });
          showShareFeedback(
            tr(
              'Imagem compartilhada com sucesso!',
              'Image shared successfully!',
              '¡Imagen compartida con éxito!'
            ),
            3500
          );
          return;
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    if (cardImage) {
      handleDownloadImage();
      return;
    }

    showShareFeedback(
      tr(
        'Não foi possível preparar a imagem para compartilhamento.',
        'Could not prepare the image for sharing.',
        'No se pudo preparar la imagen para compartir.'
      ),
      3500,
      'error'
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={summaryTitleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/90 sm:bg-black/85 sm:backdrop-blur-md animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isPdfPreviewOpen && !isShareSheetOpen && !isEditing) {
          onClose();
        }
      }}
    >
      <div
        className="bg-[#0e1628] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[94dvh] flex flex-col shadow-2xl relative overflow-hidden overscroll-contain"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...sheetDragProps} className="bg-[#0b1220]" />
        {/* Modal Header */}
        <div className="p-4 sm:p-5 relative border-b border-slate-800/80 bg-[#0b1220] space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-amber-400 shrink-0">
                <Trophy className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="min-w-0">
                <h2 id={summaryTitleId} className="text-lg sm:text-xl font-extrabold text-white tracking-tight truncate">
                  {tr('Parabéns', 'Congrats', '¡Felicidades')}, {athleteName}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5 truncate">
                  <span className="text-emerald-400 font-semibold truncate">
                    {tr('Sessão concluída', 'Workout completed', 'Sesión completada')}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-slate-300 font-semibold truncate">{session.splitName}</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080d19] border border-slate-800/80">
            <button
              type="button"
              onClick={() => {
                if (isEditing) handleCancelEdit();
                setActiveTab('details');
              }}
              className={`flex-1 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-[background-color,border-color,color,transform,opacity] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                !isEditing && activeTab === 'details'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Resumo', 'Summary', 'Resumen')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isEditing) handleCancelEdit();
                setActiveTab('image_card');
              }}
              className={`flex-1 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-[background-color,border-color,color,transform,opacity] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                !isEditing && activeTab === 'image_card'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {isGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{tr('Cartão PNG', 'PNG Card', 'Tarjeta PNG')}</span>
            </button>

            {onUpdateSession && (
              <button
                type="button"
                onClick={isEditing ? handleCancelEdit : handleEnterEditMode}
                className={`flex-1 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-[background-color,border-color,color,transform,opacity] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                  isEditing ? 'bg-emerald-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Pencil className="w-3.5 h-3.5 shrink-0" />
                <span>{isEditing ? tr('Editando', 'Editing', 'Editando') : tr('Editar', 'Edit', 'Editar')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Active Tab View */}
        {isEditing && liveDraftSummary && (
          <SessionEditView
            isCardioHiitSession={isCardioHiitSession}
            liveDraftSummary={liveDraftSummary}
            draftNotes={draftNotes}
            onChangeNotes={setDraftNotes}
            draftExercises={draftExercises}
            totalDraftSets={totalDraftSets}
            totalDraftWorkingSets={totalDraftWorkingSets}
            editError={editError}
            dateLocale={dateLocale}
            weightUnit={weightUnit}
            tr={tr}
            getLocalizedMuscleLabel={getLocalizedMuscleLabel}
            onAddDraftSet={handleAddDraftSet}
            onUpdateDraftSet={handleUpdateDraftSet}
            onRemoveDraftSet={handleRemoveDraftSet}
          />
        )}

        {!isEditing && activeTab === 'details' && (
          <SessionDetailsView
            session={session}
            isCardioHiitSession={isCardioHiitSession}
            conditioningTotalRounds={conditioningTotalRounds}
            maxLift={maxLift}
            sessionPRs={sessionPRs}
            selectedExerciseName={selectedExerciseName}
            selectedExerciseHistory={selectedExerciseHistory}
            visibleHistoryCount={visibleHistoryCount}
            dateLocale={dateLocale}
            weightUnit={weightUnit}
            tr={tr}
            getLocalizedMuscleLabel={getLocalizedMuscleLabel}
            onSelectExercise={handleSelectExercise}
            onLoadMoreHistory={handleLoadMoreHistory}
          />
        )}

        {!isEditing && activeTab === 'image_card' && (
          <SummaryImageCardView
            cardFormat={cardFormat}
            onChangeFormat={setCardFormat}
            isGenerating={isGenerating}
            cardImage={cardImage}
            copiedImage={copiedImage}
            onDownloadImage={handleDownloadImage}
            onCopyImage={handleCopyImage}
            tr={tr}
          />
        )}

        {shareFeedback && (
          <div
            className={`mx-4 mb-2 p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 animate-fadeIn ${
              shareFeedback.type === 'error'
                ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
            }`}
          >
            {shareFeedback.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{shareFeedback.text}</span>
          </div>
        )}

        {isEditing ? (
          <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5 border-t border-slate-800 bg-[#0b1220] flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleCancelEdit}
              className="min-h-[44px] py-2.5 px-4 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer touch-manipulation"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={handleSaveEditedSession}
              className="flex-1 min-h-[44px] py-2.5 px-5 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] touch-manipulation"
            >
              <Save className="w-4 h-4 stroke-[2.2]" />
              <span>{tr('Salvar Alterações', 'Save Changes', 'Guardar Cambios')}</span>
            </button>
          </div>
        ) : (
          <div className="p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-800 bg-[#0b1220]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsShareSheetOpen(true)}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] touch-manipulation"
              >
                <Share2 className="w-4 h-4 stroke-[2.3]" />
                <span>{tr('Compartilhar', 'Share', 'Compartir')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] py-2.5 px-5 rounded-xl font-semibold text-xs sm:text-sm bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        )}
      </div>

      <ActionSheet
        isOpen={isShareSheetOpen}
        onClose={() => setIsShareSheetOpen(false)}
        title={tr('Compartilhar e Exportar', 'Share & Export', 'Compartir y Exportar')}
        subtitle={session.splitName}
        icon={<Share2 className="w-5 h-5 text-emerald-400" />}
        closeLabel={t.common.close}
      >
        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            void handleShare();
          }}
          disabled={isGenerating}
          icon={isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
          title={tr('Compartilhar Imagem do Treino', 'Share Workout Image', 'Compartir Imagen del Entreno')}
          description={tr(
            'Abre o menu nativo do celular somente com a imagem',
            'Opens native share menu with the image only',
            'Abre el menú nativo solo con la imagen'
          )}
          variant="accent"
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            handleWhatsAppShare();
          }}
          icon={<MessageCircle className="w-4 h-4 text-emerald-400" />}
          title={tr('Enviar no WhatsApp', 'Send on WhatsApp', 'Enviar por WhatsApp')}
          description={tr(
            'Resumo formatado pronto para enviar no chat',
            'Formatted summary ready to send in chat',
            'Resumen formateado listo para enviar'
          )}
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            if (activeTab !== 'image_card') setActiveTab('image_card');
            else handleDownloadImage();
          }}
          disabled={!cardImage && activeTab === 'image_card'}
          icon={<ImageIcon className="w-4 h-4 text-emerald-400" />}
          title={
            activeTab === 'image_card'
              ? tr('Baixar Cartão PNG', 'Download PNG Card', 'Descargar Tarjeta PNG')
              : tr('Cartão PNG (Story 9:16 / Feed)', 'PNG Card (Story 9:16 / Feed)', 'Tarjeta PNG (Story 9:16 / Feed)')
          }
          description={tr(
            'Gera imagem em alta resolução para Stories e Status',
            'High-resolution card ready for Stories and Status',
            'Imagen en alta resolución para Stories'
          )}
        />

        <ActionSheetItem
          onClick={async () => {
            setIsShareSheetOpen(false);
            try {
              const { exportCompletedSessionToPDF } = await import('../utils/pdfExport');
              await Promise.resolve(exportCompletedSessionToPDF(session, athleteName));
              showShareFeedback(
                tr(
                  'Relatório em PDF baixado com sucesso!',
                  'PDF report downloaded successfully!',
                  '¡Informe PDF descargado con éxito!'
                )
              );
            } catch (err) {
              console.error('Erro ao exportar PDF da sessão:', err);
              showShareFeedback(
                tr(
                  'Não foi possível gerar o PDF agora.',
                  'Could not generate PDF right now.',
                  'No se pudo generar el PDF ahora.'
                ),
                3500,
                'error'
              );
            }
          }}
          icon={<FileDown className="w-4 h-4 text-slate-300" />}
          title={tr('Baixar Relatório PDF A4', 'Download A4 PDF Report', 'Descargar Informe PDF A4')}
          description={tr(
            'Documento completo da sessão com séries e cargas',
            'Full session document with sets and loads',
            'Documento completo de la sesión'
          )}
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            setIsPdfPreviewOpen(true);
          }}
          icon={<Eye className="w-4 h-4 text-slate-300" />}
          title={tr('Visualizar / Imprimir Folha A4', 'Preview / Print A4 Sheet', 'Previsualizar / Imprimir Hoja A4')}
          description={tr(
            'Abre a prévia de impressão da sessão concluída',
            'Opens printable preview of completed session',
            'Abre la vista previa de impresión'
          )}
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            handleExportSessionCSV();
          }}
          icon={<FileSpreadsheet className="w-4 h-4 text-slate-300" />}
          title={tr('Exportar Planilha CSV', 'Export CSV Spreadsheet', 'Exportar Hoja CSV')}
          description={tr(
            'Dados da sessão para Excel ou Google Planilhas',
            'Session data for Excel or Google Sheets',
            'Datos para Excel o Google Sheets'
          )}
        />

        <ActionSheetItem
          onClick={async () => {
            setIsShareSheetOpen(false);
            try {
              const { downloadTcxFile } = await import('../utils/healthExport');
              downloadTcxFile([session], athleteWeightKg || 75, 'meutreino-sessao', language);
              showShareFeedback(
                tr(
                  'Arquivo .TCX exportado (compatível com Apple Health, Health Connect e Strava)!',
                  '.TCX file exported (compatible with Apple Health, Health Connect & Strava)!',
                  '¡Archivo .TCX exportado (compatible con Apple Health, Health Connect y Strava)!'
                )
              );
            } catch {
              showShareFeedback(
                tr(
                  'Não foi possível exportar o arquivo .TCX.',
                  'Could not export .TCX file.',
                  'No se pudo exportar el archivo .TCX.'
                ),
                3500,
                'error'
              );
            }
          }}
          icon={<Activity className="w-4 h-4 text-rose-400" />}
          title={tr('Exportar Health / Strava (.TCX)', 'Export Health / Strava (.TCX)', 'Exportar Health / Strava (.TCX)')}
          description={tr(
            'Compatível com Apple Health, Google Health Connect, Strava e Garmin',
            'Compatible with Apple Health, Google Health Connect, Strava & Garmin',
            'Compatible con Apple Health, Google Health Connect, Strava y Garmin'
          )}
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            handleCopy();
          }}
          icon={copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-slate-300" />}
          title={
            copied
              ? tr('Texto Copiado!', 'Text Copied!', '¡Texto Copiado!')
              : tr('Copiar Resumo em Texto', 'Copy Text Summary', 'Copiar Resumen en Texto')
          }
          description={tr(
            'Copia o resumo completo para colar em qualquer app',
            'Copies full summary to paste anywhere',
            'Copia el resumen completo al portapapeles'
          )}
        />
      </ActionSheet>

      {isPdfPreviewOpen && (
        <React.Suspense fallback={null}>
          <WorkoutPdfExportModal
            isOpen={isPdfPreviewOpen}
            onClose={() => setIsPdfPreviewOpen(false)}
            session={session}
            athleteName={athleteName}
          />
        </React.Suspense>
      )}
    </div>
  );
};
