/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useState, useEffect, useRef } from 'react';
import { 
  Sliders, 
  Plus, 
  Minus, 
  Sparkles, 
  AlertTriangle, 
  CheckCircle2, 
  Layers,
  Trash2,
  RotateCcw
} from 'lucide-react';
import { MuscleGroup, FocusOption } from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { BUDGET_PRESETS, ALL_MUSCLE_GROUPS, scaleWeightsToBudget, distributeLeftoverSetsByFocus } from '../utils/auth';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ModalHeader } from './common/ModalHeader';
import { HoldRepeatButton } from './common/HoldRepeatButton';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp } from '../utils/mobileInput';

interface VolumeBudgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  weeklyBudget: number;
  muscleBudgets: Record<MuscleGroup, number>;
  onSaveBudgets: (totalBudget: number, newBudgets: Record<MuscleGroup, number>) => void;
  userFocus?: FocusOption;
}

export const VolumeBudgetModal: React.FC<VolumeBudgetModalProps> = ({
  isOpen,
  onClose,
  weeklyBudget: initialBudget,
  muscleBudgets: initialMuscles,
  onSaveBudgets,
  userFocus = 'balanced',
}) => {
  const { t, tr } = useI18n();
  const titleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: sheetDragProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const [targetBudget, setTargetBudget] = useState(initialBudget || 88);
  const [budgetInput, setBudgetInput] = useState(String(initialBudget || 88));
  const [budgets, setBudgets] = useState<Record<MuscleGroup, number>>(() => ({
    ...initialMuscles,
  }));
  const [redistributeNotice, setRedistributeNotice] = useState<string | null>(null);
  const [lastEditedTarget, setLastEditedTarget] = useState<'budget' | 'muscles' | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const syncedBudget = Math.min(300, Math.max(30, initialBudget || 88));
    setTargetBudget(syncedBudget);
    setBudgetInput(String(syncedBudget));
    setBudgets({ ...initialMuscles });
    setLastEditedTarget(null);
    setRedistributeNotice(null);
  }, [isOpen, initialBudget, initialMuscles]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const showNotice = (msg: string) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setRedistributeNotice(msg);
    noticeTimerRef.current = setTimeout(() => setRedistributeNotice(null), 3500);
  };

  if (!isOpen) return null;

  const totalAllocated = Object.values(budgets).reduce((a, b) => a + b, 0);
  const diff = targetBudget - totalAllocated;

  const activeMusclesCount = ALL_MUSCLE_GROUPS.filter((m) => (budgets[m] || 0) > 0).length;
  const excludedMusclesCount = ALL_MUSCLE_GROUPS.length - activeMusclesCount;

  // Status color logic
  let statusColor = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
  let balanceMessage = tr(
    'Séries 100% equilibradas e perfeitas!',
    'Sets 100% balanced and on target!',
    '¡Series 100% equilibradas y perfectas!'
  );
  let barColor = 'bg-emerald-400';

  if (diff > 0) {
    statusColor = 'text-amber-300 bg-amber-500/10 border-amber-500/30';
    balanceMessage = tr(
      `Abaixo do teto: restam ${diff} séries para distribuir.`,
      `Below cap: ${diff} sets left to distribute.`,
      `Por debajo del límite: quedan ${diff} series por distribuir.`
    );
    barColor = 'bg-amber-400';
  } else if (diff < 0) {
    statusColor = 'text-rose-400 bg-rose-500/10 border-rose-500/30';
    balanceMessage = tr(
      `Alerta de Sobretreino: ${Math.abs(diff)} séries acima do teto!`,
      `Overtraining Alert: ${Math.abs(diff)} sets above weekly cap!`,
      `Alerta de Sobreentrenamiento: ¡${Math.abs(diff)} series por encima del límite!`
    );
    barColor = 'bg-rose-500';
  }

  const getMuscleLabel = (m: MuscleGroup) => t.muscles?.[m] || MUSCLE_NAMES[m] || m;
  const getFocusLabel = (key: string) => {
    if (key === 'v_taper') return tr('Shape em V (Estética Clássica)', 'V-Taper (Classic Aesthetics)', 'Forma en V (Estética Clásica)');
    if (key === 'glutes') return tr('Foco em Glúteos & Inferiores', 'Glutes & Lower Body Focus', 'Enfoque en Glúteos e Inferiores');
    if (key === 'strength') return tr('Força & Densidade (Powerbuilding)', 'Strength & Density (Powerbuilding)', 'Fuerza y Densidad (Powerbuilding)');
    if (key === 'balanced') return tr('Equilíbrio Total (Simetria)', 'Total Balance (Symmetry)', 'Equilibrio Total (Simetría)');
    return BUDGET_PRESETS[key]?.name || key;
  };
  const getFocusDesc = (key: string) => {
    if (key === 'v_taper') return tr('Ênfase em dorsais largos, deltóides laterais e peitoral superior.', 'Emphasis on wide lats, lateral delts and upper chest.', 'Énfasis en dorsales anchos, deltoides laterales y pecho superior.');
    if (key === 'glutes') return tr('Prioridade máxima para glúteos, posteriores e quadríceps.', 'Top priority for glutes, hamstrings and quadriceps.', 'Máxima prioridad para glúteos, isquios y cuádriceps.');
    if (key === 'strength') return tr('Distribuição focada nos grandes levantamentos compostos.', 'Distribution focused on big compound lifts.', 'Distribución enfocada en grandes levantamientos compuestos.');
    if (key === 'balanced') return tr('Volume harmônico entre membros superiores e inferiores.', 'Balanced volume between upper and lower body.', 'Volumen armónico entre tren superior e inferior.');
    return BUDGET_PRESETS[key]?.desc || '';
  };

  const handleAdjustMuscle = (m: MuscleGroup, delta: number) => {
    setLastEditedTarget('muscles');
    setBudgets((prev) => ({
      ...prev,
      [m]: Math.max(0, (prev[m] || 0) + delta),
    }));
  };

  const handleToggleExcludeMuscle = (m: MuscleGroup) => {
    const current = budgets[m] || 0;
    const mName = getMuscleLabel(m);
    if (current > 0) {
      if (activeMusclesCount <= 1) {
        showNotice(
          tr(
            'Mantenha pelo menos 1 grupo muscular ativo na rotina.',
            'Keep at least 1 active muscle group in your routine.',
            'Mantén al menos 1 grupo muscular activo en la rutina.'
          )
        );
        return;
      }
      const updated = distributeLeftoverSetsByFocus(budgets, targetBudget, userFocus, m);
      const focusName = getFocusLabel(userFocus);
      setLastEditedTarget('budget');
      setBudgets(updated);
      showNotice(
        tr(
          `Séries de ${mName} (${current}s) redistribuídas nos músculos ativos com foco em "${focusName}"!`,
          `${mName} sets (${current}s) redistributed across active muscles with "${focusName}" focus!`,
          `¡Series de ${mName} (${current}s) redistribuidas en los músculos activos con enfoque "${focusName}"!`
        )
      );
      return;
    }
    const activeCount = ALL_MUSCLE_GROUPS.filter((group) => (budgets[group] || 0) > 0).length + 1;
    const restoredVal = Math.max(4, Math.round(targetBudget / (activeCount || 1)));
    const nextDraft = { ...budgets, [m]: restoredVal };
    const rebalanced = scaleWeightsToBudget(nextDraft, targetBudget);
    setLastEditedTarget('budget');
    setBudgets(rebalanced);
    showNotice(
      tr(
        `${mName} reativado e volume reequilibrado para ${targetBudget} séries.`,
        `${mName} re-enabled and volume rebalanced to ${targetBudget} sets.`,
        `${mName} reactivado y volumen reequilibrado a ${targetBudget} series.`
      )
    );
  };

  const handleRedistributeLeftover = () => {
    if (activeMusclesCount === 0) {
      showNotice(
        tr(
          'Inclua ao menos 1 grupo muscular antes de distribuir séries.',
          'Include at least 1 muscle group before distributing sets.',
          'Incluye al menos 1 grupo muscular antes de distribuir series.'
        )
      );
      return;
    }
    const updated = distributeLeftoverSetsByFocus(budgets, targetBudget, userFocus);
    const focusName = getFocusLabel(userFocus);
    setLastEditedTarget('budget');
    setBudgets(updated);
    showNotice(
      tr(
        `${Math.abs(diff)} séries ajustadas automaticamente com foco em "${focusName}"!`,
        `${Math.abs(diff)} sets automatically adjusted with "${focusName}" focus!`,
        `¡${Math.abs(diff)} series ajustadas automáticamente con enfoque "${focusName}"!`
      )
    );
  };

  const handleApplyPreset = (presetKey: string) => {
    const preset = BUDGET_PRESETS[presetKey];
    if (!preset) return;
    const scaled = scaleWeightsToBudget(preset.weights, targetBudget);
    setLastEditedTarget('budget');
    setBudgets(scaled);
  };

  const commitBudgetInput = (raw: string, rescaleMuscles = false): number => {
    const parsed = parseInt(raw, 10);
    const clamped = Number.isFinite(parsed) ? Math.min(300, Math.max(30, parsed)) : targetBudget;
    setTargetBudget(clamped);
    setBudgetInput(String(clamped));
    if (rescaleMuscles && activeMusclesCount > 0) {
      setBudgets((prev) => {
        const currentSum = Object.values(prev).reduce((a, b) => a + b, 0);
        return currentSum !== clamped ? scaleWeightsToBudget(prev, clamped) : prev;
      });
    }
    return clamped;
  };

  const handleFitToBudgetCap = () => {
    if (activeMusclesCount === 0) {
      showNotice(
        tr(
          'Inclua ao menos 1 grupo muscular antes de ajustar séries.',
          'Include at least 1 muscle group before adjusting sets.',
          'Incluye al menos 1 grupo muscular antes de ajustar series.'
        )
      );
      return;
    }
    const scaled = scaleWeightsToBudget(budgets, targetBudget);
    setLastEditedTarget('budget');
    setBudgets(scaled);
    showNotice(
      tr(
        `Séries reajustadas proporcionalmente para respeitar o teto de ${targetBudget} séries!`,
        `Sets scaled proportionally to match the ${targetBudget}-set cap!`,
        `¡Series reajustadas proporcionalmente al límite de ${targetBudget} series!`
      )
    );
  };

  const handleRaiseCapToAllocated = () => {
    const clamped = Math.min(300, Math.max(30, totalAllocated));
    setTargetBudget(clamped);
    setBudgetInput(String(clamped));
    if (clamped !== totalAllocated) {
      setBudgets((prev) => scaleWeightsToBudget(prev, clamped));
    }
    setLastEditedTarget('budget');
    showNotice(
      tr(
        `Teto semanal atualizado para ${clamped} séries.`,
        `Weekly cap updated to ${clamped} sets.`,
        `Límite semanal actualizado a ${clamped} series.`
      )
    );
  };

  const handleSave = () => {
    if (totalAllocated <= 0 || activeMusclesCount === 0) {
      showNotice(
        tr(
          'Distribua séries em pelo menos 1 grupo muscular antes de salvar.',
          'Allocate sets to at least 1 muscle group before saving.',
          'Distribuye series en al menos 1 grupo muscular antes de guardar.'
        )
      );
      return;
    }
    const finalBudget = commitBudgetInput(budgetInput, false);
    if (lastEditedTarget === 'budget' && totalAllocated !== finalBudget) {
      // Se o usuário editou diretamente o campo numérico do teto semanal e clicou em Salvar,
      // reescala proporcionalmente (tanto para reduzir quanto para aumentar) com feedback visível.
      const scaledBudgets = scaleWeightsToBudget(budgets, finalBudget);
      setBudgets(scaledBudgets);
      onSaveBudgets(finalBudget, scaledBudgets);
      onClose();
      return;
    }
    if (totalAllocated > finalBudget) {
      showNotice(
        tr(
          `Excesso de ${totalAllocated - finalBudget} séries acima do teto (${finalBudget}s). Ajuste ao teto ou eleve o teto antes de salvar.`,
          `${totalAllocated - finalBudget} sets over the cap (${finalBudget}s). Fit to cap or raise the cap before saving.`,
          `Exceso de ${totalAllocated - finalBudget} series sobre el límite (${finalBudget}s). Ajusta al límite o aumenta el límite antes de guardar.`
        )
      );
      return;
    }
    onSaveBudgets(finalBudget, budgets);
    onClose();
  };

  const percentAllocated = Math.min(100, Math.round((totalAllocated / targetBudget) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/90 sm:bg-black/85 sm:backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl relative overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <ModalDragHandle {...sheetDragProps} className="bg-[#0b1220]" />
        <ModalHeader
          titleId={titleId}
          title={tr('Gestão de Séries Semanais', 'Weekly Volume Budget', 'Gestión de Series Semanales')}
          subtitle={tr('Metas de Séries & Recuperação Semanal', 'Weekly Set Targets & Recovery', 'Metas de Series y Recuperación Semanal')}
          icon={<Sliders className="w-5 h-5" />}
          iconAccentClass="bg-amber-500/12 text-amber-400 border-amber-500/25"
          closeLabel={t.common.close}
          onClose={onClose}
        />

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto overscroll-contain space-y-5 flex-1">
          {/* Teto Maximo Semanal */}
          <div className="bg-[#0b1220] p-4 rounded-2xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <span className="text-xs font-semibold text-slate-200 block mb-0.5">
                {tr('Total de Séries na Semana', 'Weekly Total Sets Cap', 'Total de Series en la Semana')}
              </span>
              <p className="text-[11px] text-slate-400">
                {tr(
                  'Total de séries que você planeja fazer na semana para evoluir sem cansaço excessivo.',
                  'Total weekly working sets planned to progress without excessive fatigue.',
                  'Total de series semanales planeadas para progresar sin fatiga excesiva.'
                )}
              </p>
            </div>

            <div className="flex items-center flex-wrap gap-2 shrink-0">
              {[70, 80, 88, 100].map((presetVal) => (
                <button
                  key={presetVal}
                  type="button"
                  onClick={() => {
                    setLastEditedTarget('budget');
                    setTargetBudget(presetVal);
                    setBudgetInput(String(presetVal));
                    // auto rescale current proportions
                    setBudgets((prev) => scaleWeightsToBudget(prev, presetVal));
                  }}
                  className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-mono font-bold rounded-xl sm:rounded-lg border transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation ${
                    targetBudget === presetVal
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-[#121c2e] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {presetVal}s
                </button>
              ))}
              <input
                type="number"
                inputMode="numeric"
                enterKeyHint="done"
                step="2"
                min="30"
                max="300"
                value={budgetInput}
                onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                onMouseUp={preserveFocusSelectionOnMouseUp}
                onChange={(e) => {
                  const val = e.target.value;
                  setLastEditedTarget('budget');
                  setBudgetInput(val);
                  const parsed = parseInt(val, 10);
                  if (Number.isFinite(parsed) && parsed >= 30 && parsed <= 300) {
                    setTargetBudget(parsed);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitBudgetInput(budgetInput, true);
                    e.currentTarget.blur();
                  }
                }}
                onBlur={() => commitBudgetInput(budgetInput, true)}
                className="w-16 min-h-[44px] sm:min-h-[34px] bg-[#131d31] border border-slate-700 rounded-xl px-2 py-1 text-center font-mono font-bold text-amber-400 text-[16px] sm:text-sm focus:outline-none focus:border-amber-400 tabular-nums"
              />
            </div>
          </div>

          {/* Real-time Balance Bar */}
          <div className={`p-4 rounded-2xl border transition-colors ${statusColor}`}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold flex items-center gap-1.5">
                {diff === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
                <span>
                  {tr(
                    `Balanço: ${totalAllocated} / ${targetBudget} séries`,
                    `Balance: ${totalAllocated} / ${targetBudget} sets`,
                    `Balance: ${totalAllocated} / ${targetBudget} series`
                  )}
                </span>
              </span>
              <span className="text-xs font-mono font-bold">{percentAllocated}%</span>
            </div>

            <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden p-0.5 border border-slate-800">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${barColor}`}
                style={{ width: `${Math.min(100, (totalAllocated / targetBudget) * 100)}%` }}
              />
            </div>

            <p className="text-[11px] font-medium mt-1.5">{balanceMessage}</p>

            {diff > 0 && (
              <div className="mt-2.5 pt-2 border-t border-amber-500/20 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-amber-200">
                  {tr(
                    `Restam ${diff} séries. Deseja redistribuir pelo seu foco (${getFocusLabel(userFocus)})?`,
                    `${diff} sets remaining. Redistribute by your focus (${getFocusLabel(userFocus)})?`,
                    `Quedan ${diff} series. ¿Redistribuir según tu enfoque (${getFocusLabel(userFocus)})?`
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleRedistributeLeftover}
                  className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-xs font-bold flex items-center gap-1.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer shadow-sm active:scale-95 touch-manipulation"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>{tr('Distribuir Sobras por Foco', 'Distribute Leftover by Focus', 'Distribuir Sobrantes por Enfoque')}</span>
                </button>
              </div>
            )}

            {diff < 0 && (
              <div className="mt-2.5 pt-2 border-t border-rose-500/25 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-rose-200">
                  {tr(
                    `Você excedeu o teto em ${Math.abs(diff)} séries. Escolha como ajustar:`,
                    `You exceeded the cap by ${Math.abs(diff)} sets. Choose how to adjust:`,
                    `Excediste el límite en ${Math.abs(diff)} series. Elige cómo ajustar:`
                  )}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleFitToBudgetCap}
                    className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 text-xs font-bold transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {tr(`Ajustar ao Teto (${targetBudget}s)`, `Fit to Cap (${targetBudget}s)`, `Ajustar al Límite (${targetBudget}s)`)}
                  </button>
                  <button
                    type="button"
                    onClick={handleRaiseCapToAllocated}
                    className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-xs font-bold transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {tr(
                      `Elevar Teto para ${Math.min(300, totalAllocated)}s`,
                      `Raise Cap to ${Math.min(300, totalAllocated)}s`,
                      `Subir Límite a ${Math.min(300, totalAllocated)}s`
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Feedback de Redistribuição Automática */}
          {redistributeNotice && (
            <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-2 animate-fadeIn shadow-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{redistributeNotice}</span>
            </div>
          )}

          {/* Modelos Sugeridos de Séries */}
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-2.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{tr('Modelos Prontos de Treino', 'Training Volume Presets', 'Modelos Listos de Volumen')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {Object.keys(BUDGET_PRESETS).map((key) => {
                const preset = BUDGET_PRESETS[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleApplyPreset(key)}
                    className="min-h-[44px] p-3 rounded-xl bg-[#0c1322] hover:bg-[#121c31] border border-slate-800/80 hover:border-slate-700 text-left transition-[background-color,border-color,color,transform,opacity] group cursor-pointer active:scale-[0.98] touch-manipulation"
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs text-white group-hover:text-amber-300 transition-colors">
                      <span>{preset.icon}</span>
                      <span>{getFocusLabel(key)}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                      {getFocusDesc(key)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ajuste Fino (+ e -) por Grupo Muscular com Opção de Exclusão */}
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-200 mb-2.5 flex-wrap gap-2">
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {tr(
                    'Distribuição por Grupo Muscular (11 Grupamentos)',
                    'Distribution by Muscle Group (11 Groups)',
                    'Distribución por Grupo Muscular (11 Grupos)'
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-mono">
                <span className="text-emerald-400 font-semibold">
                  {activeMusclesCount} {tr('ativos', 'active', 'activos')}
                </span>
                {excludedMusclesCount > 0 && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-rose-400 font-semibold">
                      {excludedMusclesCount} {tr('excluídos', 'excluded', 'excluidos')}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_MUSCLE_GROUPS.map((m) => {
                const val = budgets[m] || 0;
                const isExcluded = val === 0;
                const mName = getMuscleLabel(m);

                return (
                  <div
                    key={m}
                    className={`p-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                      isExcluded
                        ? 'bg-rose-950/20 border-rose-500/30 opacity-75'
                        : 'bg-[#0b1220] border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="truncate flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`text-xs font-semibold truncate block ${isExcluded ? 'text-slate-400 line-through' : 'text-white'}`}>
                          {mName}
                        </span>
                        {isExcluded && (
                          <span className="text-[11px] font-semibold text-rose-400 shrink-0">
                            · {tr('Excluído', 'Excluded', 'Excluido')}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 font-mono block">
                        {isExcluded
                          ? tr('Não entrará nos treinos', 'Excluded from workouts', 'No se incluirá en los entrenos')
                          : tr(
                              `~${Math.round((val / (totalAllocated || 1)) * 100)}% do volume total`,
                              `~${Math.round((val / (totalAllocated || 1)) * 100)}% of total volume`,
                              `~${Math.round((val / (totalAllocated || 1)) * 100)}% del volumen total`
                            )}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isExcluded ? (
                        <button
                          type="button"
                          onClick={() => handleToggleExcludeMuscle(m)}
                          className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl sm:rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                          title={tr('Restaurar músculo na rotina', 'Restore muscle to routine', 'Restaurar músculo en la rutina')}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{tr('Incluir', 'Include', 'Incluir')}</span>
                        </button>
                      ) : (
                        <>
                          <HoldRepeatButton
                            onStep={() => handleAdjustMuscle(m, -1)}
                            hapticOnRepeat
                            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-xl sm:rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center font-bold text-sm transition-colors cursor-pointer active:scale-90 touch-manipulation"
                            title={tr('Diminuir 1 série', 'Decrease 1 set', 'Reducir 1 serie')}
                            aria-label={tr(`Diminuir 1 série de ${mName}`, `Decrease 1 set for ${mName}`, `Reducir 1 serie de ${mName}`)}
                          >
                            <Minus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </HoldRepeatButton>

                          <span className="w-7 sm:w-8 text-center font-mono font-bold text-sm text-amber-300 tabular-nums">
                            {val}
                          </span>

                          <HoldRepeatButton
                            onStep={() => handleAdjustMuscle(m, 1)}
                            hapticOnRepeat
                            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-xl sm:rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center font-bold text-sm transition-colors cursor-pointer active:scale-90 touch-manipulation"
                            title={tr('Aumentar 1 série', 'Increase 1 set', 'Aumentar 1 serie')}
                            aria-label={tr(`Aumentar 1 série de ${mName}`, `Increase 1 set for ${mName}`, `Aumentar 1 serie de ${mName}`)}
                          >
                            <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </HoldRepeatButton>

                          <button
                            type="button"
                            onClick={() => handleToggleExcludeMuscle(m)}
                            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-xl sm:rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-500 hover:text-rose-400 border border-slate-800 hover:border-rose-500/40 flex items-center justify-center transition-colors cursor-pointer ml-1.5 sm:ml-0.5 active:scale-90 touch-manipulation"
                            title={tr('Excluir músculo dos treinos (0 séries)', 'Exclude muscle from workouts (0 sets)', 'Excluir músculo de los entrenos (0 series)')}
                            aria-label={tr(`Excluir ${mName}`, `Exclude ${mName}`, `Excluir ${mName}`)}
                          >
                            <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 border-t border-slate-800 flex items-center justify-between gap-3 bg-[#0c1220]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white cursor-pointer active:scale-95 touch-manipulation"
          >
            {t.common.cancel}
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={totalAllocated <= 0 || activeMusclesCount === 0}
            className="min-h-[44px] px-6 py-2.5 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 shadow-lg shadow-emerald-500/20 transition-[background-color,border-color,color,transform,opacity] flex items-center gap-1.5 cursor-pointer active:scale-95 touch-manipulation"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{tr('Salvar Séries', 'Save Sets', 'Guardar Series')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
