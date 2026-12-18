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
} from 'lucide-react';
import { calculate1RM, parseDecimalNumber } from '../../utils/storage';
import { checkSetPR, ExercisePRData } from '../../utils/prEngine';
import { soundManager } from '../../utils/audio';
import { SetLogData, LocalSetLog } from './types';
import { useI18n } from '../../utils/i18n';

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
  onCompleteSet: (logKey: string, finalWeight: string, finalReps: string) => void;
  onReplicateSet?: (targetSetNum: number, sourceSetNum: number) => void;
  onRepeatAndCompleteSet?: (targetSetNum: number, sourceSetNum: number) => void;
  onDeleteSet?: (setNum: number) => void;
  simplifiedMode?: boolean;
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
  onCompleteSet,
  onReplicateSet,
  onRepeatAndCompleteSet,
  onDeleteSet,
  simplifiedMode = false,
}) => {
  const { tr } = useI18n();
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  const [isSwiping, setIsSwiping] = useState<boolean>(false);
  const [isSwipeRevealed, setIsSwipeRevealed] = useState<boolean>(false);
  const [justCompleted, setJustCompleted] = useState<boolean>(false);

  const pointerStartRef = useRef<{ x: number; y: number; baseOffset: number } | null>(null);
  const swipePointerIdRef = useRef<number | null>(null);
  const repsInputRef = useRef<HTMLInputElement | null>(null);
  const prevDoneRef = useRef<boolean>(setLog.done);

  // Feedback visual tátil ao concluir série (compensa ausência de vibração no iOS)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (setLog.done && !prevDoneRef.current) {
      setJustCompleted(true);
      timer = setTimeout(() => setJustCompleted(false), 320);
    }
    prevDoneRef.current = setLog.done;
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [setLog.done]);

  const currWeightVal = localLog.weight !== undefined ? localLog.weight : setLog.weight;
  const currRepsVal = localLog.reps !== undefined ? localLog.reps : setLog.reps;

  // 1RM Estimado puro
  const est1RM = calculate1RM(currWeightVal, currRepsVal);

  // Detecção de PR na série
  const setWeightNum = parseDecimalNumber(currWeightVal) || 0;
  const setRepsNum = parseInt(currRepsVal, 10) || 0;
  const prResult = checkSetPR(exerciseName, setWeightNum, setRepsNum, historicalPR);

  // Valores de fallback inteligentes
  const smartFallbackWeight =
    (prevSessionSet?.weight && parseDecimalNumber(prevSessionSet.weight) > 0 ? prevSessionSet.weight : '') ||
    (prevSetRecord?.weight && parseDecimalNumber(prevSetRecord.weight) > 0 ? prevSetRecord.weight : '') ||
    (setAutoProgression?.suggestedKg ? setAutoProgression.suggestedKg.toString() : '');

  const smartFallbackReps =
    (prevSessionSet?.reps && parseInt(prevSessionSet.reps, 10) > 0 ? prevSessionSet.reps : '') ||
    (prevSetRecord?.reps && parseInt(prevSetRecord.reps, 10) > 0 ? prevSetRecord.reps : '') ||
    targetMaxReps.toString();

  const adjustWeightByStep = (delta: number) => {
    const parsedCurr = parseDecimalNumber(currWeightVal);
    const parsedFallback = parseDecimalNumber(smartFallbackWeight);
    const defaultStart = isBodyweight ? 0 : 20;
    const baseW =
      currWeightVal.trim() !== '' && Number.isFinite(parsedCurr)
        ? parsedCurr
        : Number.isFinite(parsedFallback) && parsedFallback > 0
        ? parsedFallback
        : defaultStart;
    const nextW = Math.max(0, Math.round((baseW + delta) * 10) / 10);
    onInputChange(logKey, 'weight', nextW.toString());
    soundManager.vibrate(15);
  };

  const adjustRepsByStep = (delta: number) => {
    const baseR = parseInt(currRepsVal, 10) || parseInt(smartFallbackReps, 10) || targetMaxReps;
    const nextR = Math.max(1, baseR + delta);
    onInputChange(logKey, 'reps', nextR.toString());
    soundManager.vibrate(15);
  };

  const handleFinishSetClick = () => {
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

  const closeSwipe = () => {
    setIsSwipeRevealed(false);
    setSwipeOffset(0);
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
    if ((e.target as HTMLElement).closest('input, button, select, a')) {
      return;
    }
    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      baseOffset: isSwipeRevealed ? -SWIPE_REVEAL_WIDTH : 0,
    };
    swipePointerIdRef.current = null;
    setIsSwiping(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current) return;
    const diffX = e.clientX - pointerStartRef.current.x;
    const diffY = e.clientY - pointerStartRef.current.y;

    // Se o usuário estiver deslizando verticalmente antes de engatar o swipe, libera para o scroll nativo
    if (!isSwiping && Math.abs(diffY) > 8 && Math.abs(diffY) > Math.abs(diffX)) {
      pointerStartRef.current = null;
      setIsSwiping(false);
      setSwipeOffset(isSwipeRevealed ? -SWIPE_REVEAL_WIDTH : 0);
      return;
    }

    const wantsHorizontalSwipe =
      isSwiping ||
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
      setIsSwiping(true);
      const nextOffset = pointerStartRef.current.baseOffset + diffX;
      setSwipeOffset(Math.max(-SWIPE_REVEAL_WIDTH - 12, Math.min(0, nextOffset)));
    } else if (!isSwiping && Math.abs(diffY) > 12) {
      pointerStartRef.current = null;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    releasePointerCapture(e);
    if (pointerStartRef.current && isSwiping) {
      e.stopPropagation();
      if (swipeOffset <= -SWIPE_REVEAL_WIDTH / 2) {
        setIsSwipeRevealed(true);
        setSwipeOffset(-SWIPE_REVEAL_WIDTH);
        soundManager.vibrate(15);
      } else {
        closeSwipe();
      }
    } else if (isSwipeRevealed && pointerStartRef.current) {
      // Toque simples na linha fecha o botão de exclusão revelado
      closeSwipe();
    }
    pointerStartRef.current = null;
    setIsSwiping(false);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    releasePointerCapture(e);
    pointerStartRef.current = null;
    setIsSwiping(false);
    setSwipeOffset(isSwipeRevealed ? -SWIPE_REVEAL_WIDTH : 0);
  };

  const stepLabel = Number.isInteger(weightStep) ? `${weightStep}` : weightStep.toFixed(1);
  const canRepeatPrevSet = Boolean(
    sIdx > 0 &&
      prevSessionSet &&
      (parseDecimalNumber(prevSessionSet.weight || '0') > 0 ||
        (isBodyweight && parseInt(prevSessionSet.reps || '0', 10) > 0))
  );
  const showMobileLastHistoryBtn = Boolean(prevSetRecord && !setLog.done && !canRepeatPrevSet);

  return (
    <div
      data-set-row="true"
      className="relative overflow-hidden border-b border-slate-800/60 last:border-b-0 touch-pan-y"
    >
      {/* Camada vermelha revelada ao arrastar para a esquerda (exige toque explícito para excluir) */}
      <button
        type="button"
        className="absolute inset-y-0 right-0 w-24 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 flex items-center justify-center gap-1.5 text-white btn-solid-white-text font-black text-xs px-2 select-none cursor-pointer z-0"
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
        style={{ transform: `translateX(${swipeOffset}px)` }}
        className={`relative z-10 bg-[#080d19] transition-transform ${isSwiping ? 'duration-0' : 'duration-200'} ${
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
              {/* 1. Anterior */}
              <div className="hidden sm:flex sm:col-span-3 items-center justify-center text-center font-mono text-[11px] text-slate-500 truncate tabular-nums">
                {prevSetRecord
                  ? isBodyweight && (parseDecimalNumber(prevSetRecord.weight) || 0) === 0
                    ? `${tr('Corporal', 'BW', 'Corporal')} × ${prevSetRecord.reps}`
                    : `${isBodyweight ? '+' : ''}${prevSetRecord.weight}k × ${prevSetRecord.reps}`
                  : '-'}
              </div>

              {/* 2. Carga */}
              <div className="flex-1 sm:col-span-4 text-center min-w-0">
                <span className="font-mono font-black text-emerald-300 text-sm sm:text-base truncate block tabular-nums">
                  {isBodyweight
                    ? setWeightNum > 0
                      ? `+${currWeightVal} kg`
                      : tr('Corporal', 'Bodyweight', 'Corporal')
                    : `${currWeightVal || '0'} kg`}
                </span>
              </div>

              {/* 3. Reps */}
              <div className="flex-1 sm:col-span-3 text-center min-w-0">
                <span className="font-mono font-bold text-white text-sm truncate block tabular-nums">
                  {currRepsVal || '0'} reps
                </span>
              </div>

              {/* 4. Ações (alvos táteis ≥ 40px) */}
              <div className="sm:col-span-2 flex items-center justify-end gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleExpand(logKey, true)}
                  className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  title={tr('Editar série', 'Edit set', 'Editar serie')}
                  aria-label={tr('Editar série', 'Edit set', 'Editar serie')}
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleFinishSetClick}
                  className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl bg-emerald-500 text-slate-950 font-bold flex items-center justify-center cursor-pointer shadow-sm active:scale-90 transition-transform touch-manipulation"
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
            className={`px-2 py-2.5 sm:p-2.5 transition-colors ${
              setLog.done ? 'bg-emerald-950/20' : 'bg-transparent hover:bg-slate-900/30'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 sm:grid sm:grid-cols-12 sm:gap-1">
              {/* 1. Anterior (Desktop/Tablet) */}
              <div className="hidden sm:flex sm:col-span-3 items-center justify-center text-center">
                {prevSetRecord ? (
                  <button
                    type="button"
                    onClick={() => {
                      onInputChange(logKey, 'weight', prevSetRecord.weight);
                      onInputChange(logKey, 'reps', prevSetRecord.reps);
                      soundManager.vibrate(15);
                    }}
                    className="font-mono text-[11px] text-slate-400 hover:text-emerald-300 transition-colors cursor-pointer truncate tabular-nums"
                    title={tr('Toque para preencher com o treino anterior', 'Tap to fill from previous session', 'Toca para rellenar con la sesión anterior')}
                  >
                    {prevSetRecord.weight}k × {prevSetRecord.reps}
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-slate-600">-</span>
                )}
              </div>

              {/* 2. Carga (kg indicado no cabeçalho para liberar espaço para dígitos como 122.5) */}
              <div className="flex-1 sm:col-span-4 flex items-center justify-center gap-1 sm:gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => adjustWeightByStep(-weightStep)}
                  className="w-10 h-[44px] sm:w-9 sm:h-10 min-w-[38px] min-h-[44px] sm:min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer transition-colors active:scale-90 touch-manipulation shadow-sm shrink-0"
                  title={tr(`Diminuir carga (-${stepLabel} kg)`, `Decrease weight (-${stepLabel} kg)`, `Disminuir carga (-${stepLabel} kg)`)}
                  aria-label={tr(`Diminuir carga em ${stepLabel} kg`, `Decrease weight by ${stepLabel} kg`, `Disminuir carga en ${stepLabel} kg`)}
                >
                  <Minus className="w-3.5 h-3.5 stroke-[2.75]" />
                </button>
                <div className="flex items-center justify-center flex-1 min-w-[52px] max-w-[74px] sm:max-w-[88px]">
                  <input
                    type="text"
                    inputMode="decimal"
                    enterKeyHint="next"
                    pattern="[0-9]*[.,]?[0-9]*"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck="false"
                    placeholder={
                      smartFallbackWeight ||
                      (isBodyweight ? tr('+kg', '+kg', '+kg') : '0')
                    }
                    value={currWeightVal}
                    onFocus={(e) => e.target.select()}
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
                      onInputChange(logKey, 'weight', sanitized);
                    }}
                    aria-label={tr(`Carga em kg da série ${setNum}`, `Weight in kg for set ${setNum}`, `Carga en kg de la serie ${setNum}`)}
                    className="w-full h-[44px] sm:h-10 bg-[#060a12] border border-slate-700 focus:border-emerald-500 rounded-xl px-1.5 text-center font-mono font-black text-base tabular-nums text-white focus:outline-none transition-colors"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => adjustWeightByStep(weightStep)}
                  className="w-10 h-[44px] sm:w-9 sm:h-10 min-w-[38px] min-h-[44px] sm:min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer transition-colors active:scale-90 touch-manipulation shadow-sm shrink-0"
                  title={tr(`Aumentar carga (+${stepLabel} kg)`, `Increase weight (+${stepLabel} kg)`, `Aumentar carga (+${stepLabel} kg)`)}
                  aria-label={tr(`Aumentar carga em ${stepLabel} kg`, `Increase weight by ${stepLabel} kg`, `Aumentar carga en ${stepLabel} kg`)}
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
                </button>
              </div>

              {/* 3. Repetições */}
              <div className="sm:col-span-3 flex items-center justify-center gap-1 sm:gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => adjustRepsByStep(-1)}
                  className="w-9 h-[44px] sm:w-8 sm:h-10 min-w-[36px] sm:min-w-[32px] min-h-[44px] sm:min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer transition-colors active:scale-90 touch-manipulation shadow-sm shrink-0"
                  title={tr('Diminuir 1 repetição', 'Decrease 1 rep', 'Disminuir 1 repetición')}
                  aria-label={tr('Diminuir 1 repetição', 'Decrease 1 rep', 'Disminuir 1 repetición')}
                >
                  <Minus className="w-3.5 h-3.5 stroke-[2.75]" />
                </button>
                <div className="flex items-center justify-center w-[44px] sm:w-[54px] shrink-0">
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
                    onFocus={(e) => e.target.select()}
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
                    className="w-full h-[44px] sm:h-10 bg-[#060a12] border border-slate-700 focus:border-emerald-500 rounded-xl px-1 text-center font-mono font-bold text-base tabular-nums text-white focus:outline-none transition-colors"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => adjustRepsByStep(1)}
                  className="w-9 h-[44px] sm:w-8 sm:h-10 min-w-[36px] sm:min-w-[32px] min-h-[44px] sm:min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-slate-600 text-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer transition-colors active:scale-90 touch-manipulation shadow-sm shrink-0"
                  title={tr('Aumentar 1 repetição', 'Increase 1 rep', 'Aumentar 1 repetición')}
                  aria-label={tr('Aumentar 1 repetição', 'Increase 1 rep', 'Aumentar 1 repetición')}
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
                </button>
              </div>

              {/* 4. Concluir / Desmarcar (alvo principal 44px para uso com uma mão) */}
              <div className="sm:col-span-2 flex items-center justify-end shrink-0">
                <button
                  type="button"
                  onClick={handleFinishSetClick}
                  className={`w-[44px] h-[44px] sm:w-10 sm:h-10 min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] rounded-xl font-black text-xs flex items-center justify-center transition-all cursor-pointer shadow-md active:scale-90 touch-manipulation ${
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

            {/* Sugestão de Carga (exibida no máx. na 1ª série quando não há banner no cabeçalho) */}
            {setAutoProgression && !setLog.done && (
              <div className="mt-2 pt-1.5 border-t border-slate-800/60 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-slate-300 min-w-0">
                  <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">
                    {tr('Sugestão:', 'Suggestion:', 'Sugerencia:')}{' '}
                    <strong className="font-mono text-emerald-400 tabular-nums">{setAutoProgression.suggestedKg} kg</strong>
                    <span className="text-slate-500 font-mono ml-1">(+{setAutoProgression.incrementKg} kg)</span>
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
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shrink-0 cursor-pointer transition-colors active:scale-95 touch-manipulation"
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
                    ? tr(`+${prResult.diffWeight}kg carga máx.`, `+${prResult.diffWeight}kg max load`, `+${prResult.diffWeight}kg carga máx.`)
                    : `+${prResult.diff1RM}kg 1RM`}
                </span>
              </div>
            )}

            {/* Ação Rápida contextual única por série + 1RM */}
            {(showMobileLastHistoryBtn || canRepeatPrevSet || (!simplifiedMode && est1RM && est1RM > 0)) && (
              <div className="flex items-center justify-between gap-2 mt-2 px-0.5 text-[11px] text-slate-400">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  {showMobileLastHistoryBtn && prevSetRecord && (
                    <button
                      type="button"
                      onClick={() => {
                        onInputChange(logKey, 'weight', prevSetRecord.weight);
                        onInputChange(logKey, 'reps', prevSetRecord.reps);
                        soundManager.vibrate(15);
                      }}
                      className="sm:hidden min-h-[38px] px-2.5 py-1 rounded-lg bg-slate-800/75 hover:bg-slate-700/80 border border-slate-700/60 inline-flex items-center gap-1.5 font-mono text-slate-300 hover:text-white transition-colors cursor-pointer active:scale-95 tabular-nums touch-manipulation truncate"
                      title={tr('Toque para aplicar a carga do último treino', 'Tap to fill from previous session', 'Toca para aplicar la carga anterior')}
                    >
                      <History className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {tr('Último:', 'Last:', 'Último:')}{' '}
                        {isBodyweight && (parseDecimalNumber(prevSetRecord.weight) || 0) === 0
                          ? `${tr('Corporal', 'BW', 'Corporal')} × ${prevSetRecord.reps}`
                          : `${isBodyweight ? '+' : ''}${prevSetRecord.weight}kg × ${prevSetRecord.reps}`}
                      </span>
                    </button>
                  )}

                  {canRepeatPrevSet && prevSessionSet && (
                    <>
                      {onRepeatAndCompleteSet && (
                        <button
                          type="button"
                          onClick={() => onRepeatAndCompleteSet(setNum, setNum - 1)}
                          className="min-h-[38px] px-2.5 py-1 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-500/40 inline-flex items-center gap-1.5 font-bold text-emerald-300 hover:text-emerald-200 transition-colors cursor-pointer active:scale-95 tabular-nums touch-manipulation whitespace-nowrap"
                          title={tr(
                            'Repetir peso e reps da série anterior e concluir agora',
                            'Repeat previous set weight and reps and mark complete',
                            'Repetir peso y reps de la serie anterior y completar'
                          )}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.75] shrink-0" />
                          <span>
                            {tr('Repetir e concluir', 'Repeat & done', 'Repetir y completar')}{' '}
                            (
                            {isBodyweight && (parseDecimalNumber(prevSessionSet.weight || '0') || 0) === 0
                              ? `${tr('Corporal', 'BW', 'Corporal')} × ${prevSessionSet.reps || '0'}`
                              : `${isBodyweight ? '+' : ''}${prevSessionSet.weight || '0'}kg × ${prevSessionSet.reps || '0'}`}
                            )
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onReplicateSet?.(setNum, setNum - 1)}
                        className="min-h-[38px] px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/70 inline-flex items-center gap-1.5 font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer active:scale-95 tabular-nums touch-manipulation whitespace-nowrap"
                        title={tr('Copiar carga e repetições da série imediatamente anterior', 'Copy weight and reps from the previous set', 'Copiar carga y repeticiones de la serie anterior')}
                      >
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>{tr('Só copiar', 'Copy only', 'Solo copiar')}</span>
                      </button>
                    </>
                  )}
                </div>

                {!simplifiedMode && est1RM && est1RM > 0 && (
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums ml-auto shrink-0">
                    1RM ~{est1RM}kg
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
