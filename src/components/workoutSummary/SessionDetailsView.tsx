/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Calendar, FileText, Flame, History, Timer } from 'lucide-react';
import { MuscleGroup, WeightUnit, WorkoutSessionSummary } from '../../types/workout';
import { SessionPR } from '../../utils/prEngine';
import { isConditioningExercise } from '../../utils/conditioningFilter';
import { formatWeight, getWeightUnit, kgToDisplay } from '../../utils/weightUnit';
import { ExercisePerformanceHistoryEntry, TrFn } from './summaryShareHelpers';

export const HISTORY_PAGE_SIZE = 20;

const ExerciseHistoryRow = React.memo(
  ({ entry, weightUnit }: { entry: ExercisePerformanceHistoryEntry; weightUnit: WeightUnit }) => {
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
            <span className="text-[11px] font-bold text-emerald-400">· {entry.currentSessionLabel}</span>
          )}
          <span className="text-[11px] text-slate-400 truncate max-w-[140px]">· {entry.splitName}</span>
        </div>

        <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5 tabular-nums">
          {entry.setsCount} {entry.setsCount === 1 ? entry.setSingularLabel : entry.setPluralLabel}:{' '}
          {entry.setsDetail}
        </div>
      </div>

      <div className="text-right shrink-0 font-mono tabular-nums">
        {entry.isConditioning ? (
          <>
            <div className="text-xs font-bold text-amber-300">
              {entry.durationMinutes
                ? `${entry.durationMinutes} min`
                : `${entry.condRoundsCount ?? entry.setsCount} ${entry.roundsLabel}`}
            </div>
            <div className="text-[11px] text-slate-400">
              {entry.condRoundsCount ?? entry.setsCount} {entry.roundsLabel}
            </div>
          </>
        ) : entry.isBodyweightOnly ? (
          <>
            <div className="text-xs font-bold text-emerald-400">
              {entry.topReps} {entry.repsLabel}
            </div>
            <div className="text-[11px] text-slate-400">{entry.bodyweightLabel}</div>
          </>
        ) : (
          <>
            <div className="text-xs font-bold text-emerald-400">
              {formatWeight(entry.topWeight, weightUnit, { space: true })} &times; {entry.topReps}
            </div>
            <div className="text-[11px] text-slate-400 flex items-center justify-end gap-1.5">
              <span>1RM ~{formatWeight(entry.estimated1RM, weightUnit)}</span>
              <span>·</span>
              <span className="text-slate-300 font-semibold">
                {Math.round(kgToDisplay(entry.volumeLoadKg, weightUnit)).toLocaleString(entry.dateLocale)}{weightUnit}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
});

interface SessionDetailsViewProps {
  session: WorkoutSessionSummary;
  isCardioHiitSession: boolean;
  conditioningTotalRounds: number;
  maxLift: number;
  sessionPRs: SessionPR[];
  selectedExerciseName: string;
  selectedExerciseHistory: ExercisePerformanceHistoryEntry[];
  visibleHistoryCount: number;
  dateLocale: string;
  weightUnit?: WeightUnit;
  tr: TrFn;
  getLocalizedMuscleLabel: (ex: {
    muscleKey?: MuscleGroup;
    muscleGroup?: string;
    exerciseId?: string;
    name?: string;
  }) => string;
  onSelectExercise: (name: string) => void;
  onLoadMoreHistory: () => void;
}

export const SessionDetailsView: React.FC<SessionDetailsViewProps> = React.memo(
  ({
    session,
    isCardioHiitSession,
    conditioningTotalRounds,
    maxLift,
    sessionPRs,
    selectedExerciseName,
    selectedExerciseHistory,
    visibleHistoryCount,
    dateLocale,
    weightUnit = getWeightUnit(),
    tr,
    getLocalizedMuscleLabel,
    onSelectExercise,
    onLoadMoreHistory,
  }) => {
    const safeCompletedExercises = session.completedExercises || [];

    return (
      <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain space-y-4 flex-1">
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
                {Math.round(kgToDisplay(session.totalVolumeLoadKg || 0, weightUnit)).toLocaleString(dateLocale)}{weightUnit}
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
                {maxLift > 0 ? formatWeight(maxLift, weightUnit) : `${safeCompletedExercises.length} ex.`}
              </strong>
            </div>
          </div>
        )}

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
                      {formatWeight(pr.weight, weightUnit)} &times; {pr.reps} reps
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono font-bold text-amber-300 block text-xs sm:text-sm tabular-nums">
                      +{pr.isWeightPR ? formatWeight(pr.diffWeight, weightUnit) : `${formatWeight(pr.diff1RM, weightUnit)} 1RM`}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {pr.isWeightPR
                        ? tr('Carga máxima', 'Max load', 'Carga máxima')
                        : tr('1RM estimado', 'Est. 1RM', '1RM estimado')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {session.notes && (
          <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-3.5 flex items-start gap-2.5">
            <FileText className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="text-[11px] font-semibold text-slate-400 block mb-0.5">
                {tr('Notas da sessão', 'Session notes', 'Notas de la sesión')}
              </span>
              <p className="text-xs text-slate-200 leading-relaxed">&ldquo;{session.notes}&rdquo;</p>
            </div>
          </div>
        )}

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
              const exIsConditioning = isConditioningExercise(ex);
              const nonWarmupSets = sets.filter((s) => s.setType !== 'warmup');
              const workingSets = exIsConditioning
                ? sets
                : nonWarmupSets.length > 0
                ? nonWarmupSets
                : sets;
              let topSet = workingSets[0];
              workingSets.forEach((s) => {
                if (!topSet || s.weight > topSet.weight || (s.weight === topSet.weight && s.reps > topSet.reps)) {
                  topSet = s;
                }
              });
              const isSelected = selectedExerciseName === ex.name;
              const exIsBodyweightOnly = !exIsConditioning && (topSet?.weight || 0) <= 0;
              const exTotalRounds =
                exIsConditioning && safeCompletedExercises.length === 1 && typeof session.totalSets === 'number'
                  ? session.totalSets
                  : sets.length;

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectExercise(ex.name)}
                  className={`w-full min-h-[44px] text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer active:scale-[0.99] touch-manipulation ${
                    isSelected ? 'bg-emerald-500/10' : 'hover:bg-slate-800/35'
                  }`}
                >
                  <div className="min-w-0">
                    <span
                      className={`text-xs sm:text-[13px] font-semibold block truncate ${
                        isSelected ? 'text-emerald-300' : 'text-white'
                      }`}
                    >
                      {ex.name}
                    </span>
                    <span className="text-[11px] text-slate-400 block truncate mt-0.5">
                      {getLocalizedMuscleLabel(ex)} ·{' '}
                      {exIsConditioning
                        ? `${exTotalRounds} ${
                            exTotalRounds === 1
                              ? tr('bloco', 'round', 'ronda')
                              : tr('rounds', 'rounds', 'rondas')
                          }`
                        : `${workingSets.length} ${
                            workingSets.length === 1
                              ? tr('série', 'set', 'serie')
                              : tr('séries', 'sets', 'series')
                          }`}
                    </span>
                  </div>

                  <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                    {exIsConditioning ? (
                      <strong className="text-amber-300 font-bold inline-flex items-center gap-1">
                        <Timer className="w-3.5 h-3.5 text-amber-400" />
                        {session.durationMinutes
                          ? `${session.durationMinutes} min`
                          : `${exTotalRounds} ${tr('rounds', 'rounds', 'rondas')}`}
                      </strong>
                    ) : exIsBodyweightOnly ? (
                      <strong className="text-emerald-400 font-bold">{topSet?.reps || 0} reps</strong>
                    ) : (
                      <strong className="text-emerald-400 font-bold">
                        {formatWeight(topSet?.weight || 0, weightUnit)} &times; {topSet?.reps || 0}
                      </strong>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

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
                <div className="max-h-[280px] overflow-y-auto overscroll-contain theme-scrollbar divide-y divide-slate-800/60 pr-0.5">
                  {selectedExerciseHistory.slice(0, visibleHistoryCount).map((entry) => (
                    <ExerciseHistoryRow
                      key={`${entry.sessionId}_${entry.dateIso}`}
                      entry={entry}
                      weightUnit={weightUnit}
                    />
                  ))}
                  {selectedExerciseHistory.length > visibleHistoryCount && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={onLoadMoreHistory}
                        className="w-full min-h-[44px] py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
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
    );
  }
);
SessionDetailsView.displayName = 'SessionDetailsView';
