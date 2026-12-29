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
  LayoutGrid,
  GalleryHorizontal,
  SlidersHorizontal,
  Plus,
  Flame,
  QrCode,
} from 'lucide-react';
import {
  UserProfile,
  SplitOption,
  StrategyOption,
  LevelOption,
  EquipmentRequirement,
  FocusOption,
  PeriodizationStrategy,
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
    <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl bg-[#0e1628] border border-slate-800/80 shadow-sm w-full max-w-full min-w-0">
      <div className="flex items-center justify-between gap-2.5">
        <h1 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight truncate">
          {t.workout.routinesTitle}
        </h1>

        {/* Ações unificadas (Mobile e Desktop): apenas Filtrar + Novo Treino */}
        <div className="flex items-center gap-2 shrink-0">
          {routinesCount > 1 && (
            <button
              type="button"
              onClick={() => setIsFiltersOpen((prev) => !prev)}
              aria-expanded={showFiltersPanel}
              aria-label={tr('Buscar e filtrar treinos', 'Search and filter workouts', 'Buscar y filtrar entrenos')}
              title={tr('Buscar e filtrar treinos', 'Search and filter workouts', 'Buscar y filtrar entrenos')}
              className={`min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] px-2.5 sm:px-3.5 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 active:scale-95 touch-manipulation ${
                showFiltersPanel
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-[#090f1d] text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline">{tr('Filtrar', 'Filter', 'Filtrar')}</span>
              {hasActiveFilter && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
              )}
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
            className={`min-h-[44px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 touch-manipulation ${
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
                <span className="sm:hidden">{tr('Novo', 'New', 'Nuevo')}</span>
                <span className="hidden sm:inline">{tr('Novo Treino', 'New Workout', 'Nuevo Entreno')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* ActionSheet Unificado (Mobile & Desktop) para criar, gerar, HIIT ou importar sem poluir o topo */}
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
            icon={<QrCode className="w-4 h-4 text-slate-300" />}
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
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              enterKeyHint="search"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`${t.common.search}...`}
              className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0a101d] border border-slate-800 rounded-xl pl-9 pr-11 py-2 text-base sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-0.5 sm:right-1.5 top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-xl sm:rounded-lg text-slate-400 hover:text-white cursor-pointer active:scale-95 touch-manipulation"
                aria-label={t.common.clearFilters}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            {/* Linha 1 Mobile: Filtros de versão em trilha horizontal protegida contra gesto lateral */}
            <div className="flex items-center gap-1.5 overflow-x-auto overscroll-x-contain no-scrollbar py-0.5 pr-5 sm:pr-0 h-scroll-snap h-scroll-fade scroll-px-1">
              <button
                type="button"
                onClick={() => setVersionFilter('all')}
                className={`min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 border whitespace-nowrap shrink-0 snap-start active:scale-95 touch-manipulation ${
                  versionFilter === 'all'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>{t.common.all} ({routinesCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setVersionFilter('latest')}
                className={`min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer border whitespace-nowrap shrink-0 snap-start active:scale-95 touch-manipulation ${
                  versionFilter === 'latest'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
                title={tr('Exibe apenas a versão mais recente de cada treino A/B/C', 'Shows only the latest version of each A/B/C workout', 'Muestra solo la versión más reciente de cada entreno A/B/C')}
              >
                {tr('Últimas Versões', 'Latest Versions', 'Últimas Versiones')}
              </button>

              {hasCustomRoutines && (
                <button
                  type="button"
                  onClick={() => setVersionFilter('custom')}
                  className={`min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer border whitespace-nowrap shrink-0 snap-start active:scale-95 touch-manipulation ${
                    versionFilter === 'custom'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {tr('Personalizados', 'Custom', 'Personalizados')}
                </button>
              )}
            </div>

            {/* Linha 2 Mobile: Modo de exibição + Ir ao Ativo + Limpar/Contagem */}
            <div className="flex items-center justify-between sm:justify-end gap-2">
              <div className="relative grid grid-cols-2 items-center bg-slate-900/90 p-0.5 rounded-xl border border-slate-800">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-xl sm:rounded-lg bg-emerald-500 shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform"
                  style={{
                    transform: viewMode === 'carousel' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => onToggleViewMode('grid')}
                  className={`relative z-10 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.97] touch-manipulation ${
                    viewMode === 'grid'
                      ? 'text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title={tr('Exibir por abas / grade', 'Display as tabs / grid', 'Mostrar por pestañas / cuadrícula')}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>{tr('Abas', 'Tabs', 'Pestañas')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleViewMode('carousel')}
                  className={`relative z-10 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.97] touch-manipulation ${
                    viewMode === 'carousel'
                      ? 'text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title={tr('Exibir treinos em carrossel horizontal deslizável', 'Display routines in horizontal carousel', 'Mostrar rutinas en carrusel horizontal')}
                >
                  <GalleryHorizontal className="w-3.5 h-3.5" />
                  <span>{tr('Carrossel', 'Carousel', 'Carrusel')}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeCardIdx >= 0 && (
                  <button
                    type="button"
                    onClick={onScrollToActiveRoutine}
                    className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 active:scale-95 touch-manipulation"
                    title={tr('Ir para o treino ativo', 'Jump to active workout', 'Ir al entreno activo')}
                  >
                    <Target className="w-3.5 h-3.5" />
                    <span>{tr('Ativo', 'Active', 'Activo')}</span>
                  </button>
                )}

                {hasActiveFilter ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setVersionFilter('all');
                      setIsFiltersOpen(false);
                    }}
                    className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/80 border border-slate-700/70 transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation"
                  >
                    {tr('Limpar', 'Clear', 'Limpiar')}
                  </button>
                ) : (
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    <strong className="text-slate-300">{filteredCount}</strong>/{routinesCount}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
