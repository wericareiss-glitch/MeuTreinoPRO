/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { X, Flame, ShieldAlert, Zap } from 'lucide-react';
import { parseDecimalNumber } from '../utils/storage';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';

interface WarmupModalProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseName: string;
  initialWeight: string;
}

export const WarmupModal: React.FC<WarmupModalProps> = ({
  isOpen,
  onClose,
  exerciseName,
  initialWeight,
}) => {
  const { tr } = useI18n();
  useModalBodyLock(isOpen);
  const [targetWeightInput, setTargetWeightInput] = useState<string>(() => {
    const parsed = parseDecimalNumber(initialWeight);
    return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '60';
  });

  useEffect(() => {
    if (!isOpen) return;
    const parsed = parseDecimalNumber(initialWeight);
    setTargetWeightInput(Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '60');
  }, [isOpen, initialWeight]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const parsedTarget = parseDecimalNumber(targetWeightInput);
  const safeTargetWeight = Number.isFinite(parsedTarget) ? Math.max(0, parsedTarget) : 0;

  const w1 = Math.round(safeTargetWeight * 0.5);
  const w2 = Math.round(safeTargetWeight * 0.7);
  const w3 = Math.round(safeTargetWeight * 0.85);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-[#101828] border border-[#1e2c45] rounded-3xl w-full max-w-lg p-5 sm:p-6 shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-800 mb-4">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                {tr('Aquecimento Específico & Rampa Neural', 'Specific Warm-up & Neural Ramp', 'Calentamiento Específico y Rampa Neural')}
              </h3>
              <p className="text-xs text-slate-400 truncate max-w-[280px]">
                {exerciseName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Target Weight Input */}
        <div className="bg-[#0c1220] p-3.5 rounded-2xl border border-slate-800 mb-4 flex items-center justify-between gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-400 block mb-0.5">
              {tr('Carga Efetiva de Trabalho (1ª Série):', 'Working Load (1st Set):', 'Carga Efectiva de Trabajo (1ª Serie):')}
            </label>
            <span className="text-[11px] text-slate-500">
              {tr(
                'As porcentagens de rampa serão calculadas com base neste valor.',
                'Ramp percentages will be calculated based on this value.',
                'Los porcentajes de rampa se calcularán en base a este valor.'
              )}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <input
              type="number"
              min="0"
              max="1000"
              step="2.5"
              value={targetWeightInput}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  setTargetWeightInput('');
                  return;
                }
                const parsed = parseDecimalNumber(raw);
                if (Number.isFinite(parsed) && parsed < 0) {
                  setTargetWeightInput('0');
                  return;
                }
                setTargetWeightInput(raw);
              }}
              onBlur={() => {
                const parsed = parseDecimalNumber(targetWeightInput);
                const clamped = Number.isFinite(parsed) ? Math.max(0, Math.min(1000, parsed)) : 0;
                setTargetWeightInput(String(clamped));
              }}
              className="w-20 bg-[#131d31] border border-slate-700 rounded-xl px-2.5 py-1.5 text-center font-mono font-bold text-white text-base focus:outline-none focus:border-amber-400"
            />
            <span className="text-xs font-bold text-slate-400 font-mono">kg</span>
          </div>
        </div>

        {/* 3-Step Ramp */}
        <div className="space-y-2.5">
          {/* Step 1 */}
          <div className="bg-[#0d1424] border border-sky-500/20 rounded-xl p-3.5">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-400" />
                {tr('Série 1 · Aquecimento Leve (50%)', 'Set 1 · Light Warm-up (50%)', 'Serie 1 · Calentamiento Ligero (50%)')}
              </span>
              <span className="text-sm font-black font-mono text-white">
                {w1} kg &times; 5 reps
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {tr(
                'Movimento lento e controlado para aquecer as articulações. Descanso: 45s.',
                'Slow and controlled movement to warm up the joints. Rest: 45s.',
                'Movimiento lento y controlado para calentar las articulaciones. Descanso: 45s.'
              )}
            </p>
          </div>

          {/* Step 2 */}
          <div className="bg-[#0d1424] border border-emerald-500/20 rounded-xl p-3.5">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                {tr('Série 2 · Preparação de Carga (70%)', 'Set 2 · Load Preparation (70%)', 'Serie 2 · Preparación de Carga (70%)')}
              </span>
              <span className="text-sm font-black font-mono text-white">
                {w2} kg &times; 3 reps
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {tr(
                'Movimento firme e controlado, sem cansar o músculo. Descanso: 60s.',
                'Firm and controlled movement without fatiguing the muscle. Rest: 60s.',
                'Movimiento firme y controlado sin fatigar el músculo. Descanso: 60s.'
              )}
            </p>
          </div>

          {/* Step 3 */}
          <div className="bg-[#0d1424] border border-amber-500/20 rounded-xl p-3.5">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" />
                {tr('Série 3 · Teste de Carga (85%)', 'Set 3 · Load Priming (85%)', 'Serie 3 · Prueba de Carga (85%)')}
              </span>
              <span className="text-sm font-black font-mono text-white">
                {w3} kg &times; 1 rep
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {tr(
                'Sinta o peso nas mãos com postura firme, sem queimar o músculo. Descanso: 90s antes da primeira série pra valer.',
                'Feel the load with firm posture without burning the muscle. Rest: 90s before your first working set.',
                'Siente el peso con postura firme sin fatigar el músculo. Descanso: 90s antes de tu primera serie efectiva.'
              )}
            </p>
          </div>
        </div>

        {/* Note */}
        <div className="mt-4 p-3 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <span>
            <strong>{tr('Dica:', 'Tip:', 'Consejo:')}</strong>{' '}
            {tr(
              'Séries de aquecimento preparam suas articulações e ajudam a evitar lesões. Faça antes de começar a contar suas séries principais!',
              'Warm-up sets prepare your joints and help prevent injuries. Do them before counting your working sets!',
              'Las series de calentamiento preparan tus articulaciones y ayudan a prevenir lesiones. ¡Hazlas antes de contar tus series principales!'
            )}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full mt-4 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
        >
          {tr('Fechar Calculadora', 'Close Calculator', 'Cerrar Calculadora')}
        </button>
      </div>
    </div>
  );
};
