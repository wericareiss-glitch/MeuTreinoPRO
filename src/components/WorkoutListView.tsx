/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { 
  GeneratedWorkoutRoutine, 
  FocusOption
} from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { soundManager } from '../utils/audio';
import { authStorage, getPresetWeights, scaleWeightsToBudget } from '../utils/auth';
import { safeStorage } from '../utils/storage';
import { 
  WorkoutListViewProps, 
  RoutineVisualEntry, 
  VersionFilterMode, 
  RoutineViewMode,
  CarouselItemData,
  HorizontalRoutineSlot,
  RoutineCard,
  RoutineListHeader,
  RoutineCarouselNav,
  RoutineEmptyState
} from './workoutList';
import { computeCenteredCardIndex, computeTargetScrollLeft } from './workoutList/carouselMath';
import { useI18n } from '../utils/i18n';
import { copyTextToClipboard } from '../utils/mobileTransfer';
import { normalizeSearchText } from '../utils/exerciseFilters';

export const WorkoutListView: React.FC<WorkoutListViewProps> = ({
  user,
  routines,
  activeRoutineId,
  initialViewMode,
  onStartWorkout,
  onCreateManualWorkout,
  onGenerateQuickWorkout,
  onEditRoutine,
  onDuplicateRoutine,
  onDeleteRoutine,
  onShareRoutine,
  onReorderRoutines,
  onOpenHiitTimer,
  onOpenImportRoutine,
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
  onGenerateRoutines,
  onUpdateUser,
  periodizationStrategy = 'hypertrophy',
  setPeriodizationStrategy,
  onOpenVolumeBudget,
}) => {
  const { t, tr } = useI18n();
  const outerListRef = useRef<HTMLDivElement>(null);
  const carouselContainerRef = useRef<HTMLDivElement>(null);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedToast, setCopiedToast] = useState(false);
  const [holdingIdx, setHoldingIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [versionFilter, setVersionFilter] = useState<VersionFilterMode>('all');
  const [viewMode, setViewMode] = useState<RoutineViewMode>(() =>
    safeStorage.get<RoutineViewMode>('meutreino_routines_view_mode', initialViewMode || 'grid')
  );
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.min(896, Math.max(320, window.innerWidth - 32)) : 360
  );
  const [currentVisibleIdx, setCurrentVisibleIdx] = useState<number>(0);
  const currentIdxRef = useRef<number>(0);
  const programmaticScrollLockUntilRef = useRef<number>(0);
  const userSelectedAllTabRef = useRef<boolean>(false);
  const [selectedRoutineTab, setSelectedRoutineTab] = useState<string>(() => {
    if (activeRoutineId && routines.some((r) => r.id === activeRoutineId)) {
      return activeRoutineId;
    }
    return routines.length > 0 ? routines[0].id : 'all';
  });

  const handleToggleViewMode = useCallback((mode: RoutineViewMode) => {
    setViewMode(mode);
    safeStorage.set('meutreino_routines_view_mode', mode);
    soundManager.vibrate(10);
  }, []);

  // Painel de Geração & Personalização de Treinos
  const [isGeneratorOpen, setIsGeneratorOpen] = useState<boolean>(() => routines.length === 0);
  const [genSuccess, setGenSuccess] = useState(false);
  const copiedToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const genSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollToRoutineIndexRef = useRef<(idx: number) => void>(() => {});
  const filteredEntriesRef = useRef<RoutineVisualEntry[]>([]);

  useEffect(() => {
    return () => {
      if (copiedToastTimerRef.current) clearTimeout(copiedToastTimerRef.current);
      if (genSuccessTimerRef.current) clearTimeout(genSuccessTimerRef.current);
    };
  }, []);

  // Mede dinamicamente a largura do container do carrossel horizontal (inclusive ao alternar para Carrossel)
  useEffect(() => {
    if (viewMode !== 'carousel') return;
    const el = carouselContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const nextWidth = el.clientWidth;
      if (nextWidth > 0) {
        setContainerWidth(nextWidth);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => updateWidth());
      observer.observe(el);
      return () => observer.disconnect();
    } else {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
  }, [routines.length, viewMode]);

  const handleShareClick = useCallback((routine: GeneratedWorkoutRoutine) => {
    if (onShareRoutine) {
      onShareRoutine(routine);
    } else {
      const lines = [
        `🏋️ *${routine.name}* (${routine.subtitle})`,
        `Frequência: ${user.frequency || 4}x/sem · Total: ${routine.totalSets} séries`,
        '',
        'Exercícios:',
      ];
      routine.items.forEach((it, idx) => {
        lines.push(`${idx + 1}. *${it.exercise.name}* (${t.muscles[it.muscleKey] || MUSCLE_NAMES[it.muscleKey] || it.muscleKey}) — ${it.sets}×${it.reps}`);
      });
      const text = lines.join('\n');
      if (typeof navigator !== 'undefined' && navigator.share) {
        navigator.share({ title: routine.name, text }).catch(() => {});
      } else {
        void copyTextToClipboard(text).then((ok) => {
          if (!ok) return;
          setCopiedToast(true);
          if (copiedToastTimerRef.current) clearTimeout(copiedToastTimerRef.current);
          copiedToastTimerRef.current = setTimeout(() => {
            copiedToastTimerRef.current = null;
            setCopiedToast(false);
          }, 2500);
        });
      }
    }
  }, [onShareRoutine, user.frequency, t.muscles]);

  // Ordem natural dos treinos cadastrados ou gerados (A, B, C, D...)
  const sortedEntries = useMemo<RoutineVisualEntry[]>(() => {
    return routines.map((routine, idx) => ({
      routine,
      visualIdx: idx,
    }));
  }, [routines]);

  // Filtra por modo de versão + busca textual e re-indexa visualIdx para alinhamento 1:1
  const filteredEntries = useMemo<RoutineVisualEntry[]>(() => {
    let baseEntries = sortedEntries;

    if (versionFilter === 'latest') {
      // Identifica a versão mais alta de cada letra de treino para exibir apenas as mais recentes
      const latestVersionByLetter = new Map<string, number>();
      routines.forEach((r) => {
        const letterKey = (r.letter || 'A').toUpperCase();
        const curMax = latestVersionByLetter.get(letterKey) || 0;
        const v = r.version || 1;
        if (v > curMax) {
          latestVersionByLetter.set(letterKey, v);
        }
      });

      const latestRoutineIds = new Set<string>();
      routines.forEach((r) => {
        const letterKey = (r.letter || 'A').toUpperCase();
        const maxV = latestVersionByLetter.get(letterKey) || 1;
        if ((r.version || 1) === maxV || r.id === activeRoutineId) {
          latestRoutineIds.add(r.id);
        }
      });

      baseEntries = sortedEntries.filter(({ routine }) => latestRoutineIds.has(routine.id));
    } else if (versionFilter === 'custom') {
      baseEntries = sortedEntries.filter(({ routine }) => Boolean(routine.isCustom));
    }

    const q = normalizeSearchText(searchQuery.trim());
    const finalFiltered = !q
      ? baseEntries
      : baseEntries.filter(({ routine }) => {
          if (normalizeSearchText(routine.name).includes(q)) return true;
          if (normalizeSearchText(routine.subtitle).includes(q)) return true;
          if (normalizeSearchText(routine.letter).includes(q)) return true;
          if (routine.version && `v${routine.version}`.includes(q)) return true;
          return (routine.items || []).some((it) => {
            const localizedMuscle = normalizeSearchText(t.muscles[it.muscleKey] || '');
            const defaultMuscle = normalizeSearchText(MUSCLE_NAMES[it.muscleKey] || it.muscleKey || '');
            return (
              normalizeSearchText(it.exercise?.name).includes(q) ||
              defaultMuscle.includes(q) ||
              localizedMuscle.includes(q)
            );
          });
        });

    return finalFiltered.map((entry, idx) => ({
      routine: entry.routine,
      visualIdx: idx,
    }));
  }, [sortedEntries, routines, versionFilter, activeRoutineId, searchQuery, t.muscles]);

  // Mantém a aba selecionada válida (prioriza treino ativo ou primeiro treino para evitar scroll longo)
  useEffect(() => {
    if (filteredEntries.length === 0) {
      if (selectedRoutineTab !== 'all') setSelectedRoutineTab('all');
      return;
    }
    const shouldAutoFocusRoutine =
      (selectedRoutineTab === 'all' && !userSelectedAllTabRef.current) ||
      (selectedRoutineTab !== 'all' &&
        !filteredEntries.some((e) => e.routine.id === selectedRoutineTab));
    if (shouldAutoFocusRoutine) {
      const nextId =
        activeRoutineId && filteredEntries.some((e) => e.routine.id === activeRoutineId)
          ? activeRoutineId
          : filteredEntries[0].routine.id;
      setSelectedRoutineTab(nextId);
    }
  }, [filteredEntries, selectedRoutineTab, activeRoutineId]);

  // Rotinas exibidas na tela (Todas ou apenas a rotina selecionada para ZERO scroll)
  const displayedEntries = useMemo(() => {
    if (selectedRoutineTab === 'all') return filteredEntries;
    const match = filteredEntries.filter((e) => e.routine.id === selectedRoutineTab);
    return match.length > 0 ? match : filteredEntries;
  }, [filteredEntries, selectedRoutineTab]);

  // Calcula largura responsiva de cada card no carrossel horizontal
  const itemWidth = useMemo(() => {
    if (filteredEntries.length === 1) {
      return Math.min(containerWidth, 520);
    }
    if (containerWidth < 640) {
      return Math.max(276, containerWidth - 28);
    }
    if (containerWidth < 860) {
      return Math.floor(containerWidth * 0.64);
    }
    return Math.floor(containerWidth / 2);
  }, [containerWidth, filteredEntries.length]);

  // Índice do card onde está o treino ativo no carrossel
  const activeCardIdx = useMemo<number>(() => {
    if (!activeRoutineId) return -1;
    return filteredEntries.findIndex((entry) => entry.routine.id === activeRoutineId);
  }, [filteredEntries, activeRoutineId]);

  const scrollToRoutineIndex = useCallback(
    (targetIdx: number) => {
      if (filteredEntries.length === 0) return;
      const clampedIdx = Math.max(0, Math.min(filteredEntries.length - 1, targetIdx));
      currentIdxRef.current = clampedIdx;
      setCurrentVisibleIdx(clampedIdx);
      programmaticScrollLockUntilRef.current = Date.now() + 750;

      const selectedEntry = filteredEntries[clampedIdx];
      if (selectedEntry) {
        setSelectedRoutineTab(selectedEntry.routine.id);
      }

      if (outerListRef.current) {
        const targetLeft = computeTargetScrollLeft({
          targetIdx: clampedIdx,
          containerWidth,
          itemWidth,
          itemCount: filteredEntries.length,
        });
        outerListRef.current.scrollTo({
          left: targetLeft,
          behavior: 'smooth',
        });
      }
    },
    [filteredEntries, itemWidth, containerWidth]
  );

  scrollToRoutineIndexRef.current = scrollToRoutineIndex;
  filteredEntriesRef.current = filteredEntries;

  // Garante índice válido quando filtros reduzem a quantidade de treinos
  useEffect(() => {
    if (filteredEntries.length === 0) {
      currentIdxRef.current = 0;
      setCurrentVisibleIdx(0);
      return;
    }
    if (currentIdxRef.current >= filteredEntries.length) {
      const clamped = filteredEntries.length - 1;
      currentIdxRef.current = clamped;
      setCurrentVisibleIdx(clamped);
    }
  }, [filteredEntries.length]);

  const handleExecuteGenerate = useCallback((focus: FocusOption, frequency: number) => {
    let updatedProfile = user;
    const currentBudgets = user.muscleBudgets;
    const hasExistingBudgets = Boolean(currentBudgets && Object.keys(currentBudgets).length > 0);
    const focusChanged = focus !== user.focus;
    const budgetChanged = weeklyBudget !== user.weeklyBudget;

    let nextBudgets = currentBudgets;
    if (!hasExistingBudgets || focusChanged) {
      const presetWeights = getPresetWeights(focus);
      const adjustedWeights = { ...presetWeights };
      // Preserva explicitamente músculos excluídos (0 séries) pelo usuário
      if (hasExistingBudgets && currentBudgets) {
        (Object.keys(adjustedWeights) as Array<keyof typeof adjustedWeights>).forEach((m) => {
          if (currentBudgets[m] === 0) {
            adjustedWeights[m] = 0;
          }
        });
      }
      const hasAnyActive = Object.values(adjustedWeights).some((v) => v > 0);
      nextBudgets = scaleWeightsToBudget(hasAnyActive ? adjustedWeights : presetWeights, weeklyBudget);
    } else if (budgetChanged && currentBudgets) {
      // Preserva as proporções personalizadas pelo atleta e músculos excluídos (0) ao alterar o orçamento semanal
      const hasAnyActive = Object.values(currentBudgets).some((v) => v > 0);
      nextBudgets = scaleWeightsToBudget(
        hasAnyActive ? currentBudgets : getPresetWeights(focus),
        weeklyBudget
      );
    }

    if (onUpdateUser) {
      const updated = authStorage.updateProfile(user.id, {
        gender: user.gender || 'male',
        focus,
        frequency,
        level,
        preferredSplit: split,
        equip,
        restSeconds,
        weeklyBudget,
        muscleBudgets: nextBudgets,
        periodizationStrategy,
      });
      if (updated) {
        updatedProfile = updated;
        onUpdateUser(updated);
      }
    }
    const previousIds = new Set(routines.map((r) => r.id));
    onGenerateRoutines(updatedProfile);
    soundManager.playCelebration();
    soundManager.vibrate([20, 50, 40]);
    setGenSuccess(true);
    if (genSuccessTimerRef.current) clearTimeout(genSuccessTimerRef.current);
    genSuccessTimerRef.current = setTimeout(() => {
      genSuccessTimerRef.current = null;
      setGenSuccess(false);
      setIsGeneratorOpen(false);
      const firstNewIdx = filteredEntriesRef.current.findIndex(
        (entry) => !previousIds.has(entry.routine.id)
      );
      scrollToRoutineIndexRef.current(firstNewIdx >= 0 ? firstNewIdx : 0);
    }, 1800);
  }, [
    user,
    routines,
    level,
    split,
    equip,
    restSeconds,
    weeklyBudget,
    periodizationStrategy,
    onUpdateUser,
    onGenerateRoutines,
  ]);

  const handleScrollToActiveRoutine = useCallback(() => {
    if (activeCardIdx < 0) return;
    if (viewMode === 'grid' && activeRoutineId) {
      setSelectedRoutineTab(activeRoutineId);
      soundManager.vibrate(10);
      return;
    }
    scrollToRoutineIndex(activeCardIdx);
  }, [activeCardIdx, viewMode, activeRoutineId, scrollToRoutineIndex]);

  const handlePrevCard = useCallback(() => {
    scrollToRoutineIndex(currentIdxRef.current - 1);
  }, [scrollToRoutineIndex]);

  const handleNextCard = useCallback(() => {
    scrollToRoutineIndex(currentIdxRef.current + 1);
  }, [scrollToRoutineIndex]);

  const handleCarouselScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (Date.now() < programmaticScrollLockUntilRef.current) {
        return;
      }
      const nextIdx = computeCenteredCardIndex({
        scrollLeft: e.currentTarget.scrollLeft,
        containerWidth,
        itemWidth,
        itemCount: filteredEntries.length,
      });
      if (nextIdx !== currentIdxRef.current) {
        currentIdxRef.current = nextIdx;
        setCurrentVisibleIdx(nextIdx);
      }
    },
    [containerWidth, itemWidth, filteredEntries.length]
  );

  const handleUserCarouselInteraction = useCallback(() => {
    programmaticScrollLockUntilRef.current = 0;
  }, []);

  const handleReorderVisualCards = useCallback(
    (fromVisualIdx: number, toVisualIdx: number) => {
      if (fromVisualIdx === toVisualIdx || !onReorderRoutines) return;
      const fromRoutine = filteredEntries[fromVisualIdx]?.routine;
      const toRoutine = filteredEntries[toVisualIdx]?.routine;
      if (!fromRoutine || !toRoutine) return;

      const fromOriginalIdx = routines.findIndex((r) => r.id === fromRoutine.id);
      const toOriginalIdx = routines.findIndex((r) => r.id === toRoutine.id);

      if (fromOriginalIdx >= 0 && toOriginalIdx >= 0 && fromOriginalIdx !== toOriginalIdx) {
        onReorderRoutines(fromOriginalIdx, toOriginalIdx);
        soundManager.vibrate(25);
      }
    },
    [filteredEntries, routines, onReorderRoutines]
  );

  // Pointer Hold-and-Drag on Routine Card Grip Handle (180ms hold delay for fast, responsive pickup)
  const HOLD_TO_DRAG_DELAY_MS = 180;
  const HOLD_MOVE_TOLERANCE_PX = 16;
  const activeDragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  const handlePointerDownRoutineHandle = useCallback(
    (startVisualIdx: number, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;

      const activePointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      let dragUnlocked = false;
      let latestTarget = startVisualIdx;

      setHoldingIdx(startVisualIdx);

      const holdTimer = window.setTimeout(() => {
        dragUnlocked = true;
        setHoldingIdx(null);
        setDraggingIdx(startVisualIdx);
        setDropTargetIdx(startVisualIdx);
        setDragOffset({ x: 0, y: 0 });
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
        setDragOffset({ x: 0, y: 0 });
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

        setDragOffset({
          x: moveEvt.clientX - startX,
          y: moveEvt.clientY - startY,
        });

        const viewportW = window.innerWidth;
        if (moveEvt.clientX < 72) {
          outerListRef.current?.scrollBy({ left: -16, behavior: 'auto' });
        } else if (moveEvt.clientX > viewportW - 72) {
          outerListRef.current?.scrollBy({ left: 16, behavior: 'auto' });
        }

        const elUnder = document.elementFromPoint(moveEvt.clientX, moveEvt.clientY);
        const cardEl = elUnder?.closest('[data-routine-card-index]') as HTMLElement | null;
        if (cardEl) {
          const overIdx = parseInt(cardEl.getAttribute('data-routine-card-index') || '', 10);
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
        setDragOffset({ x: 0, y: 0 });
        if (dragUnlocked && latestTarget !== startVisualIdx) {
          handleReorderVisualCards(startVisualIdx, latestTarget);
        }
        setDraggingIdx(null);
        setDropTargetIdx(null);
      };

      const handlePointerCancel = (cancelEvt: PointerEvent) => {
        if (cancelEvt.pointerId !== activePointerId) return;
        cleanupListeners();
        setHoldingIdx(null);
        setDragOffset({ x: 0, y: 0 });
        setDraggingIdx(null);
        setDropTargetIdx(null);
      };

      activeDragCleanupRef.current = cleanupListeners;
      window.addEventListener('pointermove', handlePointerMove, { passive: false });
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
    },
    [handleReorderVisualCards]
  );

  const handleToggleMenu = useCallback((routineId: string) => {
    setOpenMenuId((prev) => (prev === routineId ? null : routineId));
    setConfirmDeleteId(null);
  }, []);

  const handleCloseMenu = useCallback(() => {
    setOpenMenuId(null);
    setConfirmDeleteId(null);
  }, []);

  const handleConfirmDelete = useCallback(
    (routineId: string) => {
      setConfirmDeleteId(null);
      setOpenMenuId(null);
      onDeleteRoutine?.(routineId);
    },
    [onDeleteRoutine]
  );

  const handleCardDragStart = useCallback(
    (visualIdx: number, e: React.DragEvent<HTMLDivElement>) => {
      setDraggingIdx(visualIdx);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(visualIdx));
    },
    []
  );

  const handleCardDragOver = useCallback(
    (visualIdx: number, e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDropTargetIdx((prev) => (prev === visualIdx ? prev : visualIdx));
    },
    []
  );

  const handleCardDrop = useCallback(
    (visualIdx: number, e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const fromIdx =
        draggingIdx !== null ? draggingIdx : parseInt(e.dataTransfer.getData('text/plain'), 10);
      if (!isNaN(fromIdx) && fromIdx !== visualIdx) {
        handleReorderVisualCards(fromIdx, visualIdx);
      }
      setHoldingIdx(null);
      setDraggingIdx(null);
      setDropTargetIdx(null);
    },
    [draggingIdx, handleReorderVisualCards]
  );

  const handleCardDragEnd = useCallback(() => {
    setHoldingIdx(null);
    setDraggingIdx(null);
    setDropTargetIdx(null);
  }, []);

  const handleDuplicateClick = useCallback(
    (routine: GeneratedWorkoutRoutine) => {
      if (!onDuplicateRoutine) return;
      const created = onDuplicateRoutine(routine);
      if (created && typeof created === 'object' && 'id' in created) {
        setSelectedRoutineTab(created.id);
      }
    },
    [onDuplicateRoutine]
  );

  const canReorder = Boolean(onReorderRoutines) && routines.length > 1;
  const hasEditHandler = Boolean(onEditRoutine);
  const hasDuplicateHandler = Boolean(onDuplicateRoutine);
  const hasDeleteHandler = Boolean(onDeleteRoutine);

  const carouselItemData = useMemo<CarouselItemData>(
    () => ({
      entries: filteredEntries,
      activeRoutineId,
      openMenuId,
      confirmDeleteId,
      holdingIdx,
      draggingIdx,
      dragOffset,
      dropTargetIdx,
      canReorder,
      hasEditHandler,
      hasDuplicateHandler,
      hasDeleteHandler,
      onToggleMenu: handleToggleMenu,
      onCloseMenu: handleCloseMenu,
      onRequestDeleteConfirm: setConfirmDeleteId,
      onConfirmDelete: handleConfirmDelete,
      onStartWorkout,
      onEditRoutine,
      onDuplicateRoutine: handleDuplicateClick,
      onShareRoutineClick: handleShareClick,
      onPointerDownGrip: handlePointerDownRoutineHandle,
      onCardDragStart: handleCardDragStart,
      onCardDragOver: handleCardDragOver,
      onCardDrop: handleCardDrop,
      onCardDragEnd: handleCardDragEnd,
    }),
    [
      filteredEntries,
      activeRoutineId,
      openMenuId,
      confirmDeleteId,
      holdingIdx,
      draggingIdx,
      dragOffset,
      dropTargetIdx,
      canReorder,
      hasEditHandler,
      hasDuplicateHandler,
      hasDeleteHandler,
      handleToggleMenu,
      handleCloseMenu,
      handleConfirmDelete,
      onStartWorkout,
      onEditRoutine,
      handleDuplicateClick,
      handleShareClick,
      handlePointerDownRoutineHandle,
      handleCardDragStart,
      handleCardDragOver,
      handleCardDrop,
      handleCardDragEnd,
    ]
  );

  const hasFilterActive = Boolean(searchQuery || versionFilter !== 'all');
  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setVersionFilter('all');
  }, []);

  return (
    <div className="space-y-4 sm:space-y-5 animate-fadeIn pb-[max(6.5rem,calc(5.5rem+env(safe-area-inset-bottom)))] sm:pb-20 w-full max-w-6xl mx-auto min-w-0 touch-pan-y relative">
      {copiedToast && (
        <div className="fixed top-[calc(5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs shadow-xl flex items-center gap-1.5 animate-fadeIn border border-emerald-400">
          <span>✓</span>
          <span>{t.copiedToClipboard}</span>
        </div>
      )}

      {/* Top Banner, Controles e Gerador de Treinos */}
      <RoutineListHeader
        user={user}
        routinesCount={routines.length}
        isGeneratorOpen={isGeneratorOpen}
        onToggleGenerator={() => {
          setIsGeneratorOpen((prev) => !prev);
          soundManager.vibrate(10);
        }}
        onGenerateQuickWorkout={onGenerateQuickWorkout}
        onCreateManualWorkout={onCreateManualWorkout}
        onOpenHiitTimer={onOpenHiitTimer}
        onOpenImportRoutine={onOpenImportRoutine}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        versionFilter={versionFilter}
        setVersionFilter={setVersionFilter}
        viewMode={viewMode}
        onToggleViewMode={handleToggleViewMode}
        hasCustomRoutines={routines.some((r) => r.isCustom)}
        activeCardIdx={activeCardIdx}
        onScrollToActiveRoutine={handleScrollToActiveRoutine}
        filteredCount={filteredEntries.length}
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
        onExecuteGenerate={handleExecuteGenerate}
        genSuccess={genSuccess}
      />

      {/* Estados Vazios (Sem treinos ou Nenhum resultado na busca) */}
      {routines.length === 0 || filteredEntries.length === 0 ? (
        <RoutineEmptyState
          totalRoutinesCount={routines.length}
          filteredCount={filteredEntries.length}
          searchQuery={searchQuery}
          hasFilterActive={hasFilterActive}
          onClearFilters={handleClearFilters}
          onOpenGenerator={() => setIsGeneratorOpen(true)}
          onGenerateQuickWorkout={onGenerateQuickWorkout}
          onCreateManualWorkout={onCreateManualWorkout}
        />
      ) : viewMode === 'grid' ? (
        /* Navegação por Abas Horizontais + Card Focado */
        <div className="space-y-4">
          {filteredEntries.length > 1 && (
            <div
              role="tablist"
              aria-label="Selecionar treino da semana"
              className="flex items-center gap-1 p-1 pr-4 sm:pr-1 rounded-2xl bg-[#0c1322] border border-slate-800/80 overflow-x-auto overscroll-x-contain no-scrollbar h-scroll-snap h-scroll-fade"
            >
              {filteredEntries.map(({ routine }) => {
                const isSelected = selectedRoutineTab === routine.id;
                const isActiveRoutine = routine.id === activeRoutineId;
                const cleanSubtitle =
                  routine.name.replace(/^(?:Treino|Workout|Entreno)\s+[A-Z0-9]+\s*[-–—:]?\s*/i, '').trim() ||
                  routine.subtitle;

                return (
                  <button
                    key={routine.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      userSelectedAllTabRef.current = false;
                      setSelectedRoutineTab(routine.id);
                      soundManager.vibrate(10);
                    }}
                    className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold select-none transition-[background-color,border-color,color,transform,opacity] flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 snap-start active:scale-[0.98] touch-manipulation ${
                      isSelected
                        ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                        : isActiveRoutine
                        ? 'text-amber-300 hover:bg-amber-500/10'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                    }`}
                  >
                    <span
                      className={`font-mono font-bold text-xs ${
                        isSelected
                          ? 'text-slate-950'
                          : isActiveRoutine
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {routine.letter}
                    </span>
                    <span className="max-w-[130px] truncate">
                      {cleanSubtitle || tr(`Treino ${routine.letter}`, `Workout ${routine.letter}`, `Entreno ${routine.letter}`)}
                    </span>
                    {isActiveRoutine && (
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          isSelected ? 'text-slate-950/75' : 'text-amber-400/90'
                        }`}
                      >
                        · {tr('Ativo', 'Active', 'Activo')}
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                role="tab"
                aria-selected={selectedRoutineTab === 'all'}
                onClick={() => {
                  userSelectedAllTabRef.current = true;
                  setSelectedRoutineTab('all');
                  soundManager.vibrate(10);
                }}
                className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold tabular-nums select-none transition-[background-color,border-color,color,transform,opacity] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 snap-start active:scale-[0.98] touch-manipulation ${
                  selectedRoutineTab === 'all'
                    ? 'bg-slate-100 text-slate-950 font-bold shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                }`}
              >
                <span>{t.common.all} ({filteredEntries.length})</span>
              </button>
            </div>
          )}

          <div
            className={`grid gap-4 ${
              displayedEntries.length === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
            }`}
          >
            {displayedEntries.map((entry) => (
              <RoutineCard
                key={entry.routine.id}
                entry={entry}
                isActive={activeRoutineId === entry.routine.id}
                isMenuOpen={openMenuId === entry.routine.id}
                isConfirmingDelete={confirmDeleteId === entry.routine.id}
                isDraggingThis={draggingIdx === entry.visualIdx}
                dragOffset={draggingIdx === entry.visualIdx ? dragOffset : undefined}
                isHoldingThis={holdingIdx === entry.visualIdx}
                isDropTargetThis={dropTargetIdx === entry.visualIdx && draggingIdx !== entry.visualIdx}
                canReorder={canReorder && displayedEntries.length > 1}
                hasEditHandler={hasEditHandler}
                hasDuplicateHandler={hasDuplicateHandler}
                hasDeleteHandler={hasDeleteHandler}
                onToggleMenu={handleToggleMenu}
                onCloseMenu={handleCloseMenu}
                onRequestDeleteConfirm={setConfirmDeleteId}
                onConfirmDelete={handleConfirmDelete}
                onStartWorkout={onStartWorkout}
                onEditRoutine={onEditRoutine}
                onDuplicateRoutine={handleDuplicateClick}
                onShareRoutineClick={handleShareClick}
                onPointerDownGrip={handlePointerDownRoutineHandle}
                onCardDragStart={handleCardDragStart}
                onCardDragOver={handleCardDragOver}
                onCardDrop={handleCardDrop}
                onCardDragEnd={handleCardDragEnd}
              />
            ))}
          </div>
        </div>
      ) : (
        /* Carrossel Horizontal Nativo com Scroll-Snap */
        <div className="space-y-2.5">
          {/* Navegação Rápida com abas de divisão e setas */}
          <RoutineCarouselNav
            entries={filteredEntries}
            currentVisibleIdx={currentVisibleIdx}
            activeRoutineId={activeRoutineId}
            onSelectIndex={scrollToRoutineIndex}
            onPrev={handlePrevCard}
            onNext={handleNextCard}
          />

          {/* Container Nativo com Scroll-Snap Horizontal */}
          <div
            ref={carouselContainerRef}
            onTouchStart={handleUserCarouselInteraction}
            onWheel={handleUserCarouselInteraction}
            className="w-full min-w-0 overflow-hidden"
          >
            <div
              ref={outerListRef}
              onScroll={handleCarouselScroll}
              className="flex overflow-x-auto snap-x snap-mandatory overscroll-x-contain no-scrollbar sm:theme-scrollbar items-start"
            >
              {filteredEntries.map((entry, index) => (
                <HorizontalRoutineSlot
                  key={entry.routine.id}
                  index={index}
                  itemWidth={itemWidth}
                  data={carouselItemData}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
