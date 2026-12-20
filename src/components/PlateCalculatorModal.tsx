/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useId, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Disc, Minus, Plus, RotateCcw, Check } from 'lucide-react';
import {
  BARBELL_PRESETS,
  STANDARD_PLATES,
  calculatePlatesForWeight,
  formatPlateWeight,
} from '../utils/plateCalculator';
import { safeStorage, parseDecimalNumber } from '../utils/storage';
import { soundManager } from '../utils/audio';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ModalHeader } from './common/ModalHeader';

interface PlateCalculatorModalProps {
  isOpen: boolean;
  initialWeightKg: number;
  exerciseName?: string;
  onClose: () => void;
  onApplyWeight?: (weightKg: number) => void;
}

const STORAGE_BAR_KEY = 'meutreino_plate_calc_bar_kg';

export const PlateCalculatorModal: React.FC<PlateCalculatorModalProps> = ({
  isOpen,
  initialWeightKg,
  exerciseName,
  onClose,
  onApplyWeight,
}) => {
  const { t, tr } = useI18n();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const [barWeightKg, setBarWeightKg] = useState<number>(() => {
    const saved = safeStorage.get<number>(STORAGE_BAR_KEY, 20);
    return BARBELL_PRESETS.some((p) => p.weightKg === saved) ? saved : 20;
  });

  const [targetWeightStr, setTargetWeightStr] = useState<string>(() =>
    initialWeightKg > 0 ? formatPlateWeight(initialWeightKg) : '60'
  );

  useEffect(() => {
    if (isOpen) {
      setTargetWeightStr(initialWeightKg > 0 ? formatPlateWeight(initialWeightKg) : '60');
    }
  }, [isOpen, initialWeightKg]);

  useModalBodyLock(isOpen, { trapFocus: false });
  useFocusTrap(dialogRef, isOpen, { onClose });
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);

  const parsedTarget = useMemo(() => {
    const val = parseDecimalNumber(targetWeightStr);
    return Number.isFinite(val) && val >= 0 ? Math.min(600, val) : 0;
  }, [targetWeightStr]);

  const result = useMemo(
    () => calculatePlatesForWeight(parsedTarget, barWeightKg),
    [parsedTarget, barWeightKg]
  );

  const handleSelectBar = (kg: number) => {
    setBarWeightKg(kg);
    safeStorage.set(STORAGE_BAR_KEY, kg);
    if (parsedTarget < kg) {
      setTargetWeightStr(formatPlateWeight(kg));
    }
    soundManager.vibrate(10);
  };

  const handleAdjustTotal = (deltaKg: number) => {
    const next = Math.max(barWeightKg, Math.min(600, Math.round((parsedTarget + deltaKg) * 100) / 100));
    setTargetWeightStr(formatPlateWeight(next));
    soundManager.vibrate(12);
  };

  const handleAddPlatePair = (plateKg: number) => {
    const base = Math.max(barWeightKg, result.achievedWeightKg);
    const next = Math.min(600, Math.round((base + plateKg * 2) * 100) / 100);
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
      className="fixed inset-0 z-[1050] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-xs animate-fadeIn"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[88dvh] flex flex-col shadow-2xl relative overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0 focus:outline-none"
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
                {tr('Carga total desejada (kg)', 'Target total load (kg)', 'Carga total deseada (kg)')}
              </span>
              <button
                type="button"
                onClick={() => {
                  setTargetWeightStr(formatPlateWeight(barWeightKg));
                  soundManager.vibrate(10);
                }}
                className="text-xs font-semibold text-slate-400 hover:text-white inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-800/70 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{tr('Zerar anilhas', 'Clear plates', 'Vaciar')}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAdjustTotal(-5)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-mono text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
                aria-label={tr('Diminuir 5 kg', 'Decrease 5 kg', 'Disminuir 5 kg')}
              >
                -5
              </button>
              <button
                type="button"
                onClick={() => handleAdjustTotal(-2.5)}
                className="w-10 h-11 min-w-[40px] min-h-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer active:scale-95 touch-manipulation"
                aria-label={tr('Diminuir 2,5 kg', 'Decrease 2.5 kg', 'Disminuir 2,5 kg')}
              >
                <Minus className="w-4 h-4 stroke-[2.5]" />
              </button>

              <div className="flex-1 relative">
                <input
                  type="text"
                  inputMode="decimal"
                  pattern="[0-9]*[.,]?[0-9]*"
                  value={targetWeightStr}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
                    const parts = raw.split('.');
                    setTargetWeightStr(parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw);
                  }}
                  aria-label={tr('Carga total em kg', 'Total weight in kg', 'Carga total en kg')}
                  className="w-full min-h-[44px] bg-[#060a12] border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-center font-mono font-black text-[16px] sm:text-lg text-white tabular-nums focus:outline-none"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                  kg
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleAdjustTotal(2.5)}
                className="w-10 h-11 min-w-[40px] min-h-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer active:scale-95 touch-manipulation"
                aria-label={tr('Aumentar 2,5 kg', 'Increase 2.5 kg', 'Aumentar 2,5 kg')}
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </button>
              <button
                type="button"
                onClick={() => handleAdjustTotal(5)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-mono text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
                aria-label={tr('Aumentar 5 kg', 'Increase 5 kg', 'Aumentar 5 kg')}
              >
                +5
              </button>
            </div>
          </div>

          {/* 2. Diagrama Visual da Barra (1 lado espelhado + barra) */}
          <div className="rounded-2xl bg-[#0a101d] border border-slate-800/80 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">
                {tr('Montagem por lado', 'Per side loading', 'Discos por lado')}
              </span>
              <span className="font-mono font-bold text-emerald-400 tabular-nums">
                {formatPlateWeight(result.perSideWeightKg)} kg / {tr('lado', 'side', 'lado')}
              </span>
            </div>

            {/* Visualizador da Manga da Barra */}
            <div className="relative h-32 rounded-xl bg-[#060a12] border border-slate-800/80 flex items-center justify-center overflow-hidden px-3">
              {/* Eixo da barra */}
              <div className="absolute inset-x-4 h-3 rounded-full bg-gradient-to-b from-slate-300 via-slate-400 to-slate-600 shadow-inner" />

              {/* Lado Esquerdo (espelhado) */}
              <div className="relative z-10 flex items-center justify-end gap-0.5 flex-1 pr-2">
                {overflowPlatesCount > 0 && (
                  <span className="text-[10px] font-mono font-bold text-slate-400 mr-1">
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
                    title={`${plate.weightKg} kg`}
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
                {barWeightKg > 0 ? `${barWeightKg}kg` : tr('LIVRE', 'FREE', 'LIBRE')}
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
                    title={`${plate.weightKg} kg`}
                  >
                    <span className="text-[8px] font-mono font-black leading-none -rotate-90 select-none">
                      {plate.label}
                    </span>
                  </div>
                ))}
                {overflowPlatesCount > 0 && (
                  <span className="text-[10px] font-mono font-bold text-slate-400 ml-1">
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
                      {count}× {plate.label}kg
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-0.5">
                {barWeightKg > 0
                  ? tr(
                      `Apenas a barra (${barWeightKg} kg). Adicione anilhas abaixo ou aumente a carga.`,
                      `Bar only (${barWeightKg} kg). Tap plates below or raise target weight.`,
                      `Solo la barra (${barWeightKg} kg). Toca discos abajo o sube la carga.`
                    )
                  : tr(
                      'Nenhuma anilha selecionada. Toque nas anilhas abaixo para somar.',
                      'No plates selected. Tap plates below to add.',
                      'Sin discos seleccionados. Toca los discos abajo para sumar.'
                    )}
              </p>
            )}

            {parsedTarget > 0 && parsedTarget < barWeightKg && (
              <p className="text-[11px] text-amber-300 font-medium">
                {tr(
                  `A carga alvo (${formatPlateWeight(parsedTarget)} kg) é menor que a barra selecionada (${barWeightKg} kg). Escolha uma barra mais leve ou "0 kg" abaixo.`,
                  `Target load (${formatPlateWeight(parsedTarget)} kg) is lighter than the selected bar (${barWeightKg} kg). Pick a lighter bar or "0 kg" below.`,
                  `La carga objetivo (${formatPlateWeight(parsedTarget)} kg) es menor que la barra seleccionada (${barWeightKg} kg). Elige una barra más ligera o "0 kg" abajo.`
                )}
              </p>
            )}

            {!result.isExact && parsedTarget > barWeightKg && (
              <p className="text-[11px] text-amber-300 font-medium">
                {tr(
                  `Carga mais próxima possível com anilhas padrão: ${formatPlateWeight(result.achievedWeightKg)} kg (diferença de ${formatPlateWeight(Math.abs(result.remainderKg))} kg).`,
                  `Closest achievable load with standard plates: ${formatPlateWeight(result.achievedWeightKg)} kg (${formatPlateWeight(Math.abs(result.remainderKg))} kg diff).`,
                  `Carga más cercana con discos estándar: ${formatPlateWeight(result.achievedWeightKg)} kg (diferencia de ${formatPlateWeight(Math.abs(result.remainderKg))} kg).`
                )}
              </p>
            )}
          </div>

          {/* 3. Toque Rápido para Somar Par de Anilhas (+1 de cada lado) */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-400 block">
              {tr('Adicionar par de anilhas (+1 de cada lado)', 'Add plate pair (+1 per side)', 'Agregar par de discos (+1 por lado)')}
            </span>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {STANDARD_PLATES.map((plate) => (
                <button
                  key={plate.weightKg}
                  type="button"
                  onClick={() => handleAddPlatePair(plate.weightKg)}
                  className="min-h-[42px] px-2 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-colors touch-manipulation"
                >
                  <span className={`w-3 h-1.5 rounded-full ${plate.bgClass}`} />
                  <span className="font-mono text-xs font-bold text-white tabular-nums">+{plate.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Peso da Barra */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-400 block">
              {tr('Peso da barra', 'Barbell weight', 'Peso de la barra')}
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {BARBELL_PRESETS.map((preset) => {
                const isSelected = barWeightKg === preset.weightKg;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectBar(preset.weightKg)}
                    className={`min-h-[40px] px-2 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer active:scale-95 touch-manipulation ${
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
        <div className="p-4 border-t border-slate-800/80 bg-[#0b1220] flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm cursor-pointer active:scale-95 transition-colors"
          >
            {t.common.close}
          </button>
          {onApplyWeight && (
            <button
              type="button"
              onClick={() => {
                soundManager.vibrate(20);
                onApplyWeight(result.achievedWeightKg);
                onClose();
              }}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-colors shadow-md"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>
                {tr(
                  `Aplicar ${formatPlateWeight(result.achievedWeightKg)} kg`,
                  `Apply ${formatPlateWeight(result.achievedWeightKg)} kg`,
                  `Aplicar ${formatPlateWeight(result.achievedWeightKg)} kg`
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
