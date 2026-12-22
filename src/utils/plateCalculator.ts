/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WeightUnit } from './weightUnit';

export interface BarbellPreset {
  id: string;
  weightKg: number;
  labelPt: string;
  labelEn: string;
  labelEs: string;
  shortLabel: string;
}

export interface PlateSpec {
  weightKg: number;
  label: string;
  /** Visual height percentage (relative to tallest plate 25kg) */
  heightPct: number;
  /** Visual thickness in px */
  thicknessPx: number;
  /** Tailwind background + border + text classes (IPF-inspired color coding) */
  bgClass: string;
  borderClass: string;
  textClass: string;
}

export interface PlateSideBreakdown {
  plate: PlateSpec;
  count: number;
}

export interface PlateCalculationResult {
  targetWeightKg: number;
  barWeightKg: number;
  achievedWeightKg: number;
  perSideWeightKg: number;
  remainderKg: number;
  isExact: boolean;
  platesPerSide: PlateSideBreakdown[];
  flatPlatesPerSide: PlateSpec[];
}

export const BARBELL_PRESETS: BarbellPreset[] = [
  {
    id: 'olympic_20',
    weightKg: 20,
    labelPt: 'Barra Olímpica (20 kg)',
    labelEn: 'Olympic Barbell (20 kg)',
    labelEs: 'Barra Olímpica (20 kg)',
    shortLabel: '20 kg',
  },
  {
    id: 'olympic_15',
    weightKg: 15,
    labelPt: 'Barra Técnica / Fem. (15 kg)',
    labelEn: 'Women / Tech Bar (15 kg)',
    labelEs: 'Barra Técnica (15 kg)',
    shortLabel: '15 kg',
  },
  {
    id: 'medium_12',
    weightKg: 12,
    labelPt: 'Barra Média (12 kg)',
    labelEn: 'Medium Bar (12 kg)',
    labelEs: 'Barra Media (12 kg)',
    shortLabel: '12 kg',
  },
  {
    id: 'short_10',
    weightKg: 10,
    labelPt: 'Barra Reta Curta (10 kg)',
    labelEn: 'Short Straight Bar (10 kg)',
    labelEs: 'Barra Corta (10 kg)',
    shortLabel: '10 kg',
  },
  {
    id: 'ez_8',
    weightKg: 8,
    labelPt: 'Barra W / EZ (8 kg)',
    labelEn: 'EZ Curl Bar (8 kg)',
    labelEs: 'Barra W / EZ (8 kg)',
    shortLabel: '8 kg W',
  },
  {
    id: 'none_0',
    weightKg: 0,
    labelPt: 'Sem barra / Máquina (0 kg)',
    labelEn: 'No bar / Machine (0 kg)',
    labelEs: 'Sin barra / Máquina (0 kg)',
    shortLabel: '0 kg',
  },
];

export const STANDARD_PLATES: PlateSpec[] = [
  {
    weightKg: 25,
    label: '25',
    heightPct: 100,
    thicknessPx: 18,
    bgClass: 'bg-rose-600',
    borderClass: 'border-rose-400/70',
    textClass: 'text-white',
  },
  {
    weightKg: 20,
    label: '20',
    heightPct: 96,
    thicknessPx: 17,
    bgClass: 'bg-blue-600',
    borderClass: 'border-blue-400/70',
    textClass: 'text-white',
  },
  {
    weightKg: 15,
    label: '15',
    heightPct: 86,
    thicknessPx: 16,
    bgClass: 'bg-amber-400',
    borderClass: 'border-amber-200/80',
    textClass: 'text-slate-950',
  },
  {
    weightKg: 10,
    label: '10',
    heightPct: 76,
    thicknessPx: 15,
    bgClass: 'bg-emerald-500',
    borderClass: 'border-emerald-300/80',
    textClass: 'text-slate-950',
  },
  {
    weightKg: 5,
    label: '5',
    heightPct: 62,
    thicknessPx: 14,
    bgClass: 'bg-slate-200',
    borderClass: 'border-white',
    textClass: 'text-slate-950',
  },
  {
    weightKg: 2.5,
    label: '2.5',
    heightPct: 50,
    thicknessPx: 12,
    bgClass: 'bg-slate-700',
    borderClass: 'border-slate-500',
    textClass: 'text-white',
  },
  {
    weightKg: 1.25,
    label: '1.25',
    heightPct: 40,
    thicknessPx: 11,
    bgClass: 'bg-zinc-500',
    borderClass: 'border-zinc-300/70',
    textClass: 'text-white',
  },
];

export const DEFAULT_ENABLED_PLATES: number[] = STANDARD_PLATES.map((p) => p.weightKg);

export const BARBELL_PRESETS_LB: BarbellPreset[] = [
  {
    id: 'olympic_45',
    weightKg: 45,
    labelPt: 'Barra Olímpica (45 lb)',
    labelEn: 'Olympic Barbell (45 lb)',
    labelEs: 'Barra Olímpica (45 lb)',
    shortLabel: '45 lb',
  },
  {
    id: 'olympic_35',
    weightKg: 35,
    labelPt: 'Barra Técnica / Fem. (35 lb)',
    labelEn: 'Women / Tech Bar (35 lb)',
    labelEs: 'Barra Técnica (35 lb)',
    shortLabel: '35 lb',
  },
  {
    id: 'short_25',
    weightKg: 25,
    labelPt: 'Barra Reta Curta (25 lb)',
    labelEn: 'Short Straight Bar (25 lb)',
    labelEs: 'Barra Corta (25 lb)',
    shortLabel: '25 lb',
  },
  {
    id: 'ez_15',
    weightKg: 15,
    labelPt: 'Barra W / EZ (15 lb)',
    labelEn: 'EZ Curl Bar (15 lb)',
    labelEs: 'Barra W / EZ (15 lb)',
    shortLabel: '15 lb W',
  },
  {
    id: 'none_0_lb',
    weightKg: 0,
    labelPt: 'Sem barra / Máquina (0 lb)',
    labelEn: 'No bar / Machine (0 lb)',
    labelEs: 'Sin barra / Máquina (0 lb)',
    shortLabel: '0 lb',
  },
];

export const STANDARD_PLATES_LB: PlateSpec[] = [
  {
    weightKg: 45,
    label: '45',
    heightPct: 100,
    thicknessPx: 18,
    bgClass: 'bg-rose-600',
    borderClass: 'border-rose-400/70',
    textClass: 'text-white',
  },
  {
    weightKg: 35,
    label: '35',
    heightPct: 92,
    thicknessPx: 17,
    bgClass: 'bg-blue-600',
    borderClass: 'border-blue-400/70',
    textClass: 'text-white',
  },
  {
    weightKg: 25,
    label: '25',
    heightPct: 84,
    thicknessPx: 16,
    bgClass: 'bg-amber-400',
    borderClass: 'border-amber-200/80',
    textClass: 'text-slate-950',
  },
  {
    weightKg: 10,
    label: '10',
    heightPct: 72,
    thicknessPx: 15,
    bgClass: 'bg-emerald-500',
    borderClass: 'border-emerald-300/80',
    textClass: 'text-slate-950',
  },
  {
    weightKg: 5,
    label: '5',
    heightPct: 58,
    thicknessPx: 13,
    bgClass: 'bg-slate-200',
    borderClass: 'border-white',
    textClass: 'text-slate-950',
  },
  {
    weightKg: 2.5,
    label: '2.5',
    heightPct: 46,
    thicknessPx: 12,
    bgClass: 'bg-slate-700',
    borderClass: 'border-slate-500',
    textClass: 'text-white',
  },
];

export function getBarbellPresets(unit: WeightUnit = 'kg'): BarbellPreset[] {
  return unit === 'lb' ? BARBELL_PRESETS_LB : BARBELL_PRESETS;
}

export function getStandardPlates(unit: WeightUnit = 'kg'): PlateSpec[] {
  return unit === 'lb' ? STANDARD_PLATES_LB : STANDARD_PLATES;
}

/**
 * Calcula a distribuição ideal de anilhas por lado para uma carga total alvo.
 * Usa aritmética em centésimos de unidade para eliminar imprecisão de ponto flutuante.
 */
export function calculatePlatesForWeight(
  targetWeightKg: number,
  barWeightKg: number = 20,
  enabledPlateWeights?: number[],
  unit: WeightUnit = 'kg'
): PlateCalculationResult {
  const plateCatalog = getStandardPlates(unit);
  const safeTarget = Number.isFinite(targetWeightKg) && targetWeightKg > 0 ? targetWeightKg : 0;
  const safeBar = Number.isFinite(barWeightKg) && barWeightKg >= 0 ? barWeightKg : unit === 'lb' ? 45 : 20;

  if (safeTarget <= safeBar) {
    return {
      targetWeightKg: safeTarget,
      barWeightKg: safeBar,
      achievedWeightKg: safeBar,
      perSideWeightKg: 0,
      remainderKg: safeTarget > 0 ? Math.round((safeTarget - safeBar) * 100) / 100 : 0,
      isExact: safeTarget === safeBar,
      platesPerSide: [],
      flatPlatesPerSide: [],
    };
  }

  const activeWeights = enabledPlateWeights ?? plateCatalog.map((p) => p.weightKg);
  const enabledSet = new Set(activeWeights);
  const available = plateCatalog.filter((p) => enabledSet.has(p.weightKg)).sort(
    (a, b) => b.weightKg - a.weightKg
  );

  let remainingSideUnits = Math.round(((safeTarget - safeBar) / 2) * 100);
  const platesPerSide: PlateSideBreakdown[] = [];
  const flatPlatesPerSide: PlateSpec[] = [];

  for (const plate of available) {
    const plateUnits = Math.round(plate.weightKg * 100);
    if (plateUnits <= 0) continue;
    const count = Math.floor(remainingSideUnits / plateUnits);
    if (count > 0) {
      // Limite razoável por lado (evita travar UI com inputs absurdos como 99999kg)
      const cappedCount = Math.min(count, 12);
      platesPerSide.push({ plate, count: cappedCount });
      for (let i = 0; i < cappedCount; i++) {
        flatPlatesPerSide.push(plate);
      }
      remainingSideUnits -= cappedCount * plateUnits;
    }
  }

  const perSideAchieved = flatPlatesPerSide.reduce((sum, p) => sum + p.weightKg, 0);
  const achievedWeightKg = Math.round((safeBar + perSideAchieved * 2) * 100) / 100;
  const remainderKg = Math.round((safeTarget - achievedWeightKg) * 100) / 100;

  return {
    targetWeightKg: safeTarget,
    barWeightKg: safeBar,
    achievedWeightKg,
    perSideWeightKg: Math.round(perSideAchieved * 100) / 100,
    remainderKg,
    isExact: Math.abs(remainderKg) < 0.01,
    platesPerSide,
    flatPlatesPerSide,
  };
}

/**
 * Formata peso removendo zeros decimais desnecessários (ex: 82.5 -> "82.5", 80.0 -> "80").
 */
export function formatPlateWeight(weightKg: number): string {
  const rounded = Math.round(weightKg * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}
