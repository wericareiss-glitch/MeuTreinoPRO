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
import { MUSCLE_NAMES } from '../data/exerciseDatabase';
import { calculate1RM } from './storage';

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
  const {
    includeBiomechanicalCues = true,
    includeBlankLogBoxes = true,
    athleteName = user?.name || 'Atleta',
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

  const cleanAthlete = sanitizePdfText(athleteName) || 'Atleta';
  const cleanLetter = sanitizePdfText(routine.letter) || 'A';
  const cleanRoutineName = sanitizePdfText(routine.name) || `Treino ${cleanLetter}`;

  // Header Banner
  doc.setFillColor(15, 23, 42); // Slate-900
  doc.roundedRect(margin, y, contentWidth, 28, 3, 3, 'F');

  doc.setTextColor(16, 185, 129); // Emerald-500
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('MEUTREINO PRO | FICHA CIENTIFICA DE HIPERTROFIA', margin + 5, y + 7);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(
    fitPdfLine(doc, `Treino ${cleanLetter}: ${cleanRoutineName}`, contentWidth - 10),
    margin + 5,
    y + 15
  );

  doc.setTextColor(148, 163, 184); // Slate-400
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const dateStr = new Date().toLocaleDateString('pt-BR');
  doc.text(
    fitPdfLine(
      doc,
      `Atleta: ${cleanAthlete} | Series Totais: ${routine.totalSets} | Duracao Est.: ~${routine.estimatedMinutes} min | Data: ____/____/202__ (${dateStr})`,
      contentWidth - 10
    ),
    margin + 5,
    y + 23
  );

  y += 34;

  // Muscle Groups Summary Bar (wrapped safely across lines if long)
  const musclesText = sanitizePdfText(
    routine.muscleGroups.map((m) => MUSCLE_NAMES[m] || m).join(' | ')
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const muscleLines: string[] = doc.splitTextToSize(
    `Musculos Alvo da Sessao: ${musclesText}`,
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
    const muscleLabel = sanitizePdfText(MUSCLE_NAMES[item.muscleKey] || item.muscleKey);
    const cleanExName = sanitizePdfText(ex.name);
    const cleanReps = sanitizePdfText(item.reps);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    const splitCue: string[] =
      includeBiomechanicalCues && ex.cue
        ? doc.splitTextToSize(
            sanitizePdfText(`Dica de Execucao: "${ex.cue}"`),
            contentWidth - 8
          )
        : [];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const targetLines: string[] = doc.splitTextToSize(
      sanitizePdfText(
        `Foco Anatomico: ${ex.target} | Estabilidade: ${ex.stability} | Perfil: ${ex.profile}`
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
        `${muscleLabel.toUpperCase()} | ${item.sets} series x ${cleanReps} reps | Descanso: ${item.rest}s`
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
              `Serie #${s}:  Carga: _______ kg  x  Reps: _______  |  RPE/RIR: _____  |  ( )W ( )T ( )F ( )D  |  [ ] OK`,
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
              `Serie #${s}:  Carga: _______ kg  x  Reps: _______  |  RPE/RIR: _____  |  ( )W ( )T ( )F ( )D  |  [ ] OK`,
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
      'Anotacoes do Treino: ________________________________________________________________________________',
      contentWidth
    ),
    margin,
    y + 8
  );
  doc.text(
    'Gerado por MeuTreino Pro - Periodizacao e Biomecanica Baseada em Evidencias.',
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
    validSessionDate.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  );

  const cleanAthlete = sanitizePdfText(athleteName) || 'Atleta';
  const cleanSplitName = sanitizePdfText(session.splitName) || 'Sessao de Treino';

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentWidth, 30, 3, 3, 'F');

  doc.setTextColor(16, 185, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('MEUTREINO PRO | RELATORIO DE SESSAO CONCLUIDA', margin + 5, y + 7);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(fitPdfLine(doc, cleanSplitName, contentWidth - 10), margin + 5, y + 15);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    fitPdfLine(doc, `Atleta: ${cleanAthlete} | Data: ${formattedDate}`, contentWidth - 10),
    margin + 5,
    y + 22
  );
  doc.text(
    fitPdfLine(
      doc,
      `Tonelagem Total: ${session.totalVolumeLoadKg.toLocaleString('pt-BR')} kg | Series Efetivas: ${session.totalSets} series | Exercicios: ${session.completedExercises.length}`,
      contentWidth - 10
    ),
    margin + 5,
    y + 27
  );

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
    doc.text('Observacoes da Sessao:', margin + 4, y + 4.5);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(15, 23, 42);
    doc.text(cleanNotes, margin + 4, y + 9.2);
    y += notesBoxHeight + 4;
  }

  // ============================================================================
  // GRÁFICO DE VOLUME TOTAL DA SESSÃO (com paginação segura para sessões longas)
  // ============================================================================
  if (session.completedExercises.length > 0) {
    const exerciseVolumes = session.completedExercises.map((ex, i) => {
      const vol = ex.sets.reduce((acc, s) => acc + (s.weight || 0) * (s.reps || 0), 0);
      return {
        index: i + 1,
        name: sanitizePdfText(ex.name),
        muscleGroup: sanitizePdfText(ex.muscleGroup),
        setsCount: ex.sets.length,
        volumeKg: vol,
      };
    });

    const maxExVol = Math.max(...exerciseVolumes.map((e) => e.volumeKg), 1);
    const totalVol = Math.max(session.totalVolumeLoadKg, 1);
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
          ? 'GRAFICO DE VOLUME DA SESSAO (CONT.)'
          : 'GRAFICO DE VOLUME TOTAL DA SESSAO',
        margin + 4,
        y + 6.4
      );

      doc.setFontSize(8);
      doc.setTextColor(5, 150, 105);
      doc.text(
        `Volume Total: ${session.totalVolumeLoadKg.toLocaleString('pt-BR')} kg (100%)`,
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

      const ratio = Math.min(1, Math.max(0.04, item.volumeKg / maxExVol));
      const sharePct = Math.round((item.volumeKg / totalVol) * 100);
      const barWidth = Math.max(3, ratio * maxBarWidth);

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

      // Filled Volume Bar
      if (idx % 2 === 0) {
        doc.setFillColor(16, 185, 129);
      } else {
        doc.setFillColor(14, 165, 233);
      }
      doc.roundedRect(barStartX, y + 1.5, barWidth, 4.5, 1.2, 1.2, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${item.volumeKg.toLocaleString('pt-BR')} kg (${sharePct}%)`,
        pageWidth - margin - 4,
        y + 4.8,
        { align: 'right' }
      );

      y += chartRowHeight;
    });

    y += 6;
  }

  // Completed Exercises Breakdown (paginates gracefully even if an exercise has many sets)
  session.completedExercises.forEach((ex, idx) => {
    const cleanName = sanitizePdfText(ex.name);
    const cleanMuscle = sanitizePdfText(ex.muscleGroup);
    const exVol = ex.sets.reduce((acc, s) => acc + (s.weight || 0) * (s.reps || 0), 0);
    const fullBoxHeight = 14 + ex.sets.length * 6;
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
        `${cleanMuscle} | Volume: ${exVol.toLocaleString('pt-BR')} kg`,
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

    if (fitsSinglePage) {
      drawExerciseHeader(fullBoxHeight);
      let setY = y + 11;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);

      ex.sets.forEach((s, sIdx) => {
        const est1RM = calculate1RM(s.weight.toString(), s.reps.toString());
        doc.setDrawColor(226, 232, 240);
        doc.line(margin + 4, setY, pageWidth - margin - 4, setY);
        doc.setTextColor(30, 41, 59);
        doc.text(
          `Serie #${sIdx + 1}:   ${s.weight} kg  x  ${s.reps} repeticoes`,
          margin + 6,
          setY + 4.2
        );
        doc.setTextColor(100, 116, 139);
        doc.text(
          `1RM Est.: ~${est1RM || s.weight} kg   |   Vol: ${(s.weight * s.reps).toLocaleString('pt-BR')} kg`,
          pageWidth - margin - 6,
          setY + 4.2,
          { align: 'right' }
        );
        setY += 6;
      });

      y += fullBoxHeight + 4;
    } else {
      drawExerciseHeader(10);
      y += 11;

      ex.sets.forEach((s, sIdx) => {
        checkPageBreak(7);
        const est1RM = calculate1RM(s.weight.toString(), s.reps.toString());
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(margin, y, contentWidth, 6, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text(
          `Serie #${sIdx + 1}:   ${s.weight} kg  x  ${s.reps} repeticoes`,
          margin + 6,
          y + 4.2
        );
        doc.setTextColor(100, 116, 139);
        doc.text(
          `1RM Est.: ~${est1RM || s.weight} kg   |   Vol: ${(s.weight * s.reps).toLocaleString('pt-BR')} kg`,
          pageWidth - margin - 6,
          y + 4.2,
          { align: 'right' }
        );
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
    'Relatorio oficial exportado pelo MeuTreino Pro - Historico de Sobrecarga Progressiva.',
    margin,
    y + 6
  );

  const dateSlug = `${validSessionDate.getFullYear()}-${String(validSessionDate.getMonth() + 1).padStart(2, '0')}-${String(validSessionDate.getDate()).padStart(2, '0')}`;
  doc.save(`meutreino-sessao-${dateSlug}.pdf`);
}
