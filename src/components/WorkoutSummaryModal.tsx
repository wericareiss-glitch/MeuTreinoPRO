import React, { useId, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Trophy, 
  Share2, 
  Copy, 
  Check, 
  X, 
  Sparkles, 
  Flame, 
  TrendingUp, 
  FileText,
  Dumbbell,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Eye,
  Loader2,
  MessageCircle,
  FileSpreadsheet,
  FileDown,
  History,
  Calendar,
  Pencil,
  Plus,
  Trash2,
  Save,
  AlertTriangle,
  Timer,
  Activity
} from 'lucide-react';
import { MuscleGroup, SetType, WorkoutSessionSummary } from '../types/workout';
import { generateWorkoutCardImage } from '../utils/generateWorkoutCardImage';
import { extractSessionPRs, estimate1RM } from '../utils/prEngine';
import { recalculateSessionSummary } from '../utils/sessionEditor';
import { isConditioningExercise, isConditioningSession } from '../utils/conditioningFilter';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ActionSheet, ActionSheetItem } from './common/ActionSheet';

const WorkoutPdfExportModal = React.lazy(() =>
  import('./WorkoutPdfExportModal').then((m) => ({ default: m.WorkoutPdfExportModal }))
);

interface ExercisePerformanceHistoryEntry {
  sessionId: string;
  dateIso: string;
  formattedDate: string;
  splitName: string;
  isCurrentSession: boolean;
  setsCount: number;
  topWeight: number;
  topReps: number;
  estimated1RM: number;
  volumeLoadKg: number;
  setsDetail: string;
  dateLocale: string;
  currentSessionLabel: string;
  setSingularLabel: string;
  setPluralLabel: string;
  isConditioning: boolean;
  isBodyweightOnly: boolean;
  durationMinutes?: number;
  bodyweightLabel: string;
  roundsLabel: string;
  repsLabel: string;
}

const HISTORY_PAGE_SIZE = 20;

const ExerciseHistoryRow = React.memo(
  ({ entry }: { entry: ExercisePerformanceHistoryEntry }) => {
    return (
      <div
        className="py-2.5 px-2.5 flex items-center justify-between gap-2.5 transition-colors rounded-xl"
        style={{
          contentVisibility: 'auto',
          containIntrinsicSize: 'auto 60px',
          backgroundColor: entry.isCurrentSession ? 'rgba(16, 185, 129, 0.08)' : undefined,
        }}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{entry.formattedDate}</span>
            </span>
            {entry.isCurrentSession && (
              <span className="text-[11px] font-bold text-emerald-400">
                · {entry.currentSessionLabel}
              </span>
            )}
            <span className="text-[11px] text-slate-400 truncate max-w-[140px]">
              · {entry.splitName}
            </span>
          </div>

          <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5 tabular-nums">
            {entry.setsCount} {entry.setsCount === 1 ? entry.setSingularLabel : entry.setPluralLabel}: {entry.setsDetail}
          </div>
        </div>

        <div className="text-right shrink-0 font-mono tabular-nums">
          {entry.isConditioning ? (
            <>
              <div className="text-xs font-bold text-amber-300">
                {entry.durationMinutes ? `${entry.durationMinutes} min` : `${entry.topReps} ${entry.roundsLabel}`}
              </div>
              <div className="text-[11px] text-slate-400">
                {entry.topReps} {entry.roundsLabel}
              </div>
            </>
          ) : entry.isBodyweightOnly ? (
            <>
              <div className="text-xs font-bold text-emerald-400">
                {entry.topReps} {entry.repsLabel}
              </div>
              <div className="text-[11px] text-slate-400">
                {entry.bodyweightLabel}
              </div>
            </>
          ) : (
            <>
              <div className="text-xs font-bold text-emerald-400">
                {entry.topWeight} kg &times; {entry.topReps}
              </div>
              <div className="text-[11px] text-slate-400 flex items-center justify-end gap-1.5">
                <span>1RM ~{entry.estimated1RM}kg</span>
                <span>·</span>
                <span className="text-slate-300 font-semibold">
                  {entry.volumeLoadKg.toLocaleString(entry.dateLocale)}kg
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }
);

interface EditableExerciseDraft {
  exerciseId?: string;
  name: string;
  muscleKey?: MuscleGroup;
  muscleGroup: string;
  sets: { weight: string; reps: string; setType?: SetType }[];
}

interface WorkoutSummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: WorkoutSessionSummary | null;
  athleteName: string;
  previousSessions?: WorkoutSessionSummary[];
  onUpdateSession?: (updated: WorkoutSessionSummary) => void;
  initialEditMode?: boolean;
}

export const WorkoutSummaryModal: React.FC<WorkoutSummaryModalProps> = ({
  isOpen,
  onClose,
  session,
  athleteName,
  previousSessions = [],
  onUpdateSession,
  initialEditMode = false,
}) => {
  const { t, tr, dateLocale } = useI18n();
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
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      setCopied(false);
    }, 2500);
  }, []);

  const triggerCopiedImage = useCallback(() => {
    setCopiedImage(true);
    if (copiedImageTimerRef.current !== null) {
      window.clearTimeout(copiedImageTimerRef.current);
    }
    copiedImageTimerRef.current = window.setTimeout(() => {
      copiedImageTimerRef.current = null;
      setCopiedImage(false);
    }, 2500);
  }, []);

  useEffect(() => clearFeedbackTimers, [clearFeedbackTimers]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPdfPreviewOpen && !isShareSheetOpen) {
        onClose();
      }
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
    setDraftExercises(
      (target.completedExercises || []).map((ex) => ({
        exerciseId: ex.exerciseId,
        name: ex.name,
        muscleKey: ex.muscleKey,
        muscleGroup: ex.muscleGroup,
        sets: (ex.sets || []).map((st) => ({
          weight: String(st.weight ?? 0),
          reps: String(st.reps ?? 0),
          ...(st.setType && st.setType !== 'working' ? { setType: st.setType } : {}),
        })),
      }))
    );
    setEditError(null);
  }, []);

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
    const shouldEdit = Boolean(initialEditMode && onUpdateSession);
    setIsEditing(shouldEdit);
    setIsShareSheetOpen(false);
    setActiveTab('details');
    setShareFeedback(null);
  }, [isOpen, session, initialEditMode, onUpdateSession, hydrateEditDraft, clearFeedbackTimers]);

  // Seleciona automaticamente o primeiro exercício da sessão ao abrir o modal
  useEffect(() => {
    const completed = session?.completedExercises || [];
    if (session && completed.length > 0) {
      setSelectedExerciseName((prev) => {
        const exists = completed.some((e) => e.name === prev);
        return exists ? prev : completed[0].name;
      });
    } else {
      setSelectedExerciseName('');
    }
  }, [session]);

  // Reseta a paginação do histórico ao trocar de exercício selecionado
  useEffect(() => {
    setVisibleHistoryCount(HISTORY_PAGE_SIZE);
  }, [selectedExerciseName, session?.id]);

  // Histórico completo de performance do exercício selecionado (suporta centenas de registros sem travar)
  const selectedExerciseHistory = useMemo<ExercisePerformanceHistoryEntry[]>(() => {
    if (!session || !selectedExerciseName) return [];
    const targetKey = selectedExerciseName.trim().toLowerCase();

    const sessionMap = new Map<string, WorkoutSessionSummary>();
    sessionMap.set(session.id, session);
    for (const prev of previousSessions) {
      if (prev && prev.id && !sessionMap.has(prev.id)) {
        sessionMap.set(prev.id, prev);
      }
    }

    const safeTime = (iso?: string) => {
      const t = new Date(iso || 0).getTime();
      return Number.isNaN(t) ? 0 : t;
    };

    const sortedSessions = Array.from(sessionMap.values()).sort(
      (a, b) => safeTime(b.date) - safeTime(a.date)
    );

    const entries: ExercisePerformanceHistoryEntry[] = [];
    for (const sess of sortedSessions) {
      const matchedExercises = (sess.completedExercises || []).filter(
        (ex) => ex.name.trim().toLowerCase() === targetKey && ex.sets && ex.sets.length > 0
      );
      if (matchedExercises.length === 0) continue;

      const allSets = matchedExercises.flatMap((ex) => ex.sets);
      let topWeight = 0;
      let topReps = 0;
      let best1RM = 0;
      let volumeLoadKg = 0;

      for (const st of allSets) {
        const w = Number(st.weight) || 0;
        const r = Number(st.reps) || 0;
        volumeLoadKg += w * r;
        const est1RM = estimate1RM(w, r);
        if (w > topWeight || (w === topWeight && r > topReps)) {
          topWeight = w;
          topReps = r;
        }
        if (est1RM > best1RM) {
          best1RM = est1RM;
        }
      }

      const d = new Date(sess.date);
      const formattedDate = Number.isNaN(d.getTime())
        ? '—'
        : d.toLocaleDateString(dateLocale, {
            day: '2-digit',
            month: 'short',
            year: '2-digit',
          });

      const isCondEntry = matchedExercises.every((ex) => isConditioningExercise(ex));
      const isBwOnly = !isCondEntry && topWeight <= 0;
      const roundsLabel = tr('rounds', 'rounds', 'rondas');
      const repsLabel = tr('reps', 'reps', 'reps');
      const setsDetail = allSets
        .map((st) => {
          if (isCondEntry) return `${st.reps || 0} ${roundsLabel}`;
          const w = Number(st.weight) || 0;
          return w > 0 ? `${w}kg×${st.reps || 0}` : `${st.reps || 0} ${repsLabel}`;
        })
        .join(' · ');

      entries.push({
        sessionId: sess.id,
        dateIso: sess.date,
        formattedDate,
        splitName: sess.splitName,
        isCurrentSession: sess.id === session.id,
        setsCount: allSets.length,
        topWeight,
        topReps,
        estimated1RM: best1RM,
        volumeLoadKg: Math.round(volumeLoadKg),
        setsDetail,
        dateLocale,
        currentSessionLabel: tr('Sessão Atual', 'Current Session', 'Sesión Actual'),
        setSingularLabel: tr('série', 'set', 'serie'),
        setPluralLabel: tr('séries', 'sets', 'series'),
        isConditioning: isCondEntry,
        isBodyweightOnly: isBwOnly,
        durationMinutes: sess.durationMinutes,
        bodyweightLabel: tr('Peso corporal', 'Bodyweight', 'Peso corporal'),
        roundsLabel,
        repsLabel,
      });
    }

    return entries;
  }, [session, previousSessions, selectedExerciseName, dateLocale, tr]);

  const handleSelectExercise = useCallback((name: string) => {
    setSelectedExerciseName(name);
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
          weight: Math.max(0, parseFloat(st.weight.replace(',', '.')) || 0),
          reps: Math.max(0, parseInt(st.reps, 10) || 0),
          ...(st.setType && st.setType !== 'working' ? { setType: st.setType } : {}),
        })),
      })),
    });
  }, [session, draftNotes, draftExercises]);

  const totalDraftSets = useMemo(
    () => draftExercises.reduce((sum, ex) => sum + ex.sets.length, 0),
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
        prev.map((ex, eI) => {
          if (eI !== exIdx) return ex;
          return {
            ...ex,
            sets: ex.sets.map((st, sI) => (sI === setIdx ? { ...st, [field]: value } : st)),
          };
        })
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
        return {
          ...ex,
          sets: [...ex.sets, { weight: last.weight, reps: last.reps }],
        };
      })
    );
  }, []);

  const handleRemoveDraftSet = useCallback((exIdx: number, setIdx: number) => {
    if (totalDraftSets <= 1) {
      setEditError(tr('A sessão precisa manter pelo menos 1 série registrada.', 'The session must keep at least 1 logged set.', 'La sesión debe mantener al menos 1 serie registrada.'));
      return;
    }
    setEditError(null);
    setDraftExercises((prev) =>
      prev.map((ex, eI) => {
        if (eI !== exIdx) return ex;
        return {
          ...ex,
          sets: ex.sets.filter((_, sI) => sI !== setIdx),
        };
      })
    );
  }, [totalDraftSets, tr]);

  const handleSaveEditedSession = useCallback(() => {
    if (!onUpdateSession || !liveDraftSummary) return;
    if (liveDraftSummary.totalSets <= 0) {
      setEditError(tr('Adicione pelo menos 1 série antes de salvar.', 'Add at least 1 set before saving.', 'Agrega al menos 1 serie antes de guardar.'));
      return;
    }
    onUpdateSession(liveDraftSummary);
    setIsEditing(false);
    showShareFeedback(tr('Alterações salvas com sucesso!', 'Changes saved successfully!', '¡Cambios guardados con éxito!'));
  }, [onUpdateSession, liveDraftSummary, showShareFeedback, tr]);

  // Extrai recordes pessoais batidos nesta sessão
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

  // Reset cached PNG card when session or format changes
  useEffect(() => {
    setCardImage(null);
  }, [session?.id, session?.updatedAt, cardFormat, athleteName]);

  // Generate heavy PNG card lazily only when user views the PNG tab or opens Share menu
  const shouldGenerateCardImage = isOpen && Boolean(session) && (activeTab === 'image_card' || isShareSheetOpen);
  useEffect(() => {
    if (!shouldGenerateCardImage || !session) {
      return;
    }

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
        if (isMounted) {
          setIsGenerating(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [shouldGenerateCardImage, session, athleteName, cardFormat, sessionPRs.length]);

  if (!isOpen || !session) return null;

  // Format date safely (guards against invalid/legacy dates)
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

  // Calculate max load across all sets
  let maxLift = 0;
  safeCompletedExercises.forEach((ex) => {
    (ex.sets || []).forEach((s) => {
      if (s.weight > maxLift) maxLift = s.weight;
    });
  });

  const isCardioHiitSession = isConditioningSession(session);
  const conditioningTotalRounds = safeCompletedExercises.reduce(
    (acc, ex) => acc + (ex.sets || []).reduce((sum, st) => sum + (Number(st.reps) || 0), 0),
    0
  );

  // Build clean text summary
  const buildShareText = () => {
    const lines = [
      `🏆 *${tr('TREINO CONCLUÍDO COM SUCESSO!', 'WORKOUT COMPLETED!', '¡ENTRENO COMPLETADO!')}*`,
      `⚡ *${tr('MeuTreino Pro — Hipertrofia Individualizada', 'MeuTreino Pro — Individualized Hypertrophy', 'MeuTreino Pro — Hipertrofia Individualizada')}*`,
      `👤 ${tr('Atleta', 'Athlete', 'Atleta')}: *${athleteName}*`,
      `📅 ${sessionDate}`,
      `💪 ${tr('Divisão', 'Split', 'División')}: *${session.splitName}*`,
    ];

    if (isCardioHiitSession) {
      if (session.durationMinutes) {
        lines.push(`⏱️ ${tr('Duração Total', 'Total Duration', 'Duración Total')}: *${session.durationMinutes} min*`);
      }
      if (conditioningTotalRounds > 0) {
        lines.push(`🔥 ${tr('Rounds / Blocos Concluídos', 'Completed Rounds', 'Rondas Completadas')}: *${conditioningTotalRounds}*`);
      }
    } else {
      lines.push(
        `🏋️‍♂️ ${tr('Tonelagem Total', 'Total Tonnage', 'Tonelaje Total')}: *${(session.totalVolumeLoadKg || 0).toLocaleString(dateLocale)} kg*`,
        `🔥 ${tr('Séries Efetivas Concluídas', 'Completed Working Sets', 'Series Efectivas Completadas')}: *${session.totalSets || 0}*`
      );
      if (maxLift > 0) {
        lines.push(`⚡ ${tr('Carga Máxima da Sessão', 'Session Max Load', 'Carga Máxima de la Sesión')}: *${maxLift} kg*`);
      }
    }

    if (sessionPRs.length > 0) {
      lines.push('');
      lines.push(`🔥 *${tr('NOVOS RECORDES PESSOAIS (PRs):', 'NEW PERSONAL RECORDS (PRs):', 'NUEVOS RÉCORDS PERSONALES (PRs):')}*`);
      sessionPRs.forEach((pr) => {
        lines.push(`• *${pr.exerciseName}*: ${pr.weight}kg × ${pr.reps} reps (+${pr.isWeightPR ? `${pr.diffWeight}kg ${tr('na carga', 'load', 'en carga')}` : `${pr.diff1RM}kg ${tr('no 1RM', 'est. 1RM', 'en 1RM')}`})`);
      });
    }

    if (session.notes) {
      lines.push(`📝 ${tr('Observações', 'Notes', 'Notas')}: _"${session.notes}"_`);
    }

    lines.push('');
    lines.push(`📋 *${tr('Destaques dos Exercícios:', 'Exercise Highlights:', 'Destacados de los Ejercicios:')}*`);
    safeCompletedExercises.forEach((ex, idx) => {
      const sets = ex.sets || [];
      let maxSet = sets[0];
      sets.forEach((s) => {
        if (
          !maxSet ||
          s.weight > maxSet.weight ||
          (s.weight === maxSet.weight && s.reps > maxSet.reps)
        ) {
          maxSet = s;
        }
      });

      if (isConditioningExercise(ex)) {
        const rounds = sets.reduce((sum, st) => sum + (Number(st.reps) || 0), 0);
        lines.push(
          `${idx + 1}. *${ex.name}* · ${session.durationMinutes ? `${session.durationMinutes} min` : `${rounds} ${tr('rounds', 'rounds', 'rondas')}`}`
        );
      } else if ((maxSet?.weight || 0) <= 0) {
        lines.push(
          `${idx + 1}. *${ex.name}* (${sets.length} ${tr('séries', 'sets', 'series')}) · Top: *${maxSet?.reps || 0} reps (${tr('Peso corporal', 'Bodyweight', 'Peso corporal')})*`
        );
      } else {
        lines.push(
          `${idx + 1}. *${ex.name}* (${sets.length} ${tr('séries', 'sets', 'series')}) · Top: *${maxSet?.weight || 0}kg x ${maxSet?.reps || 0}*`
        );
      }
    });

    lines.push('');
    lines.push(`⚡ _${tr('Hipertrofia individualizada e periodização com MeuTreino Pro.', 'Individualized hypertrophy & periodization with MeuTreino Pro.', 'Hipertrofia individualizada y periodización con MeuTreino Pro.')}_`);
    return lines.join('\n');
  };

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent(buildShareText());
    const a = document.createElement('a');
    a.href = `https://api.whatsapp.com/send?text=${text}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleExportSessionCSV = () => {
    if (!session) return;
    const escapeCsvCell = (raw: unknown): string => {
      let str = String(raw ?? '').replace(/\r?\n/g, ' ');
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };

    const parsedDate = new Date(session.date);
    const validDate = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
    const localDateKey = `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(2, '0')}-${String(validDate.getDate()).padStart(2, '0')}`;
    const dStr = validDate.toLocaleDateString(dateLocale);

    const headers = [tr('Data', 'Date', 'Fecha'), tr('Divisao', 'Split', 'Division'), tr('Exercicio', 'Exercise', 'Ejercicio'), tr('Serie', 'Set', 'Serie'), tr('Carga (kg)', 'Load (kg)', 'Carga (kg)'), 'Reps'];
    const rows: string[][] = [];
    safeCompletedExercises.forEach((ex) => {
      (ex.sets || []).forEach((s, sIdx) => {
        rows.push([
          escapeCsvCell(dStr),
          escapeCsvCell(session.splitName),
          escapeCsvCell(ex.name),
          escapeCsvCell(sIdx + 1),
          escapeCsvCell(s.weight),
          escapeCsvCell(s.reps),
        ]);
      });
    });
    const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeSlug = session.splitName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'sessao';
    a.download = `treino_${safeSlug}_${localDateKey}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showShareFeedback(tr('CSV exportado com sucesso!', 'CSV exported successfully!', '¡CSV exportado con éxito!'));
  };

  // Direct download of the generated PNG card
  const handleDownloadImage = () => {
    if (!cardImage) return;
    const a = document.createElement('a');
    a.href = cardImage.dataUrl;
    a.download = cardImage.file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    showShareFeedback(tr('Imagem baixada com sucesso!', 'Image downloaded successfully!', '¡Imagen descargada con éxito!'));
  };

  // Copy image to clipboard (if supported), with explicit fallback download + toast
  const handleCopyImage = async () => {
    if (!cardImage) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        const item = new ClipboardItem({ 'image/png': cardImage.blob });
        await navigator.clipboard.write([item]);
        triggerCopiedImage();
        return;
      }
      // Browser doesn't support ClipboardItem: download automatically and inform user
      handleDownloadImage();
      showShareFeedback(tr('Cópia direta indisponível neste navegador — imagem baixada!', 'Direct copy unavailable in this browser — image downloaded!', 'Copia directa no disponible — ¡imagen descargada!'), 3500);
    } catch {
      handleDownloadImage();
      showShareFeedback(tr('Cópia bloqueada pelo navegador — imagem baixada automaticamente!', 'Copy blocked by browser — image downloaded automatically!', 'Copia bloqueada por el navegador — ¡imagen descargada automáticamente!'), 3500);
    }
  };

  // Smart Share with Image File
  const handleShare = async () => {
    const text = buildShareText();

    // Check if navigator.share is available
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        // Try sharing WITH image file first
        if (cardImage?.file && navigator.canShare && navigator.canShare({ files: [cardImage.file] })) {
          await navigator.share({
            title: `${tr('Treino Concluído', 'Workout Completed', 'Entreno Completado')} - ${athleteName}`,
            text: text,
            files: [cardImage.file],
          });
          showShareFeedback(tr('Treino e imagem compartilhados com sucesso!', 'Workout and image shared successfully!', '¡Entreno e imagen compartidos con éxito!'), 3500);
          return;
        }

        // If file sharing is not supported by the environment, share text and trigger image download
        await navigator.share({
          title: `${tr('Treino Concluído', 'Workout Completed', 'Entreno Completado')} - ${athleteName}`,
          text: text,
        });

        // Also download image so the user can easily attach it
        if (cardImage) {
          handleDownloadImage();
        }
      } catch (err: unknown) {
        // User aborted share or permission denied
        if (err instanceof Error && err.name !== 'AbortError') {
          handleCopy();
        }
      }
    } else {
      // Fallback for desktop browsers without Web Share: copy text + download image
      handleCopy();
      if (cardImage) {
        handleDownloadImage();
      }
    }
  };

  const handleCopy = () => {
    const text = buildShareText();
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          triggerCopied();
        })
        .catch(() => {
          showShareFeedback(
            tr('Não foi possível copiar automaticamente. Tente compartilhar pelo WhatsApp.', 'Could not copy automatically. Try sharing via WhatsApp.', 'No se pudo copiar automáticamente. Intenta compartir por WhatsApp.'),
            3500,
            'error'
          );
        });
    } else {
      showShareFeedback(
        tr('Área de transferência indisponível neste navegador.', 'Clipboard unavailable in this browser.', 'Portapapeles no disponible en este navegador.'),
        3500,
        'error'
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={summaryTitleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isPdfPreviewOpen && !isShareSheetOpen) onClose();
      }}
    >
      <div
        className="bg-[#0e1628] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[94dvh] flex flex-col shadow-2xl relative overflow-hidden"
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
                  <span className="text-slate-300 font-semibold truncate">
                    {session.splitName}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0 touch-manipulation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Segmented Navigation: Resumo · Cartão PNG · Editar */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080d19] border border-slate-800/80">
            <button
              type="button"
              onClick={() => {
                if (isEditing) handleCancelEdit();
                setActiveTab('details');
              }}
              className={`flex-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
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
              className={`flex-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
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
                className={`flex-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  isEditing
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Pencil className="w-3.5 h-3.5 shrink-0" />
                <span>{isEditing ? tr('Editando', 'Editing', 'Editando') : tr('Editar', 'Edit', 'Editar')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Modo Edição de Sessão Concluída */}
        {isEditing && liveDraftSummary && (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
            {/* Prévia unificada das métricas recalculadas */}
            <div className="grid grid-cols-2 divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-2xl py-3 px-2 text-center">
              <div className="px-2">
                <span className="text-[11px] font-medium text-slate-400 block">
                  {tr('Tonelagem recalculada', 'Recalculated tonnage', 'Tonelaje recalculado')}
                </span>
                <div className="text-lg font-extrabold font-mono text-emerald-400 mt-0.5 tabular-nums">
                  {liveDraftSummary.totalVolumeLoadKg.toLocaleString(dateLocale)}{' '}
                  <span className="text-xs font-normal text-slate-400">kg</span>
                </div>
              </div>
              <div className="px-2">
                <span className="text-[11px] font-medium text-slate-400 block">
                  {tr('Séries válidas', 'Valid sets', 'Series válidas')}
                </span>
                <div className="text-lg font-extrabold font-mono text-white mt-0.5 tabular-nums">
                  {liveDraftSummary.totalSets}
                </div>
              </div>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-300 text-xs font-semibold text-center">
                {editError}
              </div>
            )}

            {/* Notas da Sessão */}
            <div className="space-y-1.5">
              <label
                htmlFor="edit-session-notes"
                className="text-xs font-semibold text-slate-300 flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                <span>{tr('Notas da Sessão', 'Session Notes', 'Notas de la Sesión')}</span>
              </label>
              <textarea
                id="edit-session-notes"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                rows={2}
                placeholder={tr('Ex.: Boa execução, carga controlada, aumentar 2kg na próxima...', 'E.g.: Solid form, controlled load, add 2kg next time...', 'Ej.: Buena técnica, carga controlada, subir 2kg la próxima...')}
                className="w-full bg-[#090f1d] border border-slate-800 focus:border-emerald-500 rounded-xl p-2.5 text-base sm:text-xs text-white placeholder-slate-500 focus:outline-none resize-none"
              />
            </div>

            {/* Lista de Exercícios e Séries Editáveis */}
            <div className="space-y-3">
              {draftExercises.map((ex, exIdx) => (
                <div
                  key={`${ex.name}_${exIdx}`}
                  className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800/75 pb-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-medium text-slate-400 block">
                        {ex.muscleGroup}
                      </span>
                      <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                        {ex.name}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddDraftSet(exIdx)}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{tr('Série', 'Set', 'Serie')}</span>
                    </button>
                  </div>

                  {ex.sets.length === 0 ? (
                    <p className="text-xs text-slate-500 italic py-1">
                      {tr(
                        'Nenhuma série restante (este exercício será removido ao salvar).',
                        'No sets remaining (this exercise will be removed when saving).',
                        'No quedan series (este ejercicio se eliminará al guardar).'
                      )}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-800/60">
                      {ex.sets.map((st, sIdx) => (
                        <div
                          key={sIdx}
                          className="grid grid-cols-[auto_1fr_1fr_auto] items-center gap-2 py-2 first:pt-0 last:pb-0"
                        >
                          <span className="text-xs font-mono font-bold text-slate-400 px-1 tabular-nums">
                            S{sIdx + 1}
                          </span>
                          <div>
                            <label className="text-[11px] font-medium text-slate-400 block mb-0.5">
                              {tr('Carga (kg)', 'Load (kg)', 'Carga (kg)')}
                            </label>
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.1"
                              min="0"
                              value={st.weight}
                              onChange={(e) =>
                                handleUpdateDraftSet(exIdx, sIdx, 'weight', e.target.value)
                              }
                              aria-label={tr(
                                `Carga da série ${sIdx + 1} de ${ex.name}`,
                                `Weight for set ${sIdx + 1} of ${ex.name}`,
                                `Carga de la serie ${sIdx + 1} de ${ex.name}`
                              )}
                              className="w-full min-h-[40px] bg-[#0e1628] border border-slate-700 focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-base sm:text-xs font-mono font-bold text-white focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-medium text-slate-400 block mb-0.5">
                              Reps
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              step="1"
                              min="0"
                              value={st.reps}
                              onChange={(e) =>
                                handleUpdateDraftSet(exIdx, sIdx, 'reps', e.target.value)
                              }
                              aria-label={tr(
                                `Repetições da série ${sIdx + 1} de ${ex.name}`,
                                `Reps for set ${sIdx + 1} of ${ex.name}`,
                                `Repeticiones de la serie ${sIdx + 1} de ${ex.name}`
                              )}
                              className="w-full min-h-[40px] bg-[#0e1628] border border-slate-700 focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-base sm:text-xs font-mono font-bold text-white focus:outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftSet(exIdx, sIdx)}
                            disabled={totalDraftSets <= 1}
                            title={
                              totalDraftSets <= 1
                                ? tr(
                                    'A sessão precisa de pelo menos 1 série',
                                    'Session needs at least 1 set',
                                    'La sesión necesita al menos 1 serie'
                                  )
                                : tr('Remover esta série', 'Remove this set', 'Eliminar esta serie')
                            }
                            aria-label={tr(
                              `Remover série ${sIdx + 1} de ${ex.name}`,
                              `Remove set ${sIdx + 1} of ${ex.name}`,
                              `Eliminar serie ${sIdx + 1} de ${ex.name}`
                            )}
                            className="w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer self-end touch-manipulation"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 1: Detailed Interactive View */}
        {!isEditing && activeTab === 'details' && (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
            {/* Faixa Unificada de KPIs */}
            {isCardioHiitSession ? (
              <div className="grid grid-cols-3 divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-2xl py-3 px-1.5 text-center">
                <div className="px-2 min-w-0">
                  <span className="text-[11px] font-medium text-slate-400 block truncate">
                    {tr('Duração', 'Duration', 'Duración')}
                  </span>
                  <strong className="text-base sm:text-lg font-extrabold font-mono text-white tabular-nums mt-0.5 block">
                    {session.durationMinutes || 0} min
                  </strong>
                </div>

                <div className="px-2 min-w-0">
                  <span className="text-[11px] font-medium text-slate-400 block truncate">
                    {tr('Rounds', 'Rounds', 'Rondas')}
                  </span>
                  <strong className="text-base sm:text-lg font-extrabold font-mono text-amber-300 tabular-nums mt-0.5 block">
                    {conditioningTotalRounds || session.totalSets || 0}
                  </strong>
                </div>

                <div className="px-2 min-w-0">
                  <span className="text-[11px] font-medium text-slate-400 block truncate">
                    {tr('Protocolo', 'Protocol', 'Protocolo')}
                  </span>
                  <strong className="text-xs sm:text-sm font-bold text-slate-200 truncate mt-1 block">
                    {safeCompletedExercises[0]?.name || session.splitName}
                  </strong>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-2xl py-3 px-1.5 text-center">
                <div className="px-2 min-w-0">
                  <span className="text-[11px] font-medium text-slate-400 block truncate">
                    {tr('Tonelagem', 'Tonnage', 'Tonelaje')}
                  </span>
                  <strong className="text-base sm:text-lg font-extrabold font-mono text-emerald-400 tabular-nums mt-0.5 block truncate">
                    {(session.totalVolumeLoadKg || 0).toLocaleString(dateLocale)}kg
                  </strong>
                </div>

                <div className="px-2 min-w-0">
                  <span className="text-[11px] font-medium text-slate-400 block truncate">
                    {tr('Séries', 'Sets', 'Series')}
                  </span>
                  <strong className="text-base sm:text-lg font-extrabold font-mono text-white tabular-nums mt-0.5 block">
                    {session.totalSets || 0}
                  </strong>
                </div>

                <div className="px-2 min-w-0">
                  <span className="text-[11px] font-medium text-slate-400 block truncate">
                    {tr('Carga Máx.', 'Max Load', 'Carga Máx.')}
                  </span>
                  <strong className="text-base sm:text-lg font-extrabold font-mono text-amber-300 tabular-nums mt-0.5 block">
                    {maxLift > 0 ? `${maxLift}kg` : `${safeCompletedExercises.length} ex.`}
                  </strong>
                </div>
              </div>
            )}

            {/* Novos Recordes Pessoais (PRs) Batidos nesta Sessão */}
            {sessionPRs.length > 0 && (
              <div className="bg-amber-500/8 border border-amber-500/25 rounded-2xl p-3.5 space-y-2.5 animate-fadeIn">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-500/20">
                  <div className="flex items-center gap-2 min-w-0">
                    <Flame className="w-4 h-4 text-amber-400 shrink-0" />
                    <h4 className="text-xs sm:text-sm font-bold text-amber-300 truncate">
                      {tr('Novos Recordes Pessoais', 'New Personal Records', 'Nuevos Récords Personales')}
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-amber-300 shrink-0 tabular-nums">
                    {sessionPRs.length} {sessionPRs.length === 1 ? 'PR' : 'PRs'}
                  </span>
                </div>

                <div className="divide-y divide-amber-500/15">
                  {sessionPRs.map((pr, pIdx) => (
                    <div
                      key={pIdx}
                      className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-white block truncate">{pr.exerciseName}</span>
                        <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {pr.weight}kg &times; {pr.reps} reps
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono font-bold text-amber-300 block text-xs sm:text-sm tabular-nums">
                          +{pr.isWeightPR ? `${pr.diffWeight}kg` : `${pr.diff1RM}kg 1RM`}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {pr.isWeightPR ? tr('Carga máxima', 'Max load', 'Carga máxima') : tr('1RM estimado', 'Est. 1RM', '1RM estimado')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Session Notes if provided */}
            {session.notes && (
              <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-3.5 flex items-start gap-2.5">
                <FileText className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold text-slate-400 block mb-0.5">
                    {tr('Notas da sessão', 'Session notes', 'Notas de la sesión')}
                  </span>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    &ldquo;{session.notes}&rdquo;
                  </p>
                </div>
              </div>
            )}

            {/* Exercise-by-Exercise Highlights (lista limpa com divisores sutis) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2 px-0.5">
                <span className="text-xs font-bold text-slate-200">
                  {tr('Desempenho dos exercícios', 'Exercise performance', 'Rendimiento de ejercicios')}
                </span>
                <span className="text-[11px] text-slate-400">
                  {tr('Toque para ver histórico', 'Tap to view history', 'Toca para ver historial')}
                </span>
              </div>

              <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl divide-y divide-slate-800/60 overflow-hidden">
                {safeCompletedExercises.map((ex, idx) => {
                  const sets = ex.sets || [];
                  let topSet = sets[0];
                  sets.forEach((s) => {
                    if (
                      !topSet ||
                      s.weight > topSet.weight ||
                      (s.weight === topSet.weight && s.reps > topSet.reps)
                    ) {
                      topSet = s;
                    }
                  });
                  const isSelected = selectedExerciseName === ex.name;
                  const exIsConditioning = isConditioningExercise(ex);
                  const exIsBodyweightOnly = !exIsConditioning && (topSet?.weight || 0) <= 0;
                  const exTotalRounds = sets.reduce((sum, st) => sum + (Number(st.reps) || 0), 0);

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSelectExercise(ex.name)}
                      className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-500/10'
                          : 'hover:bg-slate-800/35'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className={`text-xs sm:text-[13px] font-semibold block truncate ${isSelected ? 'text-emerald-300' : 'text-white'}`}>
                          {ex.name}
                        </span>
                        <span className="text-[11px] text-slate-400 block truncate mt-0.5">
                          {ex.muscleGroup} ·{' '}
                          {exIsConditioning
                            ? `${exTotalRounds} ${exTotalRounds === 1 ? tr('bloco', 'round', 'ronda') : tr('rounds', 'rounds', 'rondas')}`
                            : `${sets.length} ${sets.length === 1 ? tr('série', 'set', 'serie') : tr('séries', 'sets', 'series')}`}
                        </span>
                      </div>

                      <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                        {exIsConditioning ? (
                          <strong className="text-amber-300 font-bold inline-flex items-center gap-1">
                            <Timer className="w-3.5 h-3.5 text-amber-400" />
                            {session.durationMinutes ? `${session.durationMinutes} min` : `${exTotalRounds} ${tr('rounds', 'rounds', 'rondas')}`}
                          </strong>
                        ) : exIsBodyweightOnly ? (
                          <strong className="text-emerald-400 font-bold">
                            {topSet?.reps || 0} reps
                          </strong>
                        ) : (
                          <strong className="text-emerald-400 font-bold">
                            {topSet?.weight || 0}kg &times; {topSet?.reps || 0}
                          </strong>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Histórico de Performance para o Exercício Selecionado */}
            {selectedExerciseName && (
              <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 border-b border-slate-800/75 pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <History className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-white truncate">
                        {tr('Histórico', 'History', 'Historial')}: {selectedExerciseName}
                      </h4>
                      <span className="text-[11px] text-slate-400 block">
                        {selectedExerciseHistory.length}{' '}
                        {selectedExerciseHistory.length === 1
                          ? tr('registro encontrado', 'record found', 'registro encontrado')
                          : tr('registros encontrados', 'records found', 'registros encontrados')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="w-full">
                  {selectedExerciseHistory.length > 0 ? (
                    <div className="max-h-[280px] overflow-y-auto theme-scrollbar divide-y divide-slate-800/60 pr-0.5">
                      {selectedExerciseHistory.slice(0, visibleHistoryCount).map((entry) => (
                        <ExerciseHistoryRow key={`${entry.sessionId}_${entry.dateIso}`} entry={entry} />
                      ))}
                      {selectedExerciseHistory.length > visibleHistoryCount && (
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() => setVisibleHistoryCount((c) => c + HISTORY_PAGE_SIZE)}
                            className="w-full py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                          >
                            {tr(
                              `Carregar mais (${selectedExerciseHistory.length - visibleHistoryCount} restantes)`,
                              `Load more (${selectedExerciseHistory.length - visibleHistoryCount} left)`,
                              `Cargar más (${selectedExerciseHistory.length - visibleHistoryCount} restantes)`
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-5 text-center text-xs text-slate-400">
                      {tr(
                        'Nenhum histórico anterior registrado para este exercício.',
                        'No previous history recorded for this exercise.',
                        'Ningún historial anterior registrado para este ejercicio.'
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Visual Image Card Preview */}
        {!isEditing && activeTab === 'image_card' && (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1 flex flex-col items-center">
            {/* Format Selector: Story do Instagram (9:16) vs Feed */}
            <div className="flex items-center gap-1 bg-[#090f1d] p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setCardFormat('story')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  cardFormat === 'story'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{tr('Story (9:16)', 'Story (9:16)', 'Story (9:16)')}</span>
              </button>
              <button
                type="button"
                onClick={() => setCardFormat('post')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  cardFormat === 'post'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{tr('Feed compacto', 'Compact feed', 'Feed compacto')}</span>
              </button>
            </div>

            {isGenerating ? (
              <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
                <p className="text-xs font-medium">
                  {tr(
                    'Renderizando cartão em alta resolução...',
                    'Rendering high-resolution card...',
                    'Renderizando tarjeta en alta resolución...'
                  )}
                </p>
              </div>
            ) : cardImage ? (
              <div className="w-full flex flex-col items-center gap-3">
                <div className="relative group rounded-2xl overflow-hidden border border-slate-800 shadow-lg bg-black max-h-[46dvh] flex items-center justify-center">
                  <img
                    src={cardImage.dataUrl}
                    alt={tr('Cartão de Treino Concluído', 'Completed Workout Card', 'Tarjeta de Entreno Completado')}
                    className="max-h-[46dvh] w-auto object-contain rounded-2xl"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadImage}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{tr('Baixar PNG', 'Download PNG', 'Descargar PNG')}</span>
                    </button>
                  </div>
                </div>

                {/* Sub-actions for the Image Card */}
                <div className="flex flex-wrap items-center justify-center gap-2 w-full pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadImage}
                    className="px-3.5 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-400" />
                    <span>{tr('Baixar PNG', 'Download PNG', 'Descargar PNG')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyImage}
                    className="px-3.5 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedImage ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-400">{tr('Imagem copiada', 'Image copied', 'Imagen copiada')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-slate-400" />
                        <span>{tr('Copiar imagem', 'Copy image', 'Copiar imagen')}</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="text-xs text-slate-400 text-center">
                  {tr(
                    'Pronto para Stories, WhatsApp Status ou enviar ao seu treinador.',
                    'Ready for Stories, WhatsApp Status, or sending to your coach.',
                    'Listo para Stories, WhatsApp o enviar a tu entrenador.'
                  )}
                </p>
              </div>
            ) : (
              <div className="py-12 text-center text-rose-400 text-xs">
                {tr(
                  'Não foi possível gerar a imagem. Tente novamente.',
                  'Could not generate the image. Please try again.',
                  'No se pudo generar la imagen. Inténtalo de nuevo.'
                )}
              </div>
            )}
          </div>
        )}

        {/* Share Feedback Toast Banner */}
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

        {/* Modal Footer: Barra única limpa (Compartilhar abre ActionSheet organizado) */}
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

      {/* ActionSheet Unificado de Compartilhamento e Exportação */}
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
          title={tr('Compartilhar Treino + Cartão', 'Share Workout + Card', 'Compartir Entreno + Tarjeta')}
          description={tr('Abre o menu nativo do celular com imagem e resumo', 'Opens native share menu with image and summary', 'Abre el menú nativo con imagen y resumen')}
          variant="accent"
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            handleWhatsAppShare();
          }}
          icon={<MessageCircle className="w-4 h-4 text-emerald-400" />}
          title={tr('Enviar no WhatsApp', 'Send on WhatsApp', 'Enviar por WhatsApp')}
          description={tr('Resumo formatado pronto para enviar no chat', 'Formatted summary ready to send in chat', 'Resumen formateado listo para enviar')}
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            if (activeTab !== 'image_card') {
              setActiveTab('image_card');
            } else {
              handleDownloadImage();
            }
          }}
          disabled={!cardImage && activeTab === 'image_card'}
          icon={<ImageIcon className="w-4 h-4 text-emerald-400" />}
          title={
            activeTab === 'image_card'
              ? tr('Baixar Cartão PNG', 'Download PNG Card', 'Descargar Tarjeta PNG')
              : tr('Cartão PNG (Story 9:16 / Feed)', 'PNG Card (Story 9:16 / Feed)', 'Tarjeta PNG (Story 9:16 / Feed)')
          }
          description={tr('Gera imagem em alta resolução para Stories e Status', 'High-resolution card ready for Stories and Status', 'Imagen en alta resolución para Stories')}
        />

        <ActionSheetItem
          onClick={async () => {
            setIsShareSheetOpen(false);
            try {
              const { exportCompletedSessionToPDF } = await import('../utils/pdfExport');
              await Promise.resolve(exportCompletedSessionToPDF(session, athleteName));
              showShareFeedback(tr('Relatório em PDF baixado com sucesso!', 'PDF report downloaded successfully!', '¡Informe PDF descargado con éxito!'));
            } catch (err) {
              console.error('Erro ao exportar PDF da sessão:', err);
              showShareFeedback(
                tr('Não foi possível gerar o PDF agora.', 'Could not generate PDF right now.', 'No se pudo generar el PDF ahora.'),
                3500,
                'error'
              );
            }
          }}
          icon={<FileDown className="w-4 h-4 text-slate-300" />}
          title={tr('Baixar Relatório PDF A4', 'Download A4 PDF Report', 'Descargar Informe PDF A4')}
          description={tr('Documento completo da sessão com séries e cargas', 'Full session document with sets and loads', 'Documento completo de la sesión')}
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            setIsPdfPreviewOpen(true);
          }}
          icon={<Eye className="w-4 h-4 text-slate-300" />}
          title={tr('Visualizar / Imprimir Folha A4', 'Preview / Print A4 Sheet', 'Previsualizar / Imprimir Hoja A4')}
          description={tr('Abre a prévia de impressão da sessão concluída', 'Opens printable preview of completed session', 'Abre la vista previa de impresión')}
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            handleExportSessionCSV();
          }}
          icon={<FileSpreadsheet className="w-4 h-4 text-slate-300" />}
          title={tr('Exportar Planilha CSV', 'Export CSV Spreadsheet', 'Exportar Hoja CSV')}
          description={tr('Dados da sessão para Excel ou Google Planilhas', 'Session data for Excel or Google Sheets', 'Datos para Excel o Google Sheets')}
        />

        <ActionSheetItem
          onClick={async () => {
            setIsShareSheetOpen(false);
            try {
              const { downloadTcxFile } = await import('../utils/healthExport');
              downloadTcxFile([session], 75, 'meutreino-sessao');
              showShareFeedback(
                tr(
                  'Arquivo .TCX exportado (compatível com Apple Health, Health Connect e Strava)!',
                  '.TCX file exported (compatible with Apple Health, Health Connect & Strava)!',
                  '¡Archivo .TCX exportado (compatible con Apple Health, Health Connect y Strava)!'
                )
              );
            } catch {
              showShareFeedback(
                tr('Não foi possível exportar o arquivo .TCX.', 'Could not export .TCX file.', 'No se pudo exportar el archivo .TCX.'),
                3500,
                'error'
              );
            }
          }}
          icon={<Activity className="w-4 h-4 text-rose-400" />}
          title={tr('Exportar Health / Strava (.TCX)', 'Export Health / Strava (.TCX)', 'Exportar Health / Strava (.TCX)')}
          description={tr('Compatível com Apple Health, Google Health Connect, Strava e Garmin', 'Compatible with Apple Health, Google Health Connect, Strava & Garmin', 'Compatible con Apple Health, Google Health Connect, Strava y Garmin')}
        />

        <ActionSheetItem
          onClick={() => {
            setIsShareSheetOpen(false);
            handleCopy();
          }}
          icon={copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-slate-300" />}
          title={copied ? tr('Texto Copiado!', 'Text Copied!', '¡Texto Copiado!') : tr('Copiar Resumo em Texto', 'Copy Text Summary', 'Copiar Resumen en Texto')}
          description={tr('Copia o resumo completo para colar em qualquer app', 'Copies full summary to paste anywhere', 'Copia el resumen completo al portapapeles')}
        />
      </ActionSheet>

      {/* Modal de Pré-visualização e Impressão A4 da Sessão Concluída */}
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
