/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useId, useState } from 'react';
import {
  Sparkles,
  SlidersHorizontal,
  Dumbbell,
  ArrowRight,
  ArrowLeft,
  Check,
  X,
  FileSpreadsheet,
} from 'lucide-react';
import { LevelOption } from '../types/workout';
import { ExperienceMode, setExperienceMode } from '../utils/experienceMode';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';

export interface QuickOnboardingResult {
  mode: ExperienceMode;
  level: LevelOption;
  weeklyBudget: number;
  startFirstWorkout: boolean;
}

export interface QuickOnboardingModalProps {
  isOpen: boolean;
  athleteName: string;
  initialLevel?: LevelOption;
  onComplete: (result: QuickOnboardingResult) => void;
  onDismiss: () => void;
  onOpenCsvImport?: () => void;
}

const LEVEL_BUDGET_MAP: Record<LevelOption, number> = {
  beginner: 60,
  intermediate: 90,
  advanced: 120,
};

export const QuickOnboardingModal: React.FC<QuickOnboardingModalProps> = ({
  isOpen,
  athleteName,
  initialLevel = 'intermediate',
  onComplete,
  onDismiss,
  onOpenCsvImport,
}) => {
  const { tr } = useI18n();
  const titleId = useId();
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedMode, setSelectedMode] = useState<ExperienceMode>('essential');
  const [selectedLevel, setSelectedLevel] = useState<LevelOption>(initialLevel);

  useModalBodyLock(isOpen);
  const { handleProps: sheetDragProps, sheetStyle } = useSheetDragToClose(isOpen, onDismiss);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setSelectedLevel(initialLevel);
  }, [isOpen, initialLevel]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onDismiss]);

  if (!isOpen) return null;

  const finish = (startFirstWorkout: boolean) => {
    setExperienceMode(selectedMode);
    onComplete({
      mode: selectedMode,
      level: selectedLevel,
      weeklyBudget: LEVEL_BUDGET_MAP[selectedLevel],
      startFirstWorkout,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/88 sm:bg-black/80 sm:backdrop-blur-sm animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden"
      >
        <ModalDragHandle {...sheetDragProps} />

        {/* Header padronizado */}
        <div className="px-5 pt-4 pb-3.5 border-b border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
              {step === 1 ? <SlidersHorizontal className="w-5 h-5" /> : <Dumbbell className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-extrabold text-white tracking-tight truncate">
                {step === 1
                  ? tr(`Bem-vindo, ${athleteName}`, `Welcome, ${athleteName}`, `Bienvenido, ${athleteName}`)
                  : tr('Seu ritmo de treino', 'Your training level', 'Tu ritmo de entreno')}
              </h2>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {tr(`Passo ${step} de 2`, `Step ${step} of 2`, `Paso ${step} de 2`)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            aria-label={tr('Fechar configuração inicial', 'Close quick setup', 'Cerrar configuración inicial')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de progresso 2 passos */}
        <div className="grid grid-cols-2 gap-1.5 px-5 pt-3">
          <div className="h-1.5 rounded-full bg-emerald-500" />
          <div className={`h-1.5 rounded-full transition-colors ${step === 2 ? 'bg-emerald-500' : 'bg-slate-800'}`} />
        </div>

        {/* Conteúdo */}
        <div className="p-5 space-y-4 overflow-y-auto overscroll-contain flex-1">
          {step === 1 ? (
            <>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {tr(
                  'Escolha como prefere usar o app. Você pode trocar a qualquer momento no Perfil.',
                  'Choose how you want to use the app. You can switch anytime in Profile.',
                  'Elige cómo prefieres usar la app. Puedes cambiarlo en cualquier momento en Perfil.'
                )}
              </p>

              <div className="space-y-2.5">
                <button
                  type="button"
                  aria-pressed={selectedMode === 'essential'}
                  onClick={() => setSelectedMode('essential')}
                  className={`w-full min-h-[72px] p-4 rounded-2xl border text-left flex items-start justify-between gap-3 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.99] touch-manipulation ${
                    selectedMode === 'essential'
                      ? 'bg-emerald-500/12 border-emerald-500/50 text-white'
                      : 'bg-[#0b1220] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-sm font-bold text-white">
                        {tr('Modo Essencial', 'Essential Mode', 'Modo Esencial')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      {tr(
                        'Direto ao ponto: fichas prontas, registro rápido de cargas e descanso automático sem excesso de menus.',
                        'Straight to training: ready routines, fast weight logging, and automatic rest timer without extra clutter.',
                        'Directo al grano: rutinas listas, registro rápido de cargas y descanso automático sin menús extra.'
                      )}
                    </p>
                  </div>
                  <div
                    className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                      selectedMode === 'essential'
                        ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                        : 'border-slate-700'
                    }`}
                  >
                    {selectedMode === 'essential' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </div>
                </button>

                <button
                  type="button"
                  aria-pressed={selectedMode === 'advanced'}
                  onClick={() => setSelectedMode('advanced')}
                  className={`w-full min-h-[72px] p-4 rounded-2xl border text-left flex items-start justify-between gap-3 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.99] touch-manipulation ${
                    selectedMode === 'advanced'
                      ? 'bg-emerald-500/12 border-emerald-500/50 text-white'
                      : 'bg-[#0b1220] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-sm font-bold text-white">
                        {tr('Modo Avançado', 'Advanced Mode', 'Modo Avanzado')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      {tr(
                        'Controle completo: periodização, 1RM estimado, metas de volume por músculo, biometria e backup AES-256.',
                        'Full control: periodization, estimated 1RM, per-muscle volume goals, biometrics and AES-256 backup.',
                        'Control completo: periodización, 1RM estimado, metas de volumen por músculo, biometría y respaldo AES-256.'
                      )}
                    </p>
                  </div>
                  <div
                    className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                      selectedMode === 'advanced'
                        ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                        : 'border-slate-700'
                    }`}
                  >
                    {selectedMode === 'advanced' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </div>
                </button>
              </div>

              {onOpenCsvImport && (
                <button
                  type="button"
                  onClick={onOpenCsvImport}
                  className="w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl bg-[#0b1220] hover:bg-slate-800/70 border border-slate-800 hover:border-emerald-500/40 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer touch-manipulation"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-400 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block truncate">
                        {tr('Vem do Strong ou Hevy?', 'Switching from Strong or Hevy?', '¿Vienes de Strong o Hevy?')}
                      </span>
                      <span className="text-[11px] text-slate-400 block truncate">
                        {tr(
                          'Importar histórico (.CSV) direto para gráficos e recordes',
                          'Import .CSV history straight into charts and PRs',
                          'Importar historial (.CSV) directo a gráficos y récords'
                        )}
                      </span>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}
            </>
          ) : (
            <>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {tr(
                  'Ajustamos o volume semanal inicial conforme sua experiência na musculação.',
                  'We tailor your starting weekly volume to your training experience.',
                  'Ajustamos el volumen semanal inicial según tu experiencia en el gimnasio.'
                )}
              </p>

              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    {
                      id: 'beginner' as LevelOption,
                      title: tr('Iniciante', 'Beginner', 'Principiante'),
                      desc: tr('60 séries/sem · ideal para criar constância', '60 sets/wk · ideal for building consistency', '60 series/sem · ideal para crear constancia'),
                    },
                    {
                      id: 'intermediate' as LevelOption,
                      title: tr('Intermediário', 'Intermediate', 'Intermedio'),
                      desc: tr('90 séries/sem · equilíbrio entre volume e recuperação', '90 sets/wk · balanced volume and recovery', '90 series/sem · equilibrio entre volumen y recuperación'),
                    },
                    {
                      id: 'advanced' as LevelOption,
                      title: tr('Avançado', 'Advanced', 'Avanzado'),
                      desc: tr('120 séries/sem · alto volume e progressão detalhada', '120 sets/wk · high volume and detailed progression', '120 series/sem · alto volumen y progresión detallada'),
                    },
                  ] as const
                ).map((opt) => {
                  const active = selectedLevel === opt.id;
                  return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedLevel(opt.id)}
                        className={`min-h-[56px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.99] touch-manipulation ${
                          active
                            ? 'bg-emerald-500/12 border-emerald-500/50 text-white'
                            : 'bg-[#0b1220] border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="text-sm font-bold text-white block">{opt.title}</span>
                          <span className="text-xs text-slate-400 block mt-0.5">{opt.desc}</span>
                        </div>
                        <div
                          className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                            active ? 'bg-emerald-500 border-emerald-400 text-slate-950' : 'border-slate-700'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                      </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 border-t border-slate-800/80 flex items-center justify-between gap-2.5 flex-wrap bg-[#0b1220]/70 shrink-0">
          {step === 1 ? (
            <>
              <button
                type="button"
                onClick={onDismiss}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation"
              >
                {tr('Agora não', 'Not now', 'Ahora no')}
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-md shadow-emerald-500/20 cursor-pointer active:scale-[0.98] transition-[background-color,border-color,color,transform,opacity] whitespace-nowrap touch-manipulation"
              >
                <span>{tr('Continuar', 'Continue', 'Continuar')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{tr('Voltar', 'Back', 'Volver')}</span>
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => finish(false)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation"
                >
                  {tr('Explorar antes', 'Explore first', 'Explorar antes')}
                </button>
                <button
                  type="button"
                  onClick={() => finish(true)}
                  className="min-h-[44px] px-4 sm:px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-md shadow-emerald-500/20 cursor-pointer active:scale-[0.98] transition-[background-color,border-color,color,transform,opacity] whitespace-nowrap touch-manipulation"
                >
                  <Dumbbell className="w-4 h-4" />
                  <span>{tr('Começar treino agora', 'Start first workout', 'Empezar ahora')}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
