/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutSessionSummary } from '../types/workout';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { getCurrentLanguage, getDateLocale, getTranslations, pickLang } from './i18n';
import { formatWeight, getWeightUnit, kgToDisplay } from './weightUnit';
import {
  formatConditioningSummaryLine,
  getConditioningSetUnit,
  isConditioningExercise,
  isConditioningSession,
  resolveConditioningRounds,
} from './conditioningFilter';
import { blobToDataUrl, releaseCanvasMemory } from './measurementPhotos';

// Helper to draw rounded rectangle with cross-browser fallback
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}

const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

function fitCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '...';
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}${ellipsis}`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}${ellipsis}`;
}

function drawFittedCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  weight: string,
  initialSizePx: number,
  minSizePx: number
) {
  let size = initialSizePx;
  ctx.font = `${weight} ${size}px ${FONT_STACK}`;
  while (size > minSizePx && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    ctx.font = `${weight} ${size}px ${FONT_STACK}`;
  }
  ctx.fillText(fitCanvasText(ctx, text, maxWidth), x, y);
}

export interface WorkoutCardOptions {
  format?: 'story' | 'post';
  prsCount?: number;
  durationMinutes?: number;
}

/**
 * Generates a high-resolution, social-ready image card for the workout session.
 * Supports 9:16 Instagram Story (1080x1920) and Feed Post formats with Total Volume (kg),
 * PRs Broken, Workout Duration, and the MeuTreino PRO official badge.
 */
export async function generateWorkoutCardImage(
  session: WorkoutSessionSummary,
  athleteName: string,
  options: WorkoutCardOptions = {}
): Promise<{ blob: Blob; dataUrl: string; file: File }> {
  const format = options.format || 'story';
  const lang = getCurrentLanguage();
  const locale = getDateLocale(lang);
  const trMuscles = getTranslations(lang).muscles;
  const L = (pt: string, en: string, es: string) => pickLang(lang, pt, en, es);
  const unit = getWeightUnit();
  const prsCount = options.prsCount ?? 0;
  const isCondSession = isConditioningSession(session);
  const rawDuration = options.durationMinutes ?? session.durationMinutes;
  const estimatedDuration =
    typeof rawDuration === 'number' && Number.isFinite(rawDuration) && rawDuration > 0
      ? Math.round(rawDuration)
      : isCondSession
      ? 10
      : Math.max(15, Math.round((session.totalSets || 0) * 2.5));

  const canvas = document.createElement('canvas');
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context not supported');
    }

  const width = 1080;

  // Calculate height dynamically based on format (1920px for 9:16 Story)
  const baseHeaderHeight = 460;
  const notesHeight = session.notes ? 90 : 0;
  const exerciseRowHeight = 96;
  const exerciseCount = Math.min(session.completedExercises.length, format === 'story' ? 9 : 8);
  const footerHeight = 160;
  const computedHeight = baseHeaderHeight + notesHeight + exerciseCount * exerciseRowHeight + footerHeight;
  const totalHeight = format === 'story' ? Math.max(1920, computedHeight) : Math.max(1080, computedHeight);

  canvas.width = width;
  canvas.height = totalHeight;

  // 1. Deep luxury athletic background
  const bgGradient = ctx.createLinearGradient(0, 0, width, totalHeight);
  bgGradient.addColorStop(0, '#070c18');
  bgGradient.addColorStop(0.5, '#04070f');
  bgGradient.addColorStop(1, '#000000');
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, totalHeight);

  // Radial glow accents
  const glow1 = ctx.createRadialGradient(220, 180, 20, 220, 180, 520);
  glow1.addColorStop(0, 'rgba(16, 185, 129, 0.20)'); // emerald
  glow1.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, width, totalHeight);

  const glow2 = ctx.createRadialGradient(width - 180, 380, 20, width - 180, 380, 520);
  glow2.addColorStop(0, 'rgba(245, 158, 11, 0.16)'); // gold
  glow2.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, width, totalHeight);

  // Outer border frame
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.22)';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, 28, 28, width - 56, totalHeight - 56, 42);
  ctx.stroke();

  // 2. Official MeuTreino PRO Seal Banner
  const brandY = 82;
  ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
  drawRoundedRect(ctx, 64, brandY - 30, 310, 44, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = '900 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.textAlign = 'left';
  ctx.fillText(L('⚡ SELO MEUTREINO PRO', '⚡ MEUTREINO PRO SEAL', '⚡ SELLO MEUTREINO PRO'), 84, brandY - 1);

  // Date on the right
  const parsedDate = new Date(session.date);
  const dateFormatted = !Number.isNaN(parsedDate.getTime())
    ? parsedDate.toLocaleDateString(locale, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : L('Sessão registrada', 'Logged session', 'Sesión registrada');
  ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  ctx.fillText(`📅 ${dateFormatted}`, width - 64, brandY - 2);

  // Divider line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(64, brandY + 28);
  ctx.lineTo(width - 64, brandY + 28);
  ctx.stroke();

  // 3. Trophy & Athlete Headline
  const heroY = 150;

  // Split badge pill (dinamicamente ajustado ao texto para evitar overflow)
  ctx.font = '700 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const maxSplitPillWidth = width - 128;
  const maxSplitTextWidth = maxSplitPillWidth - 36;
  let splitBadgeText = `${L('DIVISÃO', 'SPLIT', 'DIVISIÓN')}: ${session.splitName || L('Treino', 'Workout', 'Entreno')}`;
  if (ctx.measureText(splitBadgeText).width > maxSplitTextWidth) {
    while (splitBadgeText.length > 10 && ctx.measureText(`${splitBadgeText}...`).width > maxSplitTextWidth) {
      splitBadgeText = splitBadgeText.slice(0, -1);
    }
    splitBadgeText = `${splitBadgeText}...`;
  }
  const splitPillWidth = Math.max(
    210,
    Math.min(maxSplitPillWidth, Math.ceil(ctx.measureText(splitBadgeText).width) + 36)
  );

  ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
  drawRoundedRect(ctx, 64, heroY, splitPillWidth, 36, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.textAlign = 'center';
  ctx.fillText(splitBadgeText, 64 + splitPillWidth / 2, heroY + 23);

  // Celebration Title
  ctx.textAlign = 'left';
  ctx.font = '900 42px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  
  // Gold gradient for text
  const goldGrad = ctx.createLinearGradient(64, heroY + 80, 500, heroY + 80);
  goldGrad.addColorStop(0, '#fef08a');
  goldGrad.addColorStop(1, '#f59e0b');
  ctx.fillStyle = goldGrad;
  ctx.fillText(L('🏆 TREINO CONCLUÍDO!', '🏆 WORKOUT COMPLETE!', '🏆 ¡ENTRENO COMPLETADO!'), 64, heroY + 80);

  // Athlete name (auto-fit width)
  ctx.fillStyle = '#e2e8f0';
  drawFittedCanvasText(ctx, `${L('Atleta', 'Athlete', 'Atleta')}: ${athleteName}`, 64, heroY + 118, width - 128, '700', 24, 17);

  // 4. Four Big KPI Blocks (Volume Movido, PRs Batidos, Duração do Treino, Séries/Carga)
  const kpiY = heroY + 150;
  const kpiWidth = (width - 128 - 42) / 4;
  const kpiHeight = 118;

  // Max load calculation (strictly working sets; ignores conditioning & warmup sets)
  let maxWeight = 0;
  if (!isCondSession) {
    session.completedExercises.forEach((ex) => {
      if (isConditioningExercise(ex)) return;
      ex.sets
        .filter((s) => s.setType !== 'warmup')
        .forEach((s) => {
          if (s.weight > maxWeight) maxWeight = s.weight;
        });
    });
  }

  const kpis = isCondSession
    ? [
        {
          label: L('DURAÇÃO', 'DURATION', 'DURACIÓN'),
          value: `${estimatedDuration} min`,
          sub: L('Tempo Total', 'Total Time', 'Tiempo Total'),
          accent: '#10b981',
          bg: 'rgba(16, 185, 129, 0.10)',
          border: 'rgba(16, 185, 129, 0.32)',
        },
        {
          label: L('ROUNDS / BLOCOS', 'ROUNDS / BLOCKS', 'RONDAS / BLOQUES'),
          value: `${typeof session.totalSets === 'number' && Number.isFinite(session.totalSets) ? session.totalSets : 0}x`,
          sub:
            (typeof session.totalSets === 'number' && Number.isFinite(session.totalSets) ? session.totalSets : 0) === 1
              ? L('Bloco Concluído', 'Block Completed', 'Bloque Completado')
              : L('Rounds Concluídos', 'Rounds Completed', 'Rondas Completadas'),
          accent: '#f59e0b',
          bg: 'rgba(245, 158, 11, 0.10)',
          border: 'rgba(245, 158, 11, 0.35)',
        },
        {
          label: L('MODALIDADE', 'MODALITY', 'MODALIDAD'),
          value: 'HIIT / Cardio',
          sub: L('Condicionamento', 'Conditioning', 'Acondicionamiento'),
          accent: '#38bdf8',
          bg: 'rgba(56, 189, 248, 0.10)',
          border: 'rgba(56, 189, 248, 0.32)',
        },
        {
          label: L('STATUS', 'STATUS', 'ESTADO'),
          value: '100% 🔥',
          sub: L('Sessão Concluída', 'Session Complete', 'Sesión Completada'),
          accent: '#c084fc',
          bg: 'rgba(192, 132, 252, 0.10)',
          border: 'rgba(192, 132, 252, 0.30)',
        },
      ]
    : [
        {
          label: L('VOLUME MOVIDO', 'VOLUME MOVED', 'VOLUMEN MOVIDO'),
          value: `${Math.round(kgToDisplay(session.totalVolumeLoadKg, unit)).toLocaleString(locale)} ${unit}`,
          sub: L('Tonelagem Total', 'Total Tonnage', 'Tonelaje Total'),
          accent: '#10b981', // emerald
          bg: 'rgba(16, 185, 129, 0.10)',
          border: 'rgba(16, 185, 129, 0.32)',
        },
        {
          label: L('PRs BATIDOS', 'PRs BROKEN', 'PRs SUPERADOS'),
          value: prsCount > 0 ? `${prsCount} PR${prsCount > 1 ? 's' : ''} 🔥` : `${session.totalSets} ${L('séries', 'sets', 'series')}`,
          sub: prsCount > 0 ? L('Recordes Superados', 'Records Broken', 'Récords Superados') : L('100% Concluído', '100% Completed', '100% Completado'),
          accent: '#f59e0b', // gold/amber
          bg: 'rgba(245, 158, 11, 0.10)',
          border: 'rgba(245, 158, 11, 0.35)',
        },
        {
          label: L('DURAÇÃO', 'DURATION', 'DURACIÓN'),
          value: `${estimatedDuration} min`,
          sub: L('Tempo de Sessão', 'Session Time', 'Tiempo de Sesión'),
          accent: '#38bdf8', // sky
          bg: 'rgba(56, 189, 248, 0.10)',
          border: 'rgba(56, 189, 248, 0.32)',
        },
        {
          label: L('PICO / SÉRIES', 'PEAK / SETS', 'PICO / SERIES'),
          value: maxWeight > 0 ? formatWeight(maxWeight, unit, { space: true }) : `${session.totalSets}x`,
          sub: `${session.totalSets} ${L('séries válidas', 'working sets', 'series válidas')}`,
          accent: '#c084fc', // purple
          bg: 'rgba(192, 132, 252, 0.10)',
          border: 'rgba(192, 132, 252, 0.30)',
        },
      ];

  kpis.forEach((kpi, idx) => {
    const kX = 64 + idx * (kpiWidth + 14);
    // Box
    ctx.fillStyle = kpi.bg;
    drawRoundedRect(ctx, kX, kpiY, kpiWidth, kpiHeight, 20);
    ctx.fill();
    ctx.strokeStyle = kpi.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Label
    ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.fillText(kpi.label, kX + 18, kpiY + 30);

    // Value (shrinks font cleanly for large tonnage values like 125.450 kg)
    ctx.fillStyle = kpi.accent;
    drawFittedCanvasText(ctx, kpi.value, kX + 18, kpiY + 68, kpiWidth - 32, '900', 25, 16);

    // Sub
    ctx.font = `600 12px ${FONT_STACK}`;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(fitCanvasText(ctx, kpi.sub, kpiWidth - 32), kX + 18, kpiY + 94);
  });

  // 5. Session Notes (if present)
  let currentY = kpiY + kpiHeight + 32;
  if (session.notes) {
    ctx.fillStyle = 'rgba(168, 85, 247, 0.07)';
    drawRoundedRect(ctx, 64, currentY, width - 128, 68, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = '#c084fc';
    ctx.textAlign = 'left';
    ctx.fillText(L('📝 NOTAS DA SESSÃO:', '📝 SESSION NOTES:', '📝 NOTAS DE LA SESIÓN:'), 88, currentY + 28);

    ctx.font = `italic 500 15px ${FONT_STACK}`;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(fitCanvasText(ctx, `"${session.notes.trim()}"`, width - 176), 88, currentY + 50);

    currentY += 88;
  }

  // 6. Exercises Highlights Section Header
  ctx.font = '800 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.textAlign = 'left';
  ctx.fillText(
    isCondSession
      ? L('⚡ RESUMO DO CONDICIONAMENTO & BLOCOS', '⚡ CONDITIONING & INTERVAL SUMMARY', '⚡ RESUMEN DE ACONDICIONAMIENTO Y BLOQUES')
      : L('📋 PERFORMANCE POR EXERCÍCIO & TOP SETS', '📋 EXERCISE PERFORMANCE & TOP SETS', '📋 RENDIMIENTO POR EJERCICIO Y TOP SETS'),
    64,
    currentY
  );

  currentY += 20;

  // 7. Exercise Rows
  const maxExercises = Math.min(session.completedExercises.length, format === 'story' ? 9 : 8);
  for (let i = 0; i < maxExercises; i++) {
    const ex = session.completedExercises[i];
    const exCond = isConditioningExercise(ex);
    const localizedMuscle = ex.muscleKey
      ? trMuscles[ex.muscleKey] || MUSCLE_NAMES[ex.muscleKey] || ex.muscleGroup
      : ex.muscleGroup;
    const rowY = currentY + i * exerciseRowHeight;

    // Background card for exercise
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    drawRoundedRect(ctx, 64, rowY, width - 128, 78, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Exercise Name & Muscle Group (clamped strictly left of the right pill)
    const maxExTextWidth = width - 128 - 270;
    ctx.textAlign = 'left';
    ctx.font = `700 18px ${FONT_STACK}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fitCanvasText(ctx, `${i + 1}. ${ex.name}`, maxExTextWidth), 86, rowY + 33);

    if (exCond) {
      const condRounds = resolveConditioningRounds(
        ex,
        session.completedExercises.length === 1 ? session.totalSets : undefined
      );
      const condSummary = formatConditioningSummaryLine(ex, {
        durationMinutes: session.durationMinutes,
        totalRounds: session.completedExercises.length === 1 ? session.totalSets : undefined,
        roundSingular: L('round', 'round', 'ronda'),
        roundPlural: L('rounds', 'rounds', 'rondas'),
        cardioLabel: L('Cardio contínuo', 'Steady cardio', 'Cardio continuo'),
      });
      const condUnit = getConditioningSetUnit(ex);
      const firstVal = Number(ex.sets[0]?.reps) || 0;
      const condPillText =
        session.durationMinutes && session.durationMinutes > 0
          ? `⚡ ${session.durationMinutes} min`
          : firstVal > 0 && condRounds > 0
          ? `⚡ ${condRounds}×${firstVal}${condUnit}`
          : `⚡ ${condRounds} ${condRounds === 1 ? L('round', 'round', 'ronda') : L('rounds', 'rounds', 'rondas')}`;

      ctx.font = `500 13px ${FONT_STACK}`;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(
        fitCanvasText(ctx, `${localizedMuscle} • ${condSummary}`, maxExTextWidth),
        86,
        rowY + 57
      );

      const pillWidth = 230;
      const pillX = width - 64 - pillWidth - 20;
      const pillY = rowY + 19;

      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      drawRoundedRect(ctx, pillX, pillY, pillWidth, 40, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#38bdf8';
      drawFittedCanvasText(
        ctx,
        condPillText,
        pillX + pillWidth / 2,
        pillY + 25,
        pillWidth - 20,
        '700',
        14,
        11
      );
      continue;
    }

    const workingSets = ex.sets.filter((s) => s.setType !== 'warmup');

    ctx.font = `500 13px ${FONT_STACK}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      fitCanvasText(
        ctx,
        workingSets.length > 0
          ? `${localizedMuscle} • ${workingSets.length} ${L('séries', 'sets', 'series')}`
          : `${localizedMuscle} • ${ex.sets.length} ${L('aquec.', 'warm-up', 'calent.')}`,
        maxExTextWidth
      ),
      86,
      rowY + 57
    );

    // Find top set strictly among working sets (highest weight, tie-breaking by highest reps)
    let topSet = workingSets[0];
    workingSets.forEach((s) => {
      if (
        !topSet ||
        s.weight > topSet.weight ||
        (s.weight === topSet.weight && s.reps > topSet.reps)
      ) {
        topSet = s;
      }
    });

    // Top Set Pill on the right
    if (topSet) {
      const pillWidth = 230;
      const pillX = width - 64 - pillWidth - 20;
      const pillY = rowY + 19;

      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      drawRoundedRect(ctx, pillX, pillY, pillWidth, 40, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.38)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#fbbf24';
      const topLabel =
        topSet.weight > 0
          ? `⭐ TOP: ${formatWeight(topSet.weight, unit)} × ${topSet.reps}`
          : `⭐ TOP: ${topSet.reps} reps`;
      drawFittedCanvasText(
        ctx,
        topLabel,
        pillX + pillWidth / 2,
        pillY + 25,
        pillWidth - 20,
        '700',
        14,
        11
      );
    }
  }

  // If there are more exercises than maxExercises, note it
  if (session.completedExercises.length > maxExercises) {
    const extra = session.completedExercises.length - maxExercises;
    ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText(
      L(
        `+ ${extra} outro(s) exercício(s) concluído(s)`,
        `+ ${extra} more completed exercise(s)`,
        `+ ${extra} ejercicio(s) completado(s) más`
      ),
      width / 2,
      currentY + maxExercises * exerciseRowHeight + 16
    );
  }

  // 8. Official MeuTreino PRO Stamp & Footer Signature
  const footerY = totalHeight - 85;
  ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
  drawRoundedRect(ctx, width / 2 - 220, footerY - 34, 440, 48, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.40)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '900 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.fillText(L('⚡ MEUTREINO PRO • ATLETA VERIFICADO', '⚡ MEUTREINO PRO • VERIFIED ATHLETE', '⚡ MEUTREINO PRO • ATLETA VERIFICADO'), width / 2, footerY - 4);

  ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.fillText(
    L(
      'Hipertrofia Individualizada • Sobrecarga Progressiva & Ciência',
      'Individualized Hypertrophy • Progressive Overload & Science',
      'Hipertrofia Individualizada • Sobrecarga Progresiva y Ciencia'
    ),
    width / 2,
    footerY + 32
  );

    // Exporta uma única vez via toBlob e libera imediatamente a memória de GPU do canvas
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (!b) {
          reject(new Error('Falha ao gerar imagem do treino no Canvas.'));
          return;
        }
        resolve(b);
      }, 'image/png', 0.95);
    });
    releaseCanvasMemory(canvas);

    const dataUrl = await blobToDataUrl(blob);
    const safeAthlete = athleteName.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'atleta';
    const file = new File([blob], `meutreino_pro_${safeAthlete}_${Date.now()}.png`, {
      type: 'image/png',
    });
    return { blob, dataUrl, file };
  } finally {
    releaseCanvasMemory(canvas);
  }
}
