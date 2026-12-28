/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Download,
  Share2,
  Trophy,
  TrendingUp,
  Flame,
  Dumbbell,
  Check,
} from 'lucide-react';
import { WorkoutSessionSummary } from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import {
  computeMonthlyRecap,
  getAvailableRecapMonths,
  getDefaultRecapMonth,
} from '../utils/monthlyRecap';
import { generateMonthlyRecapImage } from '../utils/generateMonthlyRecapImage';
import { copyTextToClipboard } from '../utils/mobileTransfer';
import { useI18n } from '../utils/i18n';
import {
  formatTonnage,
  formatWeight,
  formatWeightDelta,
  formatWeightValue,
  useWeightUnit,
} from '../utils/weightUnit';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ModalHeader } from './common/ModalHeader';

interface MonthlyRecapModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: WorkoutSessionSummary[];
  athleteName: string;
  weeklyFrequencyGoal?: number;
}

export const MonthlyRecapModal: React.FC<MonthlyRecapModalProps> = ({
  isOpen,
  onClose,
  sessions,
  athleteName,
  weeklyFrequencyGoal = 4,
}) => {
  const { t, tr, language, dateLocale } = useI18n();
  const [weightUnit] = useWeightUnit();
  const titleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);

  const availableMonths = useMemo(() => getAvailableRecapMonths(sessions), [sessions]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const def = getDefaultRecapMonth(sessions);
    const idx = availableMonths.findIndex((m) => m.key === def.key);
    setSelectedIndex(idx >= 0 ? idx : 0);
    setActionFeedback(null);
  }, [isOpen, sessions, availableMonths]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const activeMonth = availableMonths[selectedIndex] || availableMonths[0];

  const recap = useMemo(() => {
    if (!activeMonth) return null;
    return computeMonthlyRecap(
      sessions,
      activeMonth.year,
      activeMonth.month,
      language,
      weeklyFrequencyGoal
    );
  }, [sessions, activeMonth, language, weeklyFrequencyGoal]);

  if (!isOpen || !recap || !activeMonth) return null;

  const monthTitleRaw = new Date(recap.year, recap.month, 1).toLocaleDateString(dateLocale, {
    month: 'long',
    year: 'numeric',
  });
  const monthTitle = monthTitleRaw.charAt(0).toUpperCase() + monthTitleRaw.slice(1);

  const canGoOlder = selectedIndex < availableMonths.length - 1;
  const canGoNewer = selectedIndex > 0;

  const formattedTonnageHero =
    weightUnit === 'lb'
      ? formatTonnage(recap.totalTonnageKg, 'lb')
      : recap.totalTonnageKg >= 1000
      ? `${(recap.totalTonnageKg / 1000).toFixed(1).replace('.', language === 'en' ? '.' : ',')} t`
      : `${recap.totalTonnageKg.toLocaleString(dateLocale)} kg`;

  const topMuscleLabel = recap.topMuscle
    ? t.muscles[recap.topMuscle.muscleKey] || MUSCLE_NAMES[recap.topMuscle.muscleKey] || recap.topMuscle.muscleKey
    : null;

  const triggerDownload = (dataUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadCard = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setActionFeedback(null);
    try {
      const { dataUrl } = await generateMonthlyRecapImage(recap, athleteName);
      triggerDownload(dataUrl, `resumo-${recap.monthKey}.png`);
      setActionFeedback(tr('Card salvo em PNG!', 'PNG card saved!', '¡Tarjeta guardada en PNG!'));
    } catch {
      setActionFeedback(tr('Não foi possível gerar a imagem agora.', 'Could not generate image right now.', 'No se pudo generar la imagen ahora.'));
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareCard = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setActionFeedback(null);
    try {
      const { dataUrl, file } = await generateMonthlyRecapImage(recap, athleteName);
      const shareText = tr(
        `Meu Resumo de ${monthTitle}: ${recap.workoutsCount} treinos, ${formattedTonnageHero} movidos (${recap.tonnageComparison.headline}) e ${recap.prsCount} PR(s)!`,
        `My ${monthTitle} Recap: ${recap.workoutsCount} workouts, ${formattedTonnageHero} lifted (${recap.tonnageComparison.headline}) and ${recap.prsCount} PR(s)!`,
        `Mi Resumen de ${monthTitle}: ${recap.workoutsCount} entrenos, ${formattedTonnageHero} movidos (${recap.tonnageComparison.headline}) y ${recap.prsCount} récord(s)!`
      );

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `${tr('Resumo do Mês', 'Monthly Recap', 'Resumen del Mes')} — ${monthTitle}`,
          text: shareText,
          files: [file],
        });
        setActionFeedback(tr('Resumo compartilhado!', 'Recap shared!', '¡Resumen compartido!'));
      } else {
        triggerDownload(dataUrl, `resumo-${recap.monthKey}.png`);
        await copyTextToClipboard(shareText);
        setActionFeedback(
          tr(
            'Card baixado em PNG e texto copiado para compartilhar!',
            'PNG card downloaded and summary text copied!',
            '¡Tarjeta PNG descargada y texto copiado para compartir!'
          )
        );
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setActionFeedback(tr('Não foi possível compartilhar agora.', 'Could not share right now.', 'No se pudo compartir ahora.'));
      }
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/90 sm:bg-black/85 sm:backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[92dvh] flex flex-col shadow-2xl relative overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <ModalDragHandle {...dragHandleProps} className="bg-[#0b1220]" />

        <ModalHeader
          titleId={titleId}
          title={tr('Resumo do Mês', 'Monthly Recap', 'Resumen del Mes')}
          subtitle={tr('Retrospectiva pronta para salvar ou compartilhar', 'Visual retrospective ready to save or share', 'Resumen visual listo para guardar o compartir')}
          icon={<Sparkles className="w-5 h-5" />}
          closeLabel={t.common.close}
          onClose={onClose}
        />

        {/* Seletor de Mês */}
        <div className="px-4 sm:px-5 pt-3.5 pb-1 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={!canGoOlder}
            onClick={() => setSelectedIndex((idx) => Math.min(availableMonths.length - 1, idx + 1))}
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-[#0b1220] border border-slate-800 hover:border-slate-700 disabled:opacity-30 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors active:scale-95 touch-manipulation"
            aria-label={tr('Mês anterior', 'Previous month', 'Mes anterior')}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="text-center min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight truncate">
              {monthTitle}
            </h3>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {recap.workoutsCount}{' '}
              {recap.workoutsCount === 1 ? t.home.workoutSingular : t.home.workoutPlural}
            </span>
          </div>

          <button
            type="button"
            disabled={!canGoNewer}
            onClick={() => setSelectedIndex((idx) => Math.max(0, idx - 1))}
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-[#0b1220] border border-slate-800 hover:border-slate-700 disabled:opacity-30 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors active:scale-95 touch-manipulation"
            aria-label={tr('Próximo mês', 'Next month', 'Mes siguiente')}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 space-y-4">
          {recap.workoutsCount === 0 ? (
            <div className="py-10 px-4 text-center rounded-2xl bg-[#0b1220] border border-slate-800/80 space-y-2.5">
              <Dumbbell className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                {tr(`Nenhum treino concluído em ${monthTitle}`, `No completed workouts in ${monthTitle}`, `Sin entrenos completados en ${monthTitle}`)}
              </p>
              <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                {tr(
                  'Conclua seus treinos ou navegue para um mês anterior para gerar seu card visual.',
                  'Finish workouts or switch to a previous month to generate your visual recap card.',
                  'Completa tus entrenos o cambia a un mes anterior para generar tu tarjeta visual.'
                )}
              </p>
            </div>
          ) : (
            <>
              {/* Visual Card Preview */}
              <div className="rounded-3xl bg-gradient-to-br from-[#0c162b] via-[#080f1f] to-[#050912] border border-emerald-500/30 p-5 space-y-4 shadow-xl relative overflow-hidden">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider">
                  <span className="text-emerald-400">{tr('Retrospectiva Mensal', 'Monthly Recap', 'Resumen Mensual')}</span>
                  <span className="text-slate-400 font-mono">{athleteName}</span>
                </div>

                {/* Hero Tonelagem + Comparação Divertida */}
                <div className="space-y-1">
                  <span className="text-xs font-medium text-slate-400 block">
                    {tr('Tonelagem Total Movida', 'Total Tonnage Lifted', 'Tonelaje Total Movido')}
                  </span>
                  <div className="flex items-baseline gap-2.5 flex-wrap">
                    <strong className="text-4xl font-mono font-black text-emerald-400 tabular-nums tracking-tight">
                      {formattedTonnageHero}
                    </strong>
                    {recap.tonnageDeltaPct !== null && (
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          recap.tonnageDeltaPct >= 0 ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {recap.tonnageDeltaPct >= 0 ? `+${recap.tonnageDeltaPct}%` : `${recap.tonnageDeltaPct}%`}{' '}
                        {tr('vs mês ant.', 'vs prev mo.', 'vs mes ant.')}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-bold text-slate-100 pt-1">
                    {recap.tonnageComparison.headline}
                  </p>
                </div>

                {/* KPIs 2x2 */}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="p-3 rounded-2xl bg-[#091020]/90 border border-slate-800/80">
                    <span className="text-[11px] text-slate-400 block">{tr('Consistência', 'Consistency', 'Consistencia')}</span>
                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <strong className="text-xl font-mono font-extrabold text-white tabular-nums">
                        {recap.consistencyPct}%
                      </strong>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        ({recap.workoutsCount}/{recap.targetWorkoutsInMonth})
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#091020]/90 border border-slate-800/80">
                    <span className="text-[11px] text-slate-400 block">{tr('Recordes Batidos', 'PRs Broken', 'Récords Batidos')}</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                      <strong className="text-xl font-mono font-extrabold text-amber-300 tabular-nums">
                        {recap.prsCount}
                      </strong>
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#091020]/90 border border-slate-800/80">
                    <span className="text-[11px] text-slate-400 block">{tr('Séries Efetivas', 'Working Sets', 'Series Efectivas')}</span>
                    <strong className="text-xl font-mono font-extrabold text-white tabular-nums mt-0.5 block">
                      {recap.totalSets.toLocaleString(dateLocale)}
                    </strong>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#091020]/90 border border-slate-800/80">
                    <span className="text-[11px] text-slate-400 block">{tr('Tempo em Treino', 'Training Time', 'Tiempo de Entreno')}</span>
                    <strong className="text-xl font-mono font-extrabold text-sky-300 tabular-nums mt-0.5 block">
                      {Math.floor(recap.totalMinutes / 60)}h {recap.totalMinutes % 60}m
                    </strong>
                  </div>
                </div>

                {/* Destaques */}
                <div className="pt-3 border-t border-slate-800/80 space-y-2.5 text-xs">
                  {recap.topEvolvingExercise && (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-1">
                          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                          <span>{tr('Maior Evolução', 'Top Progression', 'Mayor Evolución')}</span>
                        </span>
                        <span className="text-sm font-bold text-white truncate block mt-0.5">
                          {recap.topEvolvingExercise.name}
                        </span>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <strong className="text-emerald-300 font-extrabold block">
                          {formatWeightDelta(recap.topEvolvingExercise.deltaKg, weightUnit)} (+{recap.topEvolvingExercise.deltaPct}%)
                        </strong>
                        <span className="text-[11px] text-slate-400">
                          {formatWeightValue(recap.topEvolvingExercise.startKg, weightUnit)} → {formatWeight(recap.topEvolvingExercise.endKg, weightUnit)}
                        </span>
                      </div>
                    </div>
                  )}

                  {topMuscleLabel && recap.topMuscle && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400 inline-flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>{tr('Músculo mais treinado', 'Most trained muscle', 'Músculo más entrenado')}</span>
                      </span>
                      <span className="font-bold text-white font-mono tabular-nums">
                        {topMuscleLabel} · {recap.topMuscle.sets} {t.common.setsShort}
                      </span>
                    </div>
                  )}

                  {recap.prHighlights.length > 0 && (
                    <div className="pt-2 border-t border-slate-800/70 space-y-1">
                      <span className="text-[11px] font-semibold text-amber-300 block">
                        {tr('Destaques de Recorde:', 'Top PR Highlights:', 'Récords Destacados:')}
                      </span>
                      {recap.prHighlights.map((pr) => (
                        <div key={`${pr.exerciseName}_${pr.weightKg}`} className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-200 truncate">{pr.exerciseName}</span>
                          <span className="font-mono font-bold text-amber-300 tabular-nums shrink-0">
                            {formatWeight(pr.weightKg, weightUnit)} × {pr.reps}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {actionFeedback && (
                <p className="text-xs font-semibold text-emerald-300 text-center flex items-center justify-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>{actionFeedback}</span>
                </p>
              )}

              {/* Ações: Baixar PNG e Compartilhar */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleDownloadCard}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0b1220] hover:bg-slate-800 border border-slate-700 text-slate-100 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 active:scale-[0.98] touch-manipulation"
                >
                  <Download className="w-4 h-4 text-emerald-400" />
                  <span>{tr('Salvar PNG', 'Save PNG', 'Guardar PNG')}</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleShareCard}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 active:scale-[0.98] touch-manipulation"
                >
                  <Share2 className="w-4 h-4 stroke-[2.5]" />
                  <span>{tr('Compartilhar', 'Share Card', 'Compartir')}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
