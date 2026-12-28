/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import { X, Calendar, Dumbbell, Trash2, Award, FileText, Share2, FileDown, Search, Pencil, Timer, Flame } from 'lucide-react';
import { WorkoutSessionSummary } from '../types/workout';
import { authStorage } from '../utils/auth';
import { useI18n } from '../utils/i18n';
import { formatWeight, kgToDisplay, useWeightUnit } from '../utils/weightUnit';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { EmptyState } from './common/EmptyState';
import { blurOnEnterKey } from '../utils/mobileInput';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { resolveExerciseMuscleKey } from '../utils/sessionEditor';
import { normalizeSearchText } from '../utils/exerciseFilters';
import {
  formatConditioningSummaryLine,
  isConditioningExercise,
  isConditioningSession,
  resolveConditioningRounds,
} from '../utils/conditioningFilter';

interface HistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: WorkoutSessionSummary[];
  onClearHistory: () => void;
  onDeleteSession?: (sessionId: string) => void;
  onViewSummary?: (session: WorkoutSessionSummary) => void;
  onEditSession?: (session: WorkoutSessionSummary) => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({
  isOpen,
  onClose,
  sessions,
  onClearHistory,
  onDeleteSession,
  onViewSummary,
  onEditSession,
}) => {
  const { t, tr, dateLocale } = useI18n();
  const [weightUnit] = useWeightUnit();
  const titleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: sheetDragProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'strength' | 'conditioning'>('all');
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(25);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmClear(false);
      setPendingDeleteId(null);
      setSearchQuery('');
      setTypeFilter('all');
      setPdfError(null);
      setVisibleCount(25);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    setVisibleCount(25);
    setPendingDeleteId(null);
  }, [searchQuery, typeFilter]);

  const sessionTypeCounts = useMemo(() => {
    let conditioning = 0;
    for (const s of sessions) {
      if (isConditioningSession(s)) conditioning += 1;
    }
    return {
      all: sessions.length,
      strength: sessions.length - conditioning,
      conditioning,
    };
  }, [sessions]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredSessions = useMemo(() => {
    const q = normalizeSearchText(deferredSearchQuery.trim());
    return sessions.filter((sess) => {
      const isCond = isConditioningSession(sess);
      if (typeFilter === 'strength' && isCond) return false;
      if (typeFilter === 'conditioning' && !isCond) return false;
      if (!q) return true;
      if (normalizeSearchText(sess.splitName).includes(q)) return true;
      if (sess.notes && normalizeSearchText(sess.notes).includes(q)) return true;
      return (sess.completedExercises || []).some((ex) => {
        if (normalizeSearchText(ex.name).includes(q) || normalizeSearchText(ex.muscleGroup).includes(q)) {
          return true;
        }
        if (isConditioningExercise(ex)) {
          return normalizeSearchText('cardio hiit').includes(q);
        }
        const mKey = ex.muscleKey || resolveExerciseMuscleKey(ex);
        if (mKey) {
          const localizedMuscle = t.muscles?.[mKey] || MUSCLE_NAMES[mKey] || '';
          if (localizedMuscle && normalizeSearchText(localizedMuscle).includes(q)) {
            return true;
          }
        }
        return false;
      });
    });
  }, [sessions, deferredSearchQuery, typeFilter, t.muscles]);

  const filteredStats = useMemo(() => {
    let totalTonnageKg = 0;
    let totalConditioningMinutes = 0;
    for (const s of filteredSessions) {
      if (isConditioningSession(s)) {
        totalConditioningMinutes += Math.max(0, Math.round(Number(s.durationMinutes) || 0));
      } else {
        totalTonnageKg += Math.max(0, Number(s.totalVolumeLoadKg) || 0);
      }
    }
    return { totalTonnageKg, totalConditioningMinutes };
  }, [filteredSessions]);

  const visibleSessions = useMemo(
    () => filteredSessions.slice(0, visibleCount),
    [filteredSessions, visibleCount]
  );
  const hasMoreSessions = visibleCount < filteredSessions.length;

  useEffect(() => {
    if (!isOpen || !hasMoreSessions) return;
    const sentinel = loadMoreRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(filteredSessions.length, prev + 25));
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isOpen, hasMoreSessions, filteredSessions.length]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/88 sm:bg-black/80 sm:backdrop-blur-sm animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-2xl h-[90dvh] sm:h-[85dvh] flex flex-col shadow-2xl relative overflow-hidden"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...sheetDragProps} />
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex flex-col gap-3 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-slate-800 text-slate-300">
                <Calendar className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h2 id={titleId} className="text-base font-bold text-white tracking-tight">
                  {t.modals.historyModalTitle}
                </h2>
                <p className="text-xs text-slate-400">
                  {filteredSessions.length} / {sessions.length}{' '}
                  {sessions.length === 1 ? t.home.workoutSingular : t.home.workoutPlural}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
              aria-label={t.common.close}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {sessions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {([
                  { id: 'all', label: tr('Todos', 'All', 'Todos'), count: sessionTypeCounts.all },
                  { id: 'strength', label: tr('Força', 'Strength', 'Fuerza'), count: sessionTypeCounts.strength },
                  { id: 'conditioning', label: tr('Cardio & HIIT', 'Cardio & HIIT', 'Cardio y HIIT'), count: sessionTypeCounts.conditioning },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTypeFilter(tab.id)}
                    aria-pressed={typeFilter === tab.id}
                    className={`min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 sm:py-1 rounded-xl text-xs sm:text-[11px] font-bold border transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                      typeFilter === tab.id
                        ? tab.id === 'conditioning'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-[#0a101d] text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {tab.label} <span className="font-mono tabular-nums opacity-80">({tab.count})</span>
                  </button>
                ))}
              </div>

              {filteredSessions.length > 0 && (
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  {typeFilter === 'conditioning' ? (
                    <span className="text-orange-300 font-bold">
                      {filteredStats.totalConditioningMinutes} min
                    </span>
                  ) : (
                    <span>
                      <strong className="text-emerald-400">
                        {Math.round(kgToDisplay(filteredStats.totalTonnageKg, weightUnit)).toLocaleString(dateLocale)} {weightUnit}
                      </strong>
                      {filteredStats.totalConditioningMinutes > 0 && (
                        <>
                          {' · '}
                          <strong className="text-orange-300">
                            {filteredStats.totalConditioningMinutes} min HIIT
                          </strong>
                        </>
                      )}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {sessions.length > 2 && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                enterKeyHint="search"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={blurOnEnterKey}
                placeholder={t.common.search}
                className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0a101d] border border-slate-800 rounded-xl pl-9 pr-11 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t.common.clearFilters}
                  className="absolute right-0.5 sm:right-1.5 top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-xl sm:rounded-lg text-slate-400 hover:text-white cursor-pointer active:scale-95 touch-manipulation"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
          {pdfError && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{pdfError}</span>
              <button
                type="button"
                onClick={() => setPdfError(null)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] -mr-1.5 flex items-center justify-center rounded-xl text-rose-300 hover:text-white hover:bg-rose-500/20 cursor-pointer shrink-0 active:scale-95 touch-manipulation"
                aria-label={tr('Fechar aviso', 'Dismiss notice', 'Cerrar aviso')}
              >
                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Progressive Scrollable Content with CSS content-visibility */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-3">
          {filteredSessions.length === 0 ? (
            <div className="h-full flex items-center justify-center">
              {sessions.length === 0 ? (
                <EmptyState
                  icon={<Dumbbell className="w-5 h-5" />}
                  title={t.historyEmptyTitle}
                  description={t.modals.historyEmpty}
                  compact
                />
              ) : (
                <EmptyState
                  icon={<Search className="w-5 h-5" />}
                  title={tr('Nenhum treino encontrado', 'No workouts found', 'No se encontraron entrenos')}
                  description={tr(
                    'Nenhum treino corresponde à busca ou ao filtro selecionado.',
                    'No workouts matched your search or selected filter.',
                    'Ningún entreno coincide con tu búsqueda o filtro.'
                  )}
                  actionLabel={t.common.clearFilters}
                  onAction={() => {
                    setSearchQuery('');
                    setTypeFilter('all');
                  }}
                  compact
                />
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {visibleSessions.map((sess) => {
                const isCond = isConditioningSession(sess);
                return (
                <div
                  key={sess.id}
                  style={{ contentVisibility: 'auto', containIntrinsicSize: '0 170px' }}
                >
                  <div className="bg-[#0c1220] border border-slate-800/80 rounded-2xl p-4 transition-colors hover:border-slate-700/80">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between mb-3 pb-2.5 border-b border-slate-800/60 gap-2.5">
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-white flex items-center gap-1.5 truncate">
                          {isCond && <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          <span className="truncate">{sess.splitName}</span>
                        </h4>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-xs font-mono text-slate-400 tabular-nums">
                          <span>
                            {(() => {
                              const d = new Date(sess.date);
                              if (Number.isNaN(d.getTime())) {
                                return tr('Data indisponível', 'Date unavailable', 'Fecha no disponible');
                              }
                              return d.toLocaleDateString(dateLocale, {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              });
                            })()}
                          </span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          {isCond ? (
                            <span className="text-amber-300 font-semibold inline-flex items-center gap-1">
                              <Timer className="w-3 h-3" />
                              {sess.durationMinutes ? `${sess.durationMinutes} min` : tr('Cardio & HIIT', 'Cardio & HIIT', 'Cardio y HIIT')}
                            </span>
                          ) : (
                            <>
                              <span>
                                {sess.totalSets} {tr('séries', 'sets', 'series')}
                              </span>
                              <span className="text-slate-600" aria-hidden="true">·</span>
                              <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                                <Award className="w-3 h-3" />
                                {Math.round(kgToDisplay(sess.totalVolumeLoadKg || 0, weightUnit)).toLocaleString(dateLocale)} {weightUnit}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs shrink-0 flex-wrap">
                        <button
                          type="button"
                          onClick={async () => {
                            setPdfError(null);
                            try {
                              const user = authStorage.getActiveUser();
                              const { exportCompletedSessionToPDF } = await import('../utils/pdfExport');
                              await Promise.resolve(exportCompletedSessionToPDF(sess, user?.name || tr('Atleta', 'Athlete', 'Atleta')));
                            } catch (err) {
                              console.error('Erro ao exportar PDF no histórico:', err);
                              setPdfError(
                                tr(
                                  'Não foi possível gerar o PDF agora. Tente novamente.',
                                  'Could not generate PDF right now. Please try again.',
                                  'No se pudo generar el PDF ahora. Inténtalo de nuevo.'
                                )
                              );
                            }
                          }}
                          className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs sm:text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                          title={tr('Baixar relatório desta sessão em PDF A4', 'Download this session report as A4 PDF', 'Descargar informe de esta sesión en PDF A4')}
                        >
                          <FileDown className="w-3.5 h-3.5 text-emerald-400" />
                          <span>PDF</span>
                        </button>
                        {onEditSession && (
                          <button
                            type="button"
                            onClick={() => onEditSession(sess)}
                            className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs sm:text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                            title={tr('Editar cargas, séries ou notas', 'Edit loads, sets, or notes', 'Editar cargas, series o notas')}
                            aria-label={tr('Editar sessão', 'Edit session', 'Editar sesión')}
                          >
                            <Pencil className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-amber-400" />
                            <span className="hidden sm:inline">{tr('Editar', 'Edit', 'Editar')}</span>
                          </button>
                        )}
                        {onViewSummary && (
                          <button
                            type="button"
                            onClick={() => onViewSummary(sess)}
                            className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs sm:text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                            title={tr('Ver Resumo e Compartilhar', 'View Summary & Share', 'Ver Resumen y Compartir')}
                            aria-label={tr('Ver resumo da sessão', 'View session summary', 'Ver resumen de la sesión')}
                          >
                            <Share2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-400" />
                            <span className="hidden sm:inline">{tr('Resumo', 'Summary', 'Resumen')}</span>
                          </button>
                        )}
                        {onDeleteSession &&
                          (pendingDeleteId === sess.id ? (
                            <div className="flex items-center gap-1.5 sm:gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteSession(sess.id);
                                  setPendingDeleteId(null);
                                }}
                                className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-[11px] font-bold transition-colors cursor-pointer active:scale-95 touch-manipulation"
                              >
                                {tr('Excluir?', 'Delete?', '¿Eliminar?')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteId(null)}
                                className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs sm:text-[11px] font-semibold transition-colors cursor-pointer active:scale-95 touch-manipulation"
                              >
                                {tr('Não', 'No', 'No')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(sess.id)}
                              className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-xl sm:rounded-lg bg-slate-800/60 hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 border border-slate-800 hover:border-rose-500/30 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                              title={tr('Excluir esta sessão', 'Delete this session', 'Eliminar esta sesión')}
                              aria-label={tr(
                                `Excluir sessão ${sess.splitName}`,
                                `Delete session ${sess.splitName}`,
                                `Eliminar sesión ${sess.splitName}`
                              )}
                            >
                              <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                            </button>
                          ))}
                      </div>
                    </div>

                    {/* Session Notes if available */}
                    {sess.notes && (
                      <div className="mb-3 px-3 py-2 rounded-xl bg-[#080d18] border border-slate-800/80 text-xs text-slate-300 flex items-start gap-2">
                        <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-slate-300 mr-1.5">
                            {tr('Notas da Sessão:', 'Session Notes:', 'Notas de la Sesión:')}
                          </span>
                          <span className="text-slate-400 italic">{sess.notes}</span>
                        </div>
                      </div>
                    )}

                    {/* Exercises list */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300">
                      {(sess.completedExercises || []).map((ex, idx) => {
                        const exCond = isConditioningExercise(ex);
                        const workingSetsCount = (ex.sets || []).filter((s) => s.setType !== 'warmup').length;
                        const condRounds = exCond
                          ? resolveConditioningRounds(
                              ex,
                              (sess.completedExercises || []).length === 1 ? sess.totalSets : undefined
                            )
                          : 0;
                        const muscleLabel = ex.muscleKey
                          ? t.muscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey] || ex.muscleGroup
                          : ex.muscleGroup;
                        return (
                        <div
                          key={idx}
                          className="bg-[#0a101d] p-2.5 rounded-xl border border-slate-800/75 flex flex-col justify-between gap-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="truncate min-w-0">
                              <span className="font-semibold text-white truncate block">
                                {ex.name}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {muscleLabel}
                              </span>
                            </div>
                            <span className="font-mono text-slate-400 text-[11px] shrink-0 font-semibold tabular-nums">
                              {exCond
                                ? sess.durationMinutes
                                  ? `${sess.durationMinutes} min`
                                  : `${condRounds} ${condRounds === 1 ? tr('round', 'round', 'ronda') : tr('rounds', 'rounds', 'rondas')}`
                                : workingSetsCount > 0
                                ? `${workingSetsCount} ${workingSetsCount === 1 ? tr('série', 'set', 'serie') : tr('séries', 'sets', 'series')}`
                                : `${(ex.sets || []).length} ${tr('aquec.', 'warm-up', 'calent.')}`}
                            </span>
                          </div>

                          {/* Sets breakdown */}
                          <p className="pt-1 border-t border-slate-800/60 font-mono text-[11px] text-slate-300 leading-relaxed tabular-nums">
                            {exCond
                              ? formatConditioningSummaryLine(ex, {
                                  durationMinutes: sess.durationMinutes,
                                  totalRounds: (sess.completedExercises || []).length === 1 ? sess.totalSets : undefined,
                                  roundSingular: tr('round', 'round', 'ronda'),
                                  roundPlural: tr('rounds', 'rounds', 'rondas'),
                                  cardioLabel: tr('Cardio contínuo', 'Steady cardio', 'Cardio continuo'),
                                })
                              : (ex.sets || [])
                                  .map((s) => {
                                    const tag =
                                      s.setType === 'warmup'
                                        ? '[W] '
                                        : s.setType === 'drop'
                                        ? '[D] '
                                        : s.setType === 'failure'
                                        ? '[F] '
                                        : '';
                                    return s.weight > 0
                                      ? `${tag}${formatWeight(s.weight, weightUnit)}×${s.reps}`
                                      : `${tag}${s.reps} reps`;
                                  })
                                  .join(' · ')}
                          </p>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
                );
              })}
              {hasMoreSessions && (
                <div ref={loadMoreRef} className="pt-1 pb-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => Math.min(filteredSessions.length, prev + 25))}
                    className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {tr(
                      `Carregar mais (${filteredSessions.length - visibleCount} restantes)`,
                      `Load more (${filteredSessions.length - visibleCount} remaining)`,
                      `Cargar más (${filteredSessions.length - visibleCount} restantes)`
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {sessions.length > 0 && (
          <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 border-t border-slate-800 flex items-center justify-between gap-2 shrink-0 flex-wrap">
            {confirmClear ? (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-rose-400">{t.modals.historyDeleteConfirm}</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl text-xs font-extrabold bg-rose-500 hover:bg-rose-400 text-slate-950 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                >
                  {t.common.confirm}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                >
                  {t.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[44px] sm:min-h-[38px] flex items-center gap-1.5 px-3.5 sm:px-3 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:text-rose-300 bg-rose-950/20 border border-rose-900/40 hover:bg-rose-950/40 transition-colors cursor-pointer active:scale-95 touch-manipulation"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.clearHistoryBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[38px] px-5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              {t.common.close}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
