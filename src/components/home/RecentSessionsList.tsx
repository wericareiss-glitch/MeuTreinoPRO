/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Calendar,
  Dumbbell,
  Zap,
  Clock,
  Award,
  Trophy,
  Share2,
  FileText,
  ChevronDown,
  ChevronUp,
  Pencil,
} from 'lucide-react';
import { WorkoutSessionSummary } from '../../types/workout';
import { useI18n } from '../../utils/i18n';
import { formatWeight, kgToDisplay, useWeightUnit } from '../../utils/weightUnit';
import {
  formatConditioningSummaryLine,
  isConditioningExercise,
  isConditioningSession,
  resolveConditioningRounds,
} from '../../utils/conditioningFilter';
import { EmptyState } from '../common/EmptyState';

interface RecentSessionsListProps {
  sessions: WorkoutSessionSummary[];
  onGoToWorkout: () => void;
  onViewSummary: (session: WorkoutSessionSummary) => void;
  onEditSession?: (session: WorkoutSessionSummary) => void;
}

const INITIAL_VISIBLE_SESSIONS = 5;
const SESSIONS_PAGE_SIZE = 15;

export const RecentSessionsList: React.FC<RecentSessionsListProps> = ({
  sessions,
  onGoToWorkout,
  onViewSummary,
  onEditSession,
}) => {
  const { t, tr, dateLocale } = useI18n();
  const [weightUnit] = useWeightUnit();
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_SESSIONS);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  const visibleSessions = sessions.slice(0, visibleCount);
  const remainingCount = Math.max(0, sessions.length - visibleSessions.length);
  const nextBatchCount = Math.min(SESSIONS_PAGE_SIZE, remainingCount);

  return (
    <div className="bg-[#0e1628] border border-slate-800/80 rounded-3xl p-4 sm:p-6 shadow-sm">
      <div className="flex items-center justify-between pb-3.5 border-b border-slate-800/80 mb-1 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
              {t.historySectionTitle}
            </h2>
            <p className="text-xs text-slate-400 truncate">
              {t.home.tapSessionHint}
            </p>
          </div>
        </div>

        <span className="text-xs font-mono font-semibold text-slate-400 tabular-nums shrink-0">
          {sessions.length} {sessions.length === 1 ? t.home.workoutSingular : t.home.workoutPlural}
        </span>
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          icon={<Dumbbell className="w-5 h-5 opacity-80" />}
          title={t.historyEmptyTitle}
          description={t.historyEmptyDesc}
          actionLabel={t.historyEmptyCta}
          actionIcon={<Zap className="w-4 h-4 fill-slate-950" />}
          onAction={onGoToWorkout}
        />
      ) : (
        <div className="divide-y divide-slate-800/70">
          {visibleSessions.map((sess) => {
            const exercises = sess.completedExercises || [];
            const isCond = isConditioningSession(sess);
            let sessionMax = 0;
            if (!isCond) {
              exercises.forEach((ex) => {
                if (isConditioningExercise(ex)) return;
                (ex.sets || []).forEach((st) => {
                  if (st.setType === 'warmup') return;
                  if (st.weight > sessionMax) sessionMax = st.weight;
                });
              });
            }

            const isExpanded = expandedSessionId === sess.id;
            const formattedDate = new Date(sess.date).toLocaleDateString(
              dateLocale,
              {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }
            );

            return (
              <div
                key={sess.id}
                className="py-3.5 first:pt-3 last:pb-1 transition-colors"
                style={{
                  contentVisibility: 'auto',
                  containIntrinsicSize: '0 88px',
                }}
              >
                {/* Linha compacta da sessão */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedSessionId(isExpanded ? null : sess.id)}
                    className="flex-1 min-h-[44px] min-w-0 text-left cursor-pointer group touch-manipulation"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-white group-hover:text-emerald-300 transition-colors">
                        {sess.splitName}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-xs text-slate-400 font-mono tabular-nums inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-500" />
                        {formattedDate}
                      </span>
                    </div>

                    <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 mt-1.5 text-xs font-mono tabular-nums text-slate-300">
                      {isCond ? (
                        <>
                          <span className="text-sky-400 font-semibold">
                            {sess.durationMinutes
                              ? `${sess.durationMinutes} min`
                              : `${sess.totalSets} ${sess.totalSets === 1 ? tr('round', 'round', 'ronda') : tr('rounds', 'rounds', 'rondas')}`}
                          </span>
                          {sess.totalSets > 0 && sess.durationMinutes ? (
                            <>
                              <span aria-hidden="true" className="text-slate-700">·</span>
                              <span>
                                {sess.totalSets}{' '}
                                {sess.totalSets === 1
                                  ? tr('round', 'round', 'ronda')
                                  : tr('rounds', 'rounds', 'rondas')}
                              </span>
                            </>
                          ) : null}
                          <span aria-hidden="true" className="text-slate-700">·</span>
                          <span className="text-slate-400 inline-flex items-center gap-1 font-sans">
                            <span>{tr('Cardio & HIIT', 'Cardio & HIIT', 'Cardio y HIIT')}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300" />
                            )}
                          </span>
                        </>
                      ) : (
                        <>
                          <span>{sess.totalSets} {t.seriesLabel}</span>
                          <span aria-hidden="true" className="text-slate-700">·</span>
                          <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                            <Award className="w-3.5 h-3.5" />
                            {Math.round(kgToDisplay(sess.totalVolumeLoadKg || 0, weightUnit)).toLocaleString(dateLocale)} {weightUnit}
                          </span>
                          {sessionMax > 0 && (
                            <>
                              <span aria-hidden="true" className="text-slate-700">·</span>
                              <span className="text-amber-400 font-semibold inline-flex items-center gap-1">
                                <Trophy className="w-3.5 h-3.5" />
                                {t.home.maxAbbr} {formatWeight(sessionMax, weightUnit)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true" className="text-slate-700">·</span>
                          <span className="text-slate-400 inline-flex items-center gap-1 font-sans">
                            <span>{exercises.length} {t.home.exAbbr}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300" />
                            )}
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {onEditSession && (
                      <button
                        type="button"
                        onClick={() => onEditSession(sess)}
                        className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-1.5 rounded-xl font-semibold text-xs bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 flex items-center justify-center gap-1.5 active:scale-[0.98] transition-colors cursor-pointer shrink-0 whitespace-nowrap touch-manipulation"
                        title={t.common.edit}
                      >
                        <Pencil className="w-3.5 h-3.5 text-amber-400" />
                        <span>{t.common.edit}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onViewSummary(sess)}
                      className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-1.5 rounded-xl font-semibold text-xs bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center justify-center gap-1.5 active:scale-[0.98] transition-colors cursor-pointer shrink-0 whitespace-nowrap touch-manipulation"
                      title={t.viewSummaryAndShare}
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{t.viewSummaryAndShare}</span>
                    </button>
                  </div>
                </div>

                {/* Detalhes expandidos sob demanda */}
                {isExpanded && (
                  <div className="mt-3 pt-3 border-t border-slate-800/60 space-y-2.5 animate-fadeIn">
                    {sess.notes && (
                      <div className="px-3 py-2 rounded-xl bg-[#090f1d] border border-slate-800/80 text-xs text-slate-300 flex items-start gap-2">
                        <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <p className="text-slate-300 italic leading-relaxed">{sess.notes}</p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                      {exercises.map((ex, exIdx) => {
                        const exCond = isConditioningExercise(ex);
                        const workingSetsCount = (ex.sets || []).filter((s) => s.setType !== 'warmup').length;
                        const condRounds = exCond
                          ? resolveConditioningRounds(ex, exercises.length === 1 ? sess.totalSets : undefined)
                          : 0;
                        return (
                          <div
                            key={exIdx}
                            className="bg-[#090f1d]/90 px-3 py-2.5 rounded-xl border border-slate-800/70 flex flex-col justify-between gap-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white truncate" title={ex.name}>
                                {ex.name}
                              </span>
                              <span className="font-mono text-[11px] text-slate-400 font-semibold shrink-0 tabular-nums">
                                {exCond
                                  ? sess.durationMinutes
                                    ? `${sess.durationMinutes} min`
                                    : `${condRounds} ${tr('rds', 'rds', 'rds')}`
                                  : workingSetsCount > 0
                                  ? `${workingSetsCount} ${t.common.setsShort}`
                                  : `${(ex.sets || []).length} ${tr('aquec.', 'warm-up', 'calent.')}`}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                              {exCond ? (
                                <span className="text-sky-300">
                                  {formatConditioningSummaryLine(ex, {
                                    durationMinutes: sess.durationMinutes,
                                    totalRounds: exercises.length === 1 ? sess.totalSets : undefined,
                                    roundSingular: tr('round', 'round', 'ronda'),
                                    roundPlural: tr('rounds', 'rounds', 'rondas'),
                                    cardioLabel: tr('Cardio contínuo', 'Steady cardio', 'Cardio continuo'),
                                  })}
                                </span>
                              ) : (
                                (ex.sets || []).map((s, sIdx) => {
                                  const tag =
                                    s.setType === 'warmup'
                                      ? '[W] '
                                      : s.setType === 'drop'
                                      ? '[D] '
                                      : s.setType === 'failure'
                                      ? '[F] '
                                      : '';
                                  return (
                                    <React.Fragment key={sIdx}>
                                      {sIdx > 0 && <span aria-hidden="true" className="text-slate-700">·</span>}
                                      <span className="text-slate-300">
                                        {s.weight > 0
                                          ? `${tag}${formatWeight(s.weight, weightUnit)} × ${s.reps}`
                                          : `${tag}${s.reps} reps`}
                                      </span>
                                    </React.Fragment>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {sessions.length > INITIAL_VISIBLE_SESSIONS && (
            <div className="pt-4 flex flex-wrap items-center justify-center gap-2">
              {remainingCount > 0 && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + SESSIONS_PAGE_SIZE)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-semibold transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
                >
                  {tr(
                    `Carregar mais ${nextBatchCount} (${visibleSessions.length}/${sessions.length})`,
                    `Load ${nextBatchCount} more (${visibleSessions.length}/${sessions.length})`,
                    `Cargar ${nextBatchCount} más (${visibleSessions.length}/${sessions.length})`
                  )}
                </button>
              )}
              {visibleCount > INITIAL_VISIBLE_SESSIONS && (
                <button
                  type="button"
                  onClick={() => setVisibleCount(INITIAL_VISIBLE_SESSIONS)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-xs font-semibold transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
                >
                  {t.home.showOnlyRecent5}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
