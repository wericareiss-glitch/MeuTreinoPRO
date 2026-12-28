/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Calendar } from 'lucide-react';
import { WeightUnit } from '../../types/workout';
import { formatWeight, getWeightUnit, kgToDisplay } from '../../utils/weightUnit';
import { ProgressionPoint } from './analyticsHelpers';

interface SessionTooltipCardProps {
  data: ProgressionPoint;
  dateLocale: string;
  tr: (pt: string, en: string, es: string) => string;
  isBodyweightOnly?: boolean;
  weightUnit?: WeightUnit;
}

export const SessionTooltipCard: React.FC<SessionTooltipCardProps> = ({
  data,
  dateLocale,
  tr,
  isBodyweightOnly = false,
  weightUnit = getWeightUnit(),
}) => (
  <div className="bg-[#0a101f]/[0.98] sm:bg-[#0a101f]/95 border border-[#223354] rounded-2xl p-3.5 shadow-2xl sm:backdrop-blur-md text-white text-xs min-w-[215px]">
    <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2.5">
      <div className="flex items-center gap-1.5 font-bold text-slate-200">
        <Calendar className="w-3.5 h-3.5 text-emerald-400" />
        <span>{tr('Sessão', 'Session', 'Sesión')} {data.sessionIndex} · {data.displayDate}</span>
      </div>
      {data.isSimulated && (
        <span className="text-[11px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-mono">
          {tr('Simulação', 'Simulation', 'Simulación')}
        </span>
      )}
    </div>

    {isBodyweightOnly ? (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            {tr('Melhor Série:', 'Best Set:', 'Mejor Serie:')}
          </span>
          <span className="font-mono font-bold text-emerald-300 text-sm">
            {data.bestSetReps} reps
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-slate-400" />
            {tr('Média por Série:', 'Avg per Set:', 'Media por Serie:')}
          </span>
          <span className="font-mono font-medium text-slate-300">
            {data.avgReps} reps
          </span>
        </div>

        <div className="border-t border-slate-800/80 pt-2 flex items-center justify-between text-[11px] text-slate-400">
          <span>{data.setsCount} {tr('séries efetivas', 'working sets', 'series efectivas')}</span>
          <span className="font-mono text-slate-200">{data.totalReps.toLocaleString(dateLocale)} reps</span>
        </div>
      </div>
    ) : (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            {tr('Carga Máxima:', 'Max Load:', 'Carga Máxima:')}
          </span>
          <span className="font-mono font-bold text-emerald-300 text-sm">
            {formatWeight(data.maxWeight, weightUnit, { space: true })}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-slate-400" />
            {tr('Carga Média:', 'Avg Load:', 'Carga Media:')}
          </span>
          <span className="font-mono font-medium text-slate-300">
            {formatWeight(data.avgWeight, weightUnit, { space: true })}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            {tr('1RM Estimado:', 'Estimated 1RM:', '1RM Estimado:')}
          </span>
          <span className="font-mono font-bold text-amber-300 text-sm">
            ~{formatWeight(data.estimated1RM, weightUnit, { space: true })}
          </span>
        </div>

        <div className="border-t border-slate-800/80 pt-2 flex items-center justify-between text-[11px] text-slate-400">
          <span>{data.setsCount} {tr('séries · média', 'sets · avg', 'series · media')} {data.avgReps} reps</span>
          <span className="font-mono text-slate-200">
            {Math.round(kgToDisplay(data.totalVolume, weightUnit)).toLocaleString(dateLocale)} {weightUnit} vol
          </span>
        </div>
      </div>
    )}
  </div>
);
