/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { 
  X, 
  Plus, 
  Trash2, 
  ArrowUp, 
  ArrowDown, 
  Dumbbell, 
  Clock, 
  Layers, 
  Search, 
  Check, 
  Sliders,
  Sparkles,
  GripVertical,
  RefreshCw
} from 'lucide-react';
import { 
  GeneratedWorkoutRoutine, 
  WorkoutItem, 
  MuscleGroup, 
  Exercise,
  EquipmentRequirement 
} from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { soundManager } from '../utils/audio';
import {
  EQUIPMENT_FILTERS,
  EquipmentFilterOption,
  filterExercisesCatalog,
  getStoredCustomExercises,
  saveCustomExercise,
} from '../utils/exerciseFilters';
import { useI18n } from '../utils/i18n';
import { useAuth } from '../contexts/AuthContext';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';

interface ManualWorkoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveRoutine: (routine: GeneratedWorkoutRoutine) => void;
  editingRoutine?: GeneratedWorkoutRoutine | null;
  existingRoutinesCount?: number;
  existingLetters?: string[];
}

const ALL_MUSCLES: MuscleGroup[] = [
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

export const ManualWorkoutModal: React.FC<ManualWorkoutModalProps> = ({
  isOpen,
  onClose,
  onSaveRoutine,
  editingRoutine = null,
  existingRoutinesCount = 0,
  existingLetters = [],
}) => {
  const { t, tr } = useI18n();
  useModalBodyLock(isOpen);
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const { currentUser } = useAuth();
  const activeUserId = currentUser?.id;
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
  const usedLetters = new Set(existingLetters.map((l) => l.trim().toUpperCase()));
  const nextLetter =
    letters.find((l) => !usedLetters.has(l)) ||
    (() => {
      let n = Math.max(letters.length + 1, existingRoutinesCount + 1);
      while (usedLetters.has(`T${n}`)) n++;
      return `T${n}`;
    })();

  const defaultWorkoutPrefix = tr('Treino', 'Workout', 'Entreno');
  const defaultCustomSubtitle = tr('Treino Personalizado', 'Custom Workout', 'Entreno Personalizado');
  const [name, setName] = useState(() => editingRoutine?.name || `${defaultWorkoutPrefix} ${nextLetter}`);
  const letter = editingRoutine?.letter || nextLetter;
  const [subtitle, setSubtitle] = useState(() => editingRoutine?.subtitle || defaultCustomSubtitle);
  const [items, setItems] = useState<WorkoutItem[]>(() => editingRoutine?.items || []);
  const [swappingIdx, setSwappingIdx] = useState<number | null>(null);
  const [holdingIdx, setHoldingIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [numericDrafts, setNumericDrafts] = useState<Record<string, { sets?: string; rest?: string }>>({});
  const activeDragCleanupRef = React.useRef<(() => void) | null>(null);
  const nextLetterRef = React.useRef(nextLetter);
  nextLetterRef.current = nextLetter;
  const editingRoutineRef = React.useRef(editingRoutine);
  editingRoutineRef.current = editingRoutine;

  React.useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Sync state whenever modal opens or target routine id changes (evita apagar rascunho durante edição)
  React.useEffect(() => {
    if (!isOpen) {
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
      return;
    }
    const targetRoutine = editingRoutineRef.current;
    setSwappingIdx(null);
    setValidationError(null);
    setNumericDrafts({});
    setActiveTab('catalog');
    setSelectedMuscle('all');
    setSelectedEquipment('all');
    setSearchQuery('');
    setCustomName('');
    setCustomMuscle('chest');
    setCustomEquip('full_gym');
    if (targetRoutine) {
      setName(targetRoutine.name);
      setSubtitle(targetRoutine.subtitle);
      setItems(targetRoutine.items || []);
    } else {
      setName(`${defaultWorkoutPrefix} ${nextLetterRef.current}`);
      setSubtitle(defaultCustomSubtitle);
      setItems([]);
    }
  }, [editingRoutine?.id, isOpen, defaultWorkoutPrefix, defaultCustomSubtitle]);

  // Exercise selection & search state
  const [activeTab, setActiveTab] = useState<'catalog' | 'custom'>('catalog');
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroup | 'all'>('all');
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentFilterOption>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Custom exercise form state
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState<MuscleGroup>('chest');
  const [customEquip, setCustomEquip] = useState<EquipmentRequirement>('full_gym');

  if (!isOpen) return null;

  // Exercise database filtered by muscle, equipment & search
  const availableExercises = filterExercisesCatalog({
    muscle: selectedMuscle,
    equipment: selectedEquipment,
    searchQuery,
    userId: activeUserId,
  });

  const handleReorderItems = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    setItems((prev) => {
      if (fromIdx >= prev.length || toIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
    setSwappingIdx((curr) => {
      if (curr === null) return null;
      if (curr === fromIdx) return toIdx;
      if (fromIdx < curr && curr <= toIdx) return curr - 1;
      if (toIdx <= curr && curr < fromIdx) return curr + 1;
      return curr;
    });
    soundManager.vibrate(20);
  };

  // Pointer Hold & Drag on Handle (180ms hold delay for fast, responsive pickup)
  const HOLD_TO_DRAG_DELAY_MS = 180;
  const HOLD_MOVE_TOLERANCE_PX = 16;

  const handlePointerDownItemHandle = (startIdx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    activeDragCleanupRef.current?.();
    activeDragCleanupRef.current = null;

    const activePointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragUnlocked = false;
    let latestTarget = startIdx;

    setHoldingIdx(startIdx);

    const holdTimer = window.setTimeout(() => {
      dragUnlocked = true;
      setHoldingIdx(null);
      setDraggingIdx(startIdx);
      setDropTargetIdx(startIdx);
      setDragOffsetY(0);
      soundManager.vibrate([20, 35, 25]);
    }, HOLD_TO_DRAG_DELAY_MS);

    const cleanupListeners = () => {
      window.clearTimeout(holdTimer);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      if (activeDragCleanupRef.current === cleanupListeners) {
        activeDragCleanupRef.current = null;
      }
      setDragOffsetY(0);
    };

    const handlePointerMove = (moveEvt: PointerEvent) => {
      if (moveEvt.pointerId !== activePointerId) return;
      if (!dragUnlocked) {
        const dist = Math.hypot(moveEvt.clientX - startX, moveEvt.clientY - startY);
        if (dist > HOLD_MOVE_TOLERANCE_PX) {
          cleanupListeners();
          setHoldingIdx(null);
        }
        return;
      }

      if (moveEvt.cancelable) {
        moveEvt.preventDefault();
      }

      setDragOffsetY(moveEvt.clientY - startY);

      const elUnder = document.elementFromPoint(moveEvt.clientX, moveEvt.clientY);
      const rowEl = elUnder?.closest('[data-manual-ex-index]') as HTMLElement | null;
      if (rowEl) {
        const overIdx = parseInt(rowEl.getAttribute('data-manual-ex-index') || '', 10);
        if (!isNaN(overIdx) && overIdx !== latestTarget) {
          latestTarget = overIdx;
          setDropTargetIdx(overIdx);
          soundManager.vibrate(10);
        }
      }
    };

    const handlePointerUp = (upEvt: PointerEvent) => {
      if (upEvt.pointerId !== activePointerId) return;
      cleanupListeners();
      setHoldingIdx(null);
      setDragOffsetY(0);
      if (dragUnlocked && latestTarget !== startIdx) {
        handleReorderItems(startIdx, latestTarget);
      }
      setDraggingIdx(null);
      setDropTargetIdx(null);
    };

    const handlePointerCancel = (cancelEvt: PointerEvent) => {
      if (cancelEvt.pointerId !== activePointerId) return;
      cleanupListeners();
      setHoldingIdx(null);
      setDragOffsetY(0);
      setDraggingIdx(null);
      setDropTargetIdx(null);
    };

    activeDragCleanupRef.current = cleanupListeners;
    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
  };

  const handleAddCatalogExercise = (ex: Exercise) => {
    setValidationError(null);
    if (swappingIdx !== null && items[swappingIdx]) {
      const prevItem = items[swappingIdx];
      const nextItemId =
        prevItem.exercise.id !== ex.id
          ? `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${ex.id}`
          : prevItem.id;
      setItems((prev) => {
        const copy = [...prev];
        copy[swappingIdx] = {
          ...copy[swappingIdx],
          id: nextItemId,
          muscleKey: ex.muscleKey,
          exercise: ex,
        };
        return copy;
      });
      if (nextItemId !== prevItem.id) {
        setNumericDrafts((prev) => {
          if (!(prevItem.id in prev)) return prev;
          const next = { ...prev };
          next[nextItemId] = next[prevItem.id];
          delete next[prevItem.id];
          return next;
        });
      }
      setSwappingIdx(null);
      soundManager.vibrate(25);
      return;
    }

    const newItem: WorkoutItem = {
      id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${ex.id}`,
      muscleKey: ex.muscleKey,
      exercise: ex,
      sets: 3,
      reps: '8 a 10',
      rest: 60,
    };
    setItems((prev) => [...prev, newItem]);
    soundManager.vibrate(18);
  };

  const handleAddCustomExercise = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;
    setValidationError(null);

    const equipList: EquipmentRequirement[] =
      customEquip === 'dumbbells_only'
        ? ['full_gym', 'cables_free', 'dumbbells_only']
        : customEquip === 'cables_free'
        ? ['full_gym', 'cables_free']
        : ['full_gym'];

    const newEx: Exercise = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: customName.trim(),
      category: 'Personalizado',
      muscleKey: customMuscle,
      equip: equipList,
      profile: 'Personalizado',
      stability: 'Média',
      target: t.muscles?.[customMuscle] || MUSCLE_NAMES[customMuscle] || customMuscle,
      bio: tr(
        'Exercício personalizado adicionado pelo atleta.',
        'Custom exercise added by the athlete.',
        'Ejercicio personalizado añadido por el atleta.'
      ),
      cue: tr(
        'Execução controlada com foco no grupamento alvo.',
        'Controlled execution focusing on the target muscle group.',
        'Ejecución controlada enfocada en el grupo muscular objetivo.'
      ),
    };
    saveCustomExercise(newEx, activeUserId);

    if (swappingIdx !== null && items[swappingIdx]) {
      const prevItem = items[swappingIdx];
      const nextItemId = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${newEx.id}`;
      setItems((prev) => {
        const copy = [...prev];
        copy[swappingIdx] = {
          ...copy[swappingIdx],
          id: nextItemId,
          muscleKey: customMuscle,
          exercise: newEx,
        };
        return copy;
      });
      setNumericDrafts((prev) => {
        if (!(prevItem.id in prev)) return prev;
        const next = { ...prev };
        next[nextItemId] = next[prevItem.id];
        delete next[prevItem.id];
        return next;
      });
      setSwappingIdx(null);
      setCustomName('');
      soundManager.vibrate(25);
      return;
    }

    const newItem: WorkoutItem = {
      id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${newEx.id}`,
      muscleKey: customMuscle,
      exercise: newEx,
      sets: 3,
      reps: '8 a 10',
      rest: 60,
    };

    setItems((prev) => [...prev, newItem]);
    setCustomName('');
    soundManager.vibrate(18);
  };

  const handleUpdateItem = <K extends keyof WorkoutItem>(index: number, field: K, value: WorkoutItem[K]) => {
    setItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    handleReorderItems(index, index - 1);
  };

  const handleMoveDown = (index: number) => {
    if (index === items.length - 1) return;
    handleReorderItems(index, index + 1);
  };

  const handleRemoveItem = (index: number) => {
    setSwappingIdx((curr) => {
      if (curr === null) return null;
      if (curr === index) return null;
      return curr > index ? curr - 1 : curr;
    });
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = () => {
    if (items.length === 0) {
      setValidationError(
        tr(
          'Adicione pelo menos um exercício abaixo antes de salvar este treino.',
          'Add at least one exercise below before saving this workout.',
          'Añade al menos un ejercicio abajo antes de guardar este entrenamiento.'
        )
      );
      return;
    }

    const sanitizedItems = items.map((it) => {
      const draft = numericDrafts[it.id];
      const rawSets = draft?.sets !== undefined ? parseInt(draft.sets, 10) : it.sets;
      const rawRest = draft?.rest !== undefined ? parseInt(draft.rest, 10) : it.rest;
      const clampedSets = Number.isFinite(rawSets) ? Math.min(20, Math.max(1, rawSets)) : Math.min(20, Math.max(1, it.sets || 3));
      const clampedRest = Number.isFinite(rawRest) ? Math.min(600, Math.max(10, rawRest)) : Math.min(600, Math.max(10, it.rest || 60));
      return {
        ...it,
        sets: clampedSets,
        rest: clampedRest,
        reps: (it.reps || '').trim() || '8 a 10',
      };
    });

    const muscleGroups = Array.from(new Set(sanitizedItems.map((it) => it.muscleKey)));
    const totalSets = sanitizedItems.reduce((acc, curr) => acc + curr.sets, 0);
    const totalDurationSeconds = sanitizedItems.reduce(
      (acc, curr) => acc + curr.sets * (45 + curr.rest),
      0
    );
    const estimatedMinutes = Math.max(20, Math.round(totalDurationSeconds / 60));

    const nowIso = new Date().toISOString();
    const routine: GeneratedWorkoutRoutine = {
      ...(editingRoutine || {}),
      id: editingRoutine?.id || `custom_routine_${Date.now()}`,
      letter: letter.trim().toUpperCase() || 'A',
      name: name.trim() || `${defaultWorkoutPrefix} ${letter}`,
      subtitle: subtitle.trim() || defaultCustomSubtitle,
      split: editingRoutine?.split || 'upper_lower',
      muscleGroups,
      items: sanitizedItems,
      totalSets,
      estimatedMinutes,
      isCustom: editingRoutine ? (editingRoutine.isCustom ?? true) : true,
      periodizationStrategy: editingRoutine?.periodizationStrategy,
      order: editingRoutine?.order,
      version: editingRoutine ? (editingRoutine.version || 1) + 1 : 1,
      createdAt: editingRoutine?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    onSaveRoutine(routine);
    onClose();
  };

  const totalSetsCount = items.reduce((acc, curr) => acc + curr.sets, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-[#0f172a] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-4xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <ModalDragHandle {...dragHandleProps} className="bg-[#0a101d]" />

        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-[#0a101d] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
              <Dumbbell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
                {editingRoutine
                  ? tr('Editar Treino & Exercícios', 'Edit Workout & Exercises', 'Editar Entreno y Ejercicios')
                  : tr('Criar Treino Manual', 'Create Custom Workout', 'Crear Entreno Manual')}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  'Segure e arraste os cards para reordenar ou toque em “Trocar” para alterar qualquer exercício',
                  'Hold and drag cards to reorder or tap “Swap” to replace any exercise',
                  'Mantén y arrastra las tarjetas para reordenar o toca “Cambiar” para sustituir cualquier ejercicio'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-800/80 text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer shrink-0 touch-manipulation"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
          {validationError && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center justify-between">
              <span>⚠️ {validationError}</span>
              <button
                type="button"
                onClick={() => setValidationError(null)}
                className="text-rose-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Identificação do Treino */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0a101d] p-3.5 rounded-2xl border border-slate-800/80">
            <div>
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                {tr('Nome do Treino', 'Workout Name', 'Nombre del Entreno')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr('Ex: Treino Peitoral & Bíceps', 'E.g. Chest & Biceps Workout', 'Ej: Entreno Pecho y Bíceps')}
                className="w-full min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                {tr('Subtítulo', 'Subtitle', 'Subtítulo')}
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder={tr('Ex: Foco Peito & Braços', 'E.g. Chest & Arms Focus', 'Ej: Enfoque Pecho y Brazos')}
                className="w-full min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Lista de Exercícios Adicionados (Com Segurar e Arrastar + Trocar Exercício em 1 Toque) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-400" />
                <span>{tr('Exercícios do Treino', 'Workout Exercises', 'Ejercicios del Entreno')} ({items.length})</span>
                {items.length > 1 && (
                  <span className="text-[11px] font-normal text-slate-400 normal-case">
                    · {tr('Segure e arraste', 'Hold and drag', 'Mantén y arrastra')} <GripVertical className="w-3 h-3 inline text-slate-400" /> {tr('para reordenar', 'to reorder', 'para reordenar')}
                  </span>
                )}
              </h3>
              <span className="text-[11px] font-mono text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                Total: {totalSetsCount} {tr('séries', 'sets', 'series')}
              </span>
            </div>

            {items.length === 0 ? (
              <div className="p-6 text-center rounded-2xl bg-[#0a101d] border border-slate-800 border-dashed text-slate-400 text-xs">
                {tr(
                  'Nenhum exercício adicionado ainda. Escolha os exercícios abaixo para compor seu treino.',
                  'No exercises added yet. Choose exercises below to build your workout.',
                  'Aún no se han añadido ejercicios. Elige ejercicios abajo para armar tu entreno.'
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {items.map((item, idx) => {
                  const isSwappingThis = swappingIdx === idx;
                  const isHoldingThis = holdingIdx === idx;
                  const isDraggingThis = draggingIdx === idx;
                  const isDropTargetThis = dropTargetIdx === idx && draggingIdx !== idx;

                  return (
                    <div
                      key={item.id}
                      data-manual-ex-index={idx}
                      draggable={isDraggingThis}
                      onDragStart={(e) => {
                        setDraggingIdx(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        setDropTargetIdx(idx);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const fromIdx =
                          draggingIdx !== null ? draggingIdx : parseInt(e.dataTransfer.getData('text/plain'), 10);
                        if (!isNaN(fromIdx) && fromIdx !== idx) {
                          handleReorderItems(fromIdx, idx);
                        }
                        setHoldingIdx(null);
                        setDraggingIdx(null);
                        setDropTargetIdx(null);
                      }}
                      onDragEnd={() => {
                        setHoldingIdx(null);
                        setDraggingIdx(null);
                        setDropTargetIdx(null);
                      }}
                      style={{
                        transform: isDraggingThis
                          ? `translate3d(0, ${dragOffsetY}px, 0) scale(1.02) rotate(-0.5deg)`
                          : undefined,
                        transition: isDraggingThis
                          ? 'none'
                          : 'transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.2s ease',
                        zIndex: isDraggingThis ? 50 : undefined,
                      }}
                      className={`p-3 rounded-xl bg-[#0a101d] border transition-all flex flex-col gap-2.5 text-xs ${
                        isDraggingThis ? 'card-dragging' : ''
                      } ${isDropTargetThis ? 'card-drop-target' : ''} ${
                        isSwappingThis
                          ? 'border-emerald-400 ring-1 ring-emerald-400/40 bg-emerald-950/20'
                          : 'border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-col gap-2.5">
                        {/* Linha 1: Posição + Nome/Músculo + Ações (Trocar, Ordem, Excluir) */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <button
                              type="button"
                              onPointerDown={(e) => handlePointerDownItemHandle(idx, e)}
                              className={`drag-handle-touch touch-none select-none min-h-[36px] px-2 rounded-lg border cursor-grab active:cursor-grabbing flex items-center gap-0.5 shrink-0 transition-all ${
                                isDraggingThis
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400 ring-2 ring-emerald-500/30 scale-105'
                                  : isHoldingThis
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-400/70 ring-2 ring-amber-400/30 animate-pulse'
                                  : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-emerald-400 border-slate-800'
                              }`}
                              title={tr('Mantenha pressionado e arraste para mover este exercício', 'Hold and drag to reorder', 'Mantén y arrastra para mover')}
                            >
                              <GripVertical className="w-3.5 h-3.5" />
                              <span className="font-mono font-bold text-[11px] text-slate-300">
                                {idx + 1}
                              </span>
                            </button>

                            <div className="min-w-0 flex-1">
                              <strong className="text-white text-xs sm:text-sm block truncate">
                                {item.exercise.name}
                              </strong>
                              <span className="text-[11px] font-medium text-emerald-400/90 block truncate">
                                {t.muscles[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (isSwappingThis) {
                                  setSwappingIdx(null);
                                } else {
                                  setSwappingIdx(idx);
                                  setSelectedMuscle(item.muscleKey);
                                  setCustomMuscle(item.muscleKey);
                                  setSelectedEquipment('all');
                                  setSearchQuery('');
                                }
                              }}
                              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition-all cursor-pointer active:scale-95 touch-manipulation ${
                                isSwappingThis
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black shadow-sm'
                                  : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              }`}
                              title={tr('Trocar / alterar este exercício mantendo as séries e repetições', 'Swap this exercise keeping sets and reps', 'Cambiar este ejercicio manteniendo series y repeticiones')}
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span className="hidden xs:inline sm:inline">{isSwappingThis ? tr('Cancelar', 'Cancel', 'Cancelar') : tr('Trocar', 'Swap', 'Cambiar')}</span>
                            </button>

                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveUp(idx)}
                              className="w-9 h-9 rounded-lg bg-[#070b14] border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer touch-manipulation"
                              title={tr('Mover para cima', 'Move up', 'Mover arriba')}
                              aria-label={tr('Mover para cima', 'Move up', 'Mover arriba')}
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={idx === items.length - 1}
                              onClick={() => handleMoveDown(idx)}
                              className="w-9 h-9 rounded-lg bg-[#070b14] border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer touch-manipulation"
                              title={tr('Mover para baixo', 'Move down', 'Mover abajo')}
                              aria-label={tr('Mover para baixo', 'Move down', 'Mover abajo')}
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              className="w-9 h-9 rounded-lg text-rose-400 hover:text-rose-300 bg-rose-950/20 hover:bg-rose-950/40 border border-rose-900/30 flex items-center justify-center transition-colors cursor-pointer touch-manipulation"
                              title={tr('Remover', 'Remove', 'Eliminar')}
                              aria-label={tr('Remover exercício', 'Remove exercise', 'Eliminar ejercicio')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Linha 2: Grade limpa de 3 colunas no Mobile (Séries · Reps · Descanso) */}
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/60">
                          <label className="flex flex-col sm:flex-row sm:items-center gap-1 font-mono text-[11px]">
                            <span className="text-slate-400">{tr('Séries', 'Sets', 'Series')}</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={20}
                              value={numericDrafts[item.id]?.sets ?? String(item.sets)}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setNumericDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: { ...prev[item.id], sets: raw },
                                }));
                                const parsed = parseInt(raw, 10);
                                if (Number.isFinite(parsed) && parsed >= 1) {
                                  handleUpdateItem(idx, 'sets', Math.min(20, Math.max(1, parsed)));
                                }
                              }}
                              onBlur={() => {
                                const raw = numericDrafts[item.id]?.sets;
                                const parsed = raw !== undefined ? parseInt(raw, 10) : item.sets;
                                const clamped = Number.isFinite(parsed)
                                  ? Math.min(20, Math.max(1, parsed))
                                  : Math.min(20, Math.max(1, item.sets || 3));
                                handleUpdateItem(idx, 'sets', clamped);
                                setNumericDrafts((prev) => {
                                  const next = { ...prev };
                                  if (next[item.id]) {
                                    const { sets: _s, ...restDraft } = next[item.id];
                                    next[item.id] = restDraft;
                                  }
                                  return next;
                                });
                              }}
                              className="w-full sm:w-14 min-h-[38px] bg-[#070b14] border border-slate-700 focus:border-emerald-500 rounded-lg px-2 py-1.5 text-center font-bold text-emerald-400 text-xs focus:outline-none"
                            />
                          </label>

                          <label className="flex flex-col sm:flex-row sm:items-center gap-1 font-mono text-[11px]">
                            <span className="text-slate-400">Reps</span>
                            <input
                              type="text"
                              value={item.reps}
                              onChange={(e) => handleUpdateItem(idx, 'reps', e.target.value)}
                              className="w-full sm:w-20 min-h-[38px] bg-[#070b14] border border-slate-700 focus:border-emerald-500 rounded-lg px-2 py-1.5 text-center text-slate-200 text-xs focus:outline-none"
                            />
                          </label>

                          <label className="flex flex-col sm:flex-row sm:items-center gap-1 font-mono text-[11px]">
                            <span className="text-slate-400">{tr('Desc (s)', 'Rest (s)', 'Desc (s)')}</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              step={15}
                              min={10}
                              max={600}
                              value={numericDrafts[item.id]?.rest ?? String(item.rest)}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setNumericDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: { ...prev[item.id], rest: raw },
                                }));
                                const parsed = parseInt(raw, 10);
                                if (Number.isFinite(parsed) && parsed >= 10) {
                                  handleUpdateItem(idx, 'rest', Math.min(600, Math.max(10, parsed)));
                                }
                              }}
                              onBlur={() => {
                                const raw = numericDrafts[item.id]?.rest;
                                const parsed = raw !== undefined ? parseInt(raw, 10) : item.rest;
                                const clamped = Number.isFinite(parsed)
                                  ? Math.min(600, Math.max(10, parsed))
                                  : Math.min(600, Math.max(10, item.rest || 60));
                                handleUpdateItem(idx, 'rest', clamped);
                                setNumericDrafts((prev) => {
                                  const next = { ...prev };
                                  if (next[item.id]) {
                                    const { rest: _r, ...restDraft } = next[item.id];
                                    next[item.id] = restDraft;
                                  }
                                  return next;
                                });
                              }}
                              className="w-full sm:w-16 min-h-[38px] bg-[#070b14] border border-slate-700 focus:border-emerald-500 rounded-lg px-2 py-1.5 text-center text-slate-200 text-xs focus:outline-none"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Painel Rápido Inline quando o usuário clica em "Trocar" neste exercício */}
                      {isSwappingThis && (
                        <div className="pt-2 border-t border-emerald-500/30 space-y-2 animate-fadeIn">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-300 font-bold">
                            <span>
                              🔄 {tr(
                                `Escolha um substituto rápido de ${t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey} (ou use o catálogo abaixo):`,
                                `Pick a quick ${t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey} swap (or use the catalog below):`,
                                `Elige un sustituto rápido de ${t.muscles?.[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey} (o usa el catálogo abajo):`
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSwappingIdx(null)}
                              className="text-slate-400 hover:text-white text-[11px] underline cursor-pointer"
                            >
                              {tr('Fechar', 'Close', 'Cerrar')}
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                            {(() => {
                              const seen = new Set<string>();
                              const combined: Exercise[] = [];
                              const customSameMuscle = getStoredCustomExercises(activeUserId).filter(
                                (ex) => ex.muscleKey === item.muscleKey
                              );
                              for (const c of [...customSameMuscle, ...(EXERCISE_DATABASE[item.muscleKey] || [])]) {
                                if (!seen.has(c.id)) {
                                  seen.add(c.id);
                                  combined.push(c);
                                }
                              }
                              return combined.map((candidate) => {
                                const isCurrent = candidate.id === item.exercise.id;
                                return (
                                  <button
                                    key={candidate.id}
                                    type="button"
                                    disabled={isCurrent}
                                    onClick={() => handleAddCatalogExercise(candidate)}
                                    className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold border shrink-0 transition-all cursor-pointer ${
                                      isCurrent
                                        ? 'bg-slate-800/60 text-slate-500 border-slate-700 cursor-not-allowed'
                                        : 'bg-[#070b14] hover:bg-emerald-500/20 text-white hover:text-emerald-200 border-emerald-500/40 active:scale-95'
                                    }`}
                                  >
                                    {isCurrent ? `✓ ${candidate.name}` : `➔ ${candidate.name}`}
                                  </button>
                                );
                              });
                            })()}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Adicionador / Substituidor de Exercícios */}
          <div className={`bg-[#0a101d] rounded-2xl border p-3.5 space-y-3 transition-colors ${
            swappingIdx !== null ? 'border-emerald-500/60 ring-1 ring-emerald-500/25' : 'border-slate-800'
          }`}>
            {swappingIdx !== null && items[swappingIdx] && (
              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-200 font-bold min-w-0">
                  <RefreshCw className="w-3.5 h-3.5 text-emerald-400 animate-spin shrink-0" />
                  <span className="truncate">
                    {tr(
                      `Substituindo #${swappingIdx + 1} (${items[swappingIdx].exercise.name}) — toque em qualquer exercício abaixo:`,
                      `Replacing #${swappingIdx + 1} (${items[swappingIdx].exercise.name}) — tap any exercise below:`,
                      `Sustituyendo #${swappingIdx + 1} (${items[swappingIdx].exercise.name}) — toca cualquier ejercicio abajo:`
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSwappingIdx(null)}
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
                  onClick={() => setActiveTab('catalog')}
                  className={`text-xs font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                    activeTab === 'catalog'
                      ? 'bg-emerald-500 text-slate-950 font-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {swappingIdx !== null
                    ? tr('Escolher Substituto no Catálogo', 'Choose Replacement from Catalog', 'Elegir Sustituto del Catálogo')
                    : tr('Do Catálogo Oficial', 'From Official Catalog', 'Del Catálogo Oficial')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('custom')}
                  className={`text-xs font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                    activeTab === 'custom'
                      ? 'bg-emerald-500 text-slate-950 font-black'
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
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                    {tr('Músculo Alvo', 'Target Muscle', 'Músculo Objetivo')}
                  </span>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 theme-scrollbar">
                    <button
                      type="button"
                      onClick={() => setSelectedMuscle('all')}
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
                          setSelectedMuscle(m);
                          setCustomMuscle(m);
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
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                    {tr('Equipamento', 'Equipment', 'Equipo')}
                  </span>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 theme-scrollbar">
                    {EQUIPMENT_FILTERS.map((eq) => (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => setSelectedEquipment(eq.id)}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                          selectedEquipment === eq.id
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                            : 'bg-slate-800/80 text-slate-400 hover:text-white border border-slate-700/60'
                        }`}
                      >
                        {eq.label}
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
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={tr('Pesquisar exercício, músculo alvo ou equipamento...', 'Search exercise, target muscle or equipment...', 'Buscar ejercicio, músculo o equipo...')}
                      className="w-full bg-[#070b14] border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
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
                        setSelectedMuscle('all');
                        setSelectedEquipment('all');
                        setSearchQuery('');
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
                        onClick={() => handleAddCatalogExercise(ex)}
                        className="p-2.5 rounded-xl bg-[#070b14] hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 text-left transition-all flex items-center justify-between gap-2 cursor-pointer group"
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-white group-hover:text-emerald-300 block truncate">
                            {ex.name}
                          </span>
                          <span className="text-[11px] text-slate-400 block truncate">
                            {MUSCLE_NAMES[ex.muscleKey] || ex.muscleKey} · {ex.category} · {ex.profile}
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
              <form onSubmit={handleAddCustomExercise} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                      {tr('Nome do Exercício', 'Exercise Name', 'Nombre del Ejercicio')}
                    </label>
                    <input
                      type="text"
                      required
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder={tr('Ex: Supino Declinado Halteres Pegada Neutra', 'e.g. Decline Neutral-Grip Dumbbell Press', 'Ej: Press Declinado con Mancuernas Agarre Neutro')}
                      className="w-full min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                      {tr('Músculo Alvo', 'Target Muscle', 'Músculo Objetivo')}
                    </label>
                    <select
                      value={customMuscle}
                      onChange={(e) => setCustomMuscle(e.target.value as MuscleGroup)}
                      className="w-full min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {ALL_MUSCLES.map((m) => (
                        <option key={m} value={m}>
                          {t.muscles?.[m] || MUSCLE_NAMES[m] || m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                      {tr('Equipamento', 'Equipment', 'Equipamiento')}
                    </label>
                    <select
                      value={customEquip}
                      onChange={(e) => setCustomEquip(e.target.value as EquipmentRequirement)}
                      className="w-full min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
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
        </div>

        {/* Modal Footer */}
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 bg-[#0a101d] border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
          >
            {t.common.cancel}
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="px-6 py-2.5 rounded-xl text-xs font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-2 transition-all shadow-lg shadow-emerald-500/25 active:scale-95 cursor-pointer"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>{tr('Salvar Treino', 'Save Workout', 'Guardar Entreno')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
