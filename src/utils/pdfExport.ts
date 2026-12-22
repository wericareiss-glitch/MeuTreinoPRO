/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { jsPDF } from 'jspdf';
import {
  GeneratedWorkoutRoutine,
  WorkoutSessionSummary,
  UserProfile,
} from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { calculate1RM } from './storage';
import { getCurrentLanguage, getDateLocale, getTranslations, pickLang } from './i18n';
import { formatWeight, getWeightUnit, kgToDisplay } from './weightUnit';
import {
  getConditioningSetUnit,
  isConditioningExercise,
  isConditioningSession,
  resolveConditioningRounds,
} from './conditioningFilter';

export interface PdfExportOptions {
  includeBiomechanicalCues?: boolean;
  includeBlankLogBoxes?: boolean;
  athleteName?: string;
}

/**
 * Strips emojis and Unicode characters outside WinAnsi / ISO-8859-1 that
 * jsPDF's built-in Helvetica font renders as garbled glyph artifacts.
 */
export function sanitizePdfText(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '|')
    .replace(/\u2026/g, '...')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2248/g, '~')
    // Strip surrogate pairs (emojis) & variation selectors / joiners
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')
    .replace(/[\uFE0E\uFE0F\u200D]/g, '')
    // Keep printable ASCII + standard Latin-1 accented characters + line breaks
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function fitPdfLine(doc: jsPDF, rawText: string, maxWidth: number): string {
  const text = sanitizePdfText(rawText);
  if (!text) return '';
  if (doc.getTextWidth(text) <= maxWidth) return text;
  const ellipsis = '...';
  const ellipsisWidth = doc.getTextWidth(ellipsis);
  if (maxWidth <= ellipsisWidth) return ellipsis;
  let end = text.length;
  while (end > 1 && doc.getTextWidth(text.slice(0, end)) + ellipsisWidth > maxWidth) {
    end -= 1;
  }
  return `${text.slice(0, end).trimEnd()}${ellipsis}`;
}

/**
 * Generates and downloads an elegant, print-ready A4 PDF for a planned workout routine
 * (ideal for taking to the gym floor or archiving the training split).
 */
export async function exportRoutineToPDF(
  routine: GeneratedWorkoutRoutine,
  user?: UserProfile | null,
  options: PdfExportOptions = {}
): Promise<void> {
  const { jsPDF: JsPDFCtor } = await import('jspdf');
  const lang = getCurrentLanguage();
  const unit = getWeightUnit();
  const locale = getDateLocale(lang);
  const trMuscles = getTranslations(lang).muscles;
  const L = (pt: string, en: string, es: string) => pickLang(lang, pt, en, es);
  const {
    includeBiomechanicalCues = true,
    includeBlankLogBoxes = true,
    athleteName = user?.name || L('Atleta', 'Athlete', 'Atleta'),
  } = options;

  const doc = new JsPDFCtor({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const cleanAthlete = sanitizePdfText(athleteName) || L('Atleta', 'Athlete', 'Atleta');
  const cleanLetter = sanitizePdfText(routine.letter) || 'A';
  const cleanRoutineName = sanitizePdfText(routine.name) || `${L('Treino', 'Workout', 'Entreno')} ${cleanLetter}`;

  // Header Banner
  doc.setFillColor(15, 23, 42); // Slate-900
  doc.roundedRect(margin, y, contentWidth, 28, 3, 3, 'F');

  doc.setTextColor(16, 185, 129); // Emerald-500
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(
    L(
      'MEUTREINO PRO | FICHA CIENTIFICA DE HIPERTROFIA',
      'MEUTREINO PRO | SCIENTIFIC HYPERTROPHY WORKOUT SHEET',
      'MEUTREINO PRO | FICHA CIENTIFICA DE HIPERTROFIA'
    ),
    margin + 5,
    y + 7
  );

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(
    fitPdfLine(doc, `${L('Treino', 'Workout', 'Entreno')} ${cleanLetter}: ${cleanRoutineName}`, contentWidth - 10),
    margin + 5,
    y + 15
  );

  doc.setTextColor(148, 163, 184); // Slate-400
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const dateStr = new Date().toLocaleDateString(locale);
  doc.text(
    fitPdfLine(
      doc,
      `${L('Atleta', 'Athlete', 'Atleta')}: ${cleanAthlete} | ${L('Series Totais', 'Total Sets', 'Series Totales')}: ${routine.totalSets} | ${L('Duracao Est.', 'Est. Duration', 'Duracion Est.')}: ~${routine.estimatedMinutes} min | ${L('Data', 'Date', 'Fecha')}: ____/____/202__ (${dateStr})`,
      contentWidth - 10
    ),
    margin + 5,
    y + 23
  );

  y += 34;

  // Muscle Groups Summary Bar (wrapped safely across lines if long)
  const musclesText = sanitizePdfText(
    routine.muscleGroups.map((m) => trMuscles[m] || MUSCLE_NAMES[m] || m).join(' | ')
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const muscleLines: string[] = doc.splitTextToSize(
    `${L('Musculos Alvo da Sessao', 'Session Target Muscles', 'Musculos Objetivo de la Sesion')}: ${musclesText}`,
    contentWidth - 8
  );
  const muscleBoxHeight = Math.max(9, muscleLines.length * 4.5 + 4);
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(margin, y, contentWidth, muscleBoxHeight, 2, 2, 'F');
  doc.setTextColor(30, 41, 59);
  doc.text(muscleLines, margin + 4, y + 5.8);

  y += muscleBoxHeight + 5;

  // Exercises Table / Cards
  routine.items.forEach((item, idx) => {
    const ex = item.exercise;
    const muscleLabel = sanitizePdfText(trMuscles[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey);
    const cleanExName = sanitizePdfText(ex.name);
    const cleanReps = sanitizePdfText(item.reps);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    const splitCue: string[] =
      includeBiomechanicalCues && ex.cue
        ? doc.splitTextToSize(
            sanitizePdfText(`${L('Dica de Execucao', 'Execution Cue', 'Consejo de Ejecucion')}: "${ex.cue}"`),
            contentWidth - 8
          )
        : [];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const targetLines: string[] = doc.splitTextToSize(
      sanitizePdfText(
        `${L('Foco Anatomico', 'Anatomical Focus', 'Enfoque Anatomico')}: ${ex.target} | ${L('Estabilidade', 'Stability', 'Estabilidad')}: ${ex.stability} | ${L('Perfil', 'Profile', 'Perfil')}: ${ex.profile}`
      ),
      contentWidth - 8
    );

    const headerHeight = 10 + targetLines.length * 4 + (splitCue.length > 0 ? splitCue.length * 4.2 + 2.5 : 0);
    const safeSets = Math.max(0, Math.min(30, item.sets || 0));
    const totalSetRowsHeight = includeBlankLogBoxes ? safeSets * 6 + 3 : 2;
    const fullCardHeight = headerHeight + totalSetRowsHeight;

    // If the entire card fits on one page, draw it as a single card; otherwise paginate rows cleanly
    const fitsSinglePage = fullCardHeight <= pageHeight - 36;
    if (fitsSinglePage) {
      checkPageBreak(fullCardHeight + 4);
    } else {
      checkPageBreak(headerHeight + 16);
    }

    const startY = y;
    const drawCardHeader = (cardH: number) => {
      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(margin, startY, contentWidth, cardH, 2, 2, 'FD');

      // Right metadata first so we know exact width left for exercise name
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(14, 116, 144); // Cyan-700
      const metaRight = sanitizePdfText(
        `${muscleLabel.toUpperCase()} | ${item.sets} ${L('series', 'sets', 'series')} x ${cleanReps} reps | ${L('Descanso', 'Rest', 'Descanso')}: ${item.rest}s`
      );
      const metaWidth = Math.min(contentWidth * 0.52, doc.getTextWidth(metaRight));
      const fittedMeta = fitPdfLine(doc, metaRight, contentWidth * 0.52);
      doc.text(fittedMeta, pageWidth - margin - 4, startY + 6.5, { align: 'right' });

      // Index badge & Exercise Name constrained so it never overlaps right metadata
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      const maxTitleWidth = Math.max(40, contentWidth - metaWidth - 12);
      doc.text(
        fitPdfLine(doc, `${idx + 1}. ${cleanExName}`, maxTitleWidth),
        margin + 4,
        startY + 6.5
      );

      // Target fiber & stability
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(targetLines, margin + 4, startY + 11.5);

      let innerY = startY + 10 + targetLines.length * 4 + 1;

      if (splitCue.length > 0) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8);
        doc.setTextColor(5, 150, 105); // Emerald-600
        doc.text(splitCue, margin + 4, innerY);
        innerY += splitCue.length * 4.2 + 2;
      }
      return innerY;
    };

    if (fitsSinglePage) {
      let innerY = drawCardHeader(fullCardHeight);

      if (includeBlankLogBoxes) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(51, 65, 85);

        for (let s = 1; s <= safeSets; s++) {
          doc.setDrawColor(226, 232, 240);
          doc.line(margin + 4, innerY + 0.5, pageWidth - margin - 4, innerY + 0.5);
          doc.text(
            fitPdfLine(
              doc,
              `${L('Serie', 'Set', 'Serie')} #${s}:  ${L('Carga', 'Weight', 'Peso')}: _______ ${unit}  x  Reps: _______  |  RPE/RIR: _____  |  ( )W ( )T ( )F ( )D  |  [ ] OK`,
              contentWidth - 10
            ),
            margin + 5,
            innerY + 4.5
          );
          innerY += 6;
        }
      }

      y = startY + fullCardHeight + 4;
    } else {
      // Multi-page exercise: draw header box then paginated set rows
      drawCardHeader(headerHeight + 2);
      y = startY + headerHeight + 3;

      if (includeBlankLogBoxes) {
        for (let s = 1; s <= safeSets; s++) {
          checkPageBreak(7);
          doc.setFillColor(248, 250, 252);
          doc.setDrawColor(226, 232, 240);
          doc.rect(margin, y, contentWidth, 6, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(51, 65, 85);
          doc.text(
            fitPdfLine(
              doc,
              `${L('Serie', 'Set', 'Serie')} #${s}:  ${L('Carga', 'Weight', 'Peso')}: _______ ${unit}  x  Reps: _______  |  RPE/RIR: _____  |  ( )W ( )T ( )F ( )D  |  [ ] OK`,
              contentWidth - 10
            ),
            margin + 5,
            y + 4.2
          );
          y += 6;
        }
      }
      y += 4;
    }
  });

  // Footer
  checkPageBreak(18);
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y + 2, pageWidth - margin, y + 2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    fitPdfLine(
      doc,
      `${L('Anotacoes do Treino', 'Workout Notes', 'Notas del Entreno')}: ________________________________________________________________________________`,
      contentWidth
    ),
    margin,
    y + 8
  );
  doc.text(
    L(
      'Gerado por MeuTreino Pro - Periodizacao e Biomecanica Baseada em Evidencias.',
      'Generated by MeuTreino Pro - Evidence-Based Periodization & Biomechanics.',
      'Generado por MeuTreino Pro - Periodizacion y Biomecanica Basada en Evidencia.'
    ),
    margin,
    y + 14
  );

  const safeName = cleanRoutineName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`meutreino-ficha-${cleanLetter.toLowerCase()}-${safeName || 'treino'}.pdf`);
}

/**
 * Generates and downloads an elegant A4 PDF report for a completed workout session
 * (ideal for archiving progressive overload, PRs, and volume tonnage).
 */
export async function exportCompletedSessionToPDF(
  session: WorkoutSessionSummary,
  athleteName = 'Atleta'
): Promise<void> {
  const { jsPDF: JsPDFCtor } = await import('jspdf');
  const lang = getCurrentLanguage();
  const unit = getWeightUnit();
  const locale = getDateLocale(lang);
  const trMuscles = getTranslations(lang).muscles;
  const L = (pt: string, en: string, es: string) => pickLang(lang, pt, en, es);
  const doc = new JsPDFCtor({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const parsedSessionDate = new Date(session.date);
  const validSessionDate = !isNaN(parsedSessionDate.getTime()) ? parsedSessionDate : new Date();
  const formattedDate = sanitizePdfText(
    validSessionDate.toLocaleDateString(locale, {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  );

  const cleanAthlete = sanitizePdfText(athleteName) || L('Atleta', 'Athlete', 'Atleta');
  const cleanSplitName = sanitizePdfText(session.splitName) || L('Sessao de Treino', 'Workout Session', 'Sesion de Entreno');

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentWidth, 30, 3, 3, 'F');

  doc.setTextColor(16, 185, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(
    L(
      'MEUTREINO PRO | RELATORIO DE SESSAO CONCLUIDA',
      'MEUTREINO PRO | COMPLETED SESSION REPORT',
      'MEUTREINO PRO | REPORTE DE SESION COMPLETADA'
    ),
    margin + 5,
    y + 7
  );

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(fitPdfLine(doc, cleanSplitName, contentWidth - 10), margin + 5, y + 15);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    fitPdfLine(doc, `${L('Atleta', 'Athlete', 'Atleta')}: ${cleanAthlete} | ${L('Data', 'Date', 'Fecha')}: ${formattedDate}`, contentWidth - 10),
    margin + 5,
    y + 22
  );
  const completedExercises = Array.isArray(session.completedExercises) ? session.completedExercises : [];
  const isCondSession = isConditioningSession(session);
  const safeTotalVolKg = Number(session.totalVolumeLoadKg) || 0;
  const safeCondRounds =
    typeof session.totalSets === 'number' && Number.isFinite(session.totalSets) ? session.totalSets : 0;
  const headerStatsLine = isCondSession
    ? `${L('Duracao', 'Duration', 'Duracion')}: ${Math.max(1, Math.round(Number(session.durationMinutes) || 0))} min | ${L('Rounds / Blocos', 'Rounds / Blocks', 'Rondas / Bloques')}: ${safeCondRounds} | ${L('Modalidade', 'Modality', 'Modalidad')}: Cardio & HIIT`
    : `${L('Tonelagem Total', 'Total Tonnage', 'Tonelaje Total')}: ${Math.round(kgToDisplay(safeTotalVolKg, unit)).toLocaleString(locale)} ${unit} | ${L('Series Efetivas', 'Working Sets', 'Series Efectivas')}: ${Number(session.totalSets) || 0} | ${L('Exercicios', 'Exercises', 'Ejercicios')}: ${completedExercises.length}`;
  doc.text(fitPdfLine(doc, headerStatsLine, contentWidth - 10), margin + 5, y + 27);

  y += 36;

  if (session.notes && session.notes.trim().length > 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    const cleanNotes: string[] = doc.splitTextToSize(
      sanitizePdfText(session.notes.trim()),
      contentWidth - 8
    );
    const notesBoxHeight = 8 + cleanNotes.length * 4.2;
    checkPageBreak(notesBoxHeight + 4);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentWidth, notesBoxHeight, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      L('Observacoes da Sessao:', 'Session Notes:', 'Notas de la Sesion:'),
      margin + 4,
      y + 4.5
    );
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(15, 23, 42);
    doc.text(cleanNotes, margin + 4, y + 9.2);
    y += notesBoxHeight + 4;
  }

  // ============================================================================
  // GRÁFICO DE VOLUME TOTAL DA SESSÃO (com paginação segura para sessões longas)
  // ============================================================================
  if (completedExercises.length > 0 && !isCondSession) {
    const exerciseVolumes = completedExercises.map((ex, i) => {
      const sets = Array.isArray(ex?.sets) ? ex.sets : [];
      const workingSets = sets.filter((s) => s?.setType !== 'warmup');
      const vol = workingSets.reduce((acc, s) => acc + (Number(s?.weight) || 0) * (Number(s?.reps) || 0), 0);
      const rawMuscle = ex?.muscleKey
        ? trMuscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey] || ex?.muscleGroup
        : ex?.muscleGroup;
      return {
        index: i + 1,
        name: sanitizePdfText(ex?.name),
        muscleGroup: sanitizePdfText(rawMuscle),
        setsCount: workingSets.length,
        volumeKg: vol,
      };
    });

    const maxExVol = Math.max(...exerciseVolumes.map((e) => e.volumeKg), 1);
    const totalVol = Math.max(safeTotalVolKg, 1);
    const chartRowHeight = 7.5;
    const labelStartX = margin + 4;
    const barStartX = margin + 66;
    const maxBarWidth = contentWidth - 110;

    const drawChartHeader = (continued = false) => {
      checkPageBreak(22);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(148, 163, 184);
      doc.roundedRect(margin, y, contentWidth, 10, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(
        continued
          ? L('GRAFICO DE VOLUME DA SESSAO (CONT.)', 'SESSION VOLUME CHART (CONT.)', 'GRAFICO DE VOLUMEN DE SESION (CONT.)')
          : L('GRAFICO DE VOLUME TOTAL DA SESSAO', 'TOTAL SESSION VOLUME CHART', 'GRAFICO DE VOLUMEN TOTAL DE SESION'),
        margin + 4,
        y + 6.4
      );

      doc.setFontSize(8);
      doc.setTextColor(5, 150, 105);
      doc.text(
        `${L('Volume Total', 'Total Volume', 'Volumen Total')}: ${Math.round(kgToDisplay(safeTotalVolKg, unit)).toLocaleString(locale)} ${unit} (100%)`,
        pageWidth - margin - 4,
        y + 6.4,
        { align: 'right' }
      );
      y += 12;
    };

    drawChartHeader(false);

    exerciseVolumes.forEach((item, idx) => {
      if (y + chartRowHeight > pageHeight - 16) {
        doc.addPage();
        y = 16;
        drawChartHeader(true);
      }

      const ratio = item.volumeKg <= 0 ? 0 : Math.min(1, Math.max(0.04, item.volumeKg / maxExVol));
      const sharePct = safeTotalVolKg > 0 ? Math.round((item.volumeKg / totalVol) * 100) : 0;
      const barWidth = item.volumeKg <= 0 ? 0 : Math.max(3, ratio * maxBarWidth);

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, contentWidth, chartRowHeight, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      doc.text(fitPdfLine(doc, `${item.index}. ${item.name}`, 58), labelStartX, y + 4.8);

      // Bar Track Background
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(barStartX, y + 1.5, maxBarWidth, 4.5, 1.2, 1.2, 'F');

      // Filled Volume Bar (omitted when 0 kg bodyweight)
      if (barWidth > 0) {
        if (idx % 2 === 0) {
          doc.setFillColor(16, 185, 129);
        } else {
          doc.setFillColor(14, 165, 233);
        }
        doc.roundedRect(barStartX, y + 1.5, barWidth, 4.5, 1.2, 1.2, 'F');
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${Math.round(kgToDisplay(item.volumeKg, unit)).toLocaleString(locale)} ${unit} (${sharePct}%)`,
        pageWidth - margin - 4,
        y + 4.8,
        { align: 'right' }
      );

      y += chartRowHeight;
    });

    y += 6;
  }

  // Completed Exercises Breakdown (paginates gracefully even if an exercise has many sets)
  completedExercises.forEach((ex, idx) => {
    const exSets = Array.isArray(ex?.sets) ? ex.sets : [];
    const exCond = isConditioningExercise(ex);
    const condUnit = exCond ? getConditioningSetUnit(ex) : 's';
    const condRounds = exCond
      ? resolveConditioningRounds(ex, completedExercises.length === 1 ? session.totalSets : undefined)
      : 0;
    const cleanName = sanitizePdfText(ex?.name);
    const rawMuscle = ex?.muscleKey
      ? trMuscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey] || ex?.muscleGroup
      : ex?.muscleGroup;
    const cleanMuscle = sanitizePdfText(rawMuscle);
    const exVol = exCond
      ? 0
      : exSets.reduce(
          (acc, s) => (s?.setType === 'warmup' ? acc : acc + (Number(s?.weight) || 0) * (Number(s?.reps) || 0)),
          0
        );
    const fullBoxHeight = 14 + exSets.length * 6;
    const fitsSinglePage = fullBoxHeight <= pageHeight - 36;

    if (fitsSinglePage) {
      checkPageBreak(fullBoxHeight + 5);
    } else {
      checkPageBreak(24);
    }

    const drawExerciseHeader = (boxH: number) => {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(margin, y, contentWidth, boxH, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(14, 116, 144);
      const rightLabel = fitPdfLine(
        doc,
        exCond
          ? `${cleanMuscle} | ${
              session.durationMinutes
                ? `${session.durationMinutes} min`
                : `${condRounds} ${condRounds === 1 ? L('round', 'round', 'ronda') : L('rounds', 'rounds', 'rondas')}`
            }`
          : `${cleanMuscle} | ${L('Volume', 'Volume', 'Volumen')}: ${Math.round(kgToDisplay(exVol, unit)).toLocaleString(locale)} ${unit}`,
        contentWidth * 0.45
      );
      const rightW = doc.getTextWidth(rightLabel);
      doc.text(rightLabel, pageWidth - margin - 4, y + 6, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      const maxTitleW = Math.max(40, contentWidth - rightW - 12);
      doc.text(fitPdfLine(doc, `${idx + 1}. ${cleanName}`, maxTitleW), margin + 4, y + 6);
    };

    const formatSetRowText = (s: { weight?: number; reps?: number; setType?: string }, sIdx: number) => {
      const safeW = Number(s?.weight) || 0;
      const safeR = Number(s?.reps) || 0;
      if (exCond) {
        const isFreeCardio = ex?.exerciseId === 'conditioning_cardio';
        const leftText = isFreeCardio
          ? `${L('Bloco Cardio', 'Cardio Block', 'Bloque Cardio')} #${sIdx + 1}:   ${safeR} min`
          : `${L('Round', 'Round', 'Ronda')} #${sIdx + 1}:   ${safeR} ${condUnit === 'min' ? 'min' : 's'}`;
        const rightText = L('Cardio & HIIT', 'Cardio & HIIT', 'Cardio y HIIT');
        return { leftText, rightText };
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
      const leftText =
        safeW > 0
          ? `${setTag}${L('Serie', 'Set', 'Serie')} #${sIdx + 1}:   ${formatWeight(safeW, unit, { space: true })}  x  ${safeR} ${L('repeticoes', 'reps', 'repeticiones')}`
          : `${setTag}${L('Serie', 'Set', 'Serie')} #${sIdx + 1}:   ${safeR} ${L('repeticoes', 'reps', 'repeticiones')}`;
      const rightText = isWarmup
        ? L('Aquecimento', 'Warm-up', 'Calentamiento')
        : safeW > 0
        ? `${L('1RM Est.', 'Est. 1RM', '1RM Est.')}: ~${formatWeight(calculate1RM(safeW, safeR) || safeW, unit, { space: true })}   |   Vol: ${Math.round(kgToDisplay(safeW * safeR, unit)).toLocaleString(locale)} ${unit}`
        : L('Peso corporal', 'Bodyweight', 'Peso corporal');
      return { leftText, rightText };
    };

    if (fitsSinglePage) {
      drawExerciseHeader(fullBoxHeight);
      let setY = y + 11;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);

      exSets.forEach((s, sIdx) => {
        const { leftText, rightText } = formatSetRowText(s, sIdx);
        doc.setDrawColor(226, 232, 240);
        doc.line(margin + 4, setY, pageWidth - margin - 4, setY);
        doc.setTextColor(30, 41, 59);
        doc.text(leftText, margin + 6, setY + 4.2);
        doc.setTextColor(100, 116, 139);
        doc.text(rightText, pageWidth - margin - 6, setY + 4.2, { align: 'right' });
        setY += 6;
      });

      y += fullBoxHeight + 4;
    } else {
      drawExerciseHeader(10);
      y += 11;

      exSets.forEach((s, sIdx) => {
        checkPageBreak(7);
        const { leftText, rightText } = formatSetRowText(s, sIdx);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(margin, y, contentWidth, 6, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text(leftText, margin + 6, y + 4.2);
        doc.setTextColor(100, 116, 139);
        doc.text(rightText, pageWidth - margin - 6, y + 4.2, { align: 'right' });
        y += 6;
      });

      y += 4;
    }
  });

  // Footer
  checkPageBreak(12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    L(
      'Relatorio oficial exportado pelo MeuTreino Pro - Historico de Sobrecarga Progressiva.',
      'Official report exported by MeuTreino Pro - Progressive Overload History.',
      'Reporte oficial exportado por MeuTreino Pro - Historial de Sobrecarga Progresiva.'
    ),
    margin,
    y + 6
  );

  const dateSlug = `${validSessionDate.getFullYear()}-${String(validSessionDate.getMonth() + 1).padStart(2, '0')}-${String(validSessionDate.getDate()).padStart(2, '0')}`;
  doc.save(`meutreino-sessao-${dateSlug}.pdf`);
}
