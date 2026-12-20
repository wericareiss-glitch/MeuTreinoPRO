/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useDeferredValue, useMemo } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { EquipmentRequirement, Exercise, MuscleGroup, WorkoutItem } from '../../types/workout';
import { MUSCLE_NAMES } from '../../data/exerciseDatabase';
import {
  EQUIPMENT_FILTERS,
  EquipmentFilterOption,
  filterExercisesCatalog,
  getEquipmentFilterLabel,
} from '../../utils/exerciseFilters';
import { useI18n } from '../../utils/i18n';

export const ALL_MUSCLES: MuscleGroup[] = [
  'chest',
  'back',
  'quadriceps',
  'hamstrings',
  'glutes',
  'shoulders',
  'rear_delts',
  'biceps',
  'triceps',
  'calves',
  'abs',
];

interface ExercisePickerPanelProps {
  activeUserId?: string;
  swappingIdx: number | null;
  swappingItem?: WorkoutItem;
  activeTab: 'catalog' | 'custom';
  selectedMuscle: MuscleGroup | 'all';
  selectedEquipment: EquipmentFilterOption;
  searchQuery: string;
  customName: string;
  customMuscle: MuscleGroup;
  customEquip: EquipmentRequirement;
  onCancelSwap: () => void;
  onTabChange: (tab: 'catalog' | 'custom') => void;
  onSelectMuscle: (muscle: MuscleGroup | 'all') => void;
  onSelectEquipment: (eq: EquipmentFilterOption) => void;
  onSearchQueryChange: (q: string) => void;
  onAddCatalogExercise: (ex: Exercise) => void;
  onCustomNameChange: (val: string) => void;
  onCustomMuscleChange: (muscle: MuscleGroup) => void;
  onCustomEquipChange: (eq: EquipmentRequirement) => void;
  onAddCustomExercise: (e: React.FormEvent) => void;
}

export const ExercisePickerPanel: React.FC<ExercisePickerPanelProps> = ({
  activeUserId,
  swappingIdx,
  swappingItem,
  activeTab,
  selectedMuscle,
  selectedEquipment,
  searchQuery,
  customName,
  customMuscle,
  customEquip,
  onCancelSwap,
  onTabChange,
  onSelectMuscle,
  onSelectEquipment,
  onSearchQueryChange,
  onAddCatalogExercise,
  onCustomNameChange,
  onCustomMuscleChange,
  onCustomEquipChange,
  onAddCustomExercise,
}) => {
  const { t, tr, language } = useI18n();
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const availableExercises = useMemo(
    () =>
      filterExercisesCatalog({
        muscle: selectedMuscle,
        equipment: selectedEquipment,
        searchQuery: deferredSearchQuery,
        userId: activeUserId,
      }),
    [selectedMuscle, selectedEquipment, deferredSearchQuery, activeUserId]
  );

  return (
    <div
      className={`bg-[#0a101d] rounded-2xl border p-3.5 space-y-3 transition-colors ${
        swappingIdx !== null ? 'border-emerald-500/60 ring-1 ring-emerald-500/25' : 'border-slate-800'
      }`}
    >
      {swappingIdx !== null && swappingItem && (
        <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-200 font-bold min-w-0">
            <RefreshCw className="w-3.5 h-3.5 text-emerald-400 animate-spin shrink-0" />
            <span className="truncate">
              {tr(
                `Substituindo #${swappingIdx + 1} (${swappingItem.exercise.name}) — toque em qualquer exercício abaixo:`,
                `Replacing #${swappingIdx + 1} (${swappingItem.exercise.name}) — tap any exercise below:`,
                `Sustituyendo #${swappingIdx + 1} (${swappingItem.exercise.name}) — toca cualquier ejercicio abajo:`
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancelSwap}
            className="px-2.5 py-1 rounded-lg bg-slate-900 text-slate-300 hover:text-white text-[11px] font-bold shrink-0 cursor-pointer"
          >
            {tr('Cancelar Troca', 'Cancel Swap', 'Cancelar Cambio')}
          </button>
        </div>
      )}

      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onTabChange('catalog')}
            className={`text-xs font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
              activeTab === 'catalog'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {swappingIdx !== null
              ? tr('Escolher Substituto no Catálogo', 'Choose Replacement from Catalog', 'Elegir Sustituto del Catálogo')
              : tr('Do Catálogo Oficial', 'From Official Catalog', 'Del Catálogo Oficial')}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('custom')}
            className={`text-xs font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
              activeTab === 'custom'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {swappingIdx !== null
              ? tr('Substituir por Nome Personalizado', 'Replace with Custom Exercise', 'Sustituir por Ejercicio Propio')
              : tr('Criar Exercício Personalizado', 'Create Custom Exercise', 'Crear Ejercicio Personalizado')}
          </button>
        </div>
      </div>

      {/* TAB 1: DO CATÁLOGO */}
      {activeTab === 'catalog' && (
        <div className="space-y-2.5">
          {/* Filtro 1: Músculo Alvo */}
          <div>
            <span className="text-xs font-medium text-slate-400 block mb-1.5">
              {tr('Músculo Alvo', 'Target Muscle', 'Músculo Objetivo')}
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 theme-scrollbar">
              <button
                type="button"
                onClick={() => onSelectMuscle('all')}
                className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                  selectedMuscle === 'all'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'bg-slate-800/80 text-slate-400 hover:text-white border border-slate-700/60'
                }`}
              >
                {t.common.all}
              </button>
              {ALL_MUSCLES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onSelectMuscle(m);
                    onCustomMuscleChange(m);
                  }}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                    selectedMuscle === m
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                      : 'bg-slate-800/80 text-slate-400 hover:text-white border border-slate-700/60'
                  }`}
                >
                  {t.muscles[m] || MUSCLE_NAMES[m] || m}
                </button>
              ))}
            </div>
          </div>

          {/* Filtro 2: Equipamento / Modalidade */}
          <div>
            <span className="text-xs font-medium text-slate-400 block mb-1.5">
              {tr('Equipamento', 'Equipment', 'Equipo')}
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 theme-scrollbar">
              {EQUIPMENT_FILTERS.map((eq) => (
                <button
                  key={eq.id}
                  type="button"
                  onClick={() => onSelectEquipment(eq.id)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                    selectedEquipment === eq.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                      : 'bg-slate-800/80 text-slate-400 hover:text-white border border-slate-700/60'
                  }`}
                >
                  {getEquipmentFilterLabel(eq.id, language)}
                </button>
              ))}
            </div>
          </div>

          {/* Busca rápida + contador */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder={tr('Pesquisar exercício, músculo alvo ou equipamento...', 'Search exercise, target muscle or equipment...', 'Buscar ejercicio, músculo o equipo...')}
                className="w-full min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
              {availableExercises.length} {availableExercises.length === 1 ? tr('opção', 'option', 'opción') : tr('opções', 'options', 'opciones')}
            </span>
          </div>

          {/* Lista de Exercícios Disponíveis */}
          {availableExercises.length === 0 ? (
            <div className="p-5 text-center rounded-xl bg-[#070b14] border border-slate-800 space-y-2">
              <p className="text-xs text-slate-400">
                {tr('Nenhum exercício encontrado com essa combinação de filtros.', 'No exercises found with this filter combination.', 'No se encontraron ejercicios con estos filtros.')}
              </p>
              <button
                type="button"
                onClick={() => {
                  onSelectMuscle('all');
                  onSelectEquipment('all');
                  onSearchQueryChange('');
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 cursor-pointer"
              >
                {tr('Limpar filtros', 'Clear filters', 'Limpiar filtros')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto theme-scrollbar pr-0.5">
              {availableExercises.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => onAddCatalogExercise(ex)}
                  className="p-2.5 rounded-xl bg-[#070b14] hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 text-left transition-all flex items-center justify-between gap-2 cursor-pointer group"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-white group-hover:text-emerald-300 block truncate">
                      {ex.name}
                    </span>
                    <span className="text-[11px] text-slate-400 block truncate">
                      {t.muscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey] || ex.muscleKey} · {ex.category} · {ex.profile}
                    </span>
                  </div>
                  <Plus className="w-4 h-4 text-emerald-400 shrink-0 group-hover:scale-110 transition-transform" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CRIAR EXERCÍCIO PERSONALIZADO */}
      {activeTab === 'custom' && (
        <form onSubmit={onAddCustomExercise} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-400 block mb-1">
                {tr('Nome do Exercício', 'Exercise Name', 'Nombre del Ejercicio')}
              </label>
              <input
                type="text"
                required
                value={customName}
                onChange={(e) => onCustomNameChange(e.target.value)}
                placeholder={tr('Ex: Supino Declinado Halteres Pegada Neutra', 'e.g. Decline Neutral-Grip Dumbbell Press', 'Ej: Press Declinado con Mancuernas Agarre Neutro')}
                className="w-full min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-400 block mb-1">
                {tr('Músculo Alvo', 'Target Muscle', 'Músculo Objetivo')}
              </label>
              <select
                value={customMuscle}
                onChange={(e) => onCustomMuscleChange(e.target.value as MuscleGroup)}
                className="w-full min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-2 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                {ALL_MUSCLES.map((m) => (
                  <option key={m} value={m}>
                    {t.muscles?.[m] || MUSCLE_NAMES[m] || m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-400 block mb-1">
                {tr('Equipamento', 'Equipment', 'Equipamiento')}
              </label>
              <select
                value={customEquip}
                onChange={(e) => onCustomEquipChange(e.target.value as EquipmentRequirement)}
                className="w-full min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-2 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="full_gym">{tr('Academia Completa', 'Full Gym', 'Gimnasio Completo')}</option>
                <option value="cables_free">{tr('Cabos & Livres', 'Cables & Free Weights', 'Poleas y Pesos Libres')}</option>
                <option value="dumbbells_only">{tr('Halteres / Corporal', 'Dumbbells / Bodyweight', 'Mancuernas / Corporal')}</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('Adicionar ao Treino', 'Add to Workout', 'Añadir al Entreno')}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
