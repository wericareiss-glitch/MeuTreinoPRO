/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Sliders } from 'lucide-react';
import { UserProfile } from '../../types/workout';
import { ALL_MUSCLE_GROUPS } from '../../utils/auth';
import { MUSCLE_NAMES } from '../../data/muscleNames';
import { useI18n } from '../../utils/i18n';

export interface WeeklyVolumeCardProps {
  user: UserProfile;
  onOpenVolumeBudget: () => void;
  embedded?: boolean;
}

export const WeeklyVolumeCard: React.FC<WeeklyVolumeCardProps> = ({
  user,
  onOpenVolumeBudget,
  embedded = false,
}) => {
  const { t, tr } = useI18n();

  return (
    <div className={embedded ? 'space-y-4' : 'bg-[#0f172a]/95 border border-[#1f2b42] rounded-3xl p-5 sm:p-7'}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800 mb-4">
        <div className="flex items-center gap-3">
          {!embedded && (
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Sliders className="w-5 h-5" />
            </div>
          )}
          <div>
            <h2 className="text-sm sm:text-base font-bold text-white">
              {t.budgetSectionTitle}
            </h2>
            <p className="text-xs text-slate-400">
              {t.budgetSectionSubtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenVolumeBudget}
          className="min-h-[44px] sm:min-h-[40px] px-4 py-2.5 rounded-xl font-bold text-xs bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 flex items-center justify-center gap-2 transition-[background-color,border-color,color,transform,opacity] cursor-pointer shadow-sm active:scale-95 touch-manipulation"
        >
          <Sliders className="w-4 h-4" />
          <span>{t.budgetAdjustBtn}</span>
        </button>
      </div>

      {/* Total Budget KPI */}
      <div className="bg-[#0a101d] p-4 rounded-2xl border border-slate-800 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-xs font-medium text-slate-400 block">
            {t.budgetCeilingLabel}
          </span>
          <span className="text-2xl sm:text-3xl font-bold font-mono text-emerald-400 tabular-nums">
            {user.weeklyBudget || 90}{' '}
            <span className="text-sm font-normal text-slate-400">
              {t.seriesLabel} / {tr('semana', 'week', 'semana')}
            </span>
          </span>
        </div>

        <div className="text-xs text-slate-300 bg-[#101828] px-4 py-2.5 rounded-xl border border-slate-800 max-w-sm">
          <span className="text-emerald-400 font-bold block mb-0.5">
            {tr('Capacidade Recuperativa Adaptativa', 'Adaptive Recovery Capacity', 'Capacidad de Recuperación Adaptativa')}
          </span>
          {tr(
            'Volume distribuído matematicamente entre os 11 grupos musculares para hipertrofia sem sobretreino.',
            'Volume distributed mathematically across 11 muscle groups for hypertrophy without overtraining.',
            'Volumen distribuido matemáticamente entre 11 grupos musculares para hipertrofia sin sobreentrenamiento.'
          )}
        </div>
      </div>

      {/* 11 Muscle groups distribution breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
        {ALL_MUSCLE_GROUPS.map((m) => {
          const targetSets = user.muscleBudgets?.[m] ?? 8;
          const isExcluded = targetSets === 0;
          const pct = user.weeklyBudget > 0 ? Math.round((targetSets / user.weeklyBudget) * 100) : 0;
          const muscleName = t.muscles[m] || MUSCLE_NAMES[m];

          return (
            <div
              key={m}
              className={`bg-[#0a101d] p-3 rounded-xl border flex flex-col justify-between ${
                isExcluded ? 'border-slate-800/50 opacity-60' : 'border-slate-800/80'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className={`text-xs font-semibold truncate ${isExcluded ? 'text-slate-500 line-through' : 'text-slate-200'}`}>
                  {muscleName}
                </span>
                <span className={`font-mono text-xs font-bold ${isExcluded ? 'text-slate-500' : 'text-emerald-400'}`}>
                  {isExcluded ? '0s' : `${targetSets}s`}
                </span>
              </div>
              <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${isExcluded ? 'bg-slate-600' : 'bg-emerald-500'}`}
                  style={{ width: `${Math.min(100, pct * 4)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
