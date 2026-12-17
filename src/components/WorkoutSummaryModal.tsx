import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
  AlertTriangle
} from 'lucide-react';
import { MuscleGroup, WorkoutSessionSummary } from '../types/workout';
import { generateWorkoutCardImage } from '../utils/generateWorkoutCardImage';
import { extractSessionPRs, estimate1RM } from '../utils/prEngine';
import { recalculateSessionSummary } from '../utils/sessionEditor';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';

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
}

const HISTORY_PAGE_SIZE = 20;

const ExerciseHistoryRow = React.memo(
  ({ entry }: { entry: ExercisePerformanceHistoryEntry }) => {
    return (
      <div
        className="px-1"
        style={{
          contentVisibility: 'auto',
          containIntrinsicSize: 'auto 68px',
        }}
      >
        <div
          className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2.5 transition-colors ${
            entry.isCurrentSession
              ? 'bg-emerald-950/35 border-emerald-500/45 shadow-sm'
              : 'bg-[#090f1d] border-slate-800/90 hover:border-slate-700'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-white flex items-center gap-1">
                <Calendar className="w-3 h-3 text-sky-400 shrink-0" />
                <span>{entry.formattedDate}</span>
              </span>
              {entry.isCurrentSession && (
                <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  {entry.currentSessionLabel}
                </span>
              )}
              <span className="text-[10px] text-slate-400 truncate max-w-[140px]">
                · {entry.splitName}
              </span>
            </div>

            <div className="text-[10px] text-slate-400 font-mono truncate mt-0.5">
              {entry.setsCount} {entry.setsCount === 1 ? entry.setSingularLabel : entry.setPluralLabel}: {entry.setsDetail}
            </div>
          </div>

          <div className="text-right shrink-0 font-mono">
            <div className="text-xs font-black text-emerald-400">
              {entry.topWeight} kg &times; {entry.topReps}
            </div>
            <div className="text-[10px] text-slate-400 flex items-center justify-end gap-1.5">
              <span>1RM ~{entry.estimated1RM}kg</span>
              <span>·</span>
              <span className="text-sky-400 font-bold">
                {entry.volumeLoadKg.toLocaleString(entry.dateLocale)}kg
              </span>
            </div>
          </div>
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
  sets: { weight: string; reps: string }[];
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
  useModalBodyLock(isOpen);
  const [copied, setCopied] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [activeTab, setActiveTab] = useState<'details' | 'image_card'>('details');
  const [cardFormat, setCardFormat] = useState<'story' | 'post'>('story');
  const [cardImage, setCardImage] = useState<{ blob: Blob; dataUrl: string; file: File } | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isPdfPreviewOpen, setIsPdfPreviewOpen] = useState(false);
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
      if (e.key === 'Escape' && !isPdfPreviewOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPdfPreviewOpen, onClose]);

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
      setActiveTab('details');
      return;
    }
    hydrateEditDraft(session);
    const shouldEdit = Boolean(initialEditMode && onUpdateSession);
    setIsEditing(shouldEdit);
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

      const setsDetail = allSets
        .map((st) => `${st.weight || 0}kg×${st.reps || 0}`)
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

  // Generate image card automatically whenever modal opens with session or format changes
  useEffect(() => {
    if (!isOpen || !session) {
      setCardImage(null);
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
  }, [isOpen, session, athleteName, cardFormat, sessionPRs.length]);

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

  // Build clean text summary
  const buildShareText = () => {
    const lines = [
      `🏆 *${tr('TREINO CONCLUÍDO COM SUCESSO!', 'WORKOUT COMPLETED!', '¡ENTRENO COMPLETADO!')}*`,
      `⚡ *${tr('MeuTreino Pro — Hipertrofia Individualizada', 'MeuTreino Pro — Individualized Hypertrophy', 'MeuTreino Pro — Hipertrofia Individualizada')}*`,
      `👤 ${tr('Atleta', 'Athlete', 'Atleta')}: *${athleteName}*`,
      `📅 ${sessionDate}`,
      `💪 ${tr('Divisão', 'Split', 'División')}: *${session.splitName}*`,
      `🏋️‍♂️ ${tr('Tonelagem Total', 'Total Tonnage', 'Tonelaje Total')}: *${(session.totalVolumeLoadKg || 0).toLocaleString(dateLocale)} kg*`,
      `🔥 ${tr('Séries Efetivas Concluídas', 'Completed Working Sets', 'Series Efectivas Completadas')}: *${session.totalSets || 0}*`,
    ];

    if (maxLift > 0) {
      lines.push(`⚡ ${tr('Carga Máxima da Sessão', 'Session Max Load', 'Carga Máxima de la Sesión')}: *${maxLift} kg*`);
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

      lines.push(`${idx + 1}. *${ex.name}* (${sets.length} ${tr('séries', 'sets', 'series')}) · Top: *${maxSet?.weight || 0}kg x ${maxSet?.reps || 0}*`);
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isPdfPreviewOpen) onClose();
      }}
    >
      <div
        className="bg-[#101828] border border-emerald-500/30 rounded-3xl w-full max-w-xl max-h-[94vh] flex flex-col shadow-2xl shadow-emerald-500/10 relative overflow-hidden ring-1 ring-emerald-500/20"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Glow effect */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-80 h-80 bg-gradient-to-b from-emerald-500/20 via-teal-500/10 to-transparent rounded-full blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div className="p-4 sm:p-5 text-center relative z-10 border-b border-slate-800/80 bg-[#0d1424]/90">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Trophy Badge */}
          <div className="relative inline-block mb-2">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-amber-400 via-amber-300 to-yellow-500 flex items-center justify-center text-slate-950 shadow-xl shadow-amber-400/25">
              <Trophy className="w-8 h-8 stroke-[2.5]" />
            </div>
            <div className="absolute -top-1 -right-1 p-1 rounded-full bg-emerald-500 text-slate-950">
              <Sparkles className="w-3.5 h-3.5 stroke-[3]" />
            </div>
          </div>

          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            {tr('Parabéns', 'Congrats', '¡Felicidades')}, {athleteName}! 🏆
          </h2>
          <p className="text-xs sm:text-sm text-emerald-400 font-bold mt-1 flex items-center justify-center gap-1.5">
            <span>{tr('Sessão Concluída com Sucesso', 'Workout Completed Successfully', 'Sesión Completada con Éxito')}</span>
            <span className="text-slate-400 font-normal">·</span>
            <span className="text-slate-300 uppercase tracking-wider text-[11px] font-extrabold bg-slate-800 px-2 py-0.5 rounded">
              {session.splitName}
            </span>
          </p>

          {/* Tabs: Detalhes vs Cartão Imagem vs Editar Registro */}
          <div className="flex items-center justify-center flex-wrap gap-2 mt-3">
            <button
              type="button"
              onClick={() => {
                if (isEditing) handleCancelEdit();
                setActiveTab('details');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                !isEditing && activeTab === 'details'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-sm'
                  : 'bg-slate-800/60 text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{tr('Resumo & Métricas', 'Summary & Metrics', 'Resumen y Métricas')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isEditing) handleCancelEdit();
                setActiveTab('image_card');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                !isEditing && activeTab === 'image_card'
                  ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40 shadow-sm'
                  : 'bg-slate-800/60 text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{tr('Cartão de Imagem (PNG)', 'Image Card (PNG)', 'Tarjeta de Imagen (PNG)')}</span>
              {isGenerating ? (
                <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
              )}
            </button>

            {onUpdateSession && (
              <button
                type="button"
                onClick={isEditing ? handleCancelEdit : handleEnterEditMode}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  isEditing
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                    : 'bg-slate-800/60 text-amber-300 hover:bg-amber-500/15 border border-amber-500/25'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{isEditing ? tr('Editando Registro', 'Editing Record', 'Editando Registro') : tr('Editar Sessão', 'Edit Session', 'Editar Sesión')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Modo Edição de Sessão Concluída */}
        {isEditing && liveDraftSummary && (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
            {/* Prévia em tempo real das métricas recalculadas */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-[#0b1220] p-3 rounded-2xl border border-emerald-500/30 text-center">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                  {tr('Tonelagem Recalculada', 'Recalculated Tonnage', 'Tonelaje Recalculado')}
                </span>
                <div className="text-lg font-black font-mono text-white mt-0.5">
                  {liveDraftSummary.totalVolumeLoadKg.toLocaleString(dateLocale)}{' '}
                  <span className="text-[10px] font-normal text-slate-400">kg</span>
                </div>
              </div>
              <div className="bg-[#0b1220] p-3 rounded-2xl border border-sky-500/30 text-center">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 block">
                  {tr('Séries Válidas', 'Valid Sets', 'Series Válidas')}
                </span>
                <div className="text-lg font-black font-mono text-sky-400 mt-0.5">
                  {liveDraftSummary.totalSets}
                </div>
              </div>
            </div>

            {editError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-semibold text-center">
                {editError}
              </div>
            )}

            {/* Notas da Sessão */}
            <div className="bg-[#0b1220] border border-slate-800 rounded-2xl p-3 space-y-1.5">
              <label
                htmlFor="edit-session-notes"
                className="text-[10px] font-bold uppercase tracking-wider text-purple-400 flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{tr('Notas da Sessão', 'Session Notes', 'Notas de la Sesión')}</span>
              </label>
              <textarea
                id="edit-session-notes"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                rows={2}
                placeholder={tr('Ex.: Boa execução, carga controlada, aumentar 2kg na próxima...', 'E.g.: Solid form, controlled load, add 2kg next time...', 'Ej.: Buena técnica, carga controlada, subir 2kg la próxima...')}
                className="w-full bg-[#070b14] border border-slate-800 focus:border-emerald-500 rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none resize-none"
              />
            </div>

            {/* Lista de Exercícios e Séries Editáveis */}
            <div className="space-y-3">
              {draftExercises.map((ex, exIdx) => (
                <div
                  key={`${ex.name}_${exIdx}`}
                  className="bg-[#0b1220] border border-slate-800/90 rounded-2xl p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase text-sky-400 block">
                        {ex.muscleGroup}
                      </span>
                      <h4 className="text-xs sm:text-sm font-extrabold text-white truncate">
                        {ex.name}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddDraftSet(exIdx)}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 transition-all"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{tr('Série', 'Set', 'Serie')}</span>
                    </button>
                  </div>

                  {ex.sets.length === 0 ? (
                    <p className="text-[11px] text-slate-500 italic py-1">
                      {tr(
                        'Nenhuma série restante (este exercício será removido ao salvar).',
                        'No sets remaining (this exercise will be removed when saving).',
                        'No quedan series (este ejercicio se eliminará al guardar).'
                      )}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {ex.sets.map((st, sIdx) => (
                        <div
                          key={sIdx}
                          className="grid grid-cols-[auto_1fr_1fr_auto] items-center gap-2 bg-[#070b14] border border-slate-800/80 rounded-xl p-2"
                        >
                          <span className="text-[11px] font-mono font-black text-slate-400 px-1.5">
                            S{sIdx + 1}
                          </span>
                          <div>
                            <label className="text-[9px] font-bold uppercase text-slate-500 block mb-0.5">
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
                              className="w-full bg-[#0f172a] border border-slate-700 focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-white focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-bold uppercase text-slate-500 block mb-0.5">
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
                              className="w-full bg-[#0f172a] border border-slate-700 focus:border-sky-500 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-white focus:outline-none"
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
                            className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/15 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer self-end"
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
            {/* Key KPI Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {/* Tonelagem Total */}
              <div className="bg-[#0b1220] p-3 rounded-2xl border border-emerald-500/30 text-center">
                <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400 mb-0.5">
                  <Dumbbell className="w-3.5 h-3.5" />
                  <span>{tr('Tonelagem Total', 'Total Tonnage', 'Tonelaje Total')}</span>
                </div>
                <div className="text-lg sm:text-xl font-black font-mono text-white">
                  {(session.totalVolumeLoadKg || 0).toLocaleString(dateLocale)}{' '}
                  <span className="text-[10px] font-normal text-slate-400">kg</span>
                </div>
                <span className="text-[9px] text-slate-400">{tr('volume de carga pura', 'total volume load', 'volumen de carga pura')}</span>
              </div>

              {/* Total de Séries */}
              <div className="bg-[#0b1220] p-3 rounded-2xl border border-sky-500/30 text-center">
                <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-sky-400 mb-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{tr('Séries Válidas', 'Valid Sets', 'Series Válidas')}</span>
                </div>
                <div className="text-lg sm:text-xl font-black font-mono text-sky-400">
                  {session.totalSets || 0}
                </div>
                <span className="text-[9px] text-slate-400">{tr('estímulos efetivos', 'effective sets', 'estímulos efectivos')}</span>
              </div>

              {/* Carga Máxima */}
              <div className="bg-[#0b1220] p-3 rounded-2xl border border-amber-500/30 text-center col-span-2 sm:col-span-1">
                <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-400 mb-0.5">
                  <Flame className="w-3.5 h-3.5" />
                  <span>{tr('Carga Máxima', 'Max Load', 'Carga Máxima')}</span>
                </div>
                <div className="text-lg sm:text-xl font-black font-mono text-amber-300">
                  {maxLift > 0 ? `${maxLift} kg` : `${safeCompletedExercises.length} ${tr('exerc.', 'exer.', 'ejerc.')}`}
                </div>
                <span className="text-[9px] text-slate-400">{tr('pico de sobrecarga', 'peak overload', 'pico de sobrecarga')}</span>
              </div>
            </div>

            {/* Novos Recordes Pessoais (PRs) Batidos nesta Sessão */}
            {sessionPRs.length > 0 && (
              <div className="bg-gradient-to-br from-[#1a1307] via-[#140e04] to-[#0c0902] border border-amber-500/40 rounded-2xl p-3.5 sm:p-4 space-y-2.5 shadow-xl shadow-amber-500/10 animate-fadeIn">
                <div className="flex items-center justify-between gap-2 border-b border-amber-500/30 pb-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      <Flame className="w-4 h-4 fill-amber-400" />
                    </div>
                    <div>
                      <h4 className="text-xs sm:text-sm font-black text-amber-300">
                        🔥 {tr('Novos Recordes Pessoais (PRs) Batidos!', 'New Personal Records (PRs) Broken!', '¡Nuevos Récords Personales (PRs)!')}
                      </h4>
                      <span className="text-[10px] text-amber-400/80 font-mono">
                        {sessionPRs.length} {tr('superação(ões) histórica(s) nesta sessão', 'all-time PR(s) in this session', 'récord(s) histórico(s) en esta sesión')}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full">
                    {tr('Novo Pico', 'New Peak', 'Nuevo Pico')}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {sessionPRs.map((pr, pIdx) => (
                    <div
                      key={pIdx}
                      className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-950/70 border border-amber-500/25 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-extrabold text-white block truncate">{pr.exerciseName}</span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {pr.weight}kg × {pr.reps} reps
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono font-black text-amber-400 block text-xs sm:text-sm">
                          +{pr.isWeightPR ? `${pr.diffWeight}kg ${tr('na carga', 'load', 'carga')}` : `${pr.diff1RM}kg ${tr('no 1RM', '1RM', '1RM')}`}
                        </span>
                        <span className="text-[9px] text-amber-300/80 font-bold uppercase">
                          {pr.isWeightPR ? tr('Carga Máxima', 'Max Load', 'Carga Máxima') : tr('1RM Estimado', 'Est. 1RM', '1RM Estimado')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Session Notes if provided */}
            {session.notes && (
              <div className="bg-[#080e1b] border border-purple-500/25 rounded-2xl p-3 sm:p-3.5 flex items-start gap-2.5">
                <FileText className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400 block mb-0.5">
                    {tr('Notas Registradas na Sessão:', 'Logged Session Notes:', 'Notas Registradas en la Sesión:')}
                  </span>
                  <p className="text-xs text-slate-200 italic font-medium">
                    &ldquo;{session.notes}&rdquo;
                  </p>
                </div>
              </div>
            )}

            {/* Exercise-by-Exercise Highlights (Clicáveis para ver o histórico de performance) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300 uppercase tracking-wider">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{tr('Desempenho dos Exercícios', 'Exercise Performance', 'Rendimiento de Ejercicios')}</span>
                </div>
                <span className="text-[10px] text-slate-400">
                  {tr('Toque em um exercício para ver seu histórico', 'Tap an exercise to view its history', 'Toca un ejercicio para ver su historial')}
                </span>
              </div>

              <div className="space-y-2">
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

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSelectExercise(ex.name)}
                      className={`w-full text-left p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-950/25 border-emerald-500/60 ring-1 ring-emerald-500/30 shadow-md'
                          : 'bg-[#0b1220] border-slate-800/80 hover:border-slate-700'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-[10px] font-bold uppercase text-sky-400 bg-sky-500/10 px-1.5 py-0.2 rounded border border-sky-500/20">
                            {ex.muscleGroup}
                          </span>
                          <span className="text-xs font-bold text-white">
                            {ex.name}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {sets.length} {sets.length === 1 ? 'série completada' : 'séries completadas'}
                        </span>
                      </div>

                      {/* Top Set Pill */}
                      <div className="bg-[#121c2e] px-2.5 py-1.5 rounded-lg border border-slate-700 flex items-center gap-2 self-start sm:self-auto font-mono text-xs">
                        <span className="text-[10px] uppercase font-bold text-slate-400">
                          Top Set:
                        </span>
                        <strong className="text-emerald-400 font-black">
                          {topSet?.weight || 0} kg &times; {topSet?.reps || 0}
                        </strong>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Histórico de Performance Virtualizado (react-window) para o Exercício Selecionado */}
            {selectedExerciseName && (
              <div className="bg-[#0b1220] border border-slate-800/90 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="p-1.5 rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/30 shrink-0">
                      <History className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-white truncate">
                        {tr('Histórico de Performance', 'Performance History', 'Historial de Rendimiento')}: {selectedExerciseName}
                      </h4>
                      <span className="text-[10px] text-slate-400 block">
                        {selectedExerciseHistory.length}{' '}
                        {selectedExerciseHistory.length === 1
                          ? tr('registro encontrado', 'record found', 'registro encontrado')
                          : tr('registros encontrados', 'records found', 'registros encontrados')}
                      </span>
                    </div>
                  </div>

                  {/* Seletor rápido de exercício caso haja mais de 1 exercício na sessão */}
                  {safeCompletedExercises.length > 1 && (
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
                      {safeCompletedExercises.map((ex, i) => {
                        const active = ex.name === selectedExerciseName;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => handleSelectExercise(ex.name)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold shrink-0 transition-all cursor-pointer ${
                              active
                                ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                            }`}
                          >
                            {ex.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="w-full">
                  {selectedExerciseHistory.length > 0 ? (
                    <div className="max-h-[304px] overflow-y-auto theme-scrollbar space-y-1.5 pr-0.5">
                      {selectedExerciseHistory.slice(0, visibleHistoryCount).map((entry) => (
                        <ExerciseHistoryRow key={`${entry.sessionId}_${entry.dateIso}`} entry={entry} />
                      ))}
                      {selectedExerciseHistory.length > visibleHistoryCount && (
                        <button
                          type="button"
                          onClick={() => setVisibleHistoryCount((c) => c + HISTORY_PAGE_SIZE)}
                          className="w-full py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-xs font-bold text-slate-200 transition-colors cursor-pointer"
                        >
                          {tr(
                            `Carregar mais (${selectedExerciseHistory.length - visibleHistoryCount} restantes)`,
                            `Load more (${selectedExerciseHistory.length - visibleHistoryCount} left)`,
                            `Cargar más (${selectedExerciseHistory.length - visibleHistoryCount} restantes)`
                          )}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="py-6 text-center text-xs text-slate-400">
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
            <div className="flex items-center gap-1.5 bg-[#0b1220] p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setCardFormat('story')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                  cardFormat === 'story'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{tr('Story do Instagram (9:16)', 'Instagram Story (9:16)', 'Story de Instagram (9:16)')}</span>
              </button>
              <button
                type="button"
                onClick={() => setCardFormat('post')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  cardFormat === 'post'
                    ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{tr('Card Compacto (Feed)', 'Compact Card (Feed)', 'Tarjeta Compacta (Feed)')}</span>
              </button>
            </div>

            {isGenerating ? (
              <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-8 h-8 animate-spin text-sky-400" />
                <p className="text-xs font-semibold">
                  {tr(
                    'Renderizando Story gráfico em alta resolução...',
                    'Rendering high-resolution graphic Story...',
                    'Renderizando Story gráfico en alta resolución...'
                  )}
                </p>
              </div>
            ) : cardImage ? (
              <div className="w-full flex flex-col items-center gap-3">
                <div className="relative group rounded-2xl overflow-hidden border border-slate-700 shadow-2xl bg-black max-h-[46vh] flex items-center justify-center">
                  <img
                    src={cardImage.dataUrl}
                    alt={tr('Cartão de Treino Concluído', 'Completed Workout Card', 'Tarjeta de Entreno Completado')}
                    className="max-h-[46vh] w-auto object-contain rounded-2xl"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadImage}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{tr('Baixar Story PNG', 'Download Story PNG', 'Descargar Story PNG')}</span>
                    </button>
                  </div>
                </div>

                {/* Sub-actions for the Image Card */}
                <div className="flex flex-wrap items-center justify-center gap-2 w-full pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadImage}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-400 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>{tr('Baixar Imagem PNG', 'Download PNG Image', 'Descargar Imagen PNG')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyImage}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedImage ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-400">{tr('Imagem Copiada!', 'Image Copied!', '¡Imagen Copiada!')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>{tr('Copiar Imagem', 'Copy Image', 'Copiar Imagen')}</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="text-[11px] text-slate-400 bg-slate-900/80 px-3 py-1.5 rounded-xl border border-slate-800 text-center flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>
                    {tr(
                      'Pronto para publicar no Instagram Stories, WhatsApp Status ou enviar para seu treinador!',
                      'Ready to post on Instagram Stories, WhatsApp Status, or send to your coach!',
                      '¡Listo para publicar en Instagram Stories, Estado de WhatsApp o enviar a tu entrenador!'
                    )}
                  </span>
                </div>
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
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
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

        {/* Modal Footer: Action Buttons */}
        {isEditing ? (
          <div className="p-4 sm:p-5 border-t border-slate-800 bg-[#0d1424] flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleCancelEdit}
              className="py-3 px-4 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
            >
              {t.common.cancel}
            </button>

            <button
              type="button"
              onClick={handleSaveEditedSession}
              className="flex-1 py-3 px-5 rounded-xl font-black text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
            >
              <Save className="w-4 h-4 stroke-[2.5]" />
              <span>{tr('Salvar Alterações da Sessão', 'Save Session Changes', 'Guardar Cambios de la Sesión')}</span>
            </button>
          </div>
        ) : (
          <div className="p-4 sm:p-5 border-t border-slate-800 bg-[#0d1424] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <button
                type="button"
                onClick={handleShare}
                disabled={isGenerating}
                className="w-full sm:w-auto sm:flex-1 min-w-[180px] py-3 px-4 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 shadow-lg shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4 stroke-[2.5]" />
                <span>{tr('Compartilhar Treino + Imagem', 'Share Workout + Image', 'Compartir Entreno + Imagen')}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadImage}
                disabled={!cardImage}
                className="py-3 px-3 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-sky-400 border border-slate-700 transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                title={tr('Baixar Cartão em PNG', 'Download PNG Card', 'Descargar Tarjeta PNG')}
              >
                <Download className="w-4 h-4" />
                <span className="hidden xs:inline">{tr('Baixar Card', 'Download', 'Descargar')}</span>
              </button>

              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="py-3 px-3 rounded-xl font-bold text-xs bg-emerald-600/90 hover:bg-emerald-500 text-white border border-emerald-500/40 transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-sm"
                title={tr('Compartilhar no WhatsApp com formatação', 'Share formatted summary on WhatsApp', 'Compartir en WhatsApp con formato')}
              >
                <MessageCircle className="w-4 h-4 fill-white text-emerald-600" />
                <span className="hidden xs:inline">WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={async () => {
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
                className="py-3 px-3 rounded-xl font-bold text-xs bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-sm"
                title={tr('Baixar relatório completo da sessão concluída em PDF A4', 'Download full A4 PDF report', 'Descargar informe completo en PDF A4')}
              >
                <FileDown className="w-4 h-4 text-sky-400" />
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPdfPreviewOpen(true)}
                className="py-3 px-2.5 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors flex items-center justify-center gap-1 shrink-0 cursor-pointer"
                title={tr('Visualizar e imprimir folha A4', 'Preview and print A4 sheet', 'Previsualizar e imprimir hoja A4')}
              >
                <Eye className="w-4 h-4 text-sky-400" />
                <span className="hidden md:inline">{tr('Ver A4', 'View A4', 'Ver A4')}</span>
              </button>

              <button
                type="button"
                onClick={handleExportSessionCSV}
                className="py-3 px-3 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                title={tr('Exportar dados desta sessão em CSV', 'Export session data to CSV', 'Exportar datos de esta sesión a CSV')}
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <span className="hidden xs:inline">CSV</span>
              </button>

              <button
                type="button"
                onClick={handleCopy}
                className="py-3 px-3 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                title={tr('Copiar texto para colar', 'Copy text to clipboard', 'Copiar texto al portapapeles')}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">{tr('Copiado!', 'Copied!', '¡Copiado!')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span className="hidden xs:inline">{tr('Texto', 'Text', 'Texto')}</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="py-3 px-5 rounded-xl font-bold text-xs bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
            >
              {t.common.close}
            </button>
          </div>
        )}
      </div>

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
