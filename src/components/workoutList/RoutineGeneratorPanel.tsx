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
  PeriodizationStrategy,
  PERIODIZATION_PHASES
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
    <div className="mt-4 pt-4 border-t border-slate-800/80 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/60">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            <Dumbbell className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs sm:text-sm font-black text-white">
                {tr('Geração & Personalização de Treinos', 'Workout Generator & Customization', 'Generación y Personalización de Entrenos')}
              </h2>
              <span className="text-[11px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                {tr('Científico', 'Science-based', 'Científico')}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {tr(
                'Ajuste divisão, volume, foco e equipamentos para gerar sua rotina personalizada',
                'Adjust split, volume, focus, and equipment to generate your personalized routine',
                'Ajusta división, volumen, enfoque y equipamiento para generar tu rutina personalizada'
              )}
            </p>
          </div>
        </div>

        {routinesCount > 0 && (
          <button
            type="button"
            onClick={onClose}
            className="self-end sm:self-center min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold border border-slate-700 flex items-center gap-1 cursor-pointer transition-colors touch-manipulation"
          >
            <span>{tr('Minimizar', 'Minimize', 'Minimizar')}</span>
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Seletores rápidos do Atleta: Frequência e Foco */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 my-3.5">
        <div className="bg-[#0a101d] border border-slate-800 rounded-xl p-2.5">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
            {tr('Frequência Semanal', 'Weekly Frequency', 'Frecuencia Semanal')}
          </span>
          <select
            value={userFrequency}
            onChange={(e) => setUserFrequency(parseInt(e.target.value, 10))}
            className="w-full min-h-[40px] bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-emerald-300 focus:outline-none focus:border-emerald-500 cursor-pointer"
          >
            {[1, 2, 3, 4, 5, 6].map((freq) => (
              <option key={freq} value={freq}>
                {tr(`${freq}x por semana`, `${freq}x per week`, `${freq}x por semana`)}
              </option>
            ))}
          </select>
        </div>

        <div className="bg-[#0a101d] border border-slate-800 rounded-xl p-2.5">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
            {tr('Foco do Treino', 'Training Focus', 'Enfoque del Entreno')}
          </span>
          <select
            value={userFocus}
            onChange={(e) => setUserFocus(e.target.value as FocusOption)}
            className="w-full min-h-[40px] bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-emerald-300 focus:outline-none focus:border-emerald-500 cursor-pointer"
          >
            <option value="v_taper">{tr('Shape em V', 'V-Taper', 'Forma en V')}</option>
            <option value="glutes">{tr('Glúteos & Pernas', 'Glutes & Legs', 'Glúteos y Piernas')}</option>
            <option value="strength">{tr('Força & Cargas', 'Strength & Loads', 'Fuerza y Cargas')}</option>
            <option value="balanced">{tr('Equilíbrio', 'Balanced', 'Equilibrio')}</option>
          </select>
        </div>
      </div>

      {/* Meta de Repetições / Periodização Científica */}
      <div className="bg-[#0a101d] border border-slate-800 rounded-2xl p-3 mb-3">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Target className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
              {tr('Meta de Reps (Periodização)', 'Rep Target (Periodization)', 'Meta de Reps (Periodización)')}
            </span>
          </div>
          <span className="text-[11px] font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
            {PERIODIZATION_PHASES[periodizationStrategy]?.repBadge || '8-12 reps'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setPeriodizationStrategy?.('strength')}
            className={`min-h-[68px] p-2.5 rounded-xl text-left transition-all border cursor-pointer touch-manipulation ${
              periodizationStrategy === 'strength'
                ? 'bg-amber-500/15 border-amber-400/80 text-white shadow-sm shadow-amber-500/20'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <Dumbbell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="text-xs font-black truncate">{tr('Força', 'Strength', 'Fuerza')}</span>
            </div>
            <div className="text-[11px] font-mono font-bold text-amber-300">3-5 reps</div>
            <div className="text-[11px] text-slate-400 truncate">{tr('Cargas pesadas', 'Heavy loads', 'Cargas pesadas')}</div>
          </button>

          <button
            type="button"
            onClick={() => setPeriodizationStrategy?.('hypertrophy')}
            className={`min-h-[68px] p-2.5 rounded-xl text-left transition-all border cursor-pointer touch-manipulation ${
              periodizationStrategy === 'hypertrophy'
                ? 'bg-emerald-500/15 border-emerald-400/80 text-white shadow-sm shadow-emerald-500/20'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-xs font-black truncate">{tr('Hipertrofia', 'Hypertrophy', 'Hipertrofia')}</span>
            </div>
            <div className="text-[11px] font-mono font-bold text-emerald-300">8-12 reps</div>
            <div className="text-[11px] text-slate-400 truncate">{tr('Ganho de massa', 'Muscle growth', 'Ganancia muscular')}</div>
          </button>

          <button
            type="button"
            onClick={() => setPeriodizationStrategy?.('metabolic')}
            className={`min-h-[68px] p-2.5 rounded-xl text-left transition-all border cursor-pointer touch-manipulation ${
              periodizationStrategy === 'metabolic'
                ? 'bg-emerald-500/15 border-emerald-400/80 text-white shadow-sm shadow-emerald-500/20'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <Flame className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-xs font-black truncate">{tr('Resistência', 'Endurance', 'Resistencia')}</span>
            </div>
            <div className="text-[11px] font-mono font-bold text-emerald-300">15+ reps</div>
            <div className="text-[11px] text-slate-400 truncate">{tr('Mais repetições', 'Higher reps', 'Más repeticiones')}</div>
          </button>
        </div>
      </div>

      {/* Metas de Séries Semanais por Músculo & Exclusão */}
      <div className="bg-[#0a101d] border border-slate-800 rounded-2xl p-3 mb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sliders className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                {tr('Meta de Séries Semanais por Músculo', 'Weekly Set Target per Muscle', 'Meta de Series Semanales por Músculo')}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="text-slate-300 font-bold">
                {tr(`${weeklyBudget} séries/sem`, `${weeklyBudget} sets/wk`, `${weeklyBudget} series/sem`)}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-emerald-400 font-semibold text-[11px]">
                {tr(`${activeMusclesCount} músculos ativos`, `${activeMusclesCount} active muscles`, `${activeMusclesCount} músculos activos`)}
              </span>
              {excludedMusclesCount > 0 ? (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-rose-400 font-bold text-[11px] bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/20">
                    {tr(
                      `${excludedMusclesCount} músculo${excludedMusclesCount > 1 ? 's' : ''} excluído${excludedMusclesCount > 1 ? 's' : ''} (0 séries)`,
                      `${excludedMusclesCount} excluded muscle${excludedMusclesCount > 1 ? 's' : ''} (0 sets)`,
                      `${excludedMusclesCount} músculo${excludedMusclesCount > 1 ? 's' : ''} excluido${excludedMusclesCount > 1 ? 's' : ''} (0 series)`
                    )}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400 text-[11px]">
                    {tr('Nenhum músculo excluído', 'No excluded muscles', 'Ningún músculo excluido')}
                  </span>
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {tr(
                'A geração se baseia estritamente nas metas semanais. Músculos com 0 séries são excluídos do treino.',
                'Generation strictly follows your weekly targets. Muscles with 0 sets are excluded from routines.',
                'La generación sigue estrictamente tus metas semanales. Los músculos con 0 series se excluyen.'
              )}
            </p>
          </div>

          {onOpenVolumeBudget && (
            <button
              type="button"
              onClick={onOpenVolumeBudget}
              className="self-start sm:self-center min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/35 text-emerald-300 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{tr('Ajustar Séries & Excluir Músculo', 'Adjust Sets & Exclude Muscle', 'Ajustar Series y Excluir Músculo')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Configuração de Treino */}
      <div className="mb-3">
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
        />
      </div>

      {/* Botão de Ação */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => onExecuteGenerate(userFocus, userFrequency)}
          className="w-full sm:w-auto min-h-[44px] px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 active:scale-95 transition-all cursor-pointer touch-manipulation"
        >
          <Sparkles className="w-4 h-4 text-slate-950 fill-slate-950" />
          <span>{tr('Gerar / Atualizar Treinos da Semana', 'Generate / Update Weekly Workouts', 'Generar / Actualizar Entrenos de la Semana')}</span>
        </button>

        {genSuccess && (
          <div className="flex items-center gap-2 bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 rounded-xl text-xs font-bold text-emerald-300 animate-fadeIn">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{tr('Treinos gerados com sucesso!', 'Workouts generated successfully!', '¡Entrenos generados con éxito!')}</span>
          </div>
        )}
      </div>
    </div>
  );
};
