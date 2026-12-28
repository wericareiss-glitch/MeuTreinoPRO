/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useId, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Disc, Minus, Plus, RotateCcw, Check, SlidersHorizontal, ChevronDown } from 'lucide-react';
import {
  getBarbellPresets,
  getStandardPlates,
  calculatePlatesForWeight,
  formatPlateWeight,
  getEnabledPlateWeights,
  setEnabledPlateWeights,
  getExerciseBarWeight,
  setExerciseBarWeight,
} from '../utils/plateCalculator';
import { parseDecimalNumber } from '../utils/storage';
import { soundManager } from '../utils/audio';
import { useI18n } from '../utils/i18n';
import { displayToKg, kgToDisplay, useWeightUnit } from '../utils/weightUnit';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ModalHeader } from './common/ModalHeader';
import { HoldRepeatButton } from './common/HoldRepeatButton';
import {
  selectInputOnFocus,
  preserveFocusSelectionOnMouseUp,
  blurOnEnterKey,
} from '../utils/mobileInput';

interface PlateCalculatorModalProps {
  isOpen: boolean;
  initialWeightKg: number;
  exerciseName?: string;
  onClose: () => void;
  onApplyWeight?: (weightKg: number) => void;
}

export const PlateCalculatorModal: React.FC<PlateCalculatorModalProps> = ({
  isOpen,
  initialWeightKg,
  exerciseName,
  onClose,
  onApplyWeight,
}) => {
  const { t, tr } = useI18n();
  const [weightUnit] = useWeightUnit();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const presets = useMemo(() => getBarbellPresets(weightUnit), [weightUnit]);
  const standardPlates = useMemo(() => getStandardPlates(weightUnit), [weightUnit]);
  const defaultTargetWeight = weightUnit === 'lb' ? '135' : '60';
  const maxLoad = weightUnit === 'lb' ? 1320 : 600;
  const smallStep = weightUnit === 'lb' ? 5 : 2.5;
  const largeStep = weightUnit === 'lb' ? 10 : 5;

  const [barWeight, setBarWeight] = useState<number>(() =>
    getExerciseBarWeight(exerciseName, weightUnit)
  );
  const [enabledPlateWeights, setEnabledPlateWeightsState] = useState<number[]>(() =>
    getEnabledPlateWeights(weightUnit)
  );
  const [showGymInventory, setShowGymInventory] = useState(false);

  const [targetWeightStr, setTargetWeightStr] = useState<string>(() =>
    initialWeightKg > 0 ? formatPlateWeight(kgToDisplay(initialWeightKg, weightUnit)) : defaultTargetWeight
  );

  useEffect(() => {
    if (!isOpen) return;
    setBarWeight(getExerciseBarWeight(exerciseName, weightUnit));
    setEnabledPlateWeightsState(getEnabledPlateWeights(weightUnit));
    setTargetWeightStr(
      initialWeightKg > 0 ? formatPlateWeight(kgToDisplay(initialWeightKg, weightUnit)) : defaultTargetWeight
    );
  }, [isOpen, initialWeightKg, exerciseName, weightUnit, defaultTargetWeight]);

  useModalBodyLock(isOpen, { trapFocus: false });
  useFocusTrap(dialogRef, isOpen, { onClose });
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);

  const activePlates = useMemo(() => {
    const enabledSet = new Set(enabledPlateWeights);
    const filtered = standardPlates.filter((p) => enabledSet.has(p.weightKg));
    return filtered.length > 0 ? filtered : standardPlates;
  }, [standardPlates, enabledPlateWeights]);

  const parsedTarget = useMemo(() => {
    const val = parseDecimalNumber(targetWeightStr);
    return Number.isFinite(val) && val >= 0 ? Math.min(maxLoad, val) : 0;
  }, [targetWeightStr, maxLoad]);

  const result = useMemo(
    () => calculatePlatesForWeight(parsedTarget, barWeight, enabledPlateWeights, weightUnit),
    [parsedTarget, barWeight, enabledPlateWeights, weightUnit]
  );

  const handleSelectBar = (w: number) => {
    setBarWeight(w);
    setExerciseBarWeight(exerciseName, weightUnit, w);
    if (parsedTarget < w) {
      setTargetWeightStr(formatPlateWeight(w));
    }
    soundManager.vibrate(10);
  };

  const handleToggleGymPlate = (plateWeight: number) => {
    const exists = enabledPlateWeights.includes(plateWeight);
    if (exists && enabledPlateWeights.length <= 1) return;
    const next = exists
      ? enabledPlateWeights.filter((w) => w !== plateWeight)
      : [...enabledPlateWeights, plateWeight];
    const saved = setEnabledPlateWeights(weightUnit, next);
    setEnabledPlateWeightsState(saved);
    soundManager.vibrate(10);
  };

  const handleResetGymPlates = () => {
    const allWeights = standardPlates.map((p) => p.weightKg);
    const saved = setEnabledPlateWeights(weightUnit, allWeights);
    setEnabledPlateWeightsState(saved);
    soundManager.vibrate(10);
  };

  const handleAdjustTotal = (delta: number) => {
    const next = Math.max(barWeight, Math.min(maxLoad, Math.round((parsedTarget + delta) * 100) / 100));
    setTargetWeightStr(formatPlateWeight(next));
    soundManager.vibrate(12);
  };

  const handleAddPlatePair = (plateWeight: number) => {
    const base = Math.max(barWeight, result.achievedWeightKg);
    const next = Math.min(maxLoad, Math.round((base + plateWeight * 2) * 100) / 100);
    setTargetWeightStr(formatPlateWeight(next));
    soundManager.vibrate(14);
  };

  if (typeof document === 'undefined' || !isOpen) {
    return null;
  }

  const visiblePlates = result.flatPlatesPerSide.slice(0, 8);
  const overflowPlatesCount = Math.max(0, result.flatPlatesPerSide.length - visiblePlates.length);

  return createPortal(
    <div
      className="fixed inset-0 z-[1050] flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/85 sm:bg-black/75 sm:backdrop-blur-xs animate-fadeIn"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[88dvh] flex flex-col shadow-2xl relative overflow-hidden focus:outline-none"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <ModalDragHandle {...dragHandleProps} className="bg-[#0b1220]" />

        <ModalHeader
          titleId={titleId}
          title={tr('Calculadora de Anilhas', 'Plate Calculator', 'Calculadora de Discos')}
          subtitle={exerciseName || tr('Montagem exata por lado da barra', 'Exact loading per side', 'Carga exacta por lado de la barra')}
          icon={<Disc className="w-5 h-5" />}
          closeLabel={t.common.close}
          onClose={onClose}
        />

        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain theme-scrollbar space-y-4 flex-1">
          {/* 1. Controle de Carga Total Alvo */}
          <div className="rounded-2xl bg-[#0a101d] border border-slate-800/80 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400">
                {tr(`Carga total desejada (${weightUnit})`, `Target total load (${weightUnit})`, `Carga total deseada (${weightUnit})`)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setTargetWeightStr(formatPlateWeight(barWeight));
                  soundManager.vibrate(10);
                }}
                className="min-h-[44px] sm:min-h-[34px] text-xs font-semibold text-slate-400 hover:text-white inline-flex items-center gap-1.5 px-3 sm:px-2 py-1.5 sm:py-1 -mr-2 sm:mr-0 rounded-xl sm:rounded-lg hover:bg-slate-800/70 cursor-pointer transition-colors active:scale-95 touch-manipulation"
              >
                <RotateCcw className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                <span>{tr('Zerar anilhas', 'Clear plates', 'Vaciar')}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <HoldRepeatButton
                onStep={() => handleAdjustTotal(-largeStep)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-mono text-xs font-bold tabular-nums select-none cursor-pointer active:scale-95 touch-manipulation"
                aria-label={tr(`Diminuir ${largeStep} ${weightUnit}`, `Decrease ${largeStep} ${weightUnit}`, `Disminuir ${largeStep} ${weightUnit}`)}
              >
                -{largeStep}
              </HoldRepeatButton>
              <HoldRepeatButton
                onStep={() => handleAdjustTotal(-smallStep)}
                className="w-10 h-11 min-w-[40px] min-h-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 flex items-center justify-center select-none cursor-pointer active:scale-95 touch-manipulation"
                aria-label={tr(`Diminuir ${smallStep} ${weightUnit}`, `Decrease ${smallStep} ${weightUnit}`, `Disminuir ${smallStep} ${weightUnit}`)}
              >
                <Minus className="w-4 h-4 stroke-[2.5]" />
              </HoldRepeatButton>

              <div className="flex-1 relative">
                <input
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="done"
                  pattern="[0-9]*[.,]?[0-9]*"
                  value={targetWeightStr}
                  onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                  onMouseUp={preserveFocusSelectionOnMouseUp}
                  onKeyDown={blurOnEnterKey}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
                    const parts = raw.split('.');
                    setTargetWeightStr(parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw);
                  }}
                  aria-label={tr(`Carga total em ${weightUnit}`, `Total weight in ${weightUnit}`, `Carga total en ${weightUnit}`)}
                  className="w-full min-h-[44px] bg-[#060a12] border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-center font-mono font-black text-[16px] sm:text-lg text-white tabular-nums focus:outline-none"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                  {weightUnit}
                </span>
              </div>

              <HoldRepeatButton
                onStep={() => handleAdjustTotal(smallStep)}
                className="w-10 h-11 min-w-[40px] min-h-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 flex items-center justify-center select-none cursor-pointer active:scale-95 touch-manipulation"
                aria-label={tr(`Aumentar ${smallStep} ${weightUnit}`, `Increase ${smallStep} ${weightUnit}`, `Aumentar ${smallStep} ${weightUnit}`)}
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </HoldRepeatButton>
              <HoldRepeatButton
                onStep={() => handleAdjustTotal(largeStep)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-mono text-xs font-bold tabular-nums select-none cursor-pointer active:scale-95 touch-manipulation"
                aria-label={tr(`Aumentar ${largeStep} ${weightUnit}`, `Increase ${largeStep} ${weightUnit}`, `Aumentar ${largeStep} ${weightUnit}`)}
              >
                +{largeStep}
              </HoldRepeatButton>
            </div>
          </div>

          {/* 2. Diagrama Visual da Barra (1 lado espelhado + barra) */}
          <div className="rounded-2xl bg-[#0a101d] border border-slate-800/80 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">
                {tr('Montagem por lado', 'Per side loading', 'Discos por lado')}
              </span>
              <span className="font-mono font-bold text-emerald-400 tabular-nums">
                {formatPlateWeight(result.perSideWeightKg)} {weightUnit} / {tr('lado', 'side', 'lado')}
              </span>
            </div>

            {/* Visualizador da Manga da Barra */}
            <div className="relative h-32 rounded-xl bg-[#060a12] border border-slate-800/80 flex items-center justify-center overflow-hidden px-3">
              {/* Eixo da barra */}
              <div className="absolute inset-x-4 h-3 rounded-full bg-gradient-to-b from-slate-300 via-slate-400 to-slate-600 shadow-inner" />

              {/* Lado Esquerdo (espelhado) */}
              <div className="relative z-10 flex items-center justify-end gap-0.5 flex-1 pr-2">
                {overflowPlatesCount > 0 && (
                  <span className="text-[10px] font-mono font-bold tabular-nums text-slate-400 mr-1">
                    +{overflowPlatesCount}
                  </span>
                )}
                {[...visiblePlates].reverse().map((plate, i) => (
                  <div
                    key={`l-${i}`}
                    style={{
                      height: `${Math.round(plate.heightPct * 0.92)}px`,
                      width: `${plate.thicknessPx}px`,
                    }}
                    className={`${plate.bgClass} ${plate.borderClass} ${plate.textClass} border rounded-[3px] shadow-md flex items-center justify-center shrink-0`}
                    title={`${plate.weightKg} ${weightUnit}`}
                  >
                    <span className="text-[8px] font-mono font-black leading-none -rotate-90 select-none">
                      {plate.label}
                    </span>
                  </div>
                ))}
                {/* Colarinho interno */}
                <div className="w-2 h-6 rounded-sm bg-slate-500 border border-slate-300/60 shrink-0" />
              </div>

              {/* Centro da Barra */}
              <div className="relative z-10 px-2 py-1 rounded-md bg-slate-900/95 border border-slate-700 text-[10px] font-mono font-bold text-slate-300 shrink-0 tabular-nums">
                {barWeight > 0 ? `${barWeight}${weightUnit}` : tr('LIVRE', 'FREE', 'LIBRE')}
              </div>

              {/* Lado Direito */}
              <div className="relative z-10 flex items-center justify-start gap-0.5 flex-1 pl-2">
                {/* Colarinho interno */}
                <div className="w-2 h-6 rounded-sm bg-slate-500 border border-slate-300/60 shrink-0" />
                {visiblePlates.map((plate, i) => (
                  <div
                    key={`r-${i}`}
                    style={{
                      height: `${Math.round(plate.heightPct * 0.92)}px`,
                      width: `${plate.thicknessPx}px`,
                    }}
                    className={`${plate.bgClass} ${plate.borderClass} ${plate.textClass} border rounded-[3px] shadow-md flex items-center justify-center shrink-0`}
                    title={`${plate.weightKg} ${weightUnit}`}
                  >
                    <span className="text-[8px] font-mono font-black leading-none -rotate-90 select-none">
                      {plate.label}
                    </span>
                  </div>
                ))}
                {overflowPlatesCount > 0 && (
                  <span className="text-[10px] font-mono font-bold tabular-nums text-slate-400 ml-1">
                    +{overflowPlatesCount}
                  </span>
                )}
              </div>
            </div>

            {/* Resumo textual claro por lado */}
            {result.platesPerSide.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {result.platesPerSide.map(({ plate, count }) => (
                  <span
                    key={plate.weightKg}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono font-bold text-white tabular-nums"
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${plate.bgClass} shrink-0`} />
                    <span>
                      {count}× {plate.label}{weightUnit}
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-0.5">
                {barWeight > 0
                  ? tr(
                      `Apenas a barra (${barWeight} ${weightUnit}). Adicione anilhas abaixo ou aumente a carga.`,
                      `Bar only (${barWeight} ${weightUnit}). Tap plates below or raise target weight.`,
                      `Solo la barra (${barWeight} ${weightUnit}). Toca discos abajo o sube la carga.`
                    )
                  : tr(
                      'Nenhuma anilha selecionada. Toque nas anilhas abaixo para somar.',
                      'No plates selected. Tap plates below to add.',
                      'Sin discos seleccionados. Toca los discos abajo para sumar.'
                    )}
              </p>
            )}

            {parsedTarget > 0 && parsedTarget < barWeight && (
              <p className="text-[11px] text-amber-300 font-medium">
                {tr(
                  `A carga alvo (${formatPlateWeight(parsedTarget)} ${weightUnit}) é menor que a barra selecionada (${barWeight} ${weightUnit}). Escolha uma barra mais leve ou "0 ${weightUnit}" abaixo.`,
                  `Target load (${formatPlateWeight(parsedTarget)} ${weightUnit}) is lighter than the selected bar (${barWeight} ${weightUnit}). Pick a lighter bar or "0 ${weightUnit}" below.`,
                  `La carga objetivo (${formatPlateWeight(parsedTarget)} ${weightUnit}) es menor que la barra seleccionada (${barWeight} ${weightUnit}). Elige una barra más ligera o "0 ${weightUnit}" abajo.`
                )}
              </p>
            )}

            {!result.isExact && parsedTarget > barWeight && (
              <p className="text-[11px] text-amber-300 font-medium">
                {tr(
                  `Carga mais próxima possível com anilhas padrão: ${formatPlateWeight(result.achievedWeightKg)} ${weightUnit} (diferença de ${formatPlateWeight(Math.abs(result.remainderKg))} ${weightUnit}).`,
                  `Closest achievable load with standard plates: ${formatPlateWeight(result.achievedWeightKg)} ${weightUnit} (${formatPlateWeight(Math.abs(result.remainderKg))} ${weightUnit} diff).`,
                  `Carga más cercana con discos estándar: ${formatPlateWeight(result.achievedWeightKg)} ${weightUnit} (diferencia de ${formatPlateWeight(Math.abs(result.remainderKg))} ${weightUnit}).`
                )}
              </p>
            )}
          </div>

          {/* 3. Toque Rápido para Somar Par de Anilhas (+1 de cada lado) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400">
                {tr('Adicionar par de anilhas (+1 de cada lado)', 'Add plate pair (+1 per side)', 'Agregar par de discos (+1 por lado)')}
              </span>
              <button
                type="button"
                onClick={() => setShowGymInventory((prev) => !prev)}
                aria-expanded={showGymInventory}
                className="min-h-[44px] sm:min-h-[32px] px-2 -mr-2 sm:px-0 sm:mr-0 inline-flex items-center gap-1 text-xs sm:text-[11px] font-bold text-slate-300 hover:text-emerald-400 transition-colors cursor-pointer whitespace-nowrap shrink-0 touch-manipulation"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                <span>{tr('Anilhas da academia', 'Gym plates', 'Discos del gym')}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 sm:w-3 sm:h-3 transition-transform ${showGymInventory ? 'rotate-180' : ''}`}
                />
              </button>
            </div>

            {showGymInventory && (
              <div className="rounded-xl bg-[#0a101d] border border-slate-800/90 p-3 space-y-2.5 animate-fadeIn">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    {tr(
                      'Desmarque anilhas que não existem na sua academia:',
                      'Uncheck plates not available at your gym:',
                      'Desmarca los discos que no hay en tu gimnasio:'
                    )}
                  </span>
                  {enabledPlateWeights.length < standardPlates.length && (
                    <button
                      type="button"
                      onClick={handleResetGymPlates}
                      className="min-h-[44px] sm:min-h-[32px] px-2 -mr-2 sm:px-0 sm:mr-0 text-xs sm:text-[11px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer whitespace-nowrap shrink-0 touch-manipulation"
                    >
                      {tr('Todas', 'All', 'Todos')}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 sm:gap-1.5">
                  {standardPlates.map((plate) => {
                    const isEnabled = enabledPlateWeights.includes(plate.weightKg);
                    return (
                      <button
                        key={`inv-${plate.weightKg}`}
                        type="button"
                        onClick={() => handleToggleGymPlate(plate.weightKg)}
                        aria-pressed={isEnabled}
                        className={`min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg border text-xs font-mono font-bold tabular-nums select-none inline-flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                          isEnabled
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-white'
                            : 'bg-slate-900/70 border-slate-800 text-slate-500 line-through'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${isEnabled ? plate.bgClass : 'bg-slate-700'}`}
                        />
                        <span>
                          {plate.label}
                          {weightUnit}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {activePlates.map((plate) => (
                <button
                  key={plate.weightKg}
                  type="button"
                  onClick={() => handleAddPlatePair(plate.weightKg)}
                  className="min-h-[44px] px-2 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 flex flex-col items-center justify-center gap-0.5 select-none cursor-pointer active:scale-95 transition-colors touch-manipulation"
                >
                  <span className={`w-3 h-1.5 rounded-full ${plate.bgClass}`} />
                  <span className="font-mono text-xs font-bold text-white tabular-nums">+{plate.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Peso da Barra */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400">
                {tr('Peso da barra', 'Barbell weight', 'Peso de la barra')}
              </span>
              {exerciseName && (
                <span className="text-[11px] text-slate-500 truncate max-w-[190px]">
                  {tr('Salvo para este exercício', 'Saved for this exercise', 'Guardado para este ejercicio')}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {presets.map((preset) => {
                const isSelected = barWeight === preset.weightKg;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectBar(preset.weightKg)}
                    className={`min-h-[44px] sm:min-h-[40px] px-2 py-1.5 rounded-xl text-xs font-bold tabular-nums select-none transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                      isSelected
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800/70 text-slate-300 border border-slate-700/70 hover:text-white'
                    }`}
                    title={tr(preset.labelPt, preset.labelEn, preset.labelEs)}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Rodapé com Ação Principal */}
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 border-t border-slate-800/80 bg-[#0b1220] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm cursor-pointer active:scale-95 transition-colors touch-manipulation"
          >
            {t.common.close}
          </button>
          {onApplyWeight && (
            <button
              type="button"
              onClick={() => {
                soundManager.vibrate(20);
                onApplyWeight(displayToKg(result.achievedWeightKg, weightUnit));
                onClose();
              }}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm tabular-nums select-none inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-colors shadow-md touch-manipulation"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>
                {tr(
                  `Aplicar ${formatPlateWeight(result.achievedWeightKg)} ${weightUnit}`,
                  `Apply ${formatPlateWeight(result.achievedWeightKg)} ${weightUnit}`,
                  `Aplicar ${formatPlateWeight(result.achievedWeightKg)} ${weightUnit}`
                )}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
