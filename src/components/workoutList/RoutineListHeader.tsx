/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { 
  Sparkles, 
  PlusCircle, 
  Zap, 
  Search, 
  X, 
  History, 
  Target, 
  ChevronDown,
  LayoutGrid,
  GalleryHorizontal,
  SlidersHorizontal,
  Plus,
  Flame,
  QrCode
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
import { VersionFilterMode, RoutineViewMode } from './types';
import { RoutineGeneratorPanel } from './RoutineGeneratorPanel';
import { ActionSheet, ActionSheetItem } from '../common/ActionSheet';
import { useI18n } from '../../utils/i18n';

export interface RoutineListHeaderProps {
  user: UserProfile;
  routinesCount: number;
  isGeneratorOpen: boolean;
  onToggleGenerator: () => void;
  onGenerateQuickWorkout?: () => void;
  onCreateManualWorkout?: () => void;
  onOpenHiitTimer?: () => void;
  onOpenImportRoutine?: () => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  versionFilter: VersionFilterMode;
  setVersionFilter: (filter: VersionFilterMode) => void;
  viewMode: RoutineViewMode;
  onToggleViewMode: (mode: RoutineViewMode) => void;
  hasCustomRoutines: boolean;
  activeCardIdx: number;
  onScrollToActiveRoutine: () => void;
  filteredCount: number;

  // Generator panel props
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

export const RoutineListHeader: React.FC<RoutineListHeaderProps> = ({
  user,
  routinesCount,
  isGeneratorOpen,
  onToggleGenerator,
  onGenerateQuickWorkout,
  onCreateManualWorkout,
  onOpenHiitTimer,
  onOpenImportRoutine,
  searchQuery,
  setSearchQuery,
  versionFilter,
  setVersionFilter,
  viewMode,
  onToggleViewMode,
  hasCustomRoutines,
  activeCardIdx,
  onScrollToActiveRoutine,
  filteredCount,
  split,
  setSplit,
  strategy,
  setStrategy,
  weeklyBudget,
  setWeeklyBudget,
  level,
  setLevel,
  equip,
  setEquip,
  restSeconds,
  setRestSeconds,
  periodizationStrategy,
  setPeriodizationStrategy,
  onOpenVolumeBudget,
  onExecuteGenerate,
  genSuccess,
}) => {
  const { t, tr } = useI18n();
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [isCreateSheetOpen, setIsCreateSheetOpen] = useState(false);
  const hasActiveFilter = Boolean(searchQuery.trim() || versionFilter !== 'all');
  const showFiltersPanel = routinesCount > 1 && (isFiltersOpen || hasActiveFilter);

  return (
    <div className="p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-[#0e1628] border border-slate-800/80 shadow-sm w-full max-w-full min-w-0">
      <div className="flex items-center justify-between gap-2.5">
        <h1 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight truncate">
          {t.workout.routinesTitle}
        </h1>

        {/* Mobile: linha única limpa (Filtrar + "+ Novo" via ActionSheet) */}
        <div className="flex sm:hidden items-center gap-1.5 shrink-0">
          {routinesCount > 1 && (
            <button
              type="button"
              onClick={() => setIsFiltersOpen((prev) => !prev)}
              aria-expanded={showFiltersPanel}
              aria-label={tr('Buscar e filtrar treinos', 'Search and filter workouts', 'Buscar y filtrar entrenos')}
              className={`min-h-[40px] min-w-[40px] px-2.5 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer border shrink-0 ${
                showFiltersPanel
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-[#090f1d] text-slate-300 border-slate-800 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isGeneratorOpen) {
                onToggleGenerator();
              } else {
                setIsCreateSheetOpen(true);
              }
            }}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shrink-0 ${
              isGeneratorOpen
                ? 'bg-slate-800 text-white border border-slate-700'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            {isGeneratorOpen ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>{t.common.close}</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>{tr('Novo', 'New', 'Nuevo')}</span>
              </>
            )}
          </button>
        </div>

        {/* Desktop: 1 linha com ações limpas */}
        <div className="hidden sm:flex items-center gap-2 shrink-0">
          {onOpenHiitTimer && (
            <button
              type="button"
              onClick={onOpenHiitTimer}
              className="min-h-[40px] py-2 px-3 rounded-xl text-xs font-semibold bg-[#090f1d] hover:bg-[#131f37] text-slate-200 border border-slate-800 hover:border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0"
              title={tr('Cronômetro Tabata, EMOM, AMRAP e Cardio Livre', 'Tabata, EMOM, AMRAP & Free Cardio Timer', 'Cronómetro Tabata, EMOM, AMRAP y Cardio Libre')}
            >
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>{tr('Cardio & HIIT', 'Cardio & HIIT', 'Cardio y HIIT')}</span>
            </button>
          )}

          {onOpenImportRoutine && (
            <button
              type="button"
              onClick={onOpenImportRoutine}
              className="min-h-[40px] py-2 px-3 rounded-xl text-xs font-semibold bg-[#090f1d] hover:bg-[#131f37] text-slate-200 border border-slate-800 hover:border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0"
              title={tr('Importar ficha por Link ou QR Code', 'Import routine via Link or QR Code', 'Importar rutina por Enlace o QR')}
            >
              <QrCode className="w-3.5 h-3.5 text-sky-400" />
              <span>{tr('Importar', 'Import', 'Importar')}</span>
            </button>
          )}

          {onGenerateQuickWorkout && (
            <button
              type="button"
              onClick={onGenerateQuickWorkout}
              className="min-h-[40px] py-2 px-3 rounded-xl text-xs font-semibold bg-[#090f1d] hover:bg-[#131f37] text-slate-200 border border-slate-800 hover:border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0"
              title={tr('Gera um treino aleatório e equilibrado de corpo inteiro', 'Generate a quick balanced full-body workout', 'Genera un entreno rápido equilibrado')}
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>{tr('Treino Rápido', 'Quick Workout', 'Entreno Rápido')}</span>
            </button>
          )}

          {onCreateManualWorkout && (
            <button
              type="button"
              onClick={onCreateManualWorkout}
              className="min-h-[40px] py-2 px-3 rounded-xl text-xs font-semibold bg-[#090f1d] hover:bg-[#131f37] text-slate-200 border border-slate-800 hover:border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5 text-emerald-400" />
              <span>{t.workout.createManualBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleGenerator}
            className={`min-h-[40px] py-2 px-3.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 ${
              isGeneratorOpen
                ? 'bg-slate-800 text-white border border-slate-700'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
            title={t.workout.generatorSubtitle}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isGeneratorOpen ? t.common.close : t.workout.generateAdaptiveBtn}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isGeneratorOpen ? 'rotate-180' : ''}`} />
          </button>

          {routinesCount > 1 && (
            <button
              type="button"
              onClick={() => setIsFiltersOpen((prev) => !prev)}
              aria-expanded={showFiltersPanel}
              className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 ${
                showFiltersPanel
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-[#090f1d] text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
              }`}
              title={tr('Buscar e filtrar treinos', 'Search and filter workouts', 'Buscar y filtrar entrenos')}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{tr('Filtrar', 'Filter', 'Filtrar')}</span>
            </button>
          )}
        </div>
      </div>

      {/* ActionSheet Mobile para criar ou gerar treinos sem poluir o topo */}
      <ActionSheet
        isOpen={isCreateSheetOpen}
        onClose={() => setIsCreateSheetOpen(false)}
        title={tr('Novo Treino', 'New Workout', 'Nuevo Entreno')}
        subtitle={tr('Escolha como deseja montar sua ficha', 'Choose how to build your routine', 'Elige cómo armar tu rutina')}
        icon={<Plus className="w-5 h-5 text-emerald-400" />}
        closeLabel={t.common.close}
      >
        <ActionSheetItem
          onClick={() => {
            setIsCreateSheetOpen(false);
            onToggleGenerator();
          }}
          icon={<Sparkles className="w-4 h-4" />}
          title={t.workout.generateAdaptiveBtn}
          description={t.workout.generatorSubtitle}
          variant="accent"
        />

        {onCreateManualWorkout && (
          <ActionSheetItem
            onClick={() => {
              setIsCreateSheetOpen(false);
              onCreateManualWorkout();
            }}
            icon={<PlusCircle className="w-4 h-4" />}
            title={t.workout.createManualBtn}
            description={tr('Monte sua ficha escolhendo cada exercício', 'Build your routine picking each exercise', 'Arma tu rutina eligiendo cada ejercicio')}
          />
        )}

        {onGenerateQuickWorkout && (
          <ActionSheetItem
            onClick={() => {
              setIsCreateSheetOpen(false);
              onGenerateQuickWorkout();
            }}
            icon={<Zap className="w-4 h-4 text-amber-400" />}
            title={tr('Treino Rápido', 'Quick Workout', 'Entreno Rápido')}
            description={tr('Gera um treino equilibrado de corpo inteiro na hora', 'Generates a balanced full-body session instantly', 'Genera un entreno equilibrado al instante')}
          />
        )}

        {onOpenHiitTimer && (
          <ActionSheetItem
            onClick={() => {
              setIsCreateSheetOpen(false);
              onOpenHiitTimer();
            }}
            icon={<Flame className="w-4 h-4 text-amber-400" />}
            title={tr('Cardio & HIIT (Tabata · EMOM · AMRAP)', 'Cardio & HIIT (Tabata · EMOM · AMRAP)', 'Cardio y HIIT (Tabata · EMOM · AMRAP)')}
            description={tr('Cronômetro por intervalos com alerta sonoro e registro no histórico', 'Interval timer with audio cues and history logging', 'Cronómetro por intervalos con alertas y registro en historial')}
          />
        )}

        {onOpenImportRoutine && (
          <ActionSheetItem
            onClick={() => {
              setIsCreateSheetOpen(false);
              onOpenImportRoutine();
            }}
            icon={<QrCode className="w-4 h-4 text-sky-400" />}
            title={tr('Importar Ficha por Link / QR', 'Import Routine via Link / QR', 'Importar Rutina por Enlace / QR')}
            description={tr('Cole um link recebido para adicionar a ficha em 1 toque', 'Paste a shared link to add the routine in 1 tap', 'Pega un enlace recibido para añadir la rutina en 1 toque')}
          />
        )}
      </ActionSheet>

      {/* Painel expansível de geração */}
      <RoutineGeneratorPanel
        isOpen={isGeneratorOpen}
        onClose={onToggleGenerator}
        user={user}
        routinesCount={routinesCount}
        split={split}
        setSplit={setSplit}
        strategy={strategy}
        setStrategy={setStrategy}
        weeklyBudget={weeklyBudget}
        setWeeklyBudget={setWeeklyBudget}
        level={level}
        setLevel={setLevel}
        equip={equip}
        setEquip={setEquip}
        restSeconds={restSeconds}
        setRestSeconds={setRestSeconds}
        periodizationStrategy={periodizationStrategy}
        setPeriodizationStrategy={setPeriodizationStrategy}
        onOpenVolumeBudget={onOpenVolumeBudget}
        onExecuteGenerate={onExecuteGenerate}
        genSuccess={genSuccess}
      />

      {/* Barra de Busca e Filtros de Versão (Retrátil para economizar scroll) */}
      {showFiltersPanel && (
        <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-2.5 animate-fadeIn">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`${t.common.search}...`}
              className="w-full bg-[#0a101d] border border-slate-800 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-white cursor-pointer"
                aria-label={t.common.clearFilters}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setVersionFilter('all')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 border whitespace-nowrap shrink-0 ${
                  versionFilter === 'all'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                <History className="w-3 h-3" />
                <span>{t.common.all} ({routinesCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setVersionFilter('latest')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer border whitespace-nowrap shrink-0 ${
                  versionFilter === 'latest'
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                    : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
                title="Exibe apenas a versão mais recente de cada treino A/B/C"
              >
                Últimas Versões
              </button>

              {hasCustomRoutines && (
                <button
                  type="button"
                  onClick={() => setVersionFilter('custom')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer border whitespace-nowrap shrink-0 ${
                    versionFilter === 'custom'
                      ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                      : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  Personalizados
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Seletor de Modo de Visualização */}
              <div className="flex items-center bg-slate-900/90 p-0.5 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => onToggleViewMode('grid')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    viewMode === 'grid'
                      ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Exibir por abas / grade"
                >
                  <LayoutGrid className="w-3 h-3" />
                  <span>Abas</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleViewMode('carousel')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    viewMode === 'carousel'
                      ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Exibir treinos em carrossel horizontal deslizável"
                >
                  <GalleryHorizontal className="w-3 h-3" />
                  <span>Carrossel</span>
                </button>
              </div>

              {activeCardIdx >= 0 && (
                <button
                  type="button"
                  onClick={onScrollToActiveRoutine}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Ir para o treino ativo"
                >
                  <Target className="w-3 h-3" />
                  <span>Ir ao Ativo</span>
                </button>
              )}

              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                <strong className="text-slate-300">{filteredCount}</strong> de {routinesCount}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
