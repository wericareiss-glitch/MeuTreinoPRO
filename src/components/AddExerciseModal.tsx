/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useState, useEffect, useMemo, useDeferredValue } from 'react';
import { Plus, Search, BookOpen } from 'lucide-react';
import { EquipmentRequirement, Exercise, MuscleGroup, PeriodizationStrategy, WorkoutItem } from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { ALL_MUSCLE_GROUPS } from '../utils/auth';
import { getStoredCustomExercises, normalizeSearchText } from '../utils/exerciseFilters';
import { useI18n } from '../utils/i18n';
import { useAuth } from '../contexts/AuthContext';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ModalHeader } from './common/ModalHeader';
import { blurOnEnterKey, selectInputOnFocus, preserveFocusSelectionOnMouseUp } from '../utils/mobileInput';
import { ExerciseGuideModal } from './ExerciseGuideModal';

interface AddExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddExercise: (item: WorkoutItem) => void;
  periodizationStrategy?: PeriodizationStrategy;
  defaultRestSeconds?: number;
}

export const AddExerciseModal: React.FC<AddExerciseModalProps> = ({
  isOpen,
  onClose,
  onAddExercise,
  periodizationStrategy = 'hypertrophy',
  defaultRestSeconds = 90,
}) => {
  const { t, tr } = useI18n();
  const titleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const { currentUser, saveUserCustomExercise } = useAuth();
  const activeUserId = currentUser?.id;
  const resolvedDefaultReps =
    periodizationStrategy === 'strength'
      ? '3 a 5'
      : periodizationStrategy === 'metabolic'
      ? '15 a 20'
      : '8 a 12';
  const resolvedDefaultRest =
    typeof defaultRestSeconds === 'number' && Number.isFinite(defaultRestSeconds)
      ? Math.min(600, Math.max(10, Math.round(defaultRestSeconds)))
      : 90;

  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroup | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [guideExercise, setGuideExercise] = useState<Exercise | null>(null);

  // Custom exercise form
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState<MuscleGroup>('chest');
  const [customCategory, setCustomCategory] = useState('Halter');
  const [customSets, setCustomSets] = useState('3');
  const [customReps, setCustomReps] = useState(resolvedDefaultReps);
  const [customRest, setCustomRest] = useState(String(resolvedDefaultRest));
  const [customNotes, setCustomNotes] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedMuscle('all');
      setSearchQuery('');
      setIsCustomMode(false);
      setGuideExercise(null);
      setCustomName('');
      setCustomMuscle('chest');
      setCustomCategory('Halter');
      setCustomSets('3');
      setCustomReps(resolvedDefaultReps);
      setCustomRest(String(resolvedDefaultRest));
      setCustomNotes('');
    }
  }, [isOpen, resolvedDefaultReps, resolvedDefaultRest]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (guideExercise) return;
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, guideExercise]);

  // Flatten and deduplicate all exercises from custom storage + built-in database only when modal opens
  const allExercises = useMemo(() => {
    if (!isOpen) return [];
    const seenIds = new Set<string>();
    const list: Exercise[] = [];
    const pushUnique = (ex: Exercise) => {
      if (!ex?.id || seenIds.has(ex.id)) return;
      seenIds.add(ex.id);
      list.push(ex);
    };
    getStoredCustomExercises(activeUserId).forEach(pushUnique);
    ALL_MUSCLE_GROUPS.forEach((m) => {
      (EXERCISE_DATABASE[m] || []).forEach(pushUnique);
    });
    return list;
  }, [isOpen, activeUserId, currentUser?.customExercises]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  if (!isOpen) return null;

  const normalizedQuery = normalizeSearchText(deferredSearchQuery.trim());
  const filteredExercises = allExercises.filter((ex) => {
    const matchesMuscle = selectedMuscle === 'all' || ex.muscleKey === selectedMuscle;
    const muscleLabel = normalizeSearchText(t.muscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey] || ex.muscleKey || '');
    const rawMuscleLabel = normalizeSearchText(MUSCLE_NAMES[ex.muscleKey] || '');
    const matchesSearch =
      normalizedQuery === '' ||
      normalizeSearchText(ex.name).includes(normalizedQuery) ||
      normalizeSearchText(ex.target).includes(normalizedQuery) ||
      normalizeSearchText(ex.notes).includes(normalizedQuery) ||
      muscleLabel.includes(normalizedQuery) ||
      rawMuscleLabel.includes(normalizedQuery);
    return matchesMuscle && matchesSearch;
  });

  const handleSelectPredefined = (ex: Exercise) => {
    const uid = Math.random().toString(36).slice(2, 7);
    const newItem: WorkoutItem = {
      id: `${ex.muscleKey}_${ex.id}_${Date.now()}_${uid}`,
      muscleKey: ex.muscleKey,
      exercise: ex,
      sets: 3,
      reps: resolvedDefaultReps,
      rest: resolvedDefaultRest,
      tagRole: 'Personalizado',
    };
    onAddExercise(newItem);
    onClose();
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;

    const equipList: EquipmentRequirement[] =
      customCategory === 'Máquina'
        ? ['full_gym']
        : customCategory === 'Cabo' || customCategory === 'Barra'
        ? ['full_gym', 'cables_free']
        : ['full_gym', 'cables_free', 'dumbbells_only'];

    const uid = Math.random().toString(36).slice(2, 7);
    const trimmedNotes = customNotes.trim();
    const customEx: Exercise = {
      id: `custom_${Date.now()}_${uid}`,
      name: customName.trim(),
      category: customCategory,
      muscleKey: customMuscle,
      equip: equipList,
      profile: 'Personalizado',
      stability: customCategory === 'Máquina' ? 'Máxima' : 'Alta',
      target: t.muscles[customMuscle] || MUSCLE_NAMES[customMuscle],
      bio: tr(
        'Exercício personalizado adicionado pelo atleta.',
        'Custom exercise added by the athlete.',
        'Ejercicio personalizado añadido por el atleta.'
      ),
      cue:
        trimmedNotes ||
        tr(
          'Mantenha a postura controlada e respeite a cadência de 3 segundos na fase excêntrica.',
          'Keep controlled posture and respect a 3-second eccentric tempo.',
          'Mantén una postura controlada y respeta una cadencia excéntrica de 3 segundos.'
        ),
      notes: trimmedNotes || undefined,
      isCustom: true,
    };
    saveUserCustomExercise(customEx);

    const parsedSets = parseInt(customSets, 10);
    const parsedRest = parseInt(customRest, 10);
    const safeSets = Number.isFinite(parsedSets) ? Math.min(20, Math.max(1, parsedSets)) : 3;
    const safeRest = Number.isFinite(parsedRest) ? Math.min(600, Math.max(10, parsedRest)) : resolvedDefaultRest;

    const newItem: WorkoutItem = {
      id: `${customMuscle}_${customEx.id}_${Date.now()}_${uid}`,
      muscleKey: customMuscle,
      exercise: customEx,
      sets: safeSets,
      reps: customReps.trim() || resolvedDefaultReps,
      rest: safeRest,
      tagRole: 'Atleta Custom',
    };

    onAddExercise(newItem);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/90 sm:bg-black/85 sm:backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[90dvh] flex flex-col shadow-2xl relative overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <ModalDragHandle {...dragHandleProps} className="bg-[#0b1220]" />

        <ModalHeader
          titleId={titleId}
          title={tr('Adicionar Exercício ao Treino', 'Add Exercise to Workout', 'Añadir Ejercicio al Entreno')}
          subtitle={tr('Escolha da lista ou crie seu próprio exercício', 'Choose from the catalog or create your own', 'Elige de la lista o crea tu propio ejercicio')}
          icon={<Plus className="w-5 h-5" />}
          closeLabel={t.common.close}
          onClose={onClose}
        />

        {/* Toggle Mode */}
        <div className="px-5 pt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCustomMode(false)}
            className={`flex-1 min-h-[44px] sm:min-h-[40px] py-2 text-xs font-bold rounded-xl border transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation ${
              !isCustomMode
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-[#0b1220] border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {tr('Da Lista de Exercícios', 'From Exercise Catalog', 'De la Lista de Ejercicios')}
          </button>
          <button
            type="button"
            onClick={() => setIsCustomMode(true)}
            className={`flex-1 min-h-[44px] sm:min-h-[40px] py-2 text-xs font-bold rounded-xl border transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation ${
              isCustomMode
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-[#0b1220] border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {tr('Criar Exercício Personalizado', 'Create Custom Exercise', 'Crear Ejercicio Personalizado')}
          </button>
        </div>

        {/* Content */}
        {!isCustomMode ? (
          <div className="p-5 flex flex-col flex-1 overflow-hidden space-y-3">
            {/* Search & Muscle Filters */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                enterKeyHint="search"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder={tr('Buscar por nome ou músculo...', 'Search by name or muscle...', 'Buscar por nombre o músculo...')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={blurOnEnterKey}
                className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0b1220] border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Muscle Pill Filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto overscroll-x-contain pb-1.5 pr-5 text-xs no-scrollbar h-scroll-snap h-scroll-fade">
              <button
                type="button"
                onClick={() => setSelectedMuscle('all')}
                className={`snap-start min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-xl sm:rounded-lg font-medium whitespace-nowrap text-xs transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation ${
                  selectedMuscle === 'all'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'bg-[#0b1220] text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {tr('Todos', 'All', 'Todos')}
              </button>
              {ALL_MUSCLE_GROUPS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMuscle(m)}
                  className={`snap-start min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-xl sm:rounded-lg font-medium whitespace-nowrap text-xs transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation ${
                    selectedMuscle === m
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'bg-[#0b1220] text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {t.muscles[m] || MUSCLE_NAMES[m]}
                </button>
              ))}
            </div>

            {/* List */}
            <div className="overflow-y-auto overscroll-contain space-y-2 flex-1 pr-1">
              {filteredExercises.length === 0 ? (
                <div className="py-10 px-4 text-center rounded-2xl bg-[#0b1220] border border-slate-800/80 space-y-2.5">
                  <p className="text-xs font-bold text-slate-300">
                    {tr(
                      'Nenhum exercício encontrado para esse filtro.',
                      'No exercises found matching this filter.',
                      'No se encontraron ejercicios para este filtro.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedMuscle('all');
                    }}
                    className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl sm:rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {tr('Limpar filtros', 'Clear filters', 'Limpiar filtros')}
                  </button>
                </div>
              ) : (
                filteredExercises.map((ex) => (
                  <div
                    key={ex.id}
                    onClick={() => handleSelectPredefined(ex)}
                    className="cv-list-item p-3 rounded-xl bg-[#0b1220] border border-slate-800 hover:border-emerald-500/40 hover:bg-[#101b31] transition-[background-color,border-color,color,transform,opacity] cursor-pointer flex items-center justify-between gap-3 group active:scale-[0.99] touch-manipulation"
                  >
                    <div className="flex-1 truncate">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[11px] font-bold uppercase text-emerald-400">
                          {t.muscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey]}
                        </span>
                        <span className="text-[11px] text-slate-400 font-medium">
                          · {ex.isCustom ? tr('Meu exercício', 'My exercise', 'Mi ejercicio') : ex.profile}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors truncate block">
                        {ex.name}
                      </span>
                      <span className="text-[11px] text-slate-400 truncate block">
                        {ex.notes || ex.target}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setGuideExercise(ex);
                        }}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl sm:rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
                        title={tr('Ver mapa muscular e execução', 'View muscle map & execution', 'Ver mapa muscular y ejecución')}
                        aria-label={tr(`Ver mapa muscular de ${ex.name}`, `View muscle map for ${ex.name}`, `Ver mapa muscular de ${ex.name}`)}
                      >
                        <BookOpen className="w-4 h-4" />
                      </button>

                      <div className="w-9 h-9 flex items-center justify-center rounded-lg bg-slate-800 group-hover:bg-emerald-500 group-hover:text-slate-950 text-slate-400 transition-colors shrink-0">
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          /* Custom Exercise Form */
          <form onSubmit={handleCreateCustom} className="p-5 space-y-3 overflow-y-auto overscroll-contain flex-1">
            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1">
                {tr('Nome do Exercício', 'Exercise Name', 'Nombre del Ejercicio')}
              </label>
              <input
                type="text"
                required
                enterKeyHint="next"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={tr('Ex: Crucifixo Inclinado no Cabo', 'E.g. Incline Cable Fly', 'Ej: Aperturas Inclinadas en Polea')}
                className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  {tr('Grupamento Muscular', 'Muscle Group', 'Grupo Muscular')}
                </label>
                <select
                  value={customMuscle}
                  onChange={(e) => setCustomMuscle(e.target.value as MuscleGroup)}
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  {ALL_MUSCLE_GROUPS.map((m) => (
                    <option key={m} value={m}>
                      {t.muscles[m] || MUSCLE_NAMES[m]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  {tr('Equipamento / Tipo', 'Equipment / Type', 'Equipo / Tipo')}
                </label>
                <select
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="Halter">{tr('Halteres', 'Dumbbells', 'Mancuernas')}</option>
                  <option value="Cabo">{tr('Polia / Cabos', 'Cables / Pulley', 'Polea / Cables')}</option>
                  <option value="Máquina">{tr('Máquina Guiada', 'Machine', 'Máquina Guiada')}</option>
                  <option value="Barra">{tr('Barra Livre', 'Barbell', 'Barra Libre')}</option>
                  <option value="Peso Corporal">{tr('Calistenia / Corporal', 'Bodyweight', 'Peso Corporal')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  {tr('Séries', 'Sets', 'Series')}
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  enterKeyHint="next"
                  min="1"
                  max="20"
                  value={customSets}
                  onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                  onMouseUp={preserveFocusSelectionOnMouseUp}
                  onChange={(e) => setCustomSets(e.target.value)}
                  onBlur={() => {
                    const parsed = parseInt(customSets, 10);
                    setCustomSets(String(Number.isFinite(parsed) ? Math.min(20, Math.max(1, parsed)) : 3));
                  }}
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-2 py-2 text-center text-[16px] sm:text-xs font-mono tabular-nums font-bold text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  {tr('Faixa de Reps', 'Rep Range', 'Rango de Reps')}
                </label>
                <input
                  type="text"
                  enterKeyHint="next"
                  value={customReps}
                  onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                  onMouseUp={preserveFocusSelectionOnMouseUp}
                  onChange={(e) => setCustomReps(e.target.value)}
                  placeholder="8-10"
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-2 py-2 text-center text-[16px] sm:text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  {tr('Descanso (s)', 'Rest (s)', 'Descanso (s)')}
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  enterKeyHint="next"
                  min="10"
                  max="600"
                  step="15"
                  value={customRest}
                  onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                  onMouseUp={preserveFocusSelectionOnMouseUp}
                  onChange={(e) => setCustomRest(e.target.value)}
                  onBlur={() => {
                    const parsed = parseInt(customRest, 10);
                    setCustomRest(String(Number.isFinite(parsed) ? Math.min(600, Math.max(10, parsed)) : 90));
                  }}
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-2 py-2 text-center text-[16px] sm:text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1">
                {tr('Notas de ajuste / execução (opcional)', 'Setup / execution notes (optional)', 'Notas de ajuste / ejecución (opcional)')}
              </label>
              <input
                type="text"
                maxLength={300}
                enterKeyHint="done"
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder={tr('Ex: Banco no furo 3, pegada neutra...', 'E.g. Seat notch 3, neutral grip...', 'Ej: Asiento punto 3, agarre neutro...')}
                className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] mt-4 py-2.5 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/20 cursor-pointer active:scale-[0.98] touch-manipulation"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{tr('Salvar e Inserir no Treino', 'Save & Add to Workout', 'Guardar y Añadir al Entreno')}</span>
            </button>
          </form>
        )}
      </div>
      <ExerciseGuideModal
        exercise={guideExercise}
        isOpen={Boolean(guideExercise)}
        onClose={() => setGuideExercise(null)}
      />
    </div>
  );
};
