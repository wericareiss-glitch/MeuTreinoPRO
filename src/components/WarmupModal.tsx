/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useState, useEffect, useMemo } from 'react';
import { Flame, ShieldAlert, Zap, Check, Plus, Disc } from 'lucide-react';
import { parseDecimalNumber } from '../utils/storage';
import { useI18n } from '../utils/i18n';
import { displayToKg, formatWeightValue, useWeightUnit } from '../utils/weightUnit';
import {
  buildWarmupRampWithPlates,
  formatPlateWeight,
  getBarbellPresets,
  getEnabledPlateWeights,
  getExerciseBarWeight,
  setExerciseBarWeight,
} from '../utils/plateCalculator';
import { soundManager } from '../utils/audio';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp, blurOnEnterKey } from '../utils/mobileInput';
import { ModalHeader } from './common/ModalHeader';

export interface InjectedWarmupSet {
  weightKg: number;
  reps: number;
}

interface WarmupModalProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseName: string;
  initialWeight: string;
  onInjectWarmupSets?: (sets: InjectedWarmupSet[]) => void;
}

export const WarmupModal: React.FC<WarmupModalProps> = ({
  isOpen,
  onClose,
  exerciseName,
  initialWeight,
  onInjectWarmupSets,
}) => {
  const { t, tr } = useI18n();
  const [weightUnit] = useWeightUnit();
  const titleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: sheetDragProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const maxDisplayWeight = weightUnit === 'lb' ? 2200 : 1000;

  const resolveInitialDisplayWeight = (rawKg: string, unit: 'kg' | 'lb') => {
    const parsed = parseDecimalNumber(rawKg);
    if (Number.isFinite(parsed) && parsed > 0) {
      return unit === 'lb' ? formatWeightValue(parsed, 'lb', 1) : String(parsed);
    }
    return unit === 'lb' ? '135' : '60';
  };

  const [targetWeightInput, setTargetWeightInput] = useState<string>(() =>
    resolveInitialDisplayWeight(initialWeight, weightUnit)
  );
  const [barWeight, setBarWeight] = useState<number>(() =>
    getExerciseBarWeight(exerciseName, weightUnit)
  );
  const [enabledPlates, setEnabledPlates] = useState<number[]>(() =>
    getEnabledPlateWeights(weightUnit)
  );
  const [selectedStepIds, setSelectedStepIds] = useState<Array<'light' | 'prep' | 'prime'>>([
    'light',
    'prep',
    'prime',
  ]);

  const barPresets = useMemo(() => getBarbellPresets(weightUnit), [weightUnit]);

  useEffect(() => {
    if (!isOpen) return;
    setTargetWeightInput(resolveInitialDisplayWeight(initialWeight, weightUnit));
    setBarWeight(getExerciseBarWeight(exerciseName, weightUnit));
    setEnabledPlates(getEnabledPlateWeights(weightUnit));
    setSelectedStepIds(['light', 'prep', 'prime']);
  }, [isOpen, initialWeight, exerciseName, weightUnit]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const parsedTarget = parseDecimalNumber(targetWeightInput);
  const safeTargetWeight = Number.isFinite(parsedTarget) ? Math.max(0, parsedTarget) : 0;

  const rampSteps = useMemo(
    () => buildWarmupRampWithPlates(safeTargetWeight, barWeight, weightUnit, enabledPlates),
    [safeTargetWeight, barWeight, weightUnit, enabledPlates]
  );

  if (!isOpen) return null;

  const toggleStep = (stepId: 'light' | 'prep' | 'prime') => {
    setSelectedStepIds((prev) => {
      if (prev.includes(stepId)) {
        if (prev.length <= 1) return prev;
        return prev.filter((id) => id !== stepId);
      }
      return [...prev, stepId];
    });
    soundManager.vibrate(10);
  };

  const handleSelectBar = (w: number) => {
    setBarWeight(w);
    setExerciseBarWeight(exerciseName, weightUnit, w);
    soundManager.vibrate(10);
  };

  const selectedSteps = rampSteps.filter((step) => selectedStepIds.includes(step.id));

  const handleInject = () => {
    if (!onInjectWarmupSets || selectedSteps.length === 0) return;
    const payload: InjectedWarmupSet[] = selectedSteps.map((step) => ({
      weightKg: displayToKg(step.weightDisplay, weightUnit),
      reps: step.reps,
    }));
    soundManager.vibrate(18);
    onInjectWarmupSets(payload);
    onClose();
  };

  const stepMeta: Record<
    'light' | 'prep' | 'prime',
    { title: string; desc: string; borderClass: string; titleColorClass: string; dotClass?: string }
  > = {
    light: {
      title: tr('Série 1 · Aquecimento Leve (50%)', 'Set 1 · Light Warm-up (50%)', 'Serie 1 · Calentamiento Ligero (50%)'),
      desc: tr(
        'Movimento lento e controlado para aquecer as articulações. Descanso: 45s.',
        'Slow and controlled movement to warm up the joints. Rest: 45s.',
        'Movimiento lento y controlado para calentar las articulaciones. Descanso: 45s.'
      ),
      borderClass: 'border-slate-700/80',
      titleColorClass: 'text-slate-200',
      dotClass: 'bg-slate-400',
    },
    prep: {
      title: tr('Série 2 · Preparação de Carga (70%)', 'Set 2 · Load Preparation (70%)', 'Serie 2 · Preparación de Carga (70%)'),
      desc: tr(
        'Movimento firme e controlado, sem cansar o músculo. Descanso: 60s.',
        'Firm and controlled movement without fatiguing the muscle. Rest: 60s.',
        'Movimiento firme y controlado sin fatigar el músculo. Descanso: 60s.'
      ),
      borderClass: 'border-emerald-500/25',
      titleColorClass: 'text-emerald-400',
      dotClass: 'bg-emerald-400',
    },
    prime: {
      title: tr('Série 3 · Teste de Carga (85%)', 'Set 3 · Load Priming (85%)', 'Serie 3 · Prueba de Carga (85%)'),
      desc: tr(
        'Sinta o peso com postura firme, sem fatigar o músculo. Descanso: 90s antes da 1ª série efetiva.',
        'Feel the load with firm posture without fatiguing the muscle. Rest: 90s before your 1st working set.',
        'Siente el peso con postura firme sin fatigar el músculo. Descanso: 90s antes de tu 1ª serie efectiva.'
      ),
      borderClass: 'border-amber-500/25',
      titleColorClass: 'text-amber-400',
    },
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/88 sm:bg-black/80 sm:backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden relative pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...sheetDragProps} className="bg-[#0b1220]" />
        <ModalHeader
          titleId={titleId}
          title={tr('Aquecimento Específico & Rampa Neural', 'Specific Warm-up & Neural Ramp', 'Calentamiento Específico y Rampa Neural')}
          subtitle={exerciseName}
          icon={<Flame className="w-5 h-5" />}
          iconAccentClass="bg-amber-500/12 text-amber-400 border-amber-500/25"
          closeLabel={t.common.close}
          onClose={onClose}
        />

        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain space-y-4 flex-1">
          {/* Target Weight + Barbell Preset */}
          <div className="bg-[#0c1220] p-3.5 rounded-2xl border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-0.5">
                  {tr('Carga Efetiva de Trabalho (1ª Série)', 'Working Load (1st Set)', 'Carga Efectiva de Trabajo (1ª Serie)')}
                </label>
                <span className="text-[11px] text-slate-500">
                  {tr(
                    'Ajustada automaticamente às anilhas da sua academia.',
                    'Automatically snapped to your gym plate inventory.',
                    'Ajustada automáticamente a los discos de tu gimnasio.'
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="done"
                  pattern="[0-9]*[.,]?[0-9]*"
                  value={targetWeightInput}
                  onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                  onMouseUp={preserveFocusSelectionOnMouseUp}
                  onKeyDown={blurOnEnterKey}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
                    const parts = raw.split('.');
                    setTargetWeightInput(parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw);
                  }}
                  onBlur={() => {
                    const parsed = parseDecimalNumber(targetWeightInput);
                    const clamped = Number.isFinite(parsed)
                      ? Math.max(0, Math.min(maxDisplayWeight, parsed))
                      : 0;
                    setTargetWeightInput(formatPlateWeight(clamped));
                  }}
                  aria-label={tr(`Carga efetiva em ${weightUnit}`, `Working load in ${weightUnit}`, `Carga efectiva en ${weightUnit}`)}
                  className="w-20 min-h-[44px] sm:min-h-[40px] bg-[#131d31] border border-slate-700 rounded-xl px-2.5 py-1.5 text-center font-mono font-bold text-white text-base tabular-nums focus:outline-none focus:border-amber-400"
                />
                <span className="text-xs font-bold text-slate-400 font-mono">{weightUnit}</span>
              </div>
            </div>

            {/* Compact Barbell Selector */}
            <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-slate-400 inline-flex items-center gap-1.5">
                <Disc className="w-3.5 h-3.5 text-sky-400" />
                {tr('Barra / Máquina:', 'Bar / Machine:', 'Barra / Máquina:')}
              </span>
              <div className="flex items-center gap-1.5 sm:gap-1 flex-wrap">
                {barPresets.map((preset) => {
                  const active = barWeight === preset.weightKg;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectBar(preset.weightKg)}
                      className={`min-h-[44px] sm:min-h-[32px] px-3 sm:px-2 py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-mono font-bold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                        active
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800/80 text-slate-300 hover:text-white border border-slate-700/70'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3-Step Plate-Aware Ramp */}
          <div className="space-y-2.5">
            {rampSteps.map((step) => {
              const meta = stepMeta[step.id];
              const isSelected = selectedStepIds.includes(step.id);
              const showPlateHint =
                step.weightDisplay > 0 &&
                (step.plateCalc.platesPerSide.length > 0 || (barWeight > 0 && step.weightDisplay === barWeight));

              return (
                <div
                  key={step.id}
                  onClick={onInjectWarmupSets ? () => toggleStep(step.id) : undefined}
                  role={onInjectWarmupSets ? 'button' : undefined}
                  tabIndex={onInjectWarmupSets ? 0 : undefined}
                  onKeyDown={
                    onInjectWarmupSets
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleStep(step.id);
                          }
                        }
                      : undefined
                  }
                  className={`bg-[#0d1424] border rounded-xl p-3.5 transition-[background-color,border-color,color,transform,opacity] ${
                    onInjectWarmupSets ? 'cursor-pointer active:scale-[0.99]' : ''
                  } ${
                    isSelected
                      ? meta.borderClass
                      : 'border-slate-800/60 opacity-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className={`text-xs font-bold flex items-center gap-2 ${meta.titleColorClass}`}>
                      {onInjectWarmupSets ? (
                        <span
                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                              : 'bg-slate-900 border-slate-700 text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      ) : step.id === 'prime' ? (
                        <Zap className="w-3.5 h-3.5" />
                      ) : (
                        <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                      )}
                      <span>{meta.title}</span>
                    </span>
                    <span className="text-sm font-bold font-mono text-white tabular-nums whitespace-nowrap shrink-0">
                      {formatPlateWeight(step.weightDisplay)} {weightUnit} &times; {step.reps}{' '}
                      {step.reps === 1 ? 'rep' : 'reps'}
                    </span>
                  </div>

                  {showPlateHint && (
                    <div className="text-[11px] font-mono text-sky-300/90 tabular-nums mb-1 pl-6 sm:pl-6">
                      {step.plateCalc.platesPerSide.length > 0
                        ? tr(
                            `Por lado: ${step.platesSummary} ${weightUnit}`,
                            `Per side: ${step.platesSummary} ${weightUnit}`,
                            `Por lado: ${step.platesSummary} ${weightUnit}`
                          )
                        : tr(
                            `Apenas barra (${formatPlateWeight(barWeight)} ${weightUnit})`,
                            `Bar only (${formatPlateWeight(barWeight)} ${weightUnit})`,
                            `Solo barra (${formatPlateWeight(barWeight)} ${weightUnit})`
                          )}
                    </div>
                  )}

                  <p className={`text-xs text-slate-400 ${onInjectWarmupSets ? 'pl-6' : ''}`}>
                    {meta.desc}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Note */}
          <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>
              <strong>{tr('Dica:', 'Tip:', 'Consejo:')}</strong>{' '}
              {tr(
                'Séries marcadas como [W] aquecem suas articulações sem entrar na conta de séries efetivas nem nos recordes.',
                'Sets marked as [W] warm up your joints without counting toward working volume or PRs.',
                'Las series marcadas como [W] calientan tus articulaciones sin sumar al volumen efectivo ni a los récords.'
              )}
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 border-t border-slate-800/80 bg-[#0b1220] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className={`${onInjectWarmupSets ? 'px-4' : 'w-full'} min-h-[44px] py-2.5 rounded-xl font-bold text-xs sm:text-sm bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer active:scale-95 touch-manipulation`}
          >
            {onInjectWarmupSets
              ? t.common.close
              : tr('Fechar Calculadora', 'Close Calculator', 'Cerrar Calculadora')}
          </button>

          {onInjectWarmupSets && (
            <button
              type="button"
              onClick={handleInject}
              disabled={selectedSteps.length === 0}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-colors shadow-md whitespace-nowrap touch-manipulation"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>
                {tr(
                  `Inserir ${selectedSteps.length} ${selectedSteps.length === 1 ? 'série' : 'séries'} [W]`,
                  `Insert ${selectedSteps.length} [W] ${selectedSteps.length === 1 ? 'set' : 'sets'}`,
                  `Insertar ${selectedSteps.length} ${selectedSteps.length === 1 ? 'serie' : 'series'} [W]`
                )}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
