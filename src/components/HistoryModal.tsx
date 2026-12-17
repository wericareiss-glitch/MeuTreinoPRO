/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { X, Calendar, Dumbbell, Trash2, Award, FileText, Share2, FileDown, Search, Pencil } from 'lucide-react';
import { WorkoutSessionSummary } from '../types/workout';
import { authStorage } from '../utils/auth';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';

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
  useModalBodyLock(isOpen);
  const [confirmClear, setConfirmClear] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(25);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmClear(false);
      setSearchQuery('');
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
  }, [searchQuery]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((sess) => {
      if ((sess.splitName || '').toLowerCase().includes(q)) return true;
      if (sess.notes && sess.notes.toLowerCase().includes(q)) return true;
      return (sess.completedExercises || []).some(
        (ex) =>
          (ex.name || '').toLowerCase().includes(q) ||
          (ex.muscleGroup || '').toLowerCase().includes(q)
      );
    });
  }, [sessions, searchQuery]);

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-[#101828] border border-[#1e2c45] rounded-3xl w-full max-w-2xl h-[85vh] flex flex-col shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex flex-col gap-3 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-slate-800 text-slate-300">
                <Calendar className="w-5 h-5 text-sky-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  {t.modals.historyModalTitle}
                </h3>
                <p className="text-xs text-slate-400">
                  {filteredSessions.length} / {sessions.length}{' '}
                  {sessions.length === 1 ? t.home.workoutSingular : t.home.workoutPlural}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {sessions.length > 2 && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.common.search}
                className="w-full bg-[#0a101d] border border-slate-800 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-white cursor-pointer"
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
                className="text-rose-300 hover:text-white cursor-pointer"
                aria-label={tr('Fechar aviso', 'Dismiss notice', 'Cerrar aviso')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Progressive Scrollable Content with CSS content-visibility */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-3">
          {filteredSessions.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-12 text-center text-slate-400 text-xs gap-3">
              <Dumbbell className="w-8 h-8 mx-auto opacity-40 text-slate-400" />
              {sessions.length === 0 ? (
                <p>{t.modals.historyEmpty}</p>
              ) : (
                <>
                  <p>
                    {tr(
                      'Nenhum treino encontrado para essa busca.',
                      'No workouts matched your search.',
                      'No se encontraron entrenos para esa búsqueda.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="min-h-[38px] px-4 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 font-bold text-xs cursor-pointer transition-colors"
                  >
                    {t.common.clearFilters}
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {visibleSessions.map((sess) => (
                <div
                  key={sess.id}
                  style={{ contentVisibility: 'auto', containIntrinsicSize: '0 170px' }}
                >
                  <div className="bg-[#0c1220] border border-slate-800/80 rounded-2xl p-4 transition-all hover:border-slate-700">
                    <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-800/60 flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20">
                          {sess.splitName}
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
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
                      </div>

                      <div className="flex items-center gap-2 text-xs flex-wrap">
                        <span className="text-slate-400 font-mono">
                          {sess.totalSets} {tr('séries', 'sets', 'series')}
                        </span>
                        <span className="text-emerald-400 font-bold font-mono bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 flex items-center gap-1">
                          <Award className="w-3 h-3" />
                          {(sess.totalVolumeLoadKg || 0).toLocaleString(dateLocale)} kg {tr('tonelagem', 'tonnage', 'tonelaje')}
                        </span>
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
                          className="px-2 py-0.5 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          title={tr('Baixar relatório desta sessão em PDF A4', 'Download this session report as A4 PDF', 'Descargar informe de esta sesión en PDF A4')}
                        >
                          <FileDown className="w-3 h-3 text-emerald-400" />
                          <span>PDF</span>
                        </button>
                        {onEditSession && (
                          <button
                            type="button"
                            onClick={() => onEditSession(sess)}
                            className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                            title={tr('Editar cargas, séries ou notas', 'Edit loads, sets, or notes', 'Editar cargas, series o notas')}
                          >
                            <Pencil className="w-3 h-3" />
                            <span className="hidden sm:inline">{tr('Editar', 'Edit', 'Editar')}</span>
                          </button>
                        )}
                        {onViewSummary && (
                          <button
                            type="button"
                            onClick={() => onViewSummary(sess)}
                            className="px-2 py-0.5 rounded bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/30 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                            title={tr('Ver Resumo e Compartilhar', 'View Summary & Share', 'Ver Resumen y Compartir')}
                          >
                            <Share2 className="w-3 h-3" />
                            <span className="hidden sm:inline">{tr('Resumo', 'Summary', 'Resumen')}</span>
                          </button>
                        )}
                        {onDeleteSession && (
                          <button
                            type="button"
                            onClick={() => onDeleteSession(sess.id)}
                            className="p-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/25 transition-colors cursor-pointer"
                            title={tr('Excluir esta sessão', 'Delete this session', 'Eliminar esta sesión')}
                            aria-label={tr(
                              `Excluir sessão ${sess.splitName}`,
                              `Delete session ${sess.splitName}`,
                              `Eliminar sesión ${sess.splitName}`
                            )}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Session Notes if available */}
                    {sess.notes && (
                      <div className="mb-3 p-2.5 rounded-xl bg-[#080d18] border border-purple-500/20 text-xs text-slate-300 flex items-start gap-2">
                        <FileText className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                        <div>
                          <strong className="text-[10px] uppercase font-bold text-purple-400 block tracking-wider mb-0.5">
                            {tr('Notas da Sessão:', 'Session Notes:', 'Notas de la Sesión:')}
                          </strong>
                          <p className="text-slate-300 italic">{sess.notes}</p>
                        </div>
                      </div>
                    )}

                    {/* Exercises list */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300">
                      {(sess.completedExercises || []).map((ex, idx) => (
                        <div
                          key={idx}
                          className="bg-[#101828] p-2.5 rounded-xl border border-slate-800 flex flex-col justify-between gap-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <div className="truncate mr-2">
                              <span className="font-semibold text-white truncate block">
                                {ex.name}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {ex.muscleGroup}
                              </span>
                            </div>
                            <span className="font-mono text-slate-400 text-[11px] shrink-0 font-bold">
                              {(ex.sets || []).length} {(ex.sets || []).length === 1 ? tr('série', 'set', 'serie') : tr('séries', 'sets', 'series')}
                            </span>
                          </div>

                          {/* Sets breakdown */}
                          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800/60 font-mono text-[10px]">
                            {(ex.sets || []).map((s, sI) => (
                              <span
                                key={sI}
                                className="bg-[#0b1220] px-1.5 py-0.5 rounded text-slate-300 border border-slate-800"
                              >
                                {s.weight}kg &times; {s.reps}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
              {hasMoreSessions && (
                <div ref={loadMoreRef} className="pt-1 pb-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => Math.min(filteredSessions.length, prev + 25))}
                    className="px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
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
          <div className="p-4 border-t border-slate-800 flex items-center justify-between gap-2 shrink-0">
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-rose-400">{t.modals.historyDeleteConfirm}</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-rose-500 hover:bg-rose-400 text-slate-950 transition-colors cursor-pointer"
                >
                  {t.common.confirm}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                >
                  {t.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:text-rose-300 bg-rose-950/20 border border-rose-900/40 hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.clearHistoryBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
            >
              {t.common.close}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
