/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useId, useMemo, useState } from 'react';
import { Dumbbell, Plus, Pencil, Trash2, Search, Check, StickyNote } from 'lucide-react';
import { EquipmentRequirement, Exercise, MuscleGroup } from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { ALL_MUSCLE_GROUPS } from '../utils/auth';
import { getStoredCustomExercises, normalizeSearchText } from '../utils/customExercisesStorage';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../utils/i18n';
import { BottomSheetModal } from './common/BottomSheetModal';
import { ModalHeader } from './common/ModalHeader';
import { blurOnEnterKey } from '../utils/mobileInput';

interface CustomExercisesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectExercise?: (exercise: Exercise) => void;
}

const CATEGORY_OPTIONS = [
  { value: 'Máquina', pt: 'Máquina Guiada', en: 'Machine', es: 'Máquina Guiada' },
  { value: 'Halter', pt: 'Halteres', en: 'Dumbbells', es: 'Mancuernas' },
  { value: 'Barra', pt: 'Barra Livre', en: 'Barbell', es: 'Barra Libre' },
  { value: 'Cabo', pt: 'Polia / Cabos', en: 'Cables / Pulley', es: 'Polea / Cables' },
  { value: 'Peso Corporal', pt: 'Peso Corporal', en: 'Bodyweight', es: 'Peso Corporal' },
];

function inferEquipFromCategory(category: string): EquipmentRequirement[] {
  if (category === 'Máquina') return ['full_gym'];
  if (category === 'Cabo' || category === 'Barra') return ['full_gym', 'cables_free'];
  return ['full_gym', 'cables_free', 'dumbbells_only'];
}

export const CustomExercisesModal: React.FC<CustomExercisesModalProps> = ({
  isOpen,
  onClose,
  onSelectExercise,
}) => {
  const { t, tr } = useI18n();
  const titleId = useId();
  const { currentUser, saveUserCustomExercise, removeUserCustomExercise } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [muscleKey, setMuscleKey] = useState<MuscleGroup>('chest');
  const [category, setCategory] = useState('Máquina');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [exercises, setExercises] = useState<Exercise[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    setIsFormOpen(false);
    setEditingId(null);
    setConfirmDeleteId(null);
    setFormError(null);
  }, [isOpen, currentUser?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const stored = getStoredCustomExercises(currentUser?.id);
    setExercises(stored);
  }, [isOpen, currentUser?.id, currentUser?.customExercises]);

  const filteredExercises = useMemo(() => {
    const q = normalizeSearchText(searchQuery.trim());
    if (!q) return exercises;
    return exercises.filter((ex) => {
      const mLabel = normalizeSearchText(t.muscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey] || '');
      return (
        normalizeSearchText(ex.name).includes(q) ||
        normalizeSearchText(ex.category).includes(q) ||
        normalizeSearchText(ex.notes).includes(q) ||
        mLabel.includes(q)
      );
    });
  }, [exercises, searchQuery, t.muscles]);

  if (!isOpen) return null;

  const openCreateForm = () => {
    setEditingId(null);
    setName('');
    setMuscleKey('chest');
    setCategory('Máquina');
    setNotes('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditForm = (ex: Exercise) => {
    setEditingId(ex.id);
    setName(ex.name);
    setMuscleKey(ex.muscleKey);
    setCategory(CATEGORY_OPTIONS.some((c) => c.value === ex.category) ? ex.category : 'Máquina');
    setNotes(ex.notes || '');
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError(tr('Digite o nome do exercício.', 'Enter the exercise name.', 'Ingresa el nombre del ejercicio.'));
      return;
    }

    const dup = exercises.find(
      (ex) => ex.id !== editingId && ex.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (dup) {
      setFormError(
        tr(
          `Você já tem um exercício chamado "${dup.name}".`,
          `You already have an exercise named "${dup.name}".`,
          `Ya tienes un ejercicio llamado "${dup.name}".`
        )
      );
      return;
    }

    const existing = editingId ? exercises.find((ex) => ex.id === editingId) : null;
    const cleanNotes = notes.trim();
    const targetLabel = t.muscles[muscleKey] || MUSCLE_NAMES[muscleKey];

    const customEx: Exercise = {
      id: existing?.id || `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      category,
      muscleKey,
      equip: inferEquipFromCategory(category),
      profile: existing?.profile || tr('Personalizado', 'Custom', 'Personalizado'),
      stability: category === 'Máquina' ? 'Máxima' : category === 'Cabo' ? 'Alta' : 'Média',
      target: targetLabel,
      bio: tr(
        'Exercício personalizado cadastrado na sua conta.',
        'Custom exercise saved to your account.',
        'Ejercicio personalizado guardado en tu cuenta.'
      ),
      cue:
        cleanNotes ||
        tr(
          'Mantenha controle na fase excêntrica e amplitude completa.',
          'Keep eccentric control and full range of motion.',
          'Mantén el control excéntrico y el rango completo.'
        ),
      notes: cleanNotes || undefined,
      isCustom: true,
    };

    const updated = saveUserCustomExercise(customEx);
    setExercises(updated);
    setIsFormOpen(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleDelete = (exerciseId: string) => {
    const updated = removeUserCustomExercise(exerciseId);
    setExercises(updated);
    setConfirmDeleteId(null);
  };

  const hasUnsavedDraft = isFormOpen && (name.trim().length > 0 || notes.trim().length > 0);

  return (
    <BottomSheetModal
      isOpen={isOpen}
      onClose={onClose}
      labelledBy={titleId}
      maxWidthClass="max-w-xl"
      maxHeightClass="max-h-[min(90dvh,calc(var(--vvh,100dvh)-1rem))]"
      overlayClassName="bg-black/90 sm:bg-black/85 sm:backdrop-blur-sm"
      dragHandleClassName="bg-[#0b1220]"
      closeOnBackdropClick={!hasUnsavedDraft}
    >

        <ModalHeader
          titleId={titleId}
          title={tr('Meus Exercícios', 'My Exercises', 'Mis Ejercicios')}
          subtitle={tr(
            'Cadastre máquinas da sua academia. Sincronizado na sua conta.',
            'Register your gym machines. Synced to your account.',
            'Registra las máquinas de tu gimnasio. Sincronizado en tu cuenta.'
          )}
          icon={<Dumbbell className="w-5 h-5" />}
          closeLabel={t.common.close}
          onClose={onClose}
        />

        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 space-y-3.5">
          {/* Action bar */}
          {!isFormOpen && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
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
                  placeholder={tr('Buscar nos seus exercícios...', 'Search your exercises...', 'Buscar en tus ejercicios...')}
                  className="w-full min-h-[44px] bg-[#0b1220] border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="button"
                onClick={openCreateForm}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>{tr('Novo Exercício', 'New Exercise', 'Nuevo Ejercicio')}</span>
              </button>
            </div>
          )}

          {/* Create / Edit form */}
          {isFormOpen && (
            <form
              onSubmit={handleSave}
              className="p-4 rounded-2xl bg-[#0b1220] border border-emerald-500/35 space-y-3 animate-fadeIn"
            >
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                <h3 className="text-sm font-bold text-white">
                  {editingId
                    ? tr('Editar Exercício', 'Edit Exercise', 'Editar Ejercicio')
                    : tr('Cadastrar Máquina / Exercício', 'Add Gym Machine / Exercise', 'Registrar Máquina / Ejercicio')}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingId(null);
                    setFormError(null);
                  }}
                  className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 -mr-1.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                >
                  {t.common.cancel}
                </button>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  {tr('Nome do exercício ou máquina *', 'Exercise or machine name *', 'Nombre del ejercicio o máquina *')}
                </label>
                <input
                  type="text"
                  enterKeyHint="next"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={tr(
                    'Ex: Supino Articulado Panatta, Remada Cavalinho Máquina...',
                    'E.g. Hammer Strength Incline Press, Pendulum Squat...',
                    'Ej: Press Articulado Panatta, Sentadilla Péndulo...'
                  )}
                  className="w-full min-h-[44px] bg-[#070b14] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-semibold text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    {tr('Grupo Muscular', 'Muscle Group', 'Grupo Muscular')}
                  </label>
                  <select
                    value={muscleKey}
                    onChange={(e) => setMuscleKey(e.target.value as MuscleGroup)}
                    className="w-full min-h-[44px] bg-[#070b14] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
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
                    {tr('Equipamento', 'Equipment', 'Equipo')}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070b14] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {tr(opt.pt, opt.en, opt.es)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  {tr('Notas de ajuste / execução (opcional)', 'Setup / execution notes (optional)', 'Notas de ajuste / ejecución (opcional)')}
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={tr(
                    'Ex: Banco no furo 3, pegada neutra fechada, pausa de 1s no alongamento.',
                    'E.g. Seat notch 3, neutral grip, 1s pause at the bottom.',
                    'Ej: Asiento en el punto 3, agarre neutro, pausa de 1s abajo.'
                  )}
                  className="w-full min-h-[64px] bg-[#070b14] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none touch-manipulation"
                />
              </div>

              {formError && (
                <p className="text-xs font-semibold text-amber-300">{formError}</p>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>
                  {editingId
                    ? tr('Salvar Alterações', 'Save Changes', 'Guardar Cambios')
                    : tr('Salvar na Minha Conta', 'Save to My Account', 'Guardar en Mi Cuenta')}
                </span>
              </button>
            </form>
          )}

          {/* Custom exercises list */}
          {filteredExercises.length === 0 && !isFormOpen ? (
            <div className="py-10 px-4 text-center rounded-2xl bg-[#0b1220] border border-slate-800/80 space-y-2.5">
              <Dumbbell className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                {exercises.length === 0
                  ? tr('Nenhum exercício customizado ainda', 'No custom exercises yet', 'Aún no hay ejercicios personalizados')
                  : tr('Nenhum resultado encontrado', 'No matching exercises', 'Sin resultados')}
              </p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
                {tr(
                  'Adicione máquinas específicas da sua academia com ajustes de banco e pegada. Eles aparecem automaticamente em treinos, trocas, gráficos e recordes.',
                  'Add specific machines from your gym with seat and grip notes. They automatically work in workouts, swaps, charts, and PRs.',
                  'Añade máquinas específicas de tu gimnasio con notas de ajuste. Funcionarán en entrenos, cambios, gráficos y récords.'
                )}
              </p>
              {exercises.length === 0 && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="min-h-[44px] sm:min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 touch-manipulation"
                >
                  <Plus className="w-4 h-4" />
                  <span>{tr('Cadastrar Primeiro Exercício', 'Add First Exercise', 'Crear Primer Ejercicio')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredExercises.map((ex) => {
                const isConfirming = confirmDeleteId === ex.id;
                const muscleLabel = t.muscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey] || ex.muscleKey;

                return (
                  <div
                    key={ex.id}
                    className="cv-custom-card p-3.5 rounded-2xl bg-[#0b1220] border border-slate-800/90 hover:border-slate-700 transition-colors space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      {onSelectExercise ? (
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg"
                          onClick={() => {
                            onSelectExercise(ex);
                            onClose();
                          }}
                        >
                          <h4 className="text-sm font-bold text-white truncate">{ex.name}</h4>
                          <p className="text-xs text-slate-400 mt-0.5 flex items-center flex-wrap gap-1.5">
                            <span className="font-semibold text-emerald-400">{muscleLabel}</span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span>{ex.category || tr('Máquina', 'Machine', 'Máquina')}</span>
                          </p>
                          {ex.notes && (
                            <p className="text-xs text-slate-300/90 mt-1.5 flex items-start gap-1.5 leading-relaxed">
                              <StickyNote className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                              <span>{ex.notes}</span>
                            </p>
                          )}
                        </button>
                      ) : (
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-white truncate">{ex.name}</h4>
                          <p className="text-xs text-slate-400 mt-0.5 flex items-center flex-wrap gap-1.5">
                            <span className="font-semibold text-emerald-400">{muscleLabel}</span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span>{ex.category || tr('Máquina', 'Machine', 'Máquina')}</span>
                          </p>
                          {ex.notes && (
                            <p className="text-xs text-slate-300/90 mt-1.5 flex items-start gap-1.5 leading-relaxed">
                              <StickyNote className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                              <span>{ex.notes}</span>
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 sm:gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditForm(ex)}
                          className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
                          title={tr('Editar exercício', 'Edit exercise', 'Editar ejercicio')}
                          aria-label={tr(`Editar ${ex.name}`, `Edit ${ex.name}`, `Editar ${ex.name}`)}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(isConfirming ? null : ex.id)}
                          className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
                          title={tr('Excluir exercício', 'Delete exercise', 'Eliminar ejercicio')}
                          aria-label={tr(`Excluir ${ex.name}`, `Delete ${ex.name}`, `Eliminar ${ex.name}`)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs text-rose-300 font-medium">
                          {tr('Remover dos seus exercícios?', 'Remove from your exercises?', '¿Eliminar de tus ejercicios?')}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[44px] sm:min-h-[34px] px-3.5 sm:px-3 py-2 sm:py-1 rounded-xl sm:rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
                          >
                            {t.common.cancel}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(ex.id)}
                            className="min-h-[44px] sm:min-h-[34px] px-3.5 sm:px-3 py-2 sm:py-1 rounded-xl sm:rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-black cursor-pointer active:scale-95 touch-manipulation"
                          >
                            {t.common.confirm}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BottomSheetModal>
  );
};
