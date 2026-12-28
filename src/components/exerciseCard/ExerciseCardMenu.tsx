/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Plus,
  Minus,
  RefreshCw,
  Flame,
  TrendingUp,
  Trash2,
  Dumbbell,
  ArrowUp,
  ArrowDown,
  BookOpen,
  Link2,
  Unlink,
  Disc,
  Target,
} from 'lucide-react';
import { Exercise } from '../../types/workout';
import { MUSCLE_NAMES } from '../../data/muscleNames';
import { useI18n } from '../../utils/i18n';
import { ActionSheet, ActionSheetItem } from '../common/ActionSheet';

interface ExerciseCardMenuProps {
  index: number;
  exercise: Exercise;
  setsCount: number;
  firstSetWeight: string;
  onCloseMenu: () => void;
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
  onOpenGuide?: () => void;
  onOpenPlateCalculator?: () => void;
  onOpenGoalEditor?: () => void;
  goalLabel?: string;
  supersetGroup?: string;
  canToggleSuperset?: boolean;
  onToggleSuperset?: (index: number) => void;
}

export const ExerciseCardMenu: React.FC<ExerciseCardMenuProps> = ({
  index,
  exercise,
  setsCount,
  firstSetWeight,
  onCloseMenu,
  onAddSet,
  onRemoveSet,
  onOpenSwap,
  onOpenWarmup,
  canMoveUp = false,
  canMoveDown = false,
  onMoveUp,
  onMoveDown,
  onDeleteExercise,
  onOpenAnalytics,
  onOpenGuide,
  onOpenPlateCalculator,
  onOpenGoalEditor,
  goalLabel,
  supersetGroup,
  canToggleSuperset = false,
  onToggleSuperset,
}) => {
  const { t, tr } = useI18n();
  const [isDeleting, setIsDeleting] = useState(false);

  return (
    <ActionSheet
      isOpen={true}
      onClose={onCloseMenu}
      title={exercise.name}
      subtitle={`${(exercise.muscleKey && MUSCLE_NAMES[exercise.muscleKey]) || exercise.category || tr('Exercício', 'Exercise', 'Ejercicio')} · ${setsCount} ${tr('séries configuradas', 'configured sets', 'series configuradas')}`}
      icon={<Dumbbell className="w-5 h-5 text-emerald-400" />}
    >
      {/* 1. Adicionar Série */}
      <ActionSheetItem
        onClick={() => {
          onCloseMenu();
          onAddSet(index);
        }}
        icon={<Plus className="w-5 h-5 stroke-[2.5]" />}
        title={tr('Adicionar Série', 'Add Set', 'Añadir Serie')}
        description={tr(`Criar nova série de execução (#${setsCount + 1})`, `Create new working set (#${setsCount + 1})`, `Crear nueva serie (#${setsCount + 1})`)}
        badge={`+${setsCount + 1}`}
      />

      {/* 2. Remover Última Série */}
      {setsCount > 1 && (
        <ActionSheetItem
          onClick={() => {
            onCloseMenu();
            onRemoveSet(index);
          }}
          icon={<Minus className="w-5 h-5 stroke-[2.5]" />}
          title={tr('Remover Última Série', 'Remove Last Set', 'Eliminar Última Serie')}
          description={tr(`Excluir série #${setsCount}`, `Delete set #${setsCount}`, `Eliminar serie #${setsCount}`)}
          badge={`-${setsCount}`}
        />
      )}

      {/* 3. Trocar Exercício */}
      <ActionSheetItem
        onClick={() => {
          onCloseMenu();
          onOpenSwap(index);
        }}
        icon={<RefreshCw className="w-5 h-5" />}
        title={tr('Substituir Exercício', 'Swap Exercise', 'Sustituir Ejercicio')}
        description={tr('Trocar por outra variação ou equipamento compatível', 'Switch to another variation or compatible equipment', 'Cambiar por otra variación o equipo compatible')}
      />

      {/* 4. Mapa Muscular & Execução */}
      {onOpenGuide && (
        <ActionSheetItem
          onClick={() => {
            onCloseMenu();
            onOpenGuide();
          }}
          icon={<BookOpen className="w-5 h-5 text-emerald-400" />}
          title={tr('Mapa Muscular & Execução', 'Muscle Map & Execution', 'Mapa Muscular y Ejecución')}
          description={tr('Visualizar músculos ativados, cadência e dicas de técnica', 'View target muscles, tempo, and execution cues', 'Ver músculos activados, cadencia y consejos técnicos')}
        />
      )}

      {/* 5. Aquecimento Inteligente */}
      <ActionSheetItem
        onClick={() => {
          onCloseMenu();
          onOpenWarmup(exercise.name, firstSetWeight, index);
        }}
        icon={<Flame className="w-5 h-5 text-amber-400" />}
        title={tr('Aquecimento Inteligente', 'Smart Warm-up', 'Calentamiento Inteligente')}
        description={tr('Calcular pirâmide e séries preparatórias com base na carga', 'Calculate ramp-up warm-up sets based on working load', 'Calcular pirámide y series preparatorias según la carga')}
      />

      {/* 5.1 Calculadora de Anilhas */}
      {onOpenPlateCalculator && (
        <ActionSheetItem
          onClick={() => {
            onCloseMenu();
            onOpenPlateCalculator();
          }}
          icon={<Disc className="w-5 h-5 text-sky-400" />}
          title={tr('Calculadora de Anilhas', 'Plate Calculator', 'Calculadora de Discos')}
          description={tr('Ver montagem visual exata de anilhas por lado da barra', 'Visual breakdown of exact plates per side on the barbell', 'Ver montaje visual exacto de discos por lado de la barra')}
        />
      )}

      {/* 5.2 Vincular / Remover Supersérie */}
      {canToggleSuperset && onToggleSuperset && (
        <ActionSheetItem
          onClick={() => {
            onCloseMenu();
            onToggleSuperset(index);
          }}
          icon={supersetGroup ? <Unlink className="w-5 h-5 text-violet-400" /> : <Link2 className="w-5 h-5 text-violet-400" />}
          title={
            supersetGroup
              ? tr(`Remover da Supersérie ${supersetGroup}`, `Unlink from Superset ${supersetGroup}`, `Quitar de Superserie ${supersetGroup}`)
              : tr('Vincular Supersérie / Bi-set', 'Link Superset / Bi-set', 'Vincular Superserie / Bi-set')
          }
          description={
            supersetGroup
              ? tr('Desagrupar este exercício do bloco alternado', 'Ungroup this exercise from the alternating block', 'Desagrupar este ejercicio del bloque alternado')
              : tr('Agrupar com o exercício vizinho para alternar séries sem pausa', 'Pair with adjacent exercise to alternate sets back-to-back', 'Agrupar con el ejercicio vecino para alternar series sin pausa')
          }
          badge={supersetGroup ? `SS ${supersetGroup}` : undefined}
        />
      )}

      {/* 5.4 Meta do Exercício */}
      {onOpenGoalEditor && (
        <ActionSheetItem
          onClick={() => {
            onCloseMenu();
            onOpenGoalEditor();
          }}
          icon={<Target className="w-5 h-5 text-emerald-400" />}
          title={tr('Meta do Exercício', 'Exercise Goal', 'Meta del Ejercicio')}
          description={
            goalLabel
              ? tr(`Meta ativa: ${goalLabel} — toque para editar`, `Active goal: ${goalLabel} — tap to edit`, `Meta activa: ${goalLabel} — toca para editar`)
              : tr('Definir carga ou reps alvo com aviso discreto ao atingir', 'Set target weight or reps with subtle alert when achieved', 'Definir carga o reps objetivo con aviso discreto al lograrlo')
          }
          badge={goalLabel || undefined}
        />
      )}

      {/* 5. Gráficos & Histórico */}
      {onOpenAnalytics && (
        <ActionSheetItem
          onClick={() => {
            onCloseMenu();
            onOpenAnalytics(exercise.name);
          }}
          icon={<TrendingUp className="w-5 h-5 text-emerald-400" />}
          title={tr('Gráficos & Histórico de Cargas', 'Charts & Load History', 'Gráficos e Historial de Cargas')}
          description={tr('Evolução de peso e estimativa de 1RM neste exercício', 'Weight progression and estimated 1RM for this exercise', 'Evolución de peso y 1RM estimado en este ejercicio')}
        />
      )}

      {/* 5.5 Reordenar Exercício (essencial no Modo Foco) */}
      {canMoveUp && onMoveUp && (
        <ActionSheetItem
          onClick={() => {
            onCloseMenu();
            onMoveUp(index);
          }}
          icon={<ArrowUp className="w-5 h-5 text-slate-300" />}
          title={tr('Mover para Cima', 'Move Up', 'Mover Arriba')}
          description={tr(`Trocar com o exercício #${index}`, `Swap with exercise #${index}`, `Intercambiar con el ejercicio #${index}`)}
        />
      )}

      {canMoveDown && onMoveDown && (
        <ActionSheetItem
          onClick={() => {
            onCloseMenu();
            onMoveDown(index);
          }}
          icon={<ArrowDown className="w-5 h-5 text-slate-300" />}
          title={tr('Mover para Baixo', 'Move Down', 'Mover Abajo')}
          description={tr(`Trocar com o exercício #${index + 2}`, `Swap with exercise #${index + 2}`, `Intercambiar con el ejercicio #${index + 2}`)}
        />
      )}

      {/* 6. Remover do Treino */}
      {onDeleteExercise && (
        <div className="pt-2 mt-2 border-t border-theme-menu-subtle">
          {isDeleting ? (
            <div className="p-3 bg-rose-500/10 rounded-2xl border border-rose-500/30 space-y-2.5">
              <span className="text-xs font-bold text-rose-400 block">
                {t.active.confirmDeleteExerciseDesc.replace('{name}', exercise.name)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsDeleting(false);
                    onCloseMenu();
                    onDeleteExercise(index);
                  }}
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer text-center active:scale-95 touch-manipulation"
                >
                  {t.active.confirmDeleteExerciseBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setIsDeleting(false)}
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-bold menu-item-btn border border-theme-subtle bg-theme-surface transition-colors cursor-pointer text-center active:scale-95 text-theme-heading touch-manipulation"
                >
                  {t.common.cancel}
                </button>
              </div>
            </div>
          ) : (
            <ActionSheetItem
              onClick={() => setIsDeleting(true)}
              icon={<Trash2 className="w-5 h-5" />}
              title={tr('Remover do Treino', 'Remove from Workout', 'Eliminar del Entreno')}
              description={tr('Excluir este exercício desta sessão de treino', 'Delete this exercise from this workout session', 'Eliminar este ejercicio de esta sesión')}
              variant="danger"
            />
          )}
        </div>
      )}
    </ActionSheet>
  );
};
