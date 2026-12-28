/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Wind, Sparkles, Image as ImageIcon, User } from 'lucide-react';
import { Exercise } from '../types/workout';
import { getExerciseAnatomy } from '../utils/exerciseAnatomy';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ModalHeader } from './common/ModalHeader';
import { AnatomicalMuscleMap } from './common/AnatomicalMuscleMap';
import { ExerciseMotionVisualizer } from './common/ExerciseMotionVisualizer';

interface ExerciseGuideModalProps {
  exercise: Exercise | null;
  isOpen: boolean;
  onClose: () => void;
}

export const ExerciseGuideModal: React.FC<ExerciseGuideModalProps> = ({
  exercise,
  isOpen,
  onClose,
}) => {
  const { t, tr } = useI18n();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [visualTab, setVisualTab] = useState<'motion' | 'anatomy'>('motion');
  const active = Boolean(isOpen && exercise);

  useModalBodyLock(active, { trapFocus: false });
  useFocusTrap(dialogRef, active, { onClose });
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(active, onClose);

  const anatomy = useMemo(
    () => (exercise ? getExerciseAnatomy(exercise) : null),
    [exercise]
  );

  if (typeof document === 'undefined' || !active || !exercise || !anatomy) {
    return null;
  }

  const primaryLabel = t.muscles[anatomy.primary] || anatomy.primary;
  const secondaryLabels = anatomy.secondary.map((m) => t.muscles[m] || m);
  const breathingTip = tr(
    anatomy.breathingPt,
    anatomy.breathingEn,
    anatomy.breathingEs
  );

  const subtitleParts = [primaryLabel, exercise.category].filter(Boolean);

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/85 sm:bg-black/75 sm:backdrop-blur-xs animate-fadeIn"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[88dvh] flex flex-col shadow-2xl relative overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0 focus:outline-none"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <ModalDragHandle {...dragHandleProps} className="bg-[#0b1220]" />

        <ModalHeader
          titleId={titleId}
          title={exercise.name}
          subtitle={subtitleParts.join(' · ')}
          icon={<BookOpen className="w-5 h-5" />}
          closeLabel={t.common.close}
          onClose={onClose}
        />

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain theme-scrollbar space-y-5 flex-1">
          {/* 1. Demonstração Animada + Mapa Muscular (Alternador Compacto) */}
          <div className="rounded-2xl bg-[#0a101d] border border-slate-800/80 p-3.5 sm:p-4 flex flex-col items-center">
            <div
              className="w-full grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#060b14] border border-slate-800/90 mb-3.5"
              role="tablist"
              aria-label={tr('Visualização do exercício', 'Exercise visualization', 'Visualización del ejercicio')}
            >
              <button
                type="button"
                role="tab"
                aria-selected={visualTab === 'motion'}
                onClick={() => setVisualTab('motion')}
                className={`min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold select-none inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                  visualTab === 'motion'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{tr('Ilustração 3D', '3D Illustration', 'Ilustración 3D')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={visualTab === 'anatomy'}
                onClick={() => setVisualTab('anatomy')}
                className={`min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold select-none inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                  visualTab === 'anatomy'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span>{tr('Mapa Muscular', 'Muscle Map', 'Mapa Muscular')}</span>
              </button>
            </div>

            {visualTab === 'motion' ? (
              <ExerciseMotionVisualizer exercise={exercise} />
            ) : (
              <AnatomicalMuscleMap
                primaryMuscle={anatomy.primary}
                secondaryMuscles={anatomy.secondary}
                mode="dual"
                size="md"
                showLabels
                showLegend
                interactive
              />
            )}

            {/* Target & Synergist Summary Strip */}
            <div className="w-full mt-4 pt-3.5 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
              <div>
                <p className="text-xs font-medium text-slate-400">
                  {tr('Foco principal', 'Primary target', 'Enfoque principal')}
                </p>
                <p className="text-xs sm:text-sm font-bold text-emerald-400 mt-0.5 leading-snug">
                  {exercise.target || primaryLabel}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-400">
                  {tr('Músculos sinergistas', 'Synergist muscles', 'Músculos sinergistas')}
                </p>
                <p className="text-xs sm:text-sm font-semibold text-slate-200 mt-0.5 leading-snug">
                  {secondaryLabels.length > 0 ? (
                    <span className="text-amber-300">{secondaryLabels.join(' · ')}</span>
                  ) : (
                    <span className="text-slate-400">
                      {tr(
                        'Isolamento direto (sem sinergistas relevantes)',
                        'Direct isolation (minimal synergists)',
                        'Aislamiento directo (sin sinergistas relevantes)'
                      )}
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* 2. Compact 2-Column Biomechanical Metrics Strip */}
          <div className="grid grid-cols-2 divide-x divide-slate-800/80 rounded-2xl bg-[#0b1220] border border-slate-800/80">
            <div className="px-3 py-2.5 text-center">
              <p className="text-[11px] font-medium text-slate-400">
                {tr('Perfil', 'Profile', 'Perfil')}
              </p>
              <p className="text-xs font-bold text-white mt-0.5 leading-snug line-clamp-2">
                {exercise.profile || '—'}
              </p>
            </div>
            <div className="px-3 py-2.5 text-center">
              <p className="text-[11px] font-medium text-slate-400">
                {tr('Estabilidade', 'Stability', 'Estabilidad')}
              </p>
              <p className="text-xs font-bold text-white mt-0.5 leading-snug">
                {exercise.stability || '—'}
              </p>
            </div>
          </div>

          {/* 3. Step-by-Step Execution Cues */}
          {anatomy.executionSteps.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-bold text-white">
                  {tr('Execução passo a passo', 'Step-by-step execution', 'Ejecución paso a paso')}
                </h3>
              </div>

              <ol className="rounded-2xl bg-[#0b1220] border border-slate-800/80 divide-y divide-slate-800/70">
                {anatomy.executionSteps.map((step, idx) => (
                  <li key={idx} className="px-3.5 py-3 flex items-start gap-3">
                    <span className="text-xs font-mono font-bold text-emerald-400 tabular-nums shrink-0 mt-0.5">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {step}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* 4. Biomechanical Rationale & Breathing */}
          <div className="space-y-3">
            {exercise.bio && (
              <div className="rounded-2xl bg-[#0b1220] border border-slate-800/80 px-3.5 py-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{tr('Biomecânica', 'Biomechanics', 'Biomecánica')}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {exercise.bio}
                </p>
              </div>
            )}

            <div className="rounded-2xl bg-[#0b1220] border border-slate-800/80 px-3.5 py-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Wind className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>{tr('Respiração & controle', 'Breathing & bracing', 'Respiración y control')}</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {breathingTip}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
