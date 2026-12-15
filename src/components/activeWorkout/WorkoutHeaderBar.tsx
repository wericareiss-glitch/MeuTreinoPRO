/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { 
  ArrowLeft, 
  Clock, 
  FileEdit, 
  Check, 
  Flame, 
  Sparkles, 
  CheckCircle2,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { GeneratedWorkoutRoutine } from '../../types/workout';
import { soundManager } from '../../utils/audio';

export interface WorkoutHeaderBarProps {
  routine: GeneratedWorkoutRoutine;
  onBackToList: () => void;
  elapsedSecs: number;
  completedSets: number;
  totalSets: number;
  progressPercent: number;
  formatElapsed: (totalSecs: number) => string;
  localNotes: string;
  notesSaveStatus: 'idle' | 'saving' | 'saved';
  onNotesChange: (val: string) => void;
  onNotesBlur: () => void;
  beatenSetsCount: number;
  onOpenMobility: () => void;
  mobilityTotalExercises: number;
  mobilityTotalMinutes: number;
  onFinishSession: () => void;
}

export const WorkoutHeaderBar: React.FC<WorkoutHeaderBarProps> = ({
  routine,
  onBackToList,
  elapsedSecs,
  completedSets,
  totalSets,
  progressPercent,
  formatElapsed,
  localNotes,
  notesSaveStatus,
  onNotesChange,
  onNotesBlur,
  beatenSetsCount,
  onOpenMobility,
  mobilityTotalExercises,
  mobilityTotalMinutes,
  onFinishSession,
}) => {
  const [isNotesExpanded, setIsNotesExpanded] = useState(false);
  const showNotesBox = localNotes.trim().length > 0 || isNotesExpanded;

  return (
    <div className="bg-[#0e1628] border border-slate-800/80 rounded-3xl p-4 sm:p-5 landscape:p-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToList}
            className="w-10 h-10 rounded-xl bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer shrink-0 flex items-center justify-center active:scale-95"
            title="Voltar à lista de treinos"
            aria-label="Voltar à lista de treinos"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-emerald-500 text-slate-950 font-mono font-extrabold text-xs flex items-center justify-center shrink-0">
                {routine.letter}
              </span>
              <h1 className="text-base sm:text-xl font-extrabold text-white tracking-tight truncate">
                {routine.name}
              </h1>
            </div>
            {routine.subtitle && (
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {routine.subtitle}
              </p>
            )}
          </div>
        </div>

        {/* Duração & Progresso */}
        <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
          <div className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-200 font-bold">
            <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{formatElapsed(elapsedSecs)}</span>
          </div>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <div className="text-xs sm:text-sm text-emerald-400 font-bold flex items-baseline gap-1">
            <span>{completedSets}/{totalSets}</span>
            <span className="text-[11px] text-slate-400 font-medium">({progressPercent}%)</span>
          </div>
        </div>
      </div>

      {/* Barra de Progresso */}
      <div className="w-full h-1.5 bg-[#080d19] rounded-full overflow-hidden mt-3.5">
        <div
          className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Anotações do Treino com Auto-Save */}
      {showNotesBox ? (
        <div className="mt-3.5 pt-3 border-t border-slate-800/70">
          <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
            <div className="flex items-center gap-1.5 text-slate-300">
              <FileEdit className="w-3.5 h-3.5 text-purple-400" />
              <span className="text-xs font-semibold text-white">
                Anotações do treino
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {notesSaveStatus === 'saving' && (
                <span className="text-amber-400 font-medium">Salvando...</span>
              )}
              {notesSaveStatus === 'saved' && (
                <span className="flex items-center gap-1 text-emerald-400 font-medium">
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Salvo</span>
                </span>
              )}
              {notesSaveStatus === 'idle' && localNotes.trim().length > 0 && (
                <span className="text-[11px] text-slate-500 font-mono">
                  Auto-salvo
                </span>
              )}
              {!localNotes.trim() && (
                <button
                  type="button"
                  onClick={() => setIsNotesExpanded(false)}
                  className="inline-flex items-center gap-0.5 text-xs text-slate-400 hover:text-slate-200 px-2 py-1 rounded-lg hover:bg-slate-800/60 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Recolher</span>
                </button>
              )}
            </div>
          </div>
          <textarea
            value={localNotes}
            onChange={(e) => onNotesChange(e.target.value)}
            onBlur={onNotesBlur}
            placeholder="Observações rápidas: carga subiu fácil, dor articular zero, sensação geral..."
            rows={2}
            className="w-full bg-[#080d19] border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors resize-none font-medium leading-relaxed"
          />
        </div>
      ) : (
        <div className="mt-2.5 flex items-center justify-end">
          <button
            type="button"
            onClick={() => setIsNotesExpanded(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 px-2.5 py-1.5 rounded-lg hover:bg-slate-800/60 cursor-pointer transition-colors"
          >
            <FileEdit className="w-3.5 h-3.5 text-purple-400" />
            <span>Adicionar anotações</span>
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Alertas de Recordes Batidos e Aquecimento Articular */}
      {(beatenSetsCount > 0 || completedSets === 0) && (
        <div className="mt-3 grid grid-cols-1 landscape:grid-cols-2 gap-2.5">
          {beatenSetsCount > 0 && (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                <Flame className="w-4 h-4 text-emerald-400 fill-emerald-400 shrink-0" />
                <span>{beatenSetsCount} {beatenSetsCount === 1 ? 'série superou' : 'séries superaram'} o histórico anterior</span>
              </div>
              <span className="text-[11px] font-mono text-amber-300 font-semibold whitespace-nowrap">
                +2.5% a 5% próx.
              </span>
            </div>
          )}

          {completedSets === 0 && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-300 min-w-0 flex-1">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="leading-snug flex-1">
                  Aquecimento articular ({mobilityTotalExercises} etapas · ~{mobilityTotalMinutes} min)
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenMobility}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shrink-0 cursor-pointer transition-colors active:scale-95 whitespace-nowrap"
              >
                Iniciar
              </button>
            </div>
          )}
        </div>
      )}

      {/* Banner de Treino 100% Concluído */}
      {totalSets > 0 && completedSets === totalSets && (
        <div className="mt-3.5 p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-400/40 flex flex-col sm:flex-row landscape:flex-row items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center gap-2.5 text-emerald-300 text-xs sm:text-sm font-bold">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>Todas as {totalSets} séries de hoje foram concluídas!</span>
          </div>
          <button
            type="button"
            onClick={() => {
              soundManager.vibrate([60, 40, 120]);
              onFinishSession();
            }}
            className="min-h-[42px] w-full sm:w-auto landscape:w-auto px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md cursor-pointer active:scale-[0.98] shrink-0 whitespace-nowrap"
          >
            <Check className="w-4 h-4 stroke-[2.75]" />
            <span>Concluir e Salvar</span>
          </button>
        </div>
      )}
    </div>
  );
};
