/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Sliders, Layers, Award, Clock, Hash, ChevronDown, ChevronUp } from 'lucide-react';
import { SplitOption, LevelOption, EquipmentRequirement } from '../types/workout';
import { useI18n } from '../utils/i18n';
import { useExperienceMode } from '../utils/experienceMode';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp, blurOnEnterKey } from '../utils/mobileInput';

interface WorkoutConfigProps {
  split: SplitOption;
  setSplit: (s: SplitOption) => void;
  weeklyBudget: number;
  setWeeklyBudget: (b: number) => void;
  level: LevelOption;
  setLevel: (l: LevelOption) => void;
  equip: EquipmentRequirement;
  setEquip: (e: EquipmentRequirement) => void;
  restSeconds: number;
  setRestSeconds: (s: number) => void;
  embedded?: boolean;
}

export const WorkoutConfig: React.FC<WorkoutConfigProps> = ({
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
  embedded = false,
}) => {
  const { tr } = useI18n();
  const { isEssential } = useExperienceMode();
  const [showManualSets, setShowManualSets] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState<string>(String(weeklyBudget));

  React.useEffect(() => {
    setBudgetDraft(String(weeklyBudget));
  }, [weeklyBudget]);

  const commitBudget = (raw: string) => {
    const parsed = parseInt(raw, 10);
    const clamped = Number.isFinite(parsed) ? Math.min(300, Math.max(30, parsed)) : weeklyBudget;
    setWeeklyBudget(clamped);
    setBudgetDraft(String(clamped));
  };

  const handleLevelChange = (newLevel: LevelOption) => {
    setLevel(newLevel);
    // Volumes padrões baseados no nível:
    // 60 séries iniciante, 90 séries intermediário, 120 séries avançado
    if (newLevel === 'beginner') {
      setWeeklyBudget(60);
    } else if (newLevel === 'intermediate') {
      setWeeklyBudget(90);
    } else if (newLevel === 'advanced') {
      setWeeklyBudget(120);
    }
  };

  return (
    <div
      className={
        embedded
          ? 'pt-4 border-t border-slate-800/75'
          : 'bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-sm mb-6'
      }
    >
      <div className="flex items-center justify-between mb-3.5 gap-2">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-emerald-400 shrink-0" />
          <h2 className="text-xs sm:text-sm font-bold text-slate-200 tracking-tight">
            {tr('Parâmetros de Geração', 'Generation Parameters', 'Parámetros de Generación')}
          </h2>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* 1. Nível do Atleta — Somente os titles solicitados */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-amber-400" />
            {tr('Nível do Atleta', 'Athlete Level', 'Nivel del Atleta')}
          </label>
          <select
            value={level}
            onChange={(e) => handleLevelChange(e.target.value as LevelOption)}
            className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0a101d] border border-slate-800 hover:border-slate-700 text-slate-100 text-[16px] sm:text-sm rounded-xl px-3 py-2 font-semibold focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
          >
            <option value="beginner">{tr('Iniciante', 'Beginner', 'Principiante')}</option>
            <option value="intermediate">{tr('Intermediário', 'Intermediate', 'Intermedio')}</option>
            <option value="advanced">{tr('Avançado', 'Advanced', 'Avanzado')}</option>
          </select>
        </div>

        {/* 2. Divisão Muscular (Split) */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            {tr('Divisão Muscular', 'Training Split', 'División Muscular')}
          </label>
          <select
            value={split}
            onChange={(e) => setSplit(e.target.value as SplitOption)}
            className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0a101d] border border-slate-800 hover:border-slate-700 text-slate-200 text-[16px] sm:text-sm rounded-xl px-3 py-2 font-medium focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
          >
            <option value="fullbody">{tr('Full Body (Corpo Inteiro)', 'Full Body', 'Full Body (Cuerpo Completo)')}</option>
            <option value="abcde">{tr('ABCDE (5 Dias por Músculo)', 'ABCDE (5-Day Split)', 'ABCDE (5 Días por Músculo)')}</option>
            <option value="upper_lower">{tr('Upper / Lower (Superiores & Inferiores)', 'Upper / Lower', 'Upper / Lower (Torso y Pierna)')}</option>
            <option value="ppl">Push / Pull / Legs (PPL)</option>
            <option value="lower">{tr('Lower (Foco Inferiores & Glúteos)', 'Lower (Legs & Glutes Focus)', 'Lower (Enfoque Piernas y Glúteos)')}</option>
            <option value="upper">{tr('Upper (Foco Superiores)', 'Upper (Upper Body Focus)', 'Upper (Enfoque Tren Superior)')}</option>
            <option value="legs">{tr('Legs (Pernas Isoladas)', 'Legs (Isolated Legs)', 'Legs (Piernas Aisladas)')}</option>
            <option value="push">{tr('Push (Empurrar)', 'Push', 'Push (Empuje)')}</option>
            <option value="pull">{tr('Pull (Puxar)', 'Pull', 'Pull (Tracción)')}</option>
          </select>
        </div>

        {/* 3. Equipamentos */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5">
            {tr('Equipamentos', 'Equipment', 'Equipamiento')}
          </label>
          <select
            value={equip}
            onChange={(e) => setEquip(e.target.value as EquipmentRequirement)}
            className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0a101d] border border-slate-800 hover:border-slate-700 text-slate-200 text-[16px] sm:text-sm rounded-xl px-3 py-2 font-medium focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
          >
            <option value="full_gym">{tr('Academia Completa', 'Full Gym', 'Gimnasio Completo')}</option>
            <option value="cables_free">{tr('Cabos & Pesos Livres', 'Cables & Free Weights', 'Cables y Pesos Libres')}</option>
            <option value="dumbbells_only">{tr('Apenas Halteres', 'Dumbbells Only', 'Solo Mancuernas')}</option>
          </select>
        </div>

        {/* 4. Descanso por Série */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-emerald-400" />
            {tr('Descanso p/ Série', 'Rest per Set', 'Descanso p/ Serie')}
          </label>
          <select
            value={restSeconds}
            onChange={(e) => setRestSeconds(parseInt(e.target.value, 10) || 30)}
            className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0a101d] border border-slate-800 hover:border-slate-700 text-emerald-300 font-mono font-semibold text-[16px] sm:text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-400 transition-colors cursor-pointer"
          >
            <option value="30">{tr('30s (Automático)', '30s (Auto)', '30s (Automático)')}</option>
            <option value="45">45s</option>
            <option value="60">{tr('60s (1 minuto)', '60s (1 minute)', '60s (1 minuto)')}</option>
            <option value="90">{tr('90s (1 min e meio)', '90s (1.5 minutes)', '90s (1.5 minutos)')}</option>
            <option value="120">{tr('120s (2 minutos)', '120s (2 minutes)', '120s (2 minutos)')}</option>
            <option value="180">{tr('180s (3 minutos)', '180s (3 minutes)', '180s (3 minutos)')}</option>
          </select>
        </div>
      </div>

      {/* Opção discreta e oculta para inserir séries semanais manualmente (somente Modo Avançado) */}
      {!isEssential && (
      <div className="mt-4 pt-3 border-t border-slate-800/80">
        <button
          type="button"
          onClick={() => setShowManualSets(!showManualSets)}
          className="min-h-[44px] sm:min-h-[32px] text-xs text-slate-500 hover:text-slate-300 flex items-center gap-1.5 transition-colors cursor-pointer font-medium touch-manipulation"
        >
          {showManualSets ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{tr('Inserir séries semanais manualmente (opcional)', 'Set weekly sets manually (optional)', 'Ingresar series semanales manualmente (opcional)')}</span>
          <span className="text-[11px] font-mono text-slate-500 ml-1">· {tr('Atual:', 'Current:', 'Actual:')} {weeklyBudget} {tr('séries', 'sets', 'series')}</span>
        </button>

        {showManualSets && (
          <div className="mt-3 p-3 rounded-2xl bg-[#090e1a] border border-slate-800 max-w-sm animate-fadeIn">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1">
                <Hash className="w-3.5 h-3.5 text-amber-400" />
                <span>{tr('Volume Semanal Manual:', 'Manual Weekly Volume:', 'Volumen Semanal Manual:')}</span>
              </span>
              <span className="text-xs font-mono font-black text-amber-400 tabular-nums">
                {weeklyBudget} {tr('séries', 'sets', 'series')}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWeeklyBudget(Math.max(30, weeklyBudget - 10))}
                className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-9 sm:min-w-0 sm:min-h-0 rounded-xl bg-[#0d1424] border border-[#223352] text-slate-300 hover:text-white font-mono font-bold text-xs flex items-center justify-center hover:bg-slate-800 cursor-pointer active:scale-95 touch-manipulation"
              >
                -10
              </button>
              <input
                type="number"
                inputMode="numeric"
                enterKeyHint="done"
                min={30}
                max={300}
                step={1}
                value={budgetDraft}
                onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                onMouseUp={preserveFocusSelectionOnMouseUp}
                onKeyDown={blurOnEnterKey}
                onChange={(e) => {
                  const val = e.target.value;
                  setBudgetDraft(val);
                  const parsed = parseInt(val, 10);
                  if (Number.isFinite(parsed) && parsed >= 30 && parsed <= 300) {
                    setWeeklyBudget(parsed);
                  }
                }}
                onBlur={() => commitBudget(budgetDraft)}
                className="w-full min-h-[44px] sm:min-h-[36px] bg-[#0d1424] border border-[#223352] text-amber-300 text-center font-mono font-bold text-[16px] sm:text-sm rounded-xl px-2 py-1.5 focus:outline-none focus:border-amber-400 tabular-nums"
              />
              <button
                type="button"
                onClick={() => setWeeklyBudget(Math.min(300, weeklyBudget + 10))}
                className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-9 sm:min-w-0 sm:min-h-0 rounded-xl bg-[#0d1424] border border-[#223352] text-slate-300 hover:text-white font-mono font-bold text-xs flex items-center justify-center hover:bg-slate-800 cursor-pointer active:scale-95 touch-manipulation"
              >
                +10
              </button>
            </div>

            <div className="flex items-center gap-1.5 mt-2">
              {[60, 90, 120].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setWeeklyBudget(preset)}
                  className={`flex-1 min-h-[44px] sm:min-h-[34px] py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-mono transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                    weeklyBudget === preset
                      ? 'bg-amber-400/20 text-amber-300 font-bold border border-amber-400/40'
                      : 'bg-[#0b1220] hover:bg-slate-800 text-slate-400 border border-slate-800'
                  }`}
                >
                  {preset} {tr('séries', 'sets', 'series')}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
};
