/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useId } from 'react';
import {
  X,
  FileDown,
  Printer,
  Check,
  Dumbbell,
  Sparkles,
  FileText,
  Calendar,
  Award,
  BarChart3,
} from 'lucide-react';
import {
  GeneratedWorkoutRoutine,
  WorkoutSessionSummary,
  UserProfile,
} from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import {
  exportRoutineToPDF,
  exportCompletedSessionToPDF,
} from '../utils/pdfExport';
import { calculate1RM } from '../utils/storage';
import { useI18n } from '../utils/i18n';
import { formatWeight, kgToDisplay, useWeightUnit } from '../utils/weightUnit';
import {
  getConditioningSetUnit,
  isConditioningExercise,
  isConditioningSession,
  resolveConditioningRounds,
} from '../utils/conditioningFilter';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';

interface WorkoutPdfExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  routine?: GeneratedWorkoutRoutine | null;
  session?: WorkoutSessionSummary | null;
  user?: UserProfile | null;
  athleteName?: string;
}

export const WorkoutPdfExportModal: React.FC<WorkoutPdfExportModalProps> = ({
  isOpen,
  onClose,
  routine,
  session,
  user,
  athleteName: propAthleteName,
}) => {
  const { t, tr, dateLocale } = useI18n();
  const titleId = useId();
  const [weightUnit] = useWeightUnit();
  useModalBodyLock(isOpen);
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const [includeCues, setIncludeCues] = useState(true);
  const [includeBlankBoxes, setIncludeBlankBoxes] = useState(true);
  const [downloadedToast, setDownloadedToast] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const downloadedToastTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (!isOpen) {
      if (downloadedToastTimerRef.current !== null) {
        window.clearTimeout(downloadedToastTimerRef.current);
        downloadedToastTimerRef.current = null;
      }
      setDownloadedToast(false);
      setDownloadError(null);
      setIsDownloading(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  React.useEffect(() => {
    return () => {
      if (downloadedToastTimerRef.current !== null) {
        window.clearTimeout(downloadedToastTimerRef.current);
        downloadedToastTimerRef.current = null;
      }
    };
  }, []);

  if (!isOpen || (!routine && !session)) return null;

  const athleteName = propAthleteName || user?.name || tr('Atleta', 'Athlete', 'Atleta');

  const handleDownloadPdf = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setDownloadError(null);
    setDownloadedToast(false);
    try {
      if (routine) {
        await exportRoutineToPDF(routine, user, {
          includeBiomechanicalCues: includeCues,
          includeBlankLogBoxes: includeBlankBoxes,
          athleteName,
        });
      } else if (session) {
        await exportCompletedSessionToPDF(session, athleteName);
      }
      setDownloadedToast(true);
      if (downloadedToastTimerRef.current !== null) {
        window.clearTimeout(downloadedToastTimerRef.current);
      }
      downloadedToastTimerRef.current = window.setTimeout(() => {
        downloadedToastTimerRef.current = null;
        setDownloadedToast(false);
      }, 3000);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
      setDownloadError(
        tr(
          'Não foi possível gerar o PDF neste navegador. Tente usar "Imprimir Folha A4".',
          'Could not generate PDF in this browser. Try using "A4 Print".',
          'No se pudo generar el PDF en este navegador. Intenta usar "Imprimir A4".'
        )
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handlePrintPage = () => {
    window.print();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="print-modal-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/90 sm:bg-black/85 sm:backdrop-blur-md animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="print-modal-container bg-[#0e1628] border border-b-0 sm:border-b border-slate-700 rounded-t-3xl sm:rounded-3xl w-full max-w-3xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...dragHandleProps} className="print-hidden bg-[#0a101f]" />

        {/* Top Modal Header */}
        <div className="print-hidden p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3 bg-[#0a101f]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 id={titleId} className="text-base sm:text-lg font-bold text-white tracking-tight">
                {t.modals.pdfExportTitle}
                {routine ? ` — ${routine.letter}` : ''}
              </h3>
              <p className="text-xs text-slate-400">
                {t.modals.pdfExportSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            aria-label={t.common.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Customization Controls (for Routine sheet) */}
        {routine && (
          <div className="print-hidden px-4 sm:px-5 py-2.5 sm:py-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs">
            <span className="font-semibold text-slate-300 text-xs">
              {tr('Opções da Ficha A4:', 'A4 Sheet Options:', 'Opciones de la Ficha A4:')}
            </span>
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              <label className="min-h-[44px] sm:min-h-[32px] py-1 inline-flex items-center gap-2.5 sm:gap-2 cursor-pointer select-none text-slate-200 touch-manipulation">
                <input
                  type="checkbox"
                  checked={includeCues}
                  onChange={(e) => setIncludeCues(e.target.checked)}
                  className="w-5 h-5 sm:w-4 sm:h-4 shrink-0 rounded border-slate-600 text-emerald-500 focus:ring-emerald-500"
                />
                <span>{tr('Incluir Dicas Biomecânicas de Execução', 'Include Biomechanical Execution Cues', 'Incluir Consejos Biomecánicos de Ejecución')}</span>
              </label>

              <label className="min-h-[44px] sm:min-h-[32px] py-1 inline-flex items-center gap-2.5 sm:gap-2 cursor-pointer select-none text-slate-200 touch-manipulation">
                <input
                  type="checkbox"
                  checked={includeBlankBoxes}
                  onChange={(e) => setIncludeBlankBoxes(e.target.checked)}
                  className="w-5 h-5 sm:w-4 sm:h-4 shrink-0 rounded border-slate-600 text-emerald-500 focus:ring-emerald-500"
                />
                <span>{tr('Incluir Campos para Anotar Carga/Reps na Academia', 'Include Blank Load/Reps Boxes for Gym Logging', 'Incluir Campos para Anotar Carga/Reps en el Gimnasio')}</span>
              </label>
            </div>
          </div>
        )}

        {/* Printable A4 Sheet Preview */}
        <div className="print-modal-scroll p-4 sm:p-6 overflow-y-auto overscroll-contain flex-1 bg-slate-950/80">
          <div className="print-sheet-target bg-white text-slate-900 rounded-2xl p-5 sm:p-7 shadow-xl max-w-2xl mx-auto space-y-5 border border-slate-200">
            {/* Sheet Header */}
            <div className="theme-preserve-dark-card bg-slate-900 text-white rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-mono font-bold tracking-wider text-emerald-400 block">
                  {tr('MeuTreino Pro · Hipertrofia Baseada em Evidências', 'MeuTreino Pro · Evidence-Based Hypertrophy', 'MeuTreino Pro · Hipertrofia Basada en Evidencia')}
                </span>
                <h2 className="text-lg sm:text-xl font-bold mt-0.5">
                  {routine
                    ? `${tr('Treino', 'Workout', 'Entreno')} ${routine.letter}: ${routine.name}`
                    : session?.splitName}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  {tr('Atleta:', 'Athlete:', 'Atleta:')} <strong>{athleteName}</strong> ·{' '}
                  {routine
                    ? `${routine.totalSets} ${tr('séries totais', 'total sets', 'series totales')} · ~${routine.estimatedMinutes} min`
                    : session && isConditioningSession(session)
                    ? (() => {
                        const condRounds =
                          typeof session.totalSets === 'number' && Number.isFinite(session.totalSets)
                            ? session.totalSets
                            : 0;
                        return `${Math.max(1, Math.round(session.durationMinutes || 0))} min · ${condRounds} ${
                          condRounds === 1 ? tr('round', 'round', 'ronda') : tr('rounds', 'rounds', 'rondas')
                        } · Cardio & HIIT`;
                      })()
                    : `${session?.totalSets} ${tr('séries concluídas', 'sets completed', 'series completadas')} · ${tr('Tonelagem', 'Tonnage', 'Tonelaje')}: ${Math.round(kgToDisplay(session?.totalVolumeLoadKg || 0, weightUnit)).toLocaleString(dateLocale)} ${weightUnit}`}
                </p>
              </div>

              <div className="text-left sm:text-right text-xs font-mono text-slate-300 shrink-0">
                {routine ? (
                  <div>{tr('Data: ____/____/202__', 'Date: ____/____/202__', 'Fecha: ____/____/202__')}</div>
                ) : (
                  <div>
                    {session && (() => {
                      const d = new Date(session.date);
                      if (Number.isNaN(d.getTime())) {
                        return tr('Data indisponível', 'Date unavailable', 'Fecha no disponible');
                      }
                      return d.toLocaleDateString(dateLocale, {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      });
                    })()}
                  </div>
                )}
              </div>
            </div>

            {/* Routine Exercises Preview */}
            {routine && (
              <div className="space-y-3">
                <div className="text-xs font-bold text-slate-700 bg-slate-100 px-3 py-2 rounded-lg border border-slate-200">
                  {tr('Músculos da Sessão:', 'Session Muscles:', 'Músculos de la Sesión:')}{' '}
                  <span className="text-slate-900">
                    {routine.muscleGroups
                      .map((m) => t.muscles[m] || MUSCLE_NAMES[m] || m)
                      .join(' • ')}
                  </span>
                </div>

                {routine.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="border border-slate-300 rounded-xl p-3.5 bg-slate-50/70 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900">
                          {idx + 1}. {item.exercise.name}
                        </span>
                        <span className="text-[11px] font-semibold text-emerald-700">
                          · {t.muscles[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono font-bold text-slate-700">
                        {item.sets} {tr('séries', 'sets', 'series')} × {item.reps} reps · {tr('Descanso:', 'Rest:', 'Descanso:')} {item.rest}s
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600">
                      <strong>{tr('Foco Anatômico:', 'Anatomical Focus:', 'Enfoque Anatómico:')}</strong> {item.exercise.target} ·{' '}
                      <strong>{tr('Estabilidade:', 'Stability:', 'Estabilidad:')}</strong> {item.exercise.stability}
                    </div>

                    {includeCues && item.exercise.cue && (
                      <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 italic">
                        <strong>{tr('Dica de Ouro:', 'Key Cue:', 'Consejo Clave:')}</strong> &ldquo;{item.exercise.cue}&rdquo;
                      </div>
                    )}

                    {includeBlankBoxes && (
                      <div className="grid grid-cols-1 gap-1 pt-1">
                        {Array.from({ length: item.sets }).map((_, sIdx) => (
                          <div
                            key={sIdx}
                            className="text-[11px] font-mono text-slate-700 bg-white border border-slate-200 rounded px-2.5 py-1 flex items-center justify-between"
                          >
                            <span>{tr('Série', 'Set', 'Serie')} #{sIdx + 1}</span>
                            <span>{tr('Carga:', 'Load:', 'Carga:')} _______ {weightUnit} × _____ reps</span>
                            <span>RPE/RIR: _____</span>
                            <span>[ &nbsp; ] OK</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Completed Session Preview */}
            {session && (
              <div className="space-y-3">
                {session.notes && (
                  <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3">
                    <strong>{tr('Observações Registradas:', 'Logged Notes:', 'Notas Registradas:')}</strong> &ldquo;{session.notes}&rdquo;
                  </div>
                )}

                {/* Gráfico de Volume Total da Sessão na Folha A4 */}
                {(session.completedExercises || []).length > 0 && !isConditioningSession(session) && (
                  <div className="border border-slate-300 rounded-xl p-3.5 bg-slate-100/80 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-300 pb-1.5">
                      <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                        <BarChart3 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>{tr('Gráfico de Volume Total da Sessão (Tonelagem por Exercício)', 'Session Total Volume Chart (Tonnage per Exercise)', 'Gráfico de Volumen Total de la Sesión (Tonelaje por Ejercicio)')}</span>
                      </span>
                      <span className="text-xs font-mono font-bold text-emerald-700">
                        Total: {Math.round(kgToDisplay(session.totalVolumeLoadKg || 0, weightUnit)).toLocaleString(dateLocale)} {weightUnit} (100%)
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {(() => {
                        const completedList = session.completedExercises || [];
                        const vols = completedList.map((ex) =>
                          (ex.sets || []).reduce(
                            (acc, s) =>
                              s?.setType === 'warmup'
                                ? acc
                                : acc + (Number(s?.weight) || 0) * (Number(s?.reps) || 0),
                            0
                          )
                        );
                        const maxVol = Math.max(...vols, 1);
                        const totalVol = Math.max(session.totalVolumeLoadKg || 0, 1);

                        return completedList.map((ex, i) => {
                          const exVol = vols[i];
                          const widthPct = exVol <= 0 ? 0 : Math.max(4, Math.round((exVol / maxVol) * 100));
                          const sharePct = (session.totalVolumeLoadKg || 0) > 0 ? Math.round((exVol / totalVol) * 100) : 0;
                          return (
                            <div key={i} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                              <div className="col-span-4 truncate font-bold text-slate-800">
                                {i + 1}. {ex.name}
                              </div>
                              <div className="col-span-5 h-3 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    i % 2 === 0 ? 'bg-emerald-500' : 'bg-slate-600'
                                  }`}
                                  style={{ width: `${widthPct}%` }}
                                />
                              </div>
                              <div className="col-span-3 text-right font-mono font-bold text-slate-900">
                                {Math.round(kgToDisplay(exVol, weightUnit)).toLocaleString(dateLocale)} {weightUnit} ({sharePct}%)
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                )}

                {(session.completedExercises || []).map((ex, idx) => {
                  const exSets = ex.sets || [];
                  const exCond = isConditioningExercise(ex);
                  const condUnit = exCond ? getConditioningSetUnit(ex) : 's';
                  const condRounds = exCond
                    ? resolveConditioningRounds(
                        ex,
                        (session.completedExercises || []).length === 1 ? session.totalSets : undefined
                      )
                    : 0;
                  const localizedMuscle = ex.muscleKey
                    ? t.muscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey] || ex.muscleGroup
                    : ex.muscleGroup;
                  const exVol = exCond
                    ? 0
                    : exSets.reduce(
                        (acc, s) =>
                          s?.setType === 'warmup'
                            ? acc
                            : acc + (Number(s?.weight) || 0) * (Number(s?.reps) || 0),
                        0
                      );
                  return (
                    <div
                      key={idx}
                      className="border border-slate-300 rounded-xl p-3.5 bg-slate-50/70 space-y-2"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">
                            {idx + 1}. {ex.name}
                          </span>
                          <span className="text-[11px] font-semibold text-emerald-700">
                            · {localizedMuscle}
                          </span>
                        </div>
                        <span className="text-xs font-mono font-bold text-slate-700">
                          {exCond
                            ? session.durationMinutes
                              ? `${session.durationMinutes} min`
                              : `${condRounds} ${condRounds === 1 ? tr('round', 'round', 'ronda') : tr('rounds', 'rounds', 'rondas')}`
                            : `${tr('Volume:', 'Volume:', 'Volumen:')} ${Math.round(kgToDisplay(exVol, weightUnit)).toLocaleString(dateLocale)} ${weightUnit}`}
                        </span>
                      </div>

                      <div className="space-y-1">
                        {exSets.map((s, sIdx) => {
                          const safeW = Number(s?.weight) || 0;
                          const safeR = Number(s?.reps) || 0;
                          if (exCond) {
                            const isFreeCardio = ex.exerciseId === 'conditioning_cardio';
                            return (
                              <div
                                key={sIdx}
                                className="text-[11px] font-mono text-slate-800 bg-white border border-slate-200 rounded px-2.5 py-1 flex items-center justify-between"
                              >
                                <span>
                                  <strong>
                                    {isFreeCardio
                                      ? tr('Bloco Cardio', 'Cardio Block', 'Bloque Cardio')
                                      : tr('Round', 'Round', 'Ronda')}{' '}
                                    #{sIdx + 1}:
                                  </strong>{' '}
                                  {safeR} {condUnit === 'min' ? 'min' : 's'}
                                </span>
                                <span className="text-slate-600">Cardio & HIIT</span>
                              </div>
                            );
                          }
                          const isWarmup = s?.setType === 'warmup';
                          const setTag =
                            s?.setType === 'warmup'
                              ? '[W] '
                              : s?.setType === 'drop'
                              ? '[D] '
                              : s?.setType === 'failure'
                              ? '[F] '
                              : '';
                          const est1RM = calculate1RM(safeW, safeR);
                          return (
                            <div
                              key={sIdx}
                              className="text-[11px] font-mono text-slate-800 bg-white border border-slate-200 rounded px-2.5 py-1 flex items-center justify-between"
                            >
                              <span>
                                <strong>
                                  {setTag}
                                  {tr('Série', 'Set', 'Serie')} #{sIdx + 1}:
                                </strong>{' '}
                                {safeW > 0 ? `${formatWeight(safeW, weightUnit, { space: true })} × ${safeR} reps` : `${safeR} reps`}
                              </span>
                              <span className="text-slate-600">
                                {isWarmup
                                  ? tr('Aquecimento', 'Warm-up', 'Calentamiento')
                                  : safeW > 0
                                  ? `${tr('1RM Est.:', 'Est. 1RM:', '1RM Est.:')} ~${formatWeight(est1RM || safeW, weightUnit, { space: true })}`
                                  : tr('Peso corporal', 'Bodyweight', 'Peso corporal')}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="print-hidden p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5 border-t border-slate-800 bg-[#0a101f] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownloadPdf}
              className="min-h-[44px] px-5 py-3 rounded-xl font-bold text-xs sm:text-sm bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-2 shadow-md shadow-emerald-500/15 cursor-pointer transition-[background-color,border-color,color,transform,opacity] active:scale-95 disabled:opacity-60 disabled:cursor-wait touch-manipulation"
            >
              <FileDown className="w-4 h-4 stroke-[2.5]" />
              <span>{isDownloading ? t.modals.pdfGenerating : t.modals.pdfDownloadBtn}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintPage}
              className="min-h-[44px] px-4 py-3 rounded-xl font-bold text-xs sm:text-sm bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-2 cursor-pointer transition-colors active:scale-95 touch-manipulation"
            >
              <Printer className="w-4 h-4" />
              <span>A4 Print</span>
            </button>

            {downloadedToast && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400 bg-emerald-500/15 px-3 py-1.5 rounded-xl border border-emerald-500/30 animate-fadeIn">
                <Check className="w-3.5 h-3.5" />
                <span>{t.common.saved}</span>
              </span>
            )}

            {downloadError && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-300 bg-rose-500/15 px-3 py-1.5 rounded-xl border border-rose-500/30 animate-fadeIn">
                <span>{downloadError}</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2.5 rounded-xl font-bold text-xs bg-slate-800/80 hover:bg-slate-700 text-slate-300 cursor-pointer active:scale-95 touch-manipulation"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    </div>
  );
};
