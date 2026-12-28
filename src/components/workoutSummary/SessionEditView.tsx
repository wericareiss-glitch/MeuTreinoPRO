/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { MuscleGroup, WeightUnit, WorkoutSessionSummary } from '../../types/workout';
import { isConditioningExercise } from '../../utils/conditioningFilter';
import { getWeightUnit, kgToDisplay } from '../../utils/weightUnit';
import { EditableExerciseDraft, TrFn } from './summaryShareHelpers';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp, blurOnEnterKey } from '../../utils/mobileInput';

interface SessionEditViewProps {
  isCardioHiitSession: boolean;
  liveDraftSummary: WorkoutSessionSummary;
  draftNotes: string;
  onChangeNotes: (val: string) => void;
  draftExercises: EditableExerciseDraft[];
  totalDraftSets: number;
  totalDraftWorkingSets: number;
  editError: string | null;
  dateLocale: string;
  weightUnit?: WeightUnit;
  tr: TrFn;
  getLocalizedMuscleLabel: (ex: {
    muscleKey?: MuscleGroup;
    muscleGroup?: string;
    exerciseId?: string;
    name?: string;
  }) => string;
  onAddDraftSet: (exIdx: number) => void;
  onUpdateDraftSet: (exIdx: number, setIdx: number, field: 'weight' | 'reps', value: string) => void;
  onRemoveDraftSet: (exIdx: number, setIdx: number) => void;
}

export const SessionEditView: React.FC<SessionEditViewProps> = React.memo(
  ({
    isCardioHiitSession,
    liveDraftSummary,
    draftNotes,
    onChangeNotes,
    draftExercises,
    totalDraftSets,
    totalDraftWorkingSets,
    editError,
    dateLocale,
    weightUnit = getWeightUnit(),
    tr,
    getLocalizedMuscleLabel,
    onAddDraftSet,
    onUpdateDraftSet,
    onRemoveDraftSet,
  }) => {
    return (
      <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain space-y-4 flex-1">
        {isCardioHiitSession ? (
          <div className="grid grid-cols-2 divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-2xl py-3 px-2 text-center">
            <div className="px-2">
              <span className="text-[11px] font-medium text-slate-400 block">
                {tr('Duração registrada', 'Logged duration', 'Duración registrada')}
              </span>
              <div className="text-lg font-extrabold font-mono text-emerald-400 mt-0.5 tabular-nums">
                {liveDraftSummary.durationMinutes || 0}{' '}
                <span className="text-xs font-normal text-slate-400">min</span>
              </div>
            </div>
            <div className="px-2">
              <span className="text-[11px] font-medium text-slate-400 block">
                {tr('Rounds / Blocos', 'Rounds / Blocks', 'Rondas / Bloques')}
              </span>
              <div className="text-lg font-extrabold font-mono text-white mt-0.5 tabular-nums">
                {liveDraftSummary.totalSets}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-2xl py-3 px-2 text-center">
            <div className="px-2">
              <span className="text-[11px] font-medium text-slate-400 block">
                {tr('Tonelagem recalculada', 'Recalculated tonnage', 'Tonelaje recalculado')}
              </span>
              <div className="text-lg font-extrabold font-mono text-emerald-400 mt-0.5 tabular-nums">
                {Math.round(kgToDisplay(liveDraftSummary.totalVolumeLoadKg, weightUnit)).toLocaleString(dateLocale)}{' '}
                <span className="text-xs font-normal text-slate-400">{weightUnit}</span>
              </div>
            </div>
            <div className="px-2">
              <span className="text-[11px] font-medium text-slate-400 block">
                {tr('Séries efetivas', 'Working sets', 'Series efectivas')}
              </span>
              <div className="text-lg font-extrabold font-mono text-white mt-0.5 tabular-nums">
                {liveDraftSummary.totalSets}
              </div>
            </div>
          </div>
        )}

        {editError && (
          <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-300 text-xs font-semibold text-center">
            {editError}
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="edit-session-notes"
            className="text-xs font-semibold text-slate-300 flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-slate-400" />
            <span>{tr('Notas da Sessão', 'Session Notes', 'Notas de la Sesión')}</span>
          </label>
          <textarea
            id="edit-session-notes"
            value={draftNotes}
            onChange={(e) => onChangeNotes(e.target.value)}
            rows={2}
            placeholder={tr(
              'Ex.: Boa execução, carga controlada, aumentar 2kg na próxima...',
              'E.g.: Solid form, controlled load, add 2kg next time...',
              'Ej.: Buena técnica, carga controlada, subir 2kg la próxima...'
            )}
            className="w-full min-h-[64px] bg-[#090f1d] border border-slate-800 focus:border-emerald-500 rounded-xl p-2.5 text-base sm:text-xs text-white placeholder-slate-500 focus:outline-none resize-none touch-manipulation"
          />
        </div>

        <div className="space-y-3">
          {draftExercises.map((ex, exIdx) => {
            const exIsCond = isConditioningExercise(ex);
            const condUnitLabel =
              ex.exerciseId === 'conditioning_cardio' || ex.exerciseId === 'conditioning_amrap'
                ? tr('Duração (min)', 'Duration (min)', 'Duración (min)')
                : tr('Intervalo (seg)', 'Interval (sec)', 'Intervalo (seg)');

            return (
              <div
                key={`${ex.name}_${exIdx}`}
                className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800/75 pb-2">
                  <div className="min-w-0">
                    <span className="text-[11px] font-medium text-slate-400 block">
                      {getLocalizedMuscleLabel(ex)}
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-white truncate">{ex.name}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddDraftSet(exIdx)}
                    className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 transition-colors touch-manipulation"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{exIsCond ? tr('Round', 'Round', 'Ronda') : tr('Série', 'Set', 'Serie')}</span>
                  </button>
                </div>

                {ex.sets.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-1">
                    {tr(
                      'Nenhuma série restante (este exercício será removido ao salvar).',
                      'No sets remaining (this exercise will be removed when saving).',
                      'No quedan series (este ejercicio se eliminará al guardar).'
                    )}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800/60">
                    {ex.sets.map((st, sIdx) => {
                      const isLastWorking = !exIsCond && st.setType !== 'warmup' && totalDraftWorkingSets <= 1;
                      const disableRemove = totalDraftSets <= 1 || isLastWorking;

                      return (
                        <div
                          key={sIdx}
                          className={`grid ${
                            exIsCond ? 'grid-cols-[auto_1fr_auto]' : 'grid-cols-[auto_1fr_1fr_auto]'
                          } items-center gap-2 py-2 first:pt-0 last:pb-0`}
                        >
                          <span
                            className={`text-xs font-mono font-bold px-1 tabular-nums ${
                              st.setType === 'warmup' ? 'text-amber-400' : 'text-slate-400'
                            }`}
                            title={
                              st.setType === 'warmup'
                                ? tr('Aquecimento', 'Warm-up', 'Calentamiento')
                                : undefined
                            }
                          >
                            {exIsCond ? `R${sIdx + 1}` : st.setType === 'warmup' ? `W${sIdx + 1}` : `S${sIdx + 1}`}
                          </span>

                          {!exIsCond && (
                            <div>
                              <label className="text-[11px] font-medium text-slate-400 block mb-0.5">
                                {tr(`Carga (${weightUnit})`, `Load (${weightUnit})`, `Carga (${weightUnit})`)}
                              </label>
                              <input
                                type="number"
                                inputMode="decimal"
                                enterKeyHint="next"
                                step="0.1"
                                min="0"
                                value={st.weight}
                                onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                                onMouseUp={preserveFocusSelectionOnMouseUp}
                                onChange={(e) => onUpdateDraftSet(exIdx, sIdx, 'weight', e.target.value)}
                                aria-label={tr(
                                  `Carga da série ${sIdx + 1} de ${ex.name}`,
                                  `Weight for set ${sIdx + 1} of ${ex.name}`,
                                  `Carga de la serie ${sIdx + 1} de ${ex.name}`
                                )}
                                className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0e1628] border border-slate-700 focus:border-emerald-500 rounded-xl sm:rounded-lg px-2.5 py-1.5 text-base sm:text-xs font-mono font-bold text-white focus:outline-none tabular-nums"
                              />
                            </div>
                          )}

                          <div>
                            <label className="text-[11px] font-medium text-slate-400 block mb-0.5">
                              {exIsCond ? condUnitLabel : 'Reps'}
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              enterKeyHint="done"
                              step="1"
                              min="0"
                              value={st.reps}
                              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                              onMouseUp={preserveFocusSelectionOnMouseUp}
                              onKeyDown={blurOnEnterKey}
                              onChange={(e) => onUpdateDraftSet(exIdx, sIdx, 'reps', e.target.value)}
                              aria-label={
                                exIsCond
                                  ? tr(
                                      `Valor do round ${sIdx + 1} de ${ex.name}`,
                                      `Value for round ${sIdx + 1} of ${ex.name}`,
                                      `Valor de la ronda ${sIdx + 1} de ${ex.name}`
                                    )
                                  : tr(
                                      `Repetições da série ${sIdx + 1} de ${ex.name}`,
                                      `Reps for set ${sIdx + 1} of ${ex.name}`,
                                      `Repeticiones de la serie ${sIdx + 1} de ${ex.name}`
                                    )
                              }
                              className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0e1628] border border-slate-700 focus:border-emerald-500 rounded-xl sm:rounded-lg px-2.5 py-1.5 text-base sm:text-xs font-mono font-bold text-white focus:outline-none tabular-nums"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => onRemoveDraftSet(exIdx, sIdx)}
                            disabled={disableRemove}
                            title={
                              disableRemove
                                ? tr(
                                    'A sessão precisa manter pelo menos 1 série efetiva',
                                    'Session must keep at least 1 working set',
                                    'La sesión debe mantener al menos 1 serie efectiva'
                                  )
                                : tr('Remover esta série', 'Remove this set', 'Eliminar esta serie')
                            }
                            aria-label={tr(
                              `Remover série ${sIdx + 1} de ${ex.name}`,
                              `Remove set ${sIdx + 1} of ${ex.name}`,
                              `Eliminar serie ${sIdx + 1} de ${ex.name}`
                            )}
                            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl sm:rounded-lg text-rose-400 hover:bg-rose-500/15 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer self-end active:scale-95 touch-manipulation"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
);
SessionEditView.displayName = 'SessionEditView';
