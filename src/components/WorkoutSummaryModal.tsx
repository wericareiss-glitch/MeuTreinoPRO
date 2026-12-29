/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Trophy,
  Share2,
  X,
  CheckCircle2,
  Image as ImageIcon,
  Eye,
  Loader2,
  Pencil,
  Save,
  AlertTriangle,
} from 'lucide-react';
import { MuscleGroup, WorkoutSessionSummary } from '../types/workout';
import { generateWorkoutCardImage } from '../utils/generateWorkoutCardImage';
import { extractSessionPRs } from '../utils/prEngine';
import { resolveExerciseMuscleKey } from '../utils/sessionEditor';
import { isConditioningExercise, isConditioningSession } from '../utils/conditioningFilter';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { useI18n } from '../utils/i18n';
import { useWeightUnit } from '../utils/weightUnit';
import { copyTextToClipboard } from '../utils/mobileTransfer';
import { BottomSheetModal } from './common/BottomSheetModal';
import { logger } from '../utils/logger';
import {
  buildExercisePerformanceHistory,
  buildSessionShareText,
  exportSessionToCsv,
} from './workoutSummary/summaryShareHelpers';
import { SessionEditView } from './workoutSummary/SessionEditView';
import { SessionDetailsView, HISTORY_PAGE_SIZE } from './workoutSummary/SessionDetailsView';
import { SummaryImageCardView } from './workoutSummary/SummaryImageCardView';
import { useSessionEditDraft } from './workoutSummary/useSessionEditDraft';
import { SummaryShareActionSheet } from './workoutSummary/SummaryShareActionSheet';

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

  const resetTabToDetails = useCallback(() => setActiveTab('details'), []);

  const {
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
  } = useSessionEditDraft({
    session,
    weightUnit,
    initialEditMode,
    onUpdateSession,
    showShareFeedback,
    onEnterEditResetTab: resetTabToDetails,
    tr,
  });

  useEffect(() => clearFeedbackTimers, [clearFeedbackTimers]);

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
  }, [isOpen, session, initialEditMode, onUpdateSession, hydrateEditDraft, clearFeedbackTimers, setIsEditing, setEditError]);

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
        logger.error('Erro ao gerar imagem do cartão de treino:', err);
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
          await navigator.share({ files: [fileToShare] });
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

  const childOverlayOpen = isPdfPreviewOpen || isShareSheetOpen;

  return (
    <>
      <BottomSheetModal
        isOpen={isOpen}
        onClose={onClose}
        labelledBy={summaryTitleId}
        maxWidthClass="max-w-xl"
        maxHeightClass="max-h-[min(94dvh,calc(var(--vvh,100dvh)-0.75rem))]"
        overlayClassName="bg-black/90 sm:bg-black/85 sm:backdrop-blur-md"
        sheetClassName="bg-[#0e1628] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl flex flex-col shadow-2xl relative overflow-hidden overscroll-contain"
        dragHandleClassName="bg-[#0b1220]"
        trapFocusActive={!childOverlayOpen}
        closeOnEscape={!childOverlayOpen}
        closeOnBackdropClick={!childOverlayOpen && !isEditing}
      >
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
      </BottomSheetModal>

      <SummaryShareActionSheet
        isOpen={isShareSheetOpen}
        onClose={() => setIsShareSheetOpen(false)}
        session={session}
        athleteName={athleteName}
        athleteWeightKg={athleteWeightKg}
        language={language}
        activeTab={activeTab}
        isGenerating={isGenerating}
        hasCardImage={Boolean(cardImage)}
        copied={copied}
        closeLabel={t.common.close}
        tr={tr}
        onShareImage={() => void handleShare()}
        onWhatsAppShare={handleWhatsAppShare}
        onOpenImageCardOrDownload={() => {
          if (activeTab !== 'image_card') setActiveTab('image_card');
          else handleDownloadImage();
        }}
        onOpenPdfPreview={() => setIsPdfPreviewOpen(true)}
        onExportCsv={handleExportSessionCSV}
        onCopyText={handleCopy}
        showShareFeedback={showShareFeedback}
      />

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
    </>
  );
};
