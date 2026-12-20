/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Activity, ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import {
  GeneratedWorkoutRoutine,
  MuscleGroup,
  WorkoutSessionSummary,
} from '../../types/workout';
import {
  calculateMuscleRecovery,
  MuscleRecoveryInfo,
  rankRoutinesByRecovery,
} from '../../utils/muscleRecovery';
import { MUSCLE_NAMES } from '../../data/muscleNames';
import { useI18n } from '../../utils/i18n';

interface MuscleRecoveryCardProps {
  sessions: WorkoutSessionSummary[];
  routines: GeneratedWorkoutRoutine[];
  isWorkoutActive: boolean;
  onStartRoutine?: (routine: GeneratedWorkoutRoutine) => void;
}

export const MuscleRecoveryCard: React.FC<MuscleRecoveryCardProps> = React.memo(
  ({ sessions, routines, isWorkoutActive, onStartRoutine }) => {
    const { t, tr } = useI18n();
    const [showAll, setShowAll] = useState(false);

    const snapshot = useMemo(() => calculateMuscleRecovery(sessions), [sessions]);
    const rankedRoutines = useMemo(
      () => rankRoutinesByRecovery(routines, snapshot),
      [routines, snapshot]
    );

    const bestRoutine = rankedRoutines[0] || null;

    const getMuscleLabel = (key: MuscleGroup): string =>
      t.muscles?.[key] || MUSCLE_NAMES[key] || key;

    const activeRecoveryList = useMemo(() => {
      const nonReady = snapshot.orderedMuscles
        .filter((m) => m.status !== 'ready')
        .sort((a, b) => a.recoveryPercent - b.recoveryPercent);
      return nonReady;
    }, [snapshot.orderedMuscles]);

    const visibleMuscles: MuscleRecoveryInfo[] = useMemo(() => {
      if (showAll) {
        return [...snapshot.orderedMuscles].sort(
          (a, b) => a.recoveryPercent - b.recoveryPercent
        );
      }
      return activeRecoveryList;
    }, [showAll, snapshot.orderedMuscles, activeRecoveryList]);

    const formatHoursRemaining = (hours: number): string => {
      if (hours <= 1) return tr('~1h', '~1h', '~1h');
      if (hours >= 24) {
        const days = Math.floor(hours / 24);
        const rem = hours % 24;
        if (rem === 0) return `${days}d`;
        return `${days}d ${rem}h`;
      }
      return `~${hours}h`;
    };

    const getStatusMeta = (info: MuscleRecoveryInfo) => {
      if (info.status === 'fatigued') {
        return {
          label: tr('Fadigado', 'Fatigued', 'Fatigado'),
          textClass: 'text-rose-400',
          barClass: 'bg-rose-400',
        };
      }
      if (info.status === 'recovering') {
        return {
          label: tr('Recuperando', 'Recovering', 'Recuperando'),
          textClass: 'text-amber-300',
          barClass: 'bg-amber-400',
        };
      }
      return {
        label: tr('Pronto', 'Ready', 'Listo'),
        textClass: 'text-emerald-400',
        barClass: 'bg-emerald-400',
      };
    };

    return (
      <section
        aria-label={tr('Mapa de Recuperação Muscular', 'Muscle Recovery Map', 'Mapa de Recuperación Muscular')}
        className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-3 sm:p-4 shadow-sm space-y-2.5 sm:space-y-3"
      >
        {/* Cabeçalho com resumo numérico limpo sem pílulas */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-white truncate">
                {tr('Recuperação Muscular', 'Muscle Recovery', 'Recuperación Muscular')}
              </h2>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                {snapshot.fatiguedCount === 0 && snapshot.recoveringCount === 0 ? (
                  <span className="text-emerald-400 font-sans font-medium">
                    {tr(
                      'Todos os 11 grupos prontos para treinar',
                      'All 11 muscle groups ready to train',
                      'Los 11 grupos musculares listos para entrenar'
                    )}
                  </span>
                ) : (
                  <>
                    <span className="text-emerald-400 font-semibold">
                      {snapshot.readyCount} {tr('prontos', 'ready', 'listos')}
                    </span>
                    {snapshot.recoveringCount > 0 && (
                      <>
                        <span className="text-slate-600 mx-1">·</span>
                        <span className="text-amber-300 font-semibold">
                          {snapshot.recoveringCount} {tr('recuperando', 'recovering', 'recuperando')}
                        </span>
                      </>
                    )}
                    {snapshot.fatiguedCount > 0 && (
                      <>
                        <span className="text-slate-600 mx-1">·</span>
                        <span className="text-rose-400 font-semibold">
                          {snapshot.fatiguedCount} {tr('fadigados', 'fatigued', 'fatigados')}
                        </span>
                      </>
                    )}
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            aria-expanded={showAll}
            className="min-h-[40px] sm:min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800/70 inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer active:scale-95 touch-manipulation"
          >
            <span>
              {showAll
                ? tr('Recolher', 'Collapse', 'Ocultar')
                : tr('Mapa (11)', 'All 11', 'Mapa (11)')}
            </span>
            {showAll ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Grade de músculos (compacta com músculos em recuperação ou completa com todos os 11) */}
        {visibleMuscles.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-2.5 pt-1">
            {visibleMuscles.map((info) => {
              const meta = getStatusMeta(info);
              return (
                <div key={info.muscleKey} className="space-y-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-200 truncate">
                      {getMuscleLabel(info.muscleKey)}
                    </span>
                    <span className={`font-mono text-xs font-bold tabular-nums shrink-0 ${meta.textClass}`}>
                      {info.recoveryPercent}%
                    </span>
                  </div>

                  <div
                    className="w-full h-1.5 rounded-full bg-[#080d19] overflow-hidden"
                    role="progressbar"
                    aria-valuenow={info.recoveryPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={getMuscleLabel(info.muscleKey)}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${meta.barClass}`}
                      style={{ width: `${Math.max(4, info.recoveryPercent)}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[11px] leading-tight">
                    <span className={`font-medium truncate ${meta.textClass}`}>
                      {meta.label}
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums shrink-0">
                      {info.estimatedReadyInHours > 0
                        ? formatHoursRemaining(info.estimatedReadyInHours)
                        : info.recentSetsCount > 0
                        ? `${info.recentSetsCount}s`
                        : '100%'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Sugestão da ficha mais descansada para hoje (exibida quando há histórico recente e nenhum treino ativo) */}
        {snapshot.hasRecentTraining && bestRoutine && !isWorkoutActive && (
          <div className="pt-2.5 border-t border-slate-800/75 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <span className="text-[11px] font-medium text-slate-400 block">
                {tr('Mais descansado para hoje', 'Best rested for today', 'Más descansado para hoy')}
              </span>
              <div className="flex items-center gap-1.5 text-xs sm:text-[13px] min-w-0">
                <strong className="font-bold text-white truncate">
                  {tr('Treino', 'Workout', 'Entreno')} {bestRoutine.routine.letter} — {bestRoutine.routine.name}
                </strong>
                <span aria-hidden="true" className="text-slate-600 shrink-0">·</span>
                <span
                  className={`font-mono font-bold tabular-nums shrink-0 ${
                    bestRoutine.status === 'optimal'
                      ? 'text-emerald-400'
                      : bestRoutine.status === 'moderate'
                      ? 'text-amber-300'
                      : 'text-rose-400'
                  }`}
                >
                  {bestRoutine.avgRecoveryPercent}%
                </span>
              </div>
            </div>

            {onStartRoutine && (
              <button
                type="button"
                onClick={() => onStartRoutine(bestRoutine.routine)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-xs inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer active:scale-95 whitespace-nowrap touch-manipulation"
              >
                <span>{tr('Iniciar', 'Start', 'Iniciar')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </section>
    );
  }
);

MuscleRecoveryCard.displayName = 'MuscleRecoveryCard';
