/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useId } from 'react';
import { X, Dumbbell, Layers, Check, GripVertical } from 'lucide-react';
import {
  GeneratedWorkoutRoutine,
  WorkoutItem,
  MuscleGroup,
  Exercise,
  EquipmentRequirement,
} from '../types/workout';
import { MUSCLE_NAMES } from '../data/exerciseDatabase';
import { soundManager } from '../utils/audio';
import { EquipmentFilterOption } from '../utils/exerciseFilters';
import { useI18n } from '../utils/i18n';
import { useAuth } from '../contexts/AuthContext';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { NumericItemDraft, RoutineExerciseItemCard } from './manualWorkout/RoutineExerciseItemCard';
import { ExercisePickerPanel } from './manualWorkout/ExercisePickerPanel';

interface ManualWorkoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveRoutine: (routine: GeneratedWorkoutRoutine) => void;
  editingRoutine?: GeneratedWorkoutRoutine | null;
  existingRoutinesCount?: number;
  existingLetters?: string[];
}

const HOLD_TO_DRAG_DELAY_MS = 180;
const HOLD_MOVE_TOLERANCE_PX = 16;

export const ManualWorkoutModal: React.FC<ManualWorkoutModalProps> = ({
  isOpen,
  onClose,
  onSaveRoutine,
  editingRoutine = null,
  existingRoutinesCount = 0,
  existingLetters = [],
}) => {
  const { t, tr } = useI18n();
  const titleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const { currentUser, saveUserCustomExercise } = useAuth();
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
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [numericDrafts, setNumericDrafts] = useState<Record<string, NumericItemDraft>>({});
  const modalBodyRef = React.useRef<HTMLDivElement | null>(null);
  const activeDragCleanupRef = React.useRef<(() => void) | null>(null);
  const nextLetterRef = React.useRef(nextLetter);
  nextLetterRef.current = nextLetter;
  const editingRoutineRef = React.useRef(editingRoutine);
  editingRoutineRef.current = editingRoutine;

  // Exercise selection & search state
  const [activeTab, setActiveTab] = useState<'catalog' | 'custom'>('catalog');
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroup | 'all'>('all');
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentFilterOption>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Custom exercise form state
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState<MuscleGroup>('chest');
  const [customEquip, setCustomEquip] = useState<EquipmentRequirement>('full_gym');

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

  if (!isOpen) return null;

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
    let draggedRowEl: HTMLElement | null = null;
    let pendingMoveCoords: { clientX: number; clientY: number } | null = null;
    let dragRafId: number | null = null;

    setHoldingIdx(startIdx);

    const resetDraggedRowStyle = () => {
      if (draggedRowEl) {
        draggedRowEl.style.transform = '';
        draggedRowEl.style.willChange = '';
        draggedRowEl = null;
      }
    };

    const holdTimer = window.setTimeout(() => {
      dragUnlocked = true;
      draggedRowEl = modalBodyRef.current?.querySelector<HTMLElement>(
        `[data-manual-ex-index="${startIdx}"]`
      ) ?? null;
      if (draggedRowEl) {
        draggedRowEl.style.willChange = 'transform';
        draggedRowEl.style.transform = 'translate3d(0, 0px, 0) scale(1.02) rotate(-0.5deg)';
      }
      setHoldingIdx(null);
      setDraggingIdx(startIdx);
      setDropTargetIdx(startIdx);
      soundManager.vibrate([20, 35, 25]);
    }, HOLD_TO_DRAG_DELAY_MS);

    const cleanupListeners = () => {
      window.clearTimeout(holdTimer);
      if (dragRafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(dragRafId);
        dragRafId = null;
      }
      pendingMoveCoords = null;
      resetDraggedRowStyle();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      if (activeDragCleanupRef.current === cleanupListeners) {
        activeDragCleanupRef.current = null;
      }
    };

    const processDragFrame = () => {
      dragRafId = null;
      if (!dragUnlocked || !pendingMoveCoords) return;
      const { clientX, clientY } = pendingMoveCoords;
      pendingMoveCoords = null;

      if (!draggedRowEl) {
        draggedRowEl = modalBodyRef.current?.querySelector<HTMLElement>(
          `[data-manual-ex-index="${startIdx}"]`
        ) ?? null;
      }
      if (draggedRowEl) {
        draggedRowEl.style.transform = `translate3d(0, ${clientY - startY}px, 0) scale(1.02) rotate(-0.5deg)`;
      }

      // Auto-scroll suave do corpo do modal quando o dedo chega próximo às bordas superior/inferior
      const scrollContainer = modalBodyRef.current;
      if (scrollContainer) {
        const containerRect = scrollContainer.getBoundingClientRect();
        const edgeThreshold = 64;
        if (clientY < containerRect.top + edgeThreshold) {
          scrollContainer.scrollTop -= 12;
        } else if (clientY > containerRect.bottom - edgeThreshold) {
          scrollContainer.scrollTop += 12;
        }
      }

      const elUnder = document.elementFromPoint(clientX, clientY);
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

      pendingMoveCoords = { clientX: moveEvt.clientX, clientY: moveEvt.clientY };
      if (dragRafId === null) {
        if (typeof window.requestAnimationFrame === 'function') {
          dragRafId = window.requestAnimationFrame(processDragFrame);
        } else {
          processDragFrame();
        }
      }
    };

    const handlePointerUp = (upEvt: PointerEvent) => {
      if (upEvt.pointerId !== activePointerId) return;
      cleanupListeners();
      setHoldingIdx(null);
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
      isCustom: true,
    };
    saveUserCustomExercise(newEx);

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

  const handleToggleSwap = (idx: number, item: WorkoutItem) => {
    if (swappingIdx === idx) {
      setSwappingIdx(null);
    } else {
      setSwappingIdx(idx);
      setSelectedMuscle(item.muscleKey);
      setCustomMuscle(item.muscleKey);
      setSelectedEquipment('all');
      setSearchQuery('');
    }
  };

  const handleChangeSetsDraft = (itemId: string, raw: string) => {
    setNumericDrafts((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], sets: raw },
    }));
  };

  const handleCommitSetsDraft = (itemId: string, idx: number, currentSets: number) => {
    const raw = numericDrafts[itemId]?.sets;
    const parsed = raw !== undefined ? parseInt(raw, 10) : currentSets;
    const clamped = Number.isFinite(parsed)
      ? Math.min(20, Math.max(1, parsed))
      : Math.min(20, Math.max(1, currentSets || 3));
    handleUpdateItem(idx, 'sets', clamped);
    setNumericDrafts((prev) => {
      const next = { ...prev };
      if (next[itemId]) {
        const { sets: _s, ...restDraft } = next[itemId];
        next[itemId] = restDraft;
      }
      return next;
    });
  };

  const handleChangeRestDraft = (itemId: string, raw: string) => {
    setNumericDrafts((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], rest: raw },
    }));
  };

  const handleCommitRestDraft = (itemId: string, idx: number, currentRest: number) => {
    const raw = numericDrafts[itemId]?.rest;
    const parsed = raw !== undefined ? parseInt(raw, 10) : currentRest;
    const clamped = Number.isFinite(parsed)
      ? Math.min(600, Math.max(10, parsed))
      : Math.min(600, Math.max(10, currentRest || 60));
    handleUpdateItem(idx, 'rest', clamped);
    setNumericDrafts((prev) => {
      const next = { ...prev };
      if (next[itemId]) {
        const { rest: _r, ...restDraft } = next[itemId];
        next[itemId] = restDraft;
      }
      return next;
    });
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/88 sm:bg-black/80 sm:backdrop-blur-sm animate-fadeIn"
      onClick={() => {
        if (items.length === 0) onClose();
      }}
    >
      <div
        className="bg-[#0f172a] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-4xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <ModalDragHandle {...dragHandleProps} className="bg-[#0a101d]" />

        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-[#0a101d] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
              <Dumbbell className="w-5 h-5" />
            </div>
            <div>
              <h2 id={titleId} className="text-base sm:text-lg font-bold text-white tracking-tight">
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
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl bg-slate-800/80 text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div ref={modalBodyRef} className="p-4 sm:p-5 overflow-y-auto overscroll-contain space-y-5 flex-1">
          {validationError && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center justify-between gap-2">
              <span>⚠️ {validationError}</span>
              <button
                type="button"
                onClick={() => setValidationError(null)}
                aria-label={t.common.close}
                className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] -mr-1.5 flex items-center justify-center rounded-xl text-rose-400 hover:text-white hover:bg-rose-500/20 transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
              >
                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          )}

          {/* Identificação do Treino */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0a101d] p-3.5 rounded-2xl border border-slate-800/80">
            <div>
              <label className="text-xs font-medium text-slate-400 block mb-1">
                {tr('Nome do Treino', 'Workout Name', 'Nombre del Entreno')}
              </label>
              <input
                type="text"
                enterKeyHint="next"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr('Ex: Treino Peitoral & Bíceps', 'E.g. Chest & Biceps Workout', 'Ej: Entreno Pecho y Bíceps')}
                className="w-full min-h-[44px] sm:min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-bold text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-400 block mb-1">
                {tr('Subtítulo', 'Subtitle', 'Subtítulo')}
              </label>
              <input
                type="text"
                enterKeyHint="done"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder={tr('Ex: Foco Peito & Braços', 'E.g. Chest & Arms Focus', 'Ej: Enfoque Pecho y Brazos')}
                className="w-full min-h-[44px] sm:min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Lista de Exercícios Adicionados */}
          <div className="space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-400" />
                <span>{tr('Exercícios do Treino', 'Workout Exercises', 'Ejercicios del Entreno')} ({items.length})</span>
                {items.length > 1 && (
                  <span className="text-[11px] font-normal text-slate-400">
                    · {tr('Segure e arraste', 'Hold and drag', 'Mantén y arrastra')} <GripVertical className="w-3 h-3 inline text-slate-400" /> {tr('para reordenar', 'to reorder', 'para reordenar')}
                  </span>
                )}
              </h3>
              <span className="text-xs font-mono text-emerald-400 font-semibold tabular-nums">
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
                {items.map((item, idx) => (
                  <RoutineExerciseItemCard
                    key={item.id}
                    item={item}
                    index={idx}
                    totalItems={items.length}
                    activeUserId={activeUserId}
                    isSwappingThis={swappingIdx === idx}
                    isHoldingThis={holdingIdx === idx}
                    isDraggingThis={draggingIdx === idx}
                    isDropTargetThis={dropTargetIdx === idx && draggingIdx !== idx}
                    dragOffsetY={0}
                    draggingIdx={draggingIdx}
                    draft={numericDrafts[item.id]}
                    onSetDraggingIdx={setDraggingIdx}
                    onSetHoldingIdx={setHoldingIdx}
                    onSetDropTargetIdx={setDropTargetIdx}
                    onReorderItems={handleReorderItems}
                    onPointerDownHandle={handlePointerDownItemHandle}
                    onToggleSwap={handleToggleSwap}
                    onCloseSwap={() => setSwappingIdx(null)}
                    onQuickSwapExercise={handleAddCatalogExercise}
                    onMoveUp={handleMoveUp}
                    onMoveDown={handleMoveDown}
                    onRemove={handleRemoveItem}
                    onUpdateItem={handleUpdateItem}
                    onChangeSetsDraft={handleChangeSetsDraft}
                    onCommitSetsDraft={handleCommitSetsDraft}
                    onChangeRestDraft={handleChangeRestDraft}
                    onCommitRestDraft={handleCommitRestDraft}
                  />
                ))}
              </div>
            )}
          </div>

          <ExercisePickerPanel
            activeUserId={activeUserId}
            swappingIdx={swappingIdx}
            swappingItem={swappingIdx !== null ? items[swappingIdx] : undefined}
            activeTab={activeTab}
            selectedMuscle={selectedMuscle}
            selectedEquipment={selectedEquipment}
            searchQuery={searchQuery}
            customName={customName}
            customMuscle={customMuscle}
            customEquip={customEquip}
            onCancelSwap={() => setSwappingIdx(null)}
            onTabChange={setActiveTab}
            onSelectMuscle={setSelectedMuscle}
            onSelectEquipment={setSelectedEquipment}
            onSearchQueryChange={setSearchQuery}
            onAddCatalogExercise={handleAddCatalogExercise}
            onCustomNameChange={setCustomName}
            onCustomMuscleChange={setCustomMuscle}
            onCustomEquipChange={setCustomEquip}
            onAddCustomExercise={handleAddCustomExercise}
          />
        </div>

        {/* Modal Footer */}
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 bg-[#0a101d] border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-[40px] px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer active:scale-95 touch-manipulation"
          >
            {t.common.cancel}
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="min-h-[44px] sm:min-h-[40px] px-6 py-2.5 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-2 transition-[background-color,border-color,color,transform,opacity] shadow-md shadow-emerald-500/15 active:scale-95 cursor-pointer touch-manipulation"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>{tr('Salvar Treino', 'Save Workout', 'Guardar Entreno')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
