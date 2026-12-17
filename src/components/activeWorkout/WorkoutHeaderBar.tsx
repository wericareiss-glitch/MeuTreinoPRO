/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  Clock, 
  FileEdit, 
  Check, 
  Flame, 
  CheckCircle2,
  ChevronUp
} from 'lucide-react';
import { GeneratedWorkoutRoutine } from '../../types/workout';
import { soundManager } from '../../utils/audio';
import { useI18n } from '../../utils/i18n';

function formatElapsedTime(totalSecs: number): string {
  const safeSecs = Math.max(0, totalSecs);
  const hrs = Math.floor(safeSecs / 3600);
  const mins = Math.floor((safeSecs % 3600) / 60);
  const secs = safeSecs % 60;
  if (hrs > 0) {
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

const ElapsedWorkoutClock: React.FC<{ startedAt?: number | null; routineId: string }> = React.memo(
  ({ startedAt, routineId }) => {
    const [elapsedSecs, setElapsedSecs] = useState<number>(() =>
      Math.max(0, Math.floor((Date.now() - (startedAt || Date.now())) / 1000))
    );

    useEffect(() => {
      const updateElapsed = () => {
        setElapsedSecs(Math.max(0, Math.floor((Date.now() - (startedAt || Date.now())) / 1000)));
      };

      updateElapsed();
      const interval = setInterval(updateElapsed, 1000);
      document.addEventListener('visibilitychange', updateElapsed);
      window.addEventListener('focus', updateElapsed);
      window.addEventListener('pageshow', updateElapsed);

      return () => {
        clearInterval(interval);
        document.removeEventListener('visibilitychange', updateElapsed);
        window.removeEventListener('focus', updateElapsed);
        window.removeEventListener('pageshow', updateElapsed);
      };
    }, [startedAt, routineId]);

    return <span>{formatElapsedTime(elapsedSecs)}</span>;
  }
);
ElapsedWorkoutClock.displayName = 'ElapsedWorkoutClock';

export interface WorkoutHeaderBarProps {
  routine: GeneratedWorkoutRoutine;
  onBackToList: () => void;
  startedAt?: number | null;
  completedSets: number;
  totalSets: number;
  progressPercent: number;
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
  startedAt,
  completedSets,
  totalSets,
  progressPercent,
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
  const { tr } = useI18n();
  const [isNotesExpanded, setIsNotesExpanded] = useState(false);
  const showNotesBox = localNotes.trim().length > 0 || isNotesExpanded;

  return (
    <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 landscape:p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToList}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer shrink-0 flex items-center justify-center active:scale-95"
            title={tr('Voltar à lista de treinos', 'Back to workouts', 'Volver a la lista de entrenos')}
            aria-label={tr('Voltar à lista de treinos', 'Back to workouts', 'Volver a la lista de entrenos')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-emerald-500 text-slate-950 font-mono font-extrabold text-xs flex items-center justify-center shrink-0">
                {routine.letter}
              </span>
              <h1 className="text-sm sm:text-xl font-extrabold text-white tracking-tight truncate">
                {routine.name}
              </h1>
            </div>
            {routine.subtitle && (
              <p className="text-[11px] sm:text-xs text-slate-400 truncate mt-0.5 hidden sm:block">
                {routine.subtitle}
              </p>
            )}
          </div>
        </div>

        {/* Duração, Progresso & Notas */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 font-mono tabular-nums">
          <div className="flex items-center gap-1 text-xs sm:text-sm text-slate-200 font-bold">
            <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0" />
            <ElapsedWorkoutClock startedAt={startedAt} routineId={routine.id} />
          </div>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <div className="text-xs sm:text-sm text-emerald-400 font-bold flex items-baseline gap-1">
            <span>{completedSets}/{totalSets}</span>
            <span className="text-[11px] text-slate-400 font-medium hidden xs:inline">({progressPercent}%)</span>
          </div>
          {!showNotesBox && (
            <button
              type="button"
              onClick={() => setIsNotesExpanded(true)}
              className="w-8 h-8 rounded-lg bg-slate-800/70 hover:bg-slate-700 text-purple-300 flex items-center justify-center cursor-pointer transition-colors"
              title={tr('Adicionar anotações do treino', 'Add workout notes', 'Agregar notas del entreno')}
              aria-label={tr('Adicionar anotações do treino', 'Add workout notes', 'Agregar notas del entreno')}
            >
              <FileEdit className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Barra de Progresso */}
      <div className="w-full h-1.5 bg-[#080d19] rounded-full overflow-hidden mt-2.5 sm:mt-3.5">
        <div
          className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Anotações do Treino com Auto-Save */}
      {showNotesBox && (
        <div className="mt-3 pt-2.5 border-t border-slate-800/70">
          <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
            <div className="flex items-center gap-1.5 text-slate-300">
              <FileEdit className="w-3.5 h-3.5 text-purple-400" />
              <span className="text-xs font-semibold text-white">
                {tr('Anotações do treino', 'Workout notes', 'Notas del entreno')}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {notesSaveStatus === 'saving' && (
                <span className="text-amber-400 font-medium">{tr('Salvando...', 'Saving...', 'Guardando...')}</span>
              )}
              {notesSaveStatus === 'saved' && (
                <span className="flex items-center gap-1 text-emerald-400 font-medium">
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>{tr('Salvo', 'Saved', 'Guardado')}</span>
                </span>
              )}
              {notesSaveStatus === 'idle' && localNotes.trim().length > 0 && (
                <span className="text-[11px] text-slate-500 font-mono">
                  {tr('Auto-salvo', 'Auto-saved', 'Auto-guardado')}
                </span>
              )}
              {!localNotes.trim() && (
                <button
                  type="button"
                  onClick={() => setIsNotesExpanded(false)}
                  className="inline-flex items-center gap-0.5 text-xs text-slate-400 hover:text-slate-200 px-2 py-1 rounded-lg hover:bg-slate-800/60 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>{tr('Recolher', 'Collapse', 'Ocultar')}</span>
                </button>
              )}
            </div>
          </div>
          <textarea
            value={localNotes}
            onChange={(e) => onNotesChange(e.target.value)}
            onBlur={onNotesBlur}
            placeholder={tr('Observações rápidas: carga subiu fácil, dor articular zero, sensação geral...', 'Quick notes: load felt smooth, zero joint pain, energy level...', 'Notas rápidas: carga fluida, sin dolor articular, sensación general...')}
            rows={2}
            className="w-full bg-[#080d19] border border-slate-800 rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors resize-none font-medium leading-relaxed"
          />
        </div>
      )}

      {/* Alerta de Recordes Batidos */}
      {beatenSetsCount > 0 && (
        <div className="mt-2.5 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-300 font-semibold min-w-0">
            <Flame className="w-4 h-4 text-emerald-400 fill-emerald-400 shrink-0" />
            <span className="truncate">
              {beatenSetsCount}{' '}
              {beatenSetsCount === 1
                ? tr('série superou o histórico anterior', 'set beat previous record', 'serie superó el registro anterior')
                : tr('séries superaram o histórico anterior', 'sets beat previous records', 'series superaron el registro anterior')}
            </span>
          </div>
          <span className="text-[11px] font-mono text-amber-300 font-semibold whitespace-nowrap shrink-0">
            {tr('+2.5% a 5% próx.', '+2.5–5% next', '+2.5–5% próx.')}
          </span>
        </div>
      )}

      {/* Banner de Treino 100% Concluído */}
      {totalSets > 0 && completedSets === totalSets && (
        <div className="mt-3.5 p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-400/40 flex flex-col sm:flex-row landscape:flex-row items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center gap-2.5 text-emerald-300 text-xs sm:text-sm font-bold">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>
              {tr(
                `Todas as ${totalSets} séries de hoje foram concluídas!`,
                `All ${totalSets} sets for today are complete!`,
                `¡Se completaron las ${totalSets} series de hoy!`
              )}
            </span>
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
            <span>{tr('Concluir e Salvar', 'Finish & Save', 'Finalizar y Guardar')}</span>
          </button>
        </div>
      )}
    </div>
  );
};
