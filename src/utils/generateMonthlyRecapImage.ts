/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MonthlyRecapData } from './monthlyRecap';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { getCurrentLanguage, getDateLocale, getTranslations, pickLang } from './i18n';
import {
  formatTonnage,
  formatWeight,
  formatWeightDelta,
  getWeightUnit,
  kgToDisplay,
} from './weightUnit';
import { blobToDataUrl, releaseCanvasMemory } from './measurementPhotos';

const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const MONO_STACK = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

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

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}...`;
}

/**
 * Gera um card PNG em alta resolução (1080×1350, proporção 4:5 ideal para Instagram/WhatsApp)
 * com a retrospectiva mensal do atleta.
 */
export async function generateMonthlyRecapImage(
  recap: MonthlyRecapData,
  athleteName: string
): Promise<{ blob: Blob; dataUrl: string; file: File }> {
  const lang = getCurrentLanguage();
  const locale = getDateLocale(lang);
  const trMuscles = getTranslations(lang).muscles;
  const L = (pt: string, en: string, es: string) => pickLang(lang, pt, en, es);
  const unit = getWeightUnit();

  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  try {
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context not supported');
    }

  // 1. Fundo escuro atlético
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#070d1b');
  bg.addColorStop(0.55, '#050812');
  bg.addColorStop(1, '#02040a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const glow1 = ctx.createRadialGradient(200, 220, 30, 200, 220, 560);
  glow1.addColorStop(0, 'rgba(16, 185, 129, 0.22)');
  glow1.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, width, height);

  const glow2 = ctx.createRadialGradient(width - 160, 1020, 30, width - 160, 1020, 520);
  glow2.addColorStop(0, 'rgba(245, 158, 11, 0.14)');
  glow2.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, width, height);

  // Moldura sutil
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.24)';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, 32, 32, width - 64, height - 64, 40);
  ctx.stroke();

  const padX = 76;

  // 2. Cabeçalho: Marca + Mês
  const monthDate = new Date(recap.year, recap.month, 1);
  const rawMonthTitle = monthDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const monthTitle = rawMonthTitle.charAt(0).toUpperCase() + rawMonthTitle.slice(1);

  ctx.fillStyle = '#34d399';
  ctx.font = `700 24px ${FONT_STACK}`;
  ctx.fillText(L('RESUMO DO MÊS', 'MONTHLY RECAP', 'RESUMEN DEL MES'), padX, 118);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 56px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, monthTitle, width - padX * 2), padX, 184);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 26px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, athleteName || 'Atleta', width - padX * 2), padX, 226);

  // 3. Bloco Hero de Tonelagem + Comparação divertida
  const heroY = 274;
  const heroH = 264;
  ctx.fillStyle = 'rgba(14, 22, 40, 0.92)';
  drawRoundedRect(ctx, padX, heroY, width - padX * 2, heroH, 30);
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.32)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 24px ${FONT_STACK}`;
  ctx.fillText(L('Tonelagem Total Movida', 'Total Tonnage Lifted', 'Tonelaje Total Movido'), padX + 40, heroY + 58);

  const displayTonnageExact = Math.round(kgToDisplay(recap.totalTonnageKg, unit));
  const formattedTonnage =
    unit === 'lb'
      ? formatTonnage(recap.totalTonnageKg, 'lb')
      : recap.totalTonnageKg >= 1000
      ? `${(recap.totalTonnageKg / 1000).toFixed(1).replace('.', lang === 'en' ? '.' : ',')} t`
      : `${recap.totalTonnageKg.toLocaleString(locale)} kg`;

  ctx.fillStyle = '#34d399';
  ctx.font = `800 84px ${MONO_STACK}`;
  ctx.fillText(formattedTonnage, padX + 40, heroY + 150);

  if (displayTonnageExact >= 1000) {
    ctx.fillStyle = '#64748b';
    ctx.font = `600 24px ${MONO_STACK}`;
    ctx.fillText(`${displayTonnageExact.toLocaleString(locale)} ${unit}`, padX + 40, heroY + 188);
  }

  ctx.fillStyle = '#e2e8f0';
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.fillText(fitText(ctx, recap.tonnageComparison.headline, width - padX * 2 - 80), padX + 40, heroY + 234);

  // 4. Grade 2×2 de KPIs
  const gridY = heroY + heroH + 30;
  const gap = 24;
  const cardW = (width - padX * 2 - gap) / 2;
  const cardH = 156;

  const kpiCards = [
    {
      label: L('Treinos Concluídos', 'Completed Workouts', 'Entrenos Completados'),
      value: String(recap.workoutsCount),
      sub: `${recap.activeDaysCount} ${L('dias ativos', 'active days', 'días activos')}`,
      accent: '#ffffff',
    },
    {
      label: L('Consistência', 'Consistency', 'Consistencia'),
      value: `${recap.consistencyPct}%`,
      sub: `${recap.workoutsCount}/${recap.targetWorkoutsInMonth} ${L('meta mensal', 'monthly target', 'meta mensual')}`,
      accent: '#34d399',
    },
    {
      label: L('Recordes Batidos', 'PRs Broken', 'Récords Batidos'),
      value: String(recap.prsCount),
      sub: recap.prsCount > 0 ? L('novas marcas no mês', 'new milestones', 'nuevas marcas') : L('base sólida construída', 'solid base built', 'base sólida'),
      accent: '#fbbf24',
    },
    {
      label: L('Séries Efetivas', 'Working Sets', 'Series Efectivas'),
      value: recap.totalSets.toLocaleString(locale),
      sub: `${Math.floor(recap.totalMinutes / 60)}h ${recap.totalMinutes % 60}m ${L('em treino', 'training', 'entrenando')}`,
      accent: '#38bdf8',
    },
  ];

  kpiCards.forEach((card, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = padX + col * (cardW + gap);
    const y = gridY + row * (cardH + gap);

    ctx.fillStyle = 'rgba(14, 22, 40, 0.88)';
    drawRoundedRect(ctx, x, y, cardW, cardH, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 22px ${FONT_STACK}`;
    ctx.fillText(card.label, x + 28, y + 44);

    ctx.fillStyle = card.accent;
    ctx.font = `800 50px ${MONO_STACK}`;
    ctx.fillText(card.value, x + 28, y + 104);

    ctx.fillStyle = '#64748b';
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.fillText(fitText(ctx, card.sub, cardW - 56), x + 28, y + 136);
  });

  // 5. Destaques: Exercício que mais evoluiu + Músculo mais treinado
  const highlightsY = gridY + cardH * 2 + gap + 30;
  const highlightsH = 264;
  ctx.fillStyle = 'rgba(14, 22, 40, 0.9)';
  drawRoundedRect(ctx, padX, highlightsY, width - padX * 2, highlightsH, 28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.75)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  let cursorY = highlightsY + 54;
  ctx.fillStyle = '#34d399';
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.fillText(L('MAIOR EVOLUÇÃO DO MÊS', 'TOP PROGRESSING EXERCISE', 'MAYOR EVOLUCIÓN DEL MES'), padX + 36, cursorY);

  cursorY += 46;
  if (recap.topEvolvingExercise) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 34px ${FONT_STACK}`;
    ctx.fillText(fitText(ctx, recap.topEvolvingExercise.name, width - padX * 2 - 72), padX + 36, cursorY);

    cursorY += 42;
    ctx.fillStyle = '#34d399';
    ctx.font = `700 28px ${MONO_STACK}`;
    ctx.fillText(
      `${formatWeight(recap.topEvolvingExercise.startKg, unit)} → ${formatWeight(recap.topEvolvingExercise.endKg, unit)} (${formatWeightDelta(recap.topEvolvingExercise.deltaKg, unit)} · +${recap.topEvolvingExercise.deltaPct}%)`,
      padX + 36,
      cursorY
    );
  } else {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `600 26px ${FONT_STACK}`;
    ctx.fillText(
      L('Continue registrando para destacar sua maior evolução', 'Keep logging to highlight your top progression', 'Sigue registrando para destacar tu mayor evolución'),
      padX + 36,
      cursorY
    );
    cursorY += 36;
  }

  // Linha divisória
  const divY = highlightsY + 174;
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.7)';
  ctx.beginPath();
  ctx.moveTo(padX + 36, divY);
  ctx.lineTo(width - padX - 36, divY);
  ctx.stroke();

  const topMuscleLabel = recap.topMuscle
    ? trMuscles[recap.topMuscle.muscleKey] || MUSCLE_NAMES[recap.topMuscle.muscleKey] || recap.topMuscle.muscleKey
    : '—';

  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 22px ${FONT_STACK}`;
  ctx.fillText(L('Foco Principal:', 'Top Muscle Focus:', 'Enfoque Principal:'), padX + 36, divY + 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 28px ${FONT_STACK}`;
  const focusValue = recap.topMuscle
    ? `${topMuscleLabel} (${recap.topMuscle.sets} ${L('séries', 'sets', 'series')})`
    : '—';
  ctx.fillText(fitText(ctx, focusValue, width - padX * 2 - 260), padX + 235, divY + 52);

  // 6. Rodapé
  ctx.fillStyle = '#64748b';
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.fillText('MEUTREINO PRO', padX, height - 74);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `600 22px ${MONO_STACK}`;
  ctx.fillText(recap.monthKey, width - padX, height - 74);
  ctx.textAlign = 'left';

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to export PNG'))), 'image/png');
    });
    releaseCanvasMemory(canvas);

    const dataUrl = await blobToDataUrl(blob);
    const file = new File([blob], `resumo-${recap.monthKey}.png`, { type: 'image/png' });
    return { blob, dataUrl, file };
  } finally {
    releaseCanvasMemory(canvas);
  }
}
