/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Dumbbell, Zap, PlusCircle, Sparkles } from 'lucide-react';
import { soundManager } from '../../utils/audio';
import { useI18n } from '../../utils/i18n';

export interface RoutineEmptyStateProps {
  totalRoutinesCount: number;
  filteredCount: number;
  searchQuery: string;
  hasFilterActive: boolean;
  onClearFilters: () => void;
  onOpenGenerator: () => void;
  onGenerateQuickWorkout?: () => void;
  onCreateManualWorkout?: () => void;
}

export const RoutineEmptyState: React.FC<RoutineEmptyStateProps> = ({
  totalRoutinesCount,
  filteredCount,
  hasFilterActive,
  onClearFilters,
  onOpenGenerator,
  onGenerateQuickWorkout,
  onCreateManualWorkout,
}) => {
  const { tr } = useI18n();

  if (totalRoutinesCount === 0) {
    return (
      <div className="p-8 sm:p-12 text-center rounded-3xl bg-[#101828] border border-slate-800">
        <Dumbbell className="w-12 h-12 text-slate-600 mx-auto mb-3" />
        <h3 className="text-base font-bold text-white mb-1">
          {tr('Nenhum treino gerado ainda', 'No workouts generated yet', 'Aún no hay entrenos generados')}
        </h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto mb-5 leading-relaxed">
          {tr(
            'Você pode gerar automaticamente com base nos seus parâmetros científicos, criar um treino rápido agora ou montar do zero.',
            'You can auto-generate based on your training parameters, launch a quick workout now, or build one from scratch.',
            'Puedes generar automáticamente según tus parámetros, crear un entreno rápido ahora o armarlo desde cero.'
          )}
        </p>
        <div className="flex items-center justify-center gap-3 flex-wrap">
          {onGenerateQuickWorkout && (
            <button
              type="button"
              onClick={onGenerateQuickWorkout}
              className="min-h-[46px] inline-flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs bg-amber-500 hover:bg-amber-400 text-slate-950 transition-[background-color,border-color,color,transform,opacity] shadow-lg shadow-amber-500/25 cursor-pointer active:scale-[0.98] touch-manipulation"
            >
              <Zap className="w-4 h-4 fill-slate-950" />
              <span>{tr('Gerar Treino Rápido (Full Body)', 'Generate Quick Workout (Full Body)', 'Generar Entreno Rápido (Full Body)')}</span>
            </button>
          )}
          {onCreateManualWorkout && (
            <button
              type="button"
              onClick={onCreateManualWorkout}
              className="min-h-[46px] inline-flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-[background-color,border-color,color,transform,opacity] shadow-lg shadow-emerald-500/25 cursor-pointer active:scale-[0.98] touch-manipulation"
            >
              <PlusCircle className="w-4 h-4 text-slate-950" />
              <span>{tr('Criar Treino Manual', 'Create Manual Workout', 'Crear Entreno Manual')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onOpenGenerator();
              soundManager.vibrate(10);
            }}
            className="min-h-[46px] inline-flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-[background-color,border-color,color,transform,opacity] shadow-lg shadow-emerald-500/25 cursor-pointer active:scale-[0.98] touch-manipulation"
          >
            <Sparkles className="w-4 h-4 fill-slate-950" />
            <span>{tr('Personalizar & Gerar Treinos', 'Customize & Generate Workouts', 'Personalizar y Generar Entrenos')}</span>
          </button>
        </div>
      </div>
    );
  }

  if (filteredCount === 0) {
    return (
      <div className="p-8 text-center rounded-3xl bg-[#101828] border border-slate-800 text-xs text-slate-400 space-y-3">
        <p>{tr('Nenhuma rotina encontrada para os filtros selecionados.', 'No routines found for the selected filters.', 'No se encontraron rutinas para los filtros seleccionados.')}</p>
        {hasFilterActive && (
          <button
            type="button"
            onClick={onClearFilters}
            className="min-h-[44px] sm:min-h-[36px] px-4 sm:px-3.5 py-2 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs cursor-pointer transition-colors active:scale-95 touch-manipulation"
          >
            {tr('Limpar filtros', 'Clear filters', 'Limpiar filtros')}
          </button>
        )}
      </div>
    );
  }

  return null;
};
