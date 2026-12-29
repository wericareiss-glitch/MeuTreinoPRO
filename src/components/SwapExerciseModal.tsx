/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useState, useEffect, useMemo, useDeferredValue, useCallback } from 'react';
import { Check, Plus, Dumbbell, Sparkles, Search, BookOpen } from 'lucide-react';
import { Exercise, EquipmentRequirement, MuscleGroup } from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { getStoredCustomExercises, normalizeSearchText } from '../utils/exerciseFilters';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../utils/i18n';
import { localizeExerciseName } from '../utils/exerciseLocalization';
import { BottomSheetModal } from './common/BottomSheetModal';
import { ModalHeader } from './common/ModalHeader';
import { blurOnEnterKey } from '../utils/mobileInput';
import { ExerciseGuideModal } from './ExerciseGuideModal';

interface SwapExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetItemIndex: number | null;
  currentExerciseId: string;
  muscleKey: string;
  equipmentFilter: EquipmentRequirement;
  onSelectExercise: (index: number, newExercise: Exercise) => void;
}

export const SwapExerciseModal: React.FC<SwapExerciseModalProps> = ({
  isOpen,
  onClose,
  targetItemIndex,
  currentExerciseId,
  muscleKey,
  equipmentFilter,
  onSelectExercise,
}) => {
  const { t, tr, language } = useI18n();
  const titleId = useId();
  const { currentUser, saveUserCustomExercise } = useAuth();
  const activeUserId = currentUser?.id || null;
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [customName, setCustomName] = useState('');
  const [customNotes, setCustomNotes] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [customProfile, setCustomProfile] = useState<'Alongamento' | 'Encurtamento' | 'Tensão Contínua'>('Alongamento');
  const [customEquip, setCustomEquip] = useState<'full_gym' | 'cables_free' | 'dumbbells_only'>('full_gym');
  const [customCategory, setCustomCategory] = useState<'compound' | 'isolation'>('compound');
  const [guideExercise, setGuideExercise] = useState<Exercise | null>(null);

  const handleClose = useCallback(() => {
    setIsCreatingNew(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    setIsCreatingNew(false);
    setSearchQuery('');
    setCustomName('');
    setCustomNotes('');
    setCustomError(null);
    setCustomCategory('compound');
    setGuideExercise(null);
  }, [isOpen, targetItemIndex, muscleKey]);

  const muscleList = useMemo(() => {
    if (!isOpen) return [];
    const dbList = EXERCISE_DATABASE[muscleKey as keyof typeof EXERCISE_DATABASE] || [];
    const profileCustom = (currentUser?.customExercises || []).filter((ex) => ex.muscleKey === muscleKey);
    const customList = getStoredCustomExercises(activeUserId).filter((ex) => ex.muscleKey === muscleKey);
    const seen = new Set<string>();
    const combined: Exercise[] = [];
    for (const ex of [...profileCustom, ...customList, ...dbList]) {
      if (!ex) continue;
      const key = `${ex.id}::${(ex.name || '').toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(ex);
      }
    }
    return combined;
  }, [muscleKey, isOpen, activeUserId, currentUser?.customExercises]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  // Filter options by equipment (guards custom/imported exercises missing equip array)
  const baseList = useMemo(() => {
    const filteredExercises = muscleList.filter((ex) => {
      const equipList = Array.isArray(ex.equip) ? ex.equip : [];
      if (equipmentFilter === 'dumbbells_only') return equipList.includes('dumbbells_only');
      if (equipmentFilter === 'cables_free') {
        return equipList.includes('dumbbells_only') || equipList.includes('cables_free');
      }
      return true;
    });
    return filteredExercises.length > 0 ? filteredExercises : muscleList;
  }, [muscleList, equipmentFilter]);

  const displayList = useMemo(() => {
    const cleanSearch = normalizeSearchText(deferredSearchQuery.trim());
    if (!cleanSearch) return baseList;
    return baseList.filter(
      (ex) =>
        normalizeSearchText(ex.name).includes(cleanSearch) ||
        normalizeSearchText(localizeExerciseName(ex.name, language)).includes(cleanSearch) ||
        normalizeSearchText(ex.category).includes(cleanSearch) ||
        normalizeSearchText(ex.target).includes(cleanSearch) ||
        normalizeSearchText(ex.profile).includes(cleanSearch)
    );
  }, [baseList, deferredSearchQuery, language]);

  if (!isOpen || targetItemIndex === null) return null;

  const muscleName =
    t.muscles[muscleKey as MuscleGroup] ||
    MUSCLE_NAMES[muscleKey as keyof typeof MUSCLE_NAMES] ||
    muscleKey;

  const handleCreateAndSelectCustomExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = customName.trim();
    if (!trimmedName) return;

    const normalizedName = trimmedName.toLowerCase();
    const duplicate = muscleList.find((ex) => (ex.name || '').trim().toLowerCase() === normalizedName);
    if (duplicate) {
      setCustomError(
        tr(
          `Já existe um exercício chamado "${duplicate.name}" neste grupamento. Selecione-o na lista abaixo.`,
          `An exercise named "${duplicate.name}" already exists in this muscle group. Select it from the list below.`,
          `Ya existe un ejercicio llamado "${duplicate.name}" en este grupo muscular. Selecciónalo en la lista.`
        )
      );
      return;
    }

    setCustomError(null);
    const equipList: EquipmentRequirement[] =
      customEquip === 'dumbbells_only'
        ? ['full_gym', 'cables_free', 'dumbbells_only']
        : customEquip === 'cables_free'
        ? ['full_gym', 'cables_free']
        : ['full_gym'];

    const trimmedNotes = customNotes.trim();
    const newEx: Exercise = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: trimmedName,
      muscleKey: muscleKey as MuscleGroup,
      target: muscleName,
      bio: tr(
        'Exercício personalizado adicionado pelo atleta.',
        'Custom exercise added by the athlete.',
        'Ejercicio personalizado añadido por el atleta.'
      ),
      cue:
        trimmedNotes ||
        tr(
          'Mantenha cadência controlada e amplitude completa com segurança.',
          'Maintain controlled tempo and full range of motion safely.',
          'Mantén una cadencia controlada y un rango de movimiento completo con seguridad.'
        ),
      notes: trimmedNotes || undefined,
      isCustom: true,
      profile: customProfile,
      stability: customCategory === 'compound' ? 'Média' : 'Alta',
      equip: equipList,
      category: customCategory,
    };

    saveUserCustomExercise(newEx);

    onSelectExercise(targetItemIndex, newEx);
    setIsCreatingNew(false);
    setCustomName('');
    setCustomNotes('');
    setCustomError(null);
    onClose();
  };

  const hasUnsavedCustomDraft =
    isCreatingNew && (customName.trim().length > 0 || customNotes.trim().length > 0);

  return (
    <>
      <BottomSheetModal
        isOpen={isOpen && targetItemIndex !== null}
        onClose={handleClose}
        labelledBy={titleId}
        overlayClassName="bg-black/88 sm:bg-black/80 sm:backdrop-blur-sm"
        dragHandleClassName="bg-[#0b1220]"
        trapFocusActive={!guideExercise}
        closeOnBackdropClick={!hasUnsavedCustomDraft}
      >
        <ModalHeader
          titleId={titleId}
          title={tr('Trocar Exercício', 'Swap Exercise', 'Cambiar Ejercicio')}
          subtitle={`${tr('Grupamento', 'Muscle Group', 'Grupo Muscular')}: ${muscleName}`}
          icon={<Dumbbell className="w-5 h-5" />}
          closeLabel={t.common.close}
          onClose={() => {
            setIsCreatingNew(false);
            onClose();
          }}
        />

        {/* Content Area */}
        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain space-y-3 flex-1">
          {/* Botão de Criação de Exercício Personalizado */}
          {!isCreatingNew ? (
            <button
              type="button"
              onClick={() => setIsCreatingNew(true)}
              className="w-full min-h-[44px] py-2.5 px-3.5 rounded-2xl border border-dashed border-emerald-500/50 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2 transition-[background-color,border-color,color,transform,opacity] cursor-pointer shadow-sm active:scale-[0.98] touch-manipulation"
            >
              <Plus className="w-4 h-4 text-emerald-400" />
              <span>
                {tr(
                  `Criar Novo Exercício para ${muscleName}`,
                  `Create New Exercise for ${muscleName}`,
                  `Crear Nuevo Ejercicio para ${muscleName}`
                )}
              </span>
            </button>
          ) : (
            <form onSubmit={handleCreateAndSelectCustomExercise} className="bg-[#0b1220] p-4 rounded-2xl border border-emerald-500/40 space-y-3 animate-fadeIn">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{tr(`Novo Exercício para ${muscleName}`, `New Exercise for ${muscleName}`, `Nuevo Ejercicio para ${muscleName}`)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsCreatingNew(false)}
                  className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2 -mr-2 rounded-xl text-xs sm:text-[11px] font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                >
                  {t.common.cancel}
                </button>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">
                  {tr('Nome do Exercício *', 'Exercise Name *', 'Nombre del Ejercicio *')}
                </label>
                <input
                  type="text"
                  enterKeyHint="next"
                  required
                  placeholder={tr('Ex: Supino Inclinado com Halteres (Banco 30°)', 'E.g. Incline Dumbbell Press (30° Bench)', 'Ej: Press Inclinado con Mancuernas (Banco 30°)')}
                  value={customName}
                  onChange={(e) => {
                    setCustomName(e.target.value);
                    if (customError) setCustomError(null);
                  }}
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-bold text-white focus:outline-none focus:border-emerald-500"
                />
                {customError && (
                  <p className="text-[11px] text-amber-300 font-semibold mt-1.5">
                    {customError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="text-xs font-medium text-slate-400 block mb-1">
                    {tr('Tipo', 'Type', 'Tipo')}
                  </label>
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as 'compound' | 'isolation')}
                    className="w-full min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="compound">{tr('Composto (Multiarticular)', 'Compound (Multi-joint)', 'Compuesto (Multiarticular)')}</option>
                    <option value="isolation">{tr('Isolador (Monoarticular)', 'Isolation (Single-joint)', 'Aislamiento (Monoarticular)')}</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-400 block mb-1">
                    {tr('Perfil', 'Profile', 'Perfil')}
                  </label>
                  <select
                    value={customProfile}
                    onChange={(e) => setCustomProfile(e.target.value as 'Alongamento' | 'Encurtamento' | 'Tensão Contínua')}
                    className="w-full min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="Alongamento">{tr('Alongamento (Pico excêntrico)', 'Lengthened (Eccentric peak)', 'Estiramiento (Pico excéntrico)')}</option>
                    <option value="Encurtamento">{tr('Encurtamento (Pico concêntrico)', 'Shortened (Concentric peak)', 'Acortamiento (Pico concéntrico)')}</option>
                    <option value="Tensão Contínua">{tr('Tensão Contínua (Cabos)', 'Constant Tension (Cables)', 'Tensión Continua (Cables)')}</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-400 block mb-1">
                    {tr('Equipamento', 'Equipment', 'Equipo')}
                  </label>
                  <select
                    value={customEquip}
                    onChange={(e) => setCustomEquip(e.target.value as EquipmentRequirement)}
                    className="w-full min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="full_gym">{tr('Academia Completa', 'Full Gym', 'Gimnasio Completo')}</option>
                    <option value="cables_free">{tr('Cabos & Halteres', 'Cables & Free Weights', 'Cables y Mancuernas')}</option>
                    <option value="dumbbells_only">{tr('Apenas Halteres', 'Dumbbells Only', 'Solo Mancuernas')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">
                  {tr('Notas da máquina / ajuste (opcional)', 'Machine setup notes (optional)', 'Notas de máquina / ajuste (opcional)')}
                </label>
                <input
                  type="text"
                  enterKeyHint="done"
                  maxLength={300}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  placeholder={tr('Ex: Banco furo 3, pegada neutra...', 'E.g. Seat notch 3, neutral grip...', 'Ej: Asiento punto 3, agarre neutro...')}
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-[background-color,border-color,color,transform,opacity] cursor-pointer touch-manipulation"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>{tr('Salvar e Selecionar no Treino', 'Save & Select for Workout', 'Guardar y Seleccionar')}</span>
              </button>
            </form>
          )}

          {/* Busca Rápida no Catálogo */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              enterKeyHint="search"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={blurOnEnterKey}
              placeholder={tr(
                `Buscar entre ${baseList.length} exercícios de ${muscleName}...`,
                `Search ${baseList.length} ${muscleName} exercises...`,
                `Buscar entre ${baseList.length} ejercicios de ${muscleName}...`
              )}
              className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0a101d] border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Lista de Exercícios Existentes */}
          <div className="space-y-2">
            {displayList.length === 0 ? (
              <div className="py-8 px-4 rounded-2xl bg-[#0b1220] border border-slate-800/80 text-center space-y-2.5">
                <Dumbbell className="w-7 h-7 mx-auto text-slate-600" />
                <p className="text-xs font-semibold text-slate-300">
                  {tr(
                    `Nenhum exercício encontrado para "${searchQuery.trim()}".`,
                    `No exercises found for "${searchQuery.trim()}".`,
                    `No se encontraron ejercicios para "${searchQuery.trim()}".`
                  )}
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer active:scale-95 touch-manipulation"
                    >
                      {tr('Limpar busca', 'Clear search', 'Limpiar búsqueda')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCustomName(searchQuery.trim());
                      setCustomError(null);
                      setIsCreatingNew(true);
                    }}
                    className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {tr('Criar exercício', 'Create exercise', 'Crear ejercicio')}
                  </button>
                </div>
              </div>
            ) : (
              displayList.map((exercise) => {
                const isSelected = exercise.id === currentExerciseId;
                const displayName = localizeExerciseName(exercise.name, language);

                return (
                  <div
                    key={exercise.id}
                    className={`cv-list-item p-2 rounded-2xl border transition-[background-color,border-color,color,transform,opacity] flex items-center justify-between gap-2 touch-manipulation ${
                      isSelected
                        ? 'bg-emerald-500/10 border-emerald-500/40 ring-1 ring-emerald-500/30'
                        : 'bg-[#0d1424] border-slate-800/80 hover:border-slate-700 hover:bg-[#111a2f]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectExercise(targetItemIndex, exercise);
                        onClose();
                      }}
                      className="flex-1 min-w-0 p-1 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-xl active:scale-[0.99]"
                    >
                      <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                        {displayName}
                      </h4>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[11px] text-slate-400">
                        <span className="font-semibold text-emerald-400">
                          {exercise.isCustom ? tr('Meu exercício', 'My exercise', 'Mi ejercicio') : exercise.profile}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-slate-300">
                          {exercise.category === 'compound'
                            ? tr('Composto', 'Compound', 'Compuesto')
                            : exercise.category === 'isolation'
                            ? tr('Isolador', 'Isolation', 'Aislamiento')
                            : exercise.category || tr('Exercício', 'Exercise', 'Ejercicio')}
                        </span>
                        {(exercise.notes || exercise.target) && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="truncate">{exercise.notes || exercise.target}</span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0 pr-1">
                      <button
                        type="button"
                        onClick={() => setGuideExercise(exercise)}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-400 hover:text-emerald-400 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
                        title={tr('Ver mapa muscular e execução', 'View muscle map & execution', 'Ver mapa muscular y ejecución')}
                        aria-label={tr(`Ver mapa muscular de ${displayName}`, `View muscle map for ${displayName}`, `Ver mapa muscular de ${displayName}`)}
                      >
                        <BookOpen className="w-4 h-4" />
                      </button>

                      {isSelected && (
                        <div className="p-1 rounded-full bg-emerald-500 text-slate-950 shrink-0">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </BottomSheetModal>

      <ExerciseGuideModal
        exercise={guideExercise}
        isOpen={Boolean(guideExercise)}
        onClose={() => setGuideExercise(null)}
      />
    </>
  );
};
