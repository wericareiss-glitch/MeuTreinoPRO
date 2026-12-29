/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  GripVertical,
  ChevronDown,
  ChevronUp,
  Clock,
  Minus,
  Plus,
  MoreVertical,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  RefreshCw,
  Check,
  BookOpen,
  Link2,
} from 'lucide-react';
import { Exercise, ProgressionSuggestion } from '../../types/workout';
import { ExerciseCardMenu } from './ExerciseCardMenu';
import { ExerciseGuideModal } from '../ExerciseGuideModal';
import { HoldRepeatButton } from '../common/HoldRepeatButton';
import { useI18n } from '../../utils/i18n';
import { localizeExerciseName } from '../../utils/exerciseLocalization';
import { formatWeight, formatWeightDelta, useWeightUnit } from '../../utils/weightUnit';

interface ExerciseCardHeaderProps {
  index: number;
  exercise: Exercise;
  muscleName: string;
  setsCount: number;
  completedSetsCount: number;
  isAllSetsDone: boolean;
  restSeconds: number;
  onAdjustRest: (delta: number) => void;
  isCardCollapsed: boolean;
  onToggleCardCollapsed: () => void;
  autoSaveStatus: 'idle' | 'saving' | 'saved';
  isDragging?: boolean;
  isHoldingDrag?: boolean;
  hideDragHandle?: boolean;
  onPointerDownDragHandle?: (index: number, e: React.PointerEvent<HTMLButtonElement>) => void;
  firstSetWeight: string;
  progression: ProgressionSuggestion | null;
  onApplySuggestedWeight: (weight: number) => void;
  onAddSet: (index: number) => void;
  onRemoveSet: (index: number) => void;
  onOpenSwap: (index: number) => void;
  onOpenWarmup: (name: string, targetWeight: string, itemIndex?: number) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveUp?: (index: number) => void;
  onMoveDown?: (index: number) => void;
  onDeleteExercise?: (index: number) => void;
  onOpenAnalytics?: (exerciseName: string) => void;
  onOpenPlateCalculator?: () => void;
  onOpenGoalEditor?: () => void;
  goalLabel?: string;
  supersetGroup?: string;
  canToggleSuperset?: boolean;
  onToggleSuperset?: (index: number) => void;
}

export const ExerciseCardHeader: React.FC<ExerciseCardHeaderProps> = ({
  index,
  exercise,
  muscleName,
  setsCount,
  completedSetsCount,
  isAllSetsDone,
  restSeconds,
  onAdjustRest,
  isCardCollapsed,
  onToggleCardCollapsed,
  autoSaveStatus,
  isDragging = false,
  isHoldingDrag = false,
  hideDragHandle = false,
  onPointerDownDragHandle,
  firstSetWeight,
  progression,
  onApplySuggestedWeight,
  onAddSet,
  onRemoveSet,
  onOpenSwap,
  onOpenWarmup,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onDeleteExercise,
  onOpenAnalytics,
  onOpenPlateCalculator,
  onOpenGoalEditor,
  goalLabel,
  supersetGroup,
  canToggleSuperset = false,
  onToggleSuperset,
}) => {
  const { tr, language } = useI18n();
  const displayExerciseName = localizeExerciseName(exercise.name, language);
  const [weightUnit] = useWeightUnit();
  const [showMenu, setShowMenu] = React.useState(false);
  const [showGuide, setShowGuide] = React.useState(false);
  const [isRestEditing, setIsRestEditing] = React.useState(false);
  const [showProgressionReason, setShowProgressionReason] = React.useState(false);
  const [appliedFlash, setAppliedFlash] = React.useState(false);
  const appliedFlashTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (appliedFlashTimerRef.current) {
        clearTimeout(appliedFlashTimerRef.current);
      }
    };
  }, []);

  const triggerApplySuggestedWeight = (weightKg: number) => {
    onApplySuggestedWeight(weightKg);
    setAppliedFlash(true);
    if (appliedFlashTimerRef.current) {
      clearTimeout(appliedFlashTimerRef.current);
    }
    appliedFlashTimerRef.current = setTimeout(() => {
      appliedFlashTimerRef.current = null;
      setAppliedFlash(false);
    }, 1600);
  };

  return (
    <div className="px-3 py-2.5 sm:px-4 sm:py-3.5 bg-[#0e1628] border-b border-slate-800/80 space-y-1 sm:space-y-2">
      {/* Linha 1: Posição/Arrastar + Nome do Exercício + Progresso + Menu */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {hideDragHandle ? (
            <span className="text-xs font-mono font-bold text-slate-500 shrink-0 select-none tabular-nums">
              {index + 1}.
            </span>
          ) : (
            <button
              type="button"
              onPointerDown={(e) => onPointerDownDragHandle?.(index, e)}
              className={`drag-handle-touch touch-none select-none min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] p-1.5 -ml-2 sm:-ml-1.5 rounded-lg cursor-grab active:cursor-grabbing shrink-0 flex items-center justify-center transition-colors ${
                isDragging
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : isHoldingDrag
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800/70'
              }`}
              title={tr('Segure e arraste para trocar a ordem deste exercício', 'Hold and drag to reorder this exercise', 'Mantén y arrastra para cambiar el orden')}
              aria-label={tr(`Segure e arraste para trocar a ordem de ${displayExerciseName}`, `Hold and drag to reorder ${displayExerciseName}`, `Mantén y arrastra para reordenar ${displayExerciseName}`)}
            >
              <GripVertical className="w-4 h-4" />
            </button>
          )}

          <h3 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
            {displayExerciseName}
          </h3>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <span role="status" aria-live="polite" aria-atomic="true" className="contents">
            {autoSaveStatus === 'saving' ? (
              <span className="text-[11px] text-slate-400 font-mono mr-1">
                {tr('salvando...', 'saving...', 'guardando...')}
              </span>
            ) : autoSaveStatus === 'saved' ? (
              <span className="sr-only">
                {tr('Alterações salvas', 'Changes saved', 'Cambios guardados')}
              </span>
            ) : null}
          </span>

          <button
            type="button"
            onClick={onToggleCardCollapsed}
            className={`min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer shrink-0 active:scale-95 tabular-nums touch-manipulation ${
              isAllSetsDone
                ? 'text-emerald-400 sm:bg-emerald-500/15 sm:text-emerald-300'
                : 'text-slate-300 hover:bg-slate-800/70'
            }`}
            title={isCardCollapsed ? tr('Expandir séries deste exercício', 'Expand sets', 'Expandir series') : tr('Recolher séries deste exercício', 'Collapse sets', 'Contraer series')}
          >
            <span>
              {isAllSetsDone
                ? tr('✓ Feito', '✓ Done', '✓ Listo')
                : `${completedSetsCount}/${setsCount}`}
            </span>
            {isCardCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowMenu((prev) => !prev)}
              className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] -mr-1.5 sm:mr-0 rounded-lg hover:bg-slate-800/70 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
              title={tr('Opções do exercício', 'Exercise options', 'Opciones del ejercicio')}
              aria-label={tr('Opções do exercício', 'Exercise options', 'Opciones del ejercicio')}
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {showMenu && (
              <ExerciseCardMenu
                index={index}
                exercise={exercise}
                setsCount={setsCount}
                firstSetWeight={firstSetWeight}
                onCloseMenu={() => setShowMenu(false)}
                onAddSet={onAddSet}
                onRemoveSet={onRemoveSet}
                onOpenSwap={onOpenSwap}
                onOpenWarmup={onOpenWarmup}
                canMoveUp={canMoveUp}
                canMoveDown={canMoveDown}
                onMoveUp={onMoveUp}
                onMoveDown={onMoveDown}
                onDeleteExercise={onDeleteExercise}
                onOpenAnalytics={onOpenAnalytics}
                onOpenGuide={() => setShowGuide(true)}
                onOpenPlateCalculator={onOpenPlateCalculator}
                onOpenGoalEditor={onOpenGoalEditor}
                goalLabel={goalLabel}
                supersetGroup={supersetGroup}
                canToggleSuperset={canToggleSuperset}
                onToggleSuperset={onToggleSuperset}
              />
            )}
          </div>
        </div>
      </div>

      {/* Linha 2: Metadados limpos sem pílulas (Grupo muscular · Guia · Descanso sob demanda no mobile) */}
      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium text-slate-400 truncate">
            {muscleName}
          </span>
          {supersetGroup && (
            <>
              <span aria-hidden="true" className="text-slate-700 shrink-0">·</span>
              <span className="inline-flex items-center gap-1 font-bold text-violet-300 shrink-0 whitespace-nowrap">
                <Link2 className="w-3 h-3 shrink-0" />
                <span>{tr(`Supersérie ${supersetGroup}`, `Superset ${supersetGroup}`, `Superserie ${supersetGroup}`)}</span>
              </span>
            </>
          )}
          <span aria-hidden="true" className="text-slate-700 shrink-0">·</span>
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="min-h-[44px] sm:min-h-[36px] px-1.5 -mx-1.5 sm:px-0 sm:mx-0 inline-flex items-center gap-1 py-1 text-xs font-semibold text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer shrink-0 touch-manipulation"
            title={tr('Abrir mapa muscular e guia de execução', 'Open muscle map and execution guide', 'Abrir mapa muscular y guía de ejecución')}
            aria-label={tr(`Ver mapa muscular e execução de ${exercise.name}`, `View muscle map and execution for ${exercise.name}`, `Ver mapa muscular y ejecución de ${exercise.name}`)}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('Guia', 'Guide', 'Guía')}</span>
          </button>
        </div>

        {/* Mobile: gatilho limpo que expande -15s/+15s apenas quando tocado */}
        <div className="inline-flex sm:hidden items-center gap-1 shrink-0">
          {isRestEditing ? (
            <>
              <HoldRepeatButton
                onStep={() => onAdjustRest(-15)}
                hapticOnRepeat
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer active:scale-90 transition-colors touch-manipulation"
                title={tr('-15s descanso', '-15s rest', '-15s descanso')}
                aria-label={tr('Diminuir 15 segundos de descanso', 'Decrease rest by 15 seconds', 'Disminuir 15 segundos de descanso')}
              >
                <Minus className="w-4 h-4 stroke-[2.5]" />
              </HoldRepeatButton>
              <button
                type="button"
                onClick={() => setIsRestEditing(false)}
                className="min-h-[44px] min-w-[44px] px-1.5 text-emerald-300 font-mono font-bold text-xs text-center tabular-nums cursor-pointer touch-manipulation"
                title={tr('Fechar ajuste de descanso', 'Close rest adjustment', 'Cerrar ajuste de descanso')}
              >
                {restSeconds}s
              </button>
              <HoldRepeatButton
                onStep={() => onAdjustRest(15)}
                hapticOnRepeat
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer active:scale-90 transition-colors touch-manipulation"
                title={tr('+15s descanso', '+15s rest', '+15s descanso')}
                aria-label={tr('Aumentar 15 segundos de descanso', 'Increase rest by 15 seconds', 'Aumentar 15 segundos de descanso')}
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </HoldRepeatButton>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setIsRestEditing(true)}
              className="min-h-[44px] min-w-[44px] px-2 -mr-1.5 rounded-xl hover:bg-slate-800/70 text-slate-300 hover:text-white inline-flex items-center justify-center gap-1 font-mono font-semibold text-xs tabular-nums transition-colors cursor-pointer active:scale-95 touch-manipulation"
              title={tr('Toque para ajustar o tempo de descanso', 'Tap to adjust rest time', 'Toca para ajustar el descanso')}
              aria-label={tr(`Descanso ${restSeconds} segundos. Toque para ajustar`, `Rest ${restSeconds} seconds. Tap to adjust`, `Descanso ${restSeconds} segundos. Toca para ajustar`)}
            >
              <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>{restSeconds}s</span>
            </button>
          )}
        </div>

        {/* Desktop/Tablet: controle inline direto */}
        <div className="hidden sm:inline-flex items-center gap-1 shrink-0">
          <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0 mr-0.5" />
          <HoldRepeatButton
            onStep={() => onAdjustRest(-15)}
            hapticOnRepeat
            className="w-11 h-11 min-w-[44px] min-h-[44px] md:w-9 md:h-9 md:min-w-[36px] md:min-h-[36px] rounded-xl md:rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer active:scale-90 transition-colors touch-manipulation"
            title={tr('-15s descanso', '-15s rest', '-15s descanso')}
            aria-label={tr('Diminuir 15 segundos de descanso', 'Decrease rest by 15 seconds', 'Disminuir 15 segundos de descanso')}
          >
            <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
          </HoldRepeatButton>
          <span
            className="text-slate-200 font-mono font-semibold text-xs min-w-[34px] text-center tabular-nums"
            title={tr('Tempo de descanso configurado para este exercício', 'Configured rest time for this exercise', 'Tiempo de descanso configurado')}
          >
            {restSeconds}s
          </span>
          <HoldRepeatButton
            onStep={() => onAdjustRest(15)}
            hapticOnRepeat
            className="w-11 h-11 min-w-[44px] min-h-[44px] md:w-9 md:h-9 md:min-w-[36px] md:min-h-[36px] rounded-xl md:rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer active:scale-90 transition-colors touch-manipulation"
            title={tr('+15s descanso', '+15s rest', '+15s descanso')}
            aria-label={tr('Aumentar 15 segundos de descanso', 'Increase rest by 15 seconds', 'Aumentar 15 segundos de descanso')}
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          </HoldRepeatButton>
        </div>
      </div>

      {/* Linha 3 (opcional): Sugestão inteligente de Sobrecarga Progressiva (Progressão / Deload / Platô / Consolidação pós-falha) */}
      {progression &&
        (progression.status === 'progress' ||
          progression.status === 'deload' ||
          progression.status === 'plateau' ||
          (progression.status === 'maintain' && progression.lastSessionAllFailure)) && (
          <div className="pt-2 border-t border-slate-800/70 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowProgressionReason((prev) => !prev)}
                className="min-h-[44px] sm:min-h-[36px] flex items-center gap-1.5 min-w-0 text-left text-slate-300 hover:text-white transition-colors cursor-pointer touch-manipulation"
                aria-expanded={showProgressionReason}
                title={tr('Ver detalhes da análise', 'View analysis details', 'Ver detalles del análisis')}
              >
                {progression.status === 'progress' ? (
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : progression.status === 'deload' ? (
                  <TrendingDown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                )}

                <span className="truncate">
                  {progression.status === 'progress' ? (
                    <>
                      {tr('Sugestão:', 'Suggested:', 'Sugerencia:')}{' '}
                      <strong className="text-emerald-400 font-mono tabular-nums">
                        {formatWeight(progression.suggestedWeight, weightUnit)}
                      </strong>
                      <span className="text-slate-500 font-mono ml-1 tabular-nums">
                        ({formatWeightDelta(Math.round((progression.suggestedWeight - (progression.currentWeight || 0)) * 10) / 10, weightUnit)})
                      </span>
                    </>
                  ) : progression.status === 'deload' ? (
                    <>
                      {tr('Micro-deload:', 'Micro-deload:', 'Micro-descarga:')}{' '}
                      <strong className="text-amber-400 font-mono tabular-nums">
                        {formatWeight(progression.suggestedWeight, weightUnit)}
                      </strong>
                      <span className="text-slate-500 font-mono ml-1 tabular-nums">(-10%)</span>
                    </>
                  ) : progression.status === 'plateau' ? (
                    <>
                      <strong className="text-sky-300">
                        {tr('Platô (3 sessões)', 'Plateau (3 sessions)', 'Estancado (3 sesiones)')}
                      </strong>
                      <span className="text-slate-400 ml-1 font-mono tabular-nums">
                        · {formatWeight(progression.currentWeight, weightUnit)}
                      </span>
                    </>
                  ) : (
                    <>
                      {tr('Consolidar:', 'Consolidate:', 'Consolidar:')}{' '}
                      <strong className="text-sky-300 font-mono tabular-nums">
                        {formatWeight(progression.suggestedWeight, weightUnit)}
                      </strong>
                      <span className="text-slate-500 ml-1">
                        · {tr('séries limpas', 'clean sets', 'series limpias')}
                      </span>
                    </>
                  )}
                </span>
              </button>

              {progression.status === 'plateau' ? (
                <button
                  type="button"
                  onClick={() => onOpenSwap(index)}
                  className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1 rounded-xl sm:rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/30 font-bold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 active:scale-95 whitespace-nowrap touch-manipulation"
                >
                  <RefreshCw className="w-3 h-3 shrink-0" />
                  <span>{tr('Variar', 'Swap', 'Variar')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => triggerApplySuggestedWeight(progression.suggestedWeight)}
                  className={`min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1 rounded-xl sm:rounded-lg font-bold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 active:scale-95 whitespace-nowrap touch-manipulation ${
                    appliedFlash
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : progression.status === 'deload'
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : progression.status === 'progress'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/30'
                  }`}
                >
                  {appliedFlash ? (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>{tr('Aplicado', 'Applied', 'Aplicado')}</span>
                    </>
                  ) : (
                    <span>{tr('Aplicar', 'Apply', 'Aplicar')}</span>
                  )}
                </button>
              )}
            </div>

            {showProgressionReason && (
              <p className="text-[11px] text-slate-400 leading-relaxed pl-5 animate-fadeIn">
                {progression.reason}
              </p>
            )}
          </div>
        )}
      <ExerciseGuideModal
        exercise={exercise}
        isOpen={showGuide}
        onClose={() => setShowGuide(false)}
      />
    </div>
  );
};
