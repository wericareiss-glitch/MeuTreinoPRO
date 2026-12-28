/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  Pencil,
  Check,
  Minus,
  Plus,
  Flame,
  Copy,
  Zap,
  Trash2,
  History,
  ArrowRight,
  Disc,
} from 'lucide-react';
import { SetType } from '../../types/workout';
import { calculate1RM, parseDecimalNumber } from '../../utils/storage';
import { checkSetPR, ExercisePRData } from '../../utils/prEngine';
import { soundManager } from '../../utils/audio';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp, getPreferredScrollBehavior } from '../../utils/mobileInput';
import { HoldRepeatButton } from '../common/HoldRepeatButton';
import { SetLogData, LocalSetLog } from './types';
import { useI18n } from '../../utils/i18n';
import {
  displayToKg,
  formatWeight,
  formatWeightDelta,
  formatWeightValue,
  kgToDisplay,
  useWeightUnit,
} from '../../utils/weightUnit';

interface SetRowProps {
  setNum: number;
  sIdx: number;
  exerciseId: string;
  exerciseName: string;
  logKey: string;
  setLog: SetLogData;
  localLog: LocalSetLog;
  isExpanded: boolean;
  onToggleExpand: (logKey: string, expanded: boolean) => void;
  prevSetRecord: { weight: string; reps: string } | null;
  setAutoProgression: { suggestedKg: number; incrementKg: number } | null;
  historicalPR: ExercisePRData;
  targetMaxReps: number;
  prevSessionSet: { weight?: string; reps?: string } | null;
  weightStep?: number;
  isBodyweight?: boolean;
  onInputChange: (logKey: string, field: 'weight' | 'reps', val: string) => void;
  onChangeSetType?: (logKey: string, nextType: SetType) => void;
  onOpenPlateCalculator?: (logKey: string, currentWeightKg: number) => void;
  onCompleteSet: (logKey: string, finalWeight: string, finalReps: string) => void;
  onReplicateSet?: (targetSetNum: number, sourceSetNum: number) => void;
  onRepeatAndCompleteSet?: (targetSetNum: number, sourceSetNum: number) => void;
  onDeleteSet?: (setNum: number) => void;
  simplifiedMode?: boolean;
  isNextPendingSet?: boolean;
}

const SWIPE_REVEAL_WIDTH = 96;

export const SetRow: React.FC<SetRowProps> = React.memo(({
  setNum,
  sIdx,
  exerciseName,
  logKey,
  setLog,
  localLog,
  isExpanded,
  onToggleExpand,
  prevSetRecord,
  setAutoProgression,
  historicalPR,
  targetMaxReps,
  prevSessionSet,
  weightStep = 2.5,
  isBodyweight = false,
  onInputChange,
  onChangeSetType,
  onOpenPlateCalculator,
  onCompleteSet,
  onReplicateSet,
  onRepeatAndCompleteSet,
  onDeleteSet,
  simplifiedMode = false,
  isNextPendingSet = true,
}) => {
  const { tr } = useI18n();
  const [weightUnit] = useWeightUnit();
  const [isSwipeRevealed, setIsSwipeRevealed] = useState<boolean>(false);
  const [justCompleted, setJustCompleted] = useState<boolean>(false);
  const [focusedField, setFocusedField] = useState<'weight' | 'reps' | null>(null);
  const [lbDraft, setLbDraft] = useState<string | null>(null);

  const pointerStartRef = useRef<{ pointerId: number; x: number; y: number; baseOffset: number } | null>(null);
  const swipePointerIdRef = useRef<number | null>(null);
  const swipeSurfaceRef = useRef<HTMLDivElement | null>(null);
  const swipeOffsetRef = useRef<number>(0);
  const isSwipingRef = useRef<boolean>(false);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const weightInputRef = useRef<HTMLInputElement | null>(null);
  const repsInputRef = useRef<HTMLInputElement | null>(null);
  const scrollIntoViewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCompleteTapAtRef = useRef<number>(0);
  const prevDoneRef = useRef<boolean>(setLog.done);

  useEffect(() => {
    return () => {
      if (scrollIntoViewTimerRef.current) {
        clearTimeout(scrollIntoViewTimerRef.current);
      }
      if (blurTimerRef.current) {
        clearTimeout(blurTimerRef.current);
      }
    };
  }, []);

  const clearBlurTimer = () => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  };

  const handleFieldFocus = (
    field: 'weight' | 'reps',
    e: React.FocusEvent<HTMLInputElement>
  ) => {
    clearBlurTimer();
    setFocusedField(field);
    selectInputOnFocus(e.currentTarget);
    const isTouchViewport =
      typeof window !== 'undefined' &&
      (window.innerWidth < 640 ||
        (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches));
    if (isTouchViewport) {
      if (scrollIntoViewTimerRef.current) {
        clearTimeout(scrollIntoViewTimerRef.current);
      }
      scrollIntoViewTimerRef.current = setTimeout(() => {
        scrollIntoViewTimerRef.current = null;
        const rowEl = rowRef.current;
        if (!rowEl) return;
        const vv = window.visualViewport;
        const visibleTop = vv ? vv.offsetTop : 0;
        const visibleHeight = vv ? vv.height : window.innerHeight;
        const rect = rowEl.getBoundingClientRect();
        const isObscured = rect.bottom > visibleTop + visibleHeight - 28 || rect.top < visibleTop + 56;
        if (isObscured) {
          rowEl.scrollIntoView({ block: 'center', behavior: getPreferredScrollBehavior() });
        }
      }, 180);
    }
  };

  const handleFieldBlur = (field: 'weight' | 'reps') => {
    clearBlurTimer();
    blurTimerRef.current = setTimeout(() => {
      blurTimerRef.current = null;
      setFocusedField((curr) => (curr === field ? null : curr));
    }, 150);
  };

  // Feedback visual tátil ao concluir série (compensa ausência de vibração no iOS)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (setLog.done && !prevDoneRef.current) {
      setJustCompleted(true);
      setFocusedField(null);
      timer = setTimeout(() => setJustCompleted(false), 320);
    }
    prevDoneRef.current = setLog.done;
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [setLog.done]);

  const currWeightVal = localLog.weight !== undefined ? localLog.weight : setLog.weight;
  const currRepsVal = localLog.reps !== undefined ? localLog.reps : setLog.reps;

  // Limpa o rascunho em lb ao sair do modo lb ou quando o campo perde foco / recebe atualização externa
  useEffect(() => {
    if (weightUnit === 'kg') {
      setLbDraft(null);
      return;
    }
    if (focusedField !== 'weight') {
      setLbDraft(null);
    }
  }, [weightUnit, focusedField, currWeightVal]);

  const formatKgStrForUnit = (rawKgStr: string): string => {
    if (!rawKgStr || !rawKgStr.trim()) return '';
    if (weightUnit === 'kg') return rawKgStr;
    const parsed = parseDecimalNumber(rawKgStr);
    if (!Number.isFinite(parsed)) return '';
    return formatWeightValue(parsed, 'lb', 1);
  };

  const displayWeightInputVal =
    weightUnit === 'lb'
      ? lbDraft !== null
        ? lbDraft
        : formatKgStrForUnit(currWeightVal)
      : currWeightVal;

  // 1RM Estimado puro (calculado internamente em kg)
  const est1RM = calculate1RM(currWeightVal, currRepsVal);

  // Detecção de PR na série (séries de aquecimento nunca contam como PR)
  const setWeightNum = parseDecimalNumber(currWeightVal) || 0;
  const setRepsNum = parseInt(currRepsVal, 10) || 0;
  const prResult =
    setLog.setType === 'warmup'
      ? null
      : checkSetPR(exerciseName, setWeightNum, setRepsNum, historicalPR);

  // Valores de fallback inteligentes (sempre em kg internamente)
  const smartFallbackWeight =
    (prevSessionSet?.weight && parseDecimalNumber(prevSessionSet.weight) > 0 ? prevSessionSet.weight : '') ||
    (prevSetRecord?.weight && parseDecimalNumber(prevSetRecord.weight) > 0 ? prevSetRecord.weight : '') ||
    (setAutoProgression?.suggestedKg ? setAutoProgression.suggestedKg.toString() : '');

  const smartFallbackWeightDisplay = formatKgStrForUnit(smartFallbackWeight);

  const smartFallbackReps =
    (prevSessionSet?.reps && parseInt(prevSessionSet.reps, 10) > 0 ? prevSessionSet.reps : '') ||
    (prevSetRecord?.reps && parseInt(prevSetRecord.reps, 10) > 0 ? prevSetRecord.reps : '') ||
    targetMaxReps.toString();

  const adjustWeightByStep = (delta: number) => {
    const parsedCurr = parseDecimalNumber(currWeightVal);
    const parsedFallback = parseDecimalNumber(smartFallbackWeight);
    const defaultStartKg = isBodyweight ? 0 : 20;
    const baseKg =
      currWeightVal.trim() !== '' && Number.isFinite(parsedCurr)
        ? parsedCurr
        : Number.isFinite(parsedFallback) && parsedFallback > 0
        ? parsedFallback
        : defaultStartKg;

    if (weightUnit === 'lb') {
      const baseDisplay = kgToDisplay(baseKg, 'lb');
      const nextDisplay = Math.max(0, Math.round((baseDisplay + delta) * 10) / 10);
      const nextKg = displayToKg(nextDisplay, 'lb');
      setLbDraft(String(nextDisplay));
      onInputChange(logKey, 'weight', nextKg.toString());
    } else {
      const nextW = Math.max(0, Math.round((baseKg + delta) * 10) / 10);
      onInputChange(logKey, 'weight', nextW.toString());
    }
    soundManager.vibrate(15);
  };

  const adjustRepsByStep = (delta: number) => {
    const baseR = parseInt(currRepsVal, 10) || parseInt(smartFallbackReps, 10) || targetMaxReps;
    const nextR = Math.max(1, baseR + delta);
    onInputChange(logKey, 'reps', nextR.toString());
    soundManager.vibrate(15);
  };

  const handleFinishSetClick = () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastCompleteTapAtRef.current < 350) return;
    lastCompleteTapAtRef.current = now;

    soundManager.vibrate(setLog.done ? 20 : [35, 25, 45]);

    const parsedCurrW = parseDecimalNumber(currWeightVal);
    const finalWeight =
      currWeightVal.trim() !== '' && Number.isFinite(parsedCurrW) && parsedCurrW >= 0
        ? currWeightVal
        : smartFallbackWeight || (isBodyweight ? '0' : currWeightVal);
    const finalReps =
      currRepsVal && parseInt(currRepsVal, 10) > 0
        ? currRepsVal
        : smartFallbackReps || currRepsVal;

    onCompleteSet(logKey, finalWeight, finalReps);
  };

  const applySwipeTransform = (offsetPx: number, swiping: boolean) => {
    swipeOffsetRef.current = offsetPx;
    isSwipingRef.current = swiping;
    const surface = swipeSurfaceRef.current;
    if (!surface) return;
    surface.style.transitionDuration = swiping ? '0ms' : '';
    surface.style.willChange = swiping ? 'transform' : '';
    surface.style.transform = offsetPx !== 0 ? `translate3d(${offsetPx}px, 0, 0)` : '';
  };

  const closeSwipe = () => {
    setIsSwipeRevealed(false);
    applySwipeTransform(0, false);
  };

  const releasePointerCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipePointerIdRef.current !== null) {
      try {
        if (e.currentTarget.hasPointerCapture?.(swipePointerIdRef.current)) {
          e.currentTarget.releasePointerCapture(swipePointerIdRef.current);
        }
      } catch {
        // Ignore release errors
      }
      swipePointerIdRef.current = null;
    }
  };

  // Swipe seguro: arrastar para a esquerda revela e trava o botão Excluir (exige toque explícito para apagar)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    if (pointerStartRef.current !== null && pointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    if ((e.target as HTMLElement).closest('input, button, select, a')) {
      return;
    }
    // Zona morta de 24px nas bordas evita conflito com o gesto nativo "Voltar" do Android/iOS
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 0;
    if (!isSwipeRevealed && (e.clientX < 24 || (viewportW > 0 && e.clientX > viewportW - 24))) {
      return;
    }
    pointerStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      baseOffset: isSwipeRevealed ? -SWIPE_REVEAL_WIDTH : 0,
    };
    swipePointerIdRef.current = null;
    isSwipingRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current || pointerStartRef.current.pointerId !== e.pointerId) return;
    const diffX = e.clientX - pointerStartRef.current.x;
    const diffY = e.clientY - pointerStartRef.current.y;

    // Se o usuário estiver deslizando verticalmente antes de engatar o swipe, libera para o scroll nativo
    if (!isSwipingRef.current && Math.abs(diffY) > 8 && Math.abs(diffY) > Math.abs(diffX)) {
      pointerStartRef.current = null;
      applySwipeTransform(isSwipeRevealed ? -SWIPE_REVEAL_WIDTH : 0, false);
      return;
    }

    const wantsHorizontalSwipe =
      isSwipingRef.current ||
      (Math.abs(diffX) > 20 &&
        Math.abs(diffX) > Math.abs(diffY) * 1.8 &&
        (diffX < 0 || isSwipeRevealed));

    if (wantsHorizontalSwipe) {
      e.stopPropagation();
      if (swipePointerIdRef.current === null) {
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          swipePointerIdRef.current = e.pointerId;
        } catch {
          // Ignore environments without pointer capture
        }
      }
      const nextOffset = pointerStartRef.current.baseOffset + diffX;
      applySwipeTransform(Math.max(-SWIPE_REVEAL_WIDTH - 12, Math.min(0, nextOffset)), true);
    } else if (!isSwipingRef.current && Math.abs(diffY) > 12) {
      pointerStartRef.current = null;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartRef.current && pointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    releasePointerCapture(e);
    if (pointerStartRef.current && isSwipingRef.current) {
      e.stopPropagation();
      if (swipeOffsetRef.current <= -SWIPE_REVEAL_WIDTH / 2) {
        setIsSwipeRevealed(true);
        applySwipeTransform(-SWIPE_REVEAL_WIDTH, false);
        soundManager.vibrate(15);
      } else {
        closeSwipe();
      }
    } else if (isSwipeRevealed && pointerStartRef.current) {
      // Toque simples na linha fecha o botão de exclusão revelado
      closeSwipe();
    }
    pointerStartRef.current = null;
    isSwipingRef.current = false;
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartRef.current && pointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    releasePointerCapture(e);
    pointerStartRef.current = null;
    applySwipeTransform(isSwipeRevealed ? -SWIPE_REVEAL_WIDTH : 0, false);
  };

  const stepLabel = Number.isInteger(weightStep) ? `${weightStep}` : weightStep.toFixed(1);
  const canRepeatPrevSet = Boolean(
    (isNextPendingSet || isExpanded) &&
      sIdx > 0 &&
      prevSessionSet &&
      (parseDecimalNumber(prevSessionSet.weight || '0') > 0 ||
        (isBodyweight && parseInt(prevSessionSet.reps || '0', 10) > 0))
  );
  const showMobileLastHistoryBtn = Boolean(
    (isNextPendingSet || isExpanded) && prevSetRecord && !setLog.done && !canRepeatPrevSet
  );
  const compactPrevLabel = prevSessionSet
    ? isBodyweight && (parseDecimalNumber(prevSessionSet.weight || '0') || 0) === 0
      ? `${tr('Corporal', 'BW', 'Corporal')} × ${prevSessionSet.reps || '0'}`
      : `${isBodyweight ? '+' : ''}${formatWeight(parseDecimalNumber(prevSessionSet.weight || '0') || 0, weightUnit)} × ${prevSessionSet.reps || '0'}`
    : '';

  const doubleStep = Math.round(weightStep * 2 * 10) / 10;
  const doubleStepLabel = Number.isInteger(doubleStep) ? `${doubleStep}` : doubleStep.toFixed(1);

  const currentSetType: SetType = setLog.setType || 'working';
  const cycleSetType = () => {
    if (!onChangeSetType) return;
    const order: SetType[] = ['working', 'warmup', 'drop', 'failure'];
    const nextIdx = (order.indexOf(currentSetType) + 1) % order.length;
    onChangeSetType(logKey, order[nextIdx]);
    soundManager.vibrate(12);
  };

  const setTypeMeta = (() => {
    switch (currentSetType) {
      case 'warmup':
        return {
          short: 'W',
          label: tr('Aquecimento (W)', 'Warm-up (W)', 'Calentamiento (W)'),
          badgeClass: 'bg-amber-500/15 text-amber-300 border border-amber-500/40',
        };
      case 'drop':
        return {
          short: 'D',
          label: tr('Drop-set (D)', 'Drop set (D)', 'Drop-set (D)'),
          badgeClass: 'bg-violet-500/15 text-violet-300 border border-violet-500/40',
        };
      case 'failure':
        return {
          short: 'F',
          label: tr('Até a Falha (F)', 'To Failure (F)', 'Al Fallo (F)'),
          badgeClass: 'bg-rose-500/15 text-rose-300 border border-rose-500/40',
        };
      default:
        return {
          short: String(setNum),
          label: tr(`Série de trabalho #${setNum} (toque p/ W/D/F)`, `Working set #${setNum} (tap for W/D/F)`, `Serie efectiva #${setNum} (toca p/ W/D/F)`),
          badgeClass: setLog.done
            ? 'text-emerald-400/85'
            : isNextPendingSet || focusedField !== null
              ? 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/25'
              : 'text-slate-400 hover:text-slate-200 border border-transparent hover:border-slate-700/80',
        };
    }
  })();

  return (
    <div
      ref={rowRef}
      data-set-row="true"
      data-self-scroll="true"
      className="relative overflow-hidden border-b border-slate-800/60 last:border-b-0 touch-pan-y"
    >
      {/* Camada vermelha revelada ao arrastar para a esquerda (exige toque explícito para excluir) */}
      <button
        type="button"
        className="absolute inset-y-0 right-0 w-24 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 flex items-center justify-center gap-1.5 text-white btn-solid-white-text font-black text-xs px-2 select-none cursor-pointer z-0 touch-manipulation"
        onClick={(e) => {
          e.stopPropagation();
          closeSwipe();
          if (onDeleteSet) {
            soundManager.vibrate(30);
            onDeleteSet(setNum);
          }
        }}
        aria-label={tr(`Excluir série ${setNum}`, `Delete set ${setNum}`, `Eliminar serie ${setNum}`)}
      >
        <Trash2 className="w-4 h-4 stroke-[2.5]" />
        <span>{tr('Excluir', 'Delete', 'Eliminar')}</span>
      </button>

      {/* Conteúdo da linha deslocável */}
      <div
        ref={swipeSurfaceRef}
        className={`relative z-10 bg-[#080d19] transition-transform duration-200 ${
          justCompleted ? 'animate-set-pop' : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
      >
        {/* ==========================================
            MODO A: SÉRIE CONCLUÍDA (Compacta)
            ========================================== */}
        {setLog.done && !isExpanded ? (
          <div className="px-2.5 py-2 sm:p-2.5 bg-emerald-950/15 transition-colors">
            <div className="flex items-center justify-between gap-2 sm:grid sm:grid-cols-12 sm:gap-1">
              {/* Índice / Tipo da série no mobile (W = Aquec., D = Drop, F = Falha) */}
              <button
                type="button"
                onClick={cycleSetType}
                disabled={!onChangeSetType}
                title={setTypeMeta.label}
                aria-label={setTypeMeta.label}
                className={`sm:hidden w-8 min-h-[44px] h-11 rounded-lg font-mono text-xs font-black shrink-0 tabular-nums flex items-center justify-center transition-colors touch-manipulation ${
                  onChangeSetType ? 'cursor-pointer active:scale-90' : ''
                } ${setTypeMeta.badgeClass}`}
              >
                {setTypeMeta.short}
              </button>

              {/* 1. Anterior + Badge de Tipo (Desktop) */}
              <div className="hidden sm:flex sm:col-span-3 items-center justify-center gap-1.5 text-center font-mono text-[11px] text-slate-500 truncate tabular-nums">
                <button
                  type="button"
                  onClick={cycleSetType}
                  disabled={!onChangeSetType}
                  title={setTypeMeta.label}
                  aria-label={setTypeMeta.label}
                  className={`w-7 h-7 sm:w-6 sm:h-6 rounded-md font-mono text-[11px] font-black shrink-0 flex items-center justify-center transition-colors touch-manipulation ${
                    onChangeSetType ? 'cursor-pointer active:scale-90' : ''
                  } ${setTypeMeta.badgeClass}`}
                >
                  {setTypeMeta.short}
                </button>
                <span className="truncate">
                  {prevSetRecord
                    ? isBodyweight && (parseDecimalNumber(prevSetRecord.weight) || 0) === 0
                      ? `${tr('Corporal', 'BW', 'Corporal')} × ${prevSetRecord.reps}`
                      : `${isBodyweight ? '+' : ''}${formatWeightValue(parseDecimalNumber(prevSetRecord.weight) || 0, weightUnit)}${weightUnit === 'lb' ? 'lb' : 'k'} × ${prevSetRecord.reps}`
                    : '-'}
                </span>
              </div>

              {/* 2. Carga */}
              <div className="flex-1 sm:col-span-4 text-center min-w-0">
                <span className="font-mono font-black text-emerald-300 text-sm sm:text-base truncate block tabular-nums">
                  {isBodyweight
                    ? setWeightNum > 0
                      ? `+${formatWeight(setWeightNum, weightUnit, { space: true })}`
                      : tr('Corporal', 'Bodyweight', 'Corporal')
                    : formatWeight(setWeightNum, weightUnit, { space: true })}
                </span>
              </div>

              {/* 3. Reps */}
              <div className="w-[72px] sm:w-auto sm:col-span-3 text-center min-w-0 shrink-0">
                <span className="font-mono font-bold text-white text-sm truncate block tabular-nums">
                  {currRepsVal || '0'} reps
                </span>
              </div>

              {/* 4. Ações (alvos táteis ≥ 44px no mobile) */}
              <div className="sm:col-span-2 flex items-center justify-end gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleExpand(logKey, true)}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  title={tr('Editar série', 'Edit set', 'Editar serie')}
                  aria-label={tr('Editar série', 'Edit set', 'Editar serie')}
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleFinishSetClick}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-emerald-500 text-slate-950 font-bold flex items-center justify-center cursor-pointer shadow-sm active:scale-90 transition-transform touch-manipulation"
                  title={tr('Desmarcar série', 'Uncheck set', 'Desmarcar serie')}
                  aria-label={tr('Desmarcar série', 'Uncheck set', 'Desmarcar serie')}
                >
                  <Check className="w-5 h-5 stroke-[3]" />
                </button>
              </div>
            </div>

            {/* Detalhes extras se houver PR */}
            {prResult && (
              <div className="mt-1.5 flex items-center justify-center">
                <span className="text-amber-300 font-bold text-[11px] flex items-center gap-1 bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/30">
                  <Flame className="w-3 h-3 text-amber-400 fill-current" />
                  <span>{tr('NOVO RECORDE PESSOAL (PR)!', 'NEW PERSONAL RECORD (PR)!', '¡NUEVO RÉCORD PERSONAL (PR)!')}</span>
                </span>
              </div>
            )}
          </div>
        ) : (
          /* ==========================================
              MODO B: SÉRIE PENDENTE / EXPANDIDA
              ========================================== */
          <div
            className={`px-2.5 py-2.5 sm:p-2.5 transition-colors ${
              setLog.done
                ? 'bg-emerald-950/20'
                : focusedField !== null
                ? 'bg-emerald-500/[0.07]'
                : isNextPendingSet
                ? 'bg-emerald-500/[0.04]'
                : 'bg-transparent hover:bg-slate-900/30'
            }`}
          >
            <div className="flex items-center justify-between gap-2 sm:grid sm:grid-cols-12 sm:gap-1">
              {/* Índice / Tipo da série no mobile (toque para alternar Trabalho / W / D / F) */}
              <button
                type="button"
                onClick={cycleSetType}
                disabled={!onChangeSetType}
                title={setTypeMeta.label}
                aria-label={setTypeMeta.label}
                className={`sm:hidden w-8 min-h-[44px] h-[46px] rounded-lg font-mono text-xs font-black shrink-0 tabular-nums flex items-center justify-center transition-colors touch-manipulation ${
                  onChangeSetType ? 'cursor-pointer active:scale-90' : ''
                } ${setTypeMeta.badgeClass}`}
              >
                {setTypeMeta.short}
              </button>

              {/* 1. Anterior + Badge de Tipo (Desktop/Tablet) */}
              <div className="hidden sm:flex sm:col-span-3 items-center justify-center gap-1.5 text-center">
                <button
                  type="button"
                  onClick={cycleSetType}
                  disabled={!onChangeSetType}
                  title={setTypeMeta.label}
                  aria-label={setTypeMeta.label}
                  className={`w-7 h-7 sm:w-6 sm:h-6 rounded-md font-mono text-[11px] font-black shrink-0 flex items-center justify-center transition-colors touch-manipulation ${
                    onChangeSetType ? 'cursor-pointer active:scale-90' : ''
                  } ${setTypeMeta.badgeClass}`}
                >
                  {setTypeMeta.short}
                </button>
                {prevSetRecord ? (
                  <button
                    type="button"
                    onClick={() => {
                      onInputChange(logKey, 'weight', prevSetRecord.weight);
                      onInputChange(logKey, 'reps', prevSetRecord.reps);
                      soundManager.vibrate(15);
                    }}
                    className="font-mono text-[11px] text-slate-400 hover:text-emerald-300 transition-colors cursor-pointer truncate tabular-nums touch-manipulation"
                    title={tr('Toque para preencher com o treino anterior', 'Tap to fill from previous session', 'Toca para rellenar con la sesión anterior')}
                  >
                    {isBodyweight && (parseDecimalNumber(prevSetRecord.weight) || 0) === 0
                      ? `${tr('Corporal', 'BW', 'Corporal')} × ${prevSetRecord.reps}`
                      : `${isBodyweight ? '+' : ''}${formatWeightValue(parseDecimalNumber(prevSetRecord.weight) || 0, weightUnit)}${weightUnit === 'lb' ? 'lb' : 'k'} × ${prevSetRecord.reps}`}
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-slate-600">-</span>
                )}
              </div>

              {/* 2. Carga (Mobile: campo amplo >=46px sem botões estreitos; Desktop: steppers inline) */}
              <div className="flex-1 sm:col-span-4 flex items-center justify-center gap-1.5 min-w-0">
                <HoldRepeatButton
                  onStep={() => adjustWeightByStep(-weightStep)}
                  className="hidden sm:flex w-9 h-10 min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 items-center justify-center text-xs font-bold cursor-pointer transition-colors active:scale-90 touch-manipulation shadow-sm shrink-0"
                  title={tr(`Diminuir carga (-${stepLabel} ${weightUnit})`, `Decrease weight (-${stepLabel} ${weightUnit})`, `Disminuir carga (-${stepLabel} ${weightUnit})`)}
                  aria-label={tr(`Diminuir carga em ${stepLabel} ${weightUnit}`, `Decrease weight by ${stepLabel} ${weightUnit}`, `Disminuir carga en ${stepLabel} ${weightUnit}`)}
                >
                  <Minus className="w-3.5 h-3.5 stroke-[2.75]" />
                </HoldRepeatButton>
                <div className="flex items-center justify-center flex-1 sm:min-w-[58px] sm:max-w-[88px]">
                  <input
                    ref={weightInputRef}
                    type="text"
                    inputMode="decimal"
                    enterKeyHint="next"
                    pattern="[0-9]*[.,]?[0-9]*"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck="false"
                    placeholder={
                      smartFallbackWeightDisplay ||
                      (isBodyweight ? `+${weightUnit}` : '0')
                    }
                    value={displayWeightInputVal}
                    onFocus={(e) => handleFieldFocus('weight', e)}
                    onMouseUp={preserveFocusSelectionOnMouseUp}
                    onBlur={() => handleFieldBlur('weight')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        repsInputRef.current?.focus();
                      }
                    }}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
                      const parts = raw.split('.');
                      const sanitized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
                      if (weightUnit === 'lb') {
                        setLbDraft(sanitized);
                        if (sanitized === '') {
                          onInputChange(logKey, 'weight', '');
                        } else {
                          const parsed = parseDecimalNumber(sanitized);
                          if (Number.isFinite(parsed)) {
                            onInputChange(logKey, 'weight', displayToKg(parsed, 'lb').toString());
                          }
                        }
                      } else {
                        onInputChange(logKey, 'weight', sanitized);
                      }
                    }}
                    aria-label={tr(`Carga em ${weightUnit} da série ${setNum}`, `Weight in ${weightUnit} for set ${setNum}`, `Carga en ${weightUnit} de la serie ${setNum}`)}
                    className="w-full h-[46px] sm:h-10 bg-[#060a12] border border-slate-700 focus:border-emerald-500 rounded-xl px-2 sm:px-1 text-center font-mono font-black text-base tabular-nums text-white focus:outline-none transition-colors"
                  />
                </div>
                <HoldRepeatButton
                  onStep={() => adjustWeightByStep(weightStep)}
                  className="hidden sm:flex w-9 h-10 min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 items-center justify-center text-xs font-bold cursor-pointer transition-colors active:scale-90 touch-manipulation shadow-sm shrink-0"
                  title={tr(`Aumentar carga (+${stepLabel} ${weightUnit})`, `Increase weight (+${stepLabel} ${weightUnit})`, `Aumentar carga (+${stepLabel} ${weightUnit})`)}
                  aria-label={tr(`Aumentar carga em ${stepLabel} ${weightUnit}`, `Increase weight by ${stepLabel} ${weightUnit}`, `Aumentar carga en ${stepLabel} ${weightUnit}`)}
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
                </HoldRepeatButton>
              </div>

              {/* 3. Repetições (Mobile: campo amplo 96×46px; Desktop: steppers inline) */}
              <div className="sm:col-span-3 flex items-center justify-center gap-1.5 shrink-0">
                <HoldRepeatButton
                  onStep={() => adjustRepsByStep(-1)}
                  className="hidden sm:flex w-8 h-10 min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 items-center justify-center text-xs font-bold cursor-pointer transition-colors active:scale-90 touch-manipulation shadow-sm shrink-0"
                  title={tr('Diminuir 1 repetição', 'Decrease 1 rep', 'Disminuir 1 repetición')}
                  aria-label={tr('Diminuir 1 repetição', 'Decrease 1 rep', 'Disminuir 1 repetición')}
                >
                  <Minus className="w-3.5 h-3.5 stroke-[2.75]" />
                </HoldRepeatButton>
                <div className="flex items-center justify-center w-[96px] sm:w-[54px] shrink-0">
                  <input
                    ref={repsInputRef}
                    type="text"
                    inputMode="numeric"
                    enterKeyHint="done"
                    pattern="[0-9]*"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck="false"
                    placeholder={smartFallbackReps || targetMaxReps.toString()}
                    value={currRepsVal}
                    onFocus={(e) => handleFieldFocus('reps', e)}
                    onMouseUp={preserveFocusSelectionOnMouseUp}
                    onBlur={() => handleFieldBlur('reps')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.currentTarget.blur();
                        handleFinishSetClick();
                      }
                    }}
                    onChange={(e) => {
                      const sanitized = e.target.value.replace(/[^0-9]/g, '');
                      onInputChange(logKey, 'reps', sanitized);
                    }}
                    aria-label={tr(`Repetições da série ${setNum}`, `Reps for set ${setNum}`, `Repeticiones de la serie ${setNum}`)}
                    className="w-full h-[46px] sm:h-10 bg-[#060a12] border border-slate-700 focus:border-emerald-500 rounded-xl px-2 sm:px-1 text-center font-mono font-bold text-base tabular-nums text-white focus:outline-none transition-colors"
                  />
                </div>
                <HoldRepeatButton
                  onStep={() => adjustRepsByStep(1)}
                  className="hidden sm:flex w-8 h-10 min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 items-center justify-center text-xs font-bold cursor-pointer transition-colors active:scale-90 touch-manipulation shadow-sm shrink-0"
                  title={tr('Aumentar 1 repetição', 'Increase 1 rep', 'Aumentar 1 repetición')}
                  aria-label={tr('Aumentar 1 repetição', 'Increase 1 rep', 'Aumentar 1 repetición')}
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
                </HoldRepeatButton>
              </div>

              {/* 4. Concluir / Desmarcar (alvo principal 48×46px Material 3 / Apple HIG) */}
              <div className="sm:col-span-2 flex items-center justify-end shrink-0">
                <button
                  type="button"
                  onClick={handleFinishSetClick}
                  className={`w-[48px] h-[46px] sm:w-10 sm:h-10 min-w-[48px] min-h-[46px] sm:min-w-[40px] sm:min-h-[40px] rounded-xl font-black text-xs flex items-center justify-center transition-[background-color,border-color,color,transform,opacity] cursor-pointer shadow-md active:scale-90 touch-manipulation ${
                    setLog.done
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/25 active:bg-emerald-500/35'
                  }`}
                  title={setLog.done ? tr('Desmarcar série', 'Uncheck set', 'Desmarcar serie') : tr('Concluir série', 'Complete set', 'Completar serie')}
                  aria-label={setLog.done ? tr('Desmarcar série', 'Uncheck set', 'Desmarcar serie') : tr('Concluir série', 'Complete set', 'Completar serie')}
                >
                  <Check className="w-5 h-5 stroke-[3]" />
                </button>
              </div>
            </div>

            {/* Barra Rápida de Ajuste & Navegação Mobile (aparece ao tocar em Carga ou Reps — resolve teclado iOS sem botão Próximo/Concluir e elimina steppers estreitos em 360dp) */}
            {focusedField === 'weight' && (
              <div
                className="sm:hidden mt-2 pt-2 border-t border-slate-800/70 flex items-center gap-1.5 animate-fadeIn"
                onMouseDown={(e) => {
                  e.preventDefault();
                  clearBlurTimer();
                }}
              >
                <HoldRepeatButton
                  onStep={() => {
                    clearBlurTimer();
                    adjustWeightByStep(-doubleStep);
                    weightInputRef.current?.focus();
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800/90 active:bg-slate-700 text-slate-200 font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
                >
                  −{doubleStepLabel}
                </HoldRepeatButton>
                <HoldRepeatButton
                  onStep={() => {
                    clearBlurTimer();
                    adjustWeightByStep(-weightStep);
                    weightInputRef.current?.focus();
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800 active:bg-slate-700 text-white font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
                >
                  −{stepLabel}
                </HoldRepeatButton>
                <HoldRepeatButton
                  onStep={() => {
                    clearBlurTimer();
                    adjustWeightByStep(weightStep);
                    weightInputRef.current?.focus();
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800 active:bg-slate-700 text-white font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
                >
                  +{stepLabel}
                </HoldRepeatButton>
                <HoldRepeatButton
                  onStep={() => {
                    clearBlurTimer();
                    adjustWeightByStep(doubleStep);
                    weightInputRef.current?.focus();
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800/90 active:bg-slate-700 text-slate-200 font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
                >
                  +{doubleStepLabel}
                </HoldRepeatButton>
                {!isBodyweight && onOpenPlateCalculator && (
                  <button
                    type="button"
                    onClick={() => {
                      clearBlurTimer();
                      weightInputRef.current?.blur();
                      setFocusedField(null);
                      const wNum =
                        parseDecimalNumber(currWeightVal) ||
                        parseDecimalNumber(smartFallbackWeight) ||
                        60;
                      onOpenPlateCalculator(logKey, wNum);
                    }}
                    className="w-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-sky-300 hover:text-sky-200 flex items-center justify-center shrink-0 cursor-pointer active:scale-95 touch-manipulation"
                    title={tr('Calculadora de anilhas', 'Plate calculator', 'Calculadora de discos')}
                    aria-label={tr('Abrir calculadora de anilhas', 'Open plate calculator', 'Abrir calculadora de discos')}
                  >
                    <Disc className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    clearBlurTimer();
                    repsInputRef.current?.focus();
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 touch-manipulation"
                >
                  <span>Reps</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {focusedField === 'reps' && (
              <div
                className="sm:hidden mt-2 pt-2 border-t border-slate-800/70 flex items-center gap-1.5 animate-fadeIn"
                onMouseDown={(e) => {
                  e.preventDefault();
                  clearBlurTimer();
                }}
              >
                <HoldRepeatButton
                  onStep={() => {
                    clearBlurTimer();
                    adjustRepsByStep(-2);
                    repsInputRef.current?.focus();
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800/90 active:bg-slate-700 text-slate-200 font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
                >
                  −2
                </HoldRepeatButton>
                <HoldRepeatButton
                  onStep={() => {
                    clearBlurTimer();
                    adjustRepsByStep(-1);
                    repsInputRef.current?.focus();
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800 active:bg-slate-700 text-white font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
                >
                  −1
                </HoldRepeatButton>
                <HoldRepeatButton
                  onStep={() => {
                    clearBlurTimer();
                    adjustRepsByStep(1);
                    repsInputRef.current?.focus();
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800 active:bg-slate-700 text-white font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
                >
                  +1
                </HoldRepeatButton>
                <HoldRepeatButton
                  onStep={() => {
                    clearBlurTimer();
                    adjustRepsByStep(2);
                    repsInputRef.current?.focus();
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800/90 active:bg-slate-700 text-slate-200 font-mono text-xs font-bold tabular-nums cursor-pointer active:scale-95 touch-manipulation"
                >
                  +2
                </HoldRepeatButton>
                <button
                  type="button"
                  onClick={() => {
                    clearBlurTimer();
                    repsInputRef.current?.blur();
                    setFocusedField(null);
                    handleFinishSetClick();
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 touch-manipulation"
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                  <span>{tr('OK', 'Done', 'OK')}</span>
                </button>
              </div>
            )}

            {/* Sugestão de Carga (exibida no máx. na 1ª série quando não há banner no cabeçalho) */}
            {setAutoProgression && !setLog.done && (
              <div className="mt-2 pt-1.5 border-t border-slate-800/60 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-slate-300 min-w-0">
                  <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">
                    {tr('Sugestão:', 'Suggestion:', 'Sugerencia:')}{' '}
                    <strong className="font-mono text-emerald-400 tabular-nums">
                      {formatWeight(setAutoProgression.suggestedKg, weightUnit, { space: true })}
                    </strong>
                    <span className="text-slate-500 font-mono ml-1">
                      ({formatWeightDelta(setAutoProgression.incrementKg, weightUnit, { space: true })})
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onInputChange(logKey, 'weight', setAutoProgression.suggestedKg.toString());
                    if (!currRepsVal) {
                      onInputChange(logKey, 'reps', targetMaxReps.toString());
                    }
                    soundManager.vibrate(20);
                  }}
                  className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1 rounded-xl sm:rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shrink-0 cursor-pointer transition-colors active:scale-95 touch-manipulation"
                >
                  {tr('Aplicar', 'Apply', 'Aplicar')}
                </button>
              </div>
            )}

            {/* Novo Recorde Pessoal (somente quando batido ao vivo) */}
            {prResult && (
              <div className="mt-1.5 flex items-center gap-1.5 text-amber-300 font-semibold text-[11px]">
                <Flame className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                <span>
                  {tr('Novo PR:', 'New PR:', 'Nuevo PR:')}{' '}
                  {prResult.isWeightPR
                    ? tr(
                        `${formatWeightDelta(prResult.diffWeight, weightUnit)} carga máx.`,
                        `${formatWeightDelta(prResult.diffWeight, weightUnit)} max load`,
                        `${formatWeightDelta(prResult.diffWeight, weightUnit)} carga máx.`
                      )
                    : `${formatWeightDelta(prResult.diff1RM, weightUnit)} 1RM`}
                </span>
              </div>
            )}

            {/* Ação Rápida contextual exibida apenas na próxima série ativa (elimina repetição visual) */}
            {(showMobileLastHistoryBtn || canRepeatPrevSet || (!simplifiedMode && est1RM && est1RM > 0)) && (
              <div className="flex items-center justify-between gap-1.5 sm:gap-2 mt-2 px-0.5 text-xs sm:text-[11px] text-slate-400">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {showMobileLastHistoryBtn && prevSetRecord && (
                    <button
                      type="button"
                      onClick={() => {
                        onInputChange(logKey, 'weight', prevSetRecord.weight);
                        onInputChange(logKey, 'reps', prevSetRecord.reps);
                        soundManager.vibrate(15);
                      }}
                      className="sm:hidden min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-800/75 hover:bg-slate-700/80 border border-slate-700/60 inline-flex items-center gap-1.5 font-mono text-xs text-slate-300 hover:text-white transition-colors cursor-pointer active:scale-95 tabular-nums touch-manipulation truncate max-w-full"
                      title={tr('Toque para aplicar a carga do último treino', 'Tap to fill from previous session', 'Toca para aplicar la carga anterior')}
                    >
                      <History className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {tr('Último:', 'Last:', 'Último:')}{' '}
                        {isBodyweight && (parseDecimalNumber(prevSetRecord.weight) || 0) === 0
                          ? `${tr('Corporal', 'BW', 'Corporal')} × ${prevSetRecord.reps}`
                          : `${isBodyweight ? '+' : ''}${formatWeight(parseDecimalNumber(prevSetRecord.weight) || 0, weightUnit)} × ${prevSetRecord.reps}`}
                      </span>
                    </button>
                  )}

                  {canRepeatPrevSet && prevSessionSet && (
                    <>
                      {onRepeatAndCompleteSet && (
                        <button
                          type="button"
                          onClick={() => onRepeatAndCompleteSet(setNum, setNum - 1)}
                          className="min-h-[44px] sm:min-h-[38px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-500/40 inline-flex items-center gap-1.5 font-bold text-emerald-300 hover:text-emerald-200 transition-colors cursor-pointer active:scale-95 tabular-nums touch-manipulation whitespace-nowrap truncate"
                          title={tr(
                            'Repetir peso e reps da série anterior e concluir agora',
                            'Repeat previous set weight and reps and mark complete',
                            'Repetir peso y reps de la serie anterior y completar'
                          )}
                          aria-label={`${tr('Repetir e concluir', 'Repeat & done', 'Repetir y completar')} (${compactPrevLabel})`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.75] shrink-0" />
                          <span className="sm:hidden truncate">
                            {tr('Repetir', 'Repeat', 'Repetir')} ({compactPrevLabel})
                          </span>
                          <span className="hidden sm:inline">
                            {tr('Repetir e concluir', 'Repeat & done', 'Repetir y completar')} ({compactPrevLabel})
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onReplicateSet?.(setNum, setNum - 1)}
                        className="min-h-[44px] sm:min-h-[38px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/70 inline-flex items-center gap-1.5 font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer active:scale-95 tabular-nums touch-manipulation whitespace-nowrap shrink-0"
                        title={tr('Copiar carga e repetições da série imediatamente anterior', 'Copy weight and reps from the previous set', 'Copiar carga y repeticiones de la serie anterior')}
                        aria-label={tr('Só copiar', 'Copy only', 'Solo copiar')}
                      >
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span className="sm:hidden">{tr('Copiar', 'Copy', 'Copiar')}</span>
                        <span className="hidden sm:inline">{tr('Só copiar', 'Copy only', 'Solo copiar')}</span>
                      </button>
                    </>
                  )}
                </div>

                {!simplifiedMode && est1RM && est1RM > 0 && (
                  <span
                    className={`text-[11px] text-slate-500 font-mono tabular-nums ml-auto shrink-0 ${
                      canRepeatPrevSet ? 'hidden sm:inline' : ''
                    }`}
                  >
                    1RM ~{formatWeight(est1RM, weightUnit)}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

SetRow.displayName = 'SetRow';
