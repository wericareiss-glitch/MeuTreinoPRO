/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  Dumbbell, 
  X, 
  Target, 
  Sliders, 
  Sparkles, 
  Check,
  Zap,
  Flame
} from 'lucide-react';
import { 
  UserProfile,
  SplitOption,
  StrategyOption,
  LevelOption,
  EquipmentRequirement,
  FocusOption,
  PeriodizationStrategy
} from '../../types/workout';
import { WorkoutConfig } from '../WorkoutConfig';
import { useI18n } from '../../utils/i18n';

export interface RoutineGeneratorPanelProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile;
  routinesCount: number;
  split: SplitOption;
  setSplit: (s: SplitOption) => void;
  strategy: StrategyOption;
  setStrategy: (s: StrategyOption) => void;
  weeklyBudget: number;
  setWeeklyBudget: (b: number) => void;
  level: LevelOption;
  setLevel: (l: LevelOption) => void;
  equip: EquipmentRequirement;
  setEquip: (e: EquipmentRequirement) => void;
  restSeconds: number;
  setRestSeconds: (s: number) => void;
  periodizationStrategy?: PeriodizationStrategy;
  setPeriodizationStrategy?: (p: PeriodizationStrategy) => void;
  onOpenVolumeBudget?: () => void;
  onExecuteGenerate: (focus: FocusOption, frequency: number) => void;
  genSuccess: boolean;
}

export const RoutineGeneratorPanel: React.FC<RoutineGeneratorPanelProps> = ({
  isOpen,
  onClose,
  user,
  routinesCount,
  split,
  setSplit,
  weeklyBudget,
  setWeeklyBudget,
  level,
  setLevel,
  equip,
  setEquip,
  restSeconds,
  setRestSeconds,
  periodizationStrategy = 'hypertrophy',
  setPeriodizationStrategy,
  onOpenVolumeBudget,
  onExecuteGenerate,
  genSuccess,
}) => {
  const { tr } = useI18n();
  const [userFocus, setUserFocus] = useState<FocusOption>(user.focus || 'v_taper');
  const [userFrequency, setUserFrequency] = useState<number>(user.frequency || 4);

  useEffect(() => {
    setUserFocus(user.focus || 'v_taper');
    setUserFrequency(user.frequency || 4);
  }, [user.id, user.focus, user.frequency]);

  const activeMusclesCount = useMemo(() => {
    if (!user.muscleBudgets) return 11;
    return Object.values(user.muscleBudgets).filter((sets) => (sets ?? 0) > 0).length;
  }, [user.muscleBudgets]);

  const excludedMusclesCount = useMemo(() => {
    if (!user.muscleBudgets) return 0;
    return Object.values(user.muscleBudgets).filter((sets) => (sets ?? 0) === 0).length;
  }, [user.muscleBudgets]);

  if (!isOpen) return null;

  return (
    <div className="mt-4 pt-4 border-t border-slate-800/80 space-y-4 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
            {tr('Gerar & Personalizar Rotina', 'Generate & Customize Routine', 'Generar y Personalizar Rutina')}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {tr(
              'Ajuste frequência, foco, meta de repetições e parâmetros para montar sua semana',
              'Adjust frequency, focus, rep targets, and parameters to build your week',
              'Ajusta frecuencia, enfoque, meta de repeticiones y parámetros para armar tu semana'
            )}
          </p>
        </div>

        {routinesCount > 0 && (
          <button
            type="button"
            onClick={onClose}
            className="self-end sm:self-center min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700/80 flex items-center gap-1 cursor-pointer transition-colors active:scale-95 touch-manipulation shrink-0"
          >
            <span>{tr('Minimizar', 'Minimize', 'Minimizar')}</span>
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Seletores rápidos do Atleta: Frequência e Foco */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-4 border-t border-slate-800/75">
        <div>
          <label className="text-xs font-semibold text-slate-400 block mb-1.5">
            {tr('Frequência Semanal', 'Weekly Frequency', 'Frecuencia Semanal')}
          </label>
          <select
            value={userFrequency}
            onChange={(e) => setUserFrequency(parseInt(e.target.value, 10))}
            className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0a101d] border border-slate-800 hover:border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-sm font-semibold text-emerald-300 focus:outline-none focus:border-emerald-500 cursor-pointer transition-colors"
          >
            {[1, 2, 3, 4, 5, 6].map((freq) => (
              <option key={freq} value={freq}>
                {tr(`${freq}x por semana`, `${freq}x per week`, `${freq}x por semana`)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-400 block mb-1.5">
            {tr('Foco do Treino', 'Training Focus', 'Enfoque del Entreno')}
          </label>
          <select
            value={userFocus}
            onChange={(e) => setUserFocus(e.target.value as FocusOption)}
            className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0a101d] border border-slate-800 hover:border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-sm font-semibold text-emerald-300 focus:outline-none focus:border-emerald-500 cursor-pointer transition-colors"
          >
            <option value="v_taper">{tr('Shape em V', 'V-Taper', 'Forma en V')}</option>
            <option value="glutes">{tr('Glúteos & Pernas', 'Glutes & Legs', 'Glúteos y Piernas')}</option>
            <option value="strength">{tr('Força & Cargas', 'Strength & Loads', 'Fuerza y Cargas')}</option>
            <option value="balanced">{tr('Equilíbrio', 'Balanced', 'Equilibrio')}</option>
          </select>
        </div>
      </div>

      {/* Meta de Repetições / Periodização */}
      <div className="pt-4 border-t border-slate-800/75 space-y-2.5">
        <div className="flex items-center gap-2">
          <Target className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-xs font-bold text-slate-200">
            {tr('Meta de Repetições', 'Repetition Target', 'Meta de Repeticiones')}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setPeriodizationStrategy?.('strength')}
            className={`min-h-[66px] p-2.5 rounded-xl text-left transition-colors border cursor-pointer touch-manipulation ${
              periodizationStrategy === 'strength'
                ? 'bg-amber-500/12 border-amber-400/70 text-white'
                : 'bg-[#0a101d] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <Dumbbell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="text-xs font-bold truncate">{tr('Força', 'Strength', 'Fuerza')}</span>
            </div>
            <div className="text-[11px] font-mono font-semibold text-amber-300">3–5 reps</div>
            <div className="text-[11px] text-slate-400 truncate">{tr('Cargas pesadas', 'Heavy loads', 'Cargas pesadas')}</div>
          </button>

          <button
            type="button"
            onClick={() => setPeriodizationStrategy?.('hypertrophy')}
            className={`min-h-[66px] p-2.5 rounded-xl text-left transition-colors border cursor-pointer touch-manipulation ${
              periodizationStrategy === 'hypertrophy'
                ? 'bg-emerald-500/12 border-emerald-400/70 text-white'
                : 'bg-[#0a101d] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-xs font-bold truncate">{tr('Hipertrofia', 'Hypertrophy', 'Hipertrofia')}</span>
            </div>
            <div className="text-[11px] font-mono font-semibold text-emerald-300">8–12 reps</div>
            <div className="text-[11px] text-slate-400 truncate">{tr('Ganho de massa', 'Muscle growth', 'Ganancia muscular')}</div>
          </button>

          <button
            type="button"
            onClick={() => setPeriodizationStrategy?.('metabolic')}
            className={`min-h-[66px] p-2.5 rounded-xl text-left transition-colors border cursor-pointer touch-manipulation ${
              periodizationStrategy === 'metabolic'
                ? 'bg-emerald-500/12 border-emerald-400/70 text-white'
                : 'bg-[#0a101d] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <Flame className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-xs font-bold truncate">{tr('Resistência', 'Endurance', 'Resistencia')}</span>
            </div>
            <div className="text-[11px] font-mono font-semibold text-emerald-300">15+ reps</div>
            <div className="text-[11px] text-slate-400 truncate">{tr('Mais repetições', 'Higher reps', 'Más repeticiones')}</div>
          </button>
        </div>
      </div>

      {/* Metas de Séries Semanais por Músculo & Exclusão */}
      <div className="pt-4 border-t border-slate-800/75 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <Sliders className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-xs font-bold text-slate-200">
              {tr('Séries Semanais por Músculo', 'Weekly Sets per Muscle', 'Series Semanales por Músculo')}
            </span>
          </div>
          <div className="flex items-center gap-x-2 gap-y-0.5 flex-wrap text-xs">
            <span className="text-slate-200 font-semibold font-mono tabular-nums">
              {tr(`${weeklyBudget} séries/sem`, `${weeklyBudget} sets/wk`, `${weeklyBudget} series/sem`)}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-emerald-400 font-medium">
              {tr(`${activeMusclesCount} músculos ativos`, `${activeMusclesCount} active muscles`, `${activeMusclesCount} músculos activos`)}
            </span>
            {excludedMusclesCount > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-rose-400 font-semibold">
                  {tr(
                    `${excludedMusclesCount} excluído${excludedMusclesCount > 1 ? 's' : ''}`,
                    `${excludedMusclesCount} excluded`,
                    `${excludedMusclesCount} excluido${excludedMusclesCount > 1 ? 's' : ''}`
                  )}
                </span>
              </>
            )}
          </div>
        </div>

        {onOpenVolumeBudget && (
          <button
            type="button"
            onClick={onOpenVolumeBudget}
            className="self-start sm:self-center min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 hover:text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{tr('Ajustar Séries & Músculos', 'Adjust Sets & Muscles', 'Ajustar Series y Músculos')}</span>
          </button>
        )}
      </div>

      {/* Configuração de Treino (integrada sem borda dupla) */}
      <WorkoutConfig
        split={split}
        setSplit={setSplit}
        weeklyBudget={weeklyBudget}
        setWeeklyBudget={setWeeklyBudget}
        level={level}
        setLevel={setLevel}
        equip={equip}
        setEquip={setEquip}
        restSeconds={restSeconds}
        setRestSeconds={setRestSeconds}
        embedded
      />

      {/* Botão de Ação */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={() => onExecuteGenerate(userFocus, userFrequency)}
          className="w-full sm:w-auto min-h-[44px] px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-[background-color,border-color,color,transform,opacity] cursor-pointer touch-manipulation"
        >
          <Sparkles className="w-4 h-4 text-slate-950 fill-slate-950" />
          <span>{tr('Gerar / Atualizar Treinos da Semana', 'Generate / Update Weekly Workouts', 'Generar / Actualizar Entrenos de la Semana')}</span>
        </button>

        {genSuccess && (
          <div className="flex items-center gap-2 bg-emerald-500/12 border border-emerald-500/35 px-3 py-2 rounded-xl text-xs font-semibold text-emerald-300 animate-fadeIn">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{tr('Treinos gerados com sucesso!', 'Workouts generated successfully!', '¡Entrenos generados con éxito!')}</span>
          </div>
        )}
      </div>
    </div>
  );
};
