/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WeightUnit } from './weightUnit';
import { safeStorage } from './storage';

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
  if (!Number.isFinite(weightKg)) return '0';
  const rounded = Math.round(weightKg * 100) / 100;
  return rounded === 0 ? '0' : String(rounded);
}

const STORAGE_BAR_KEY_KG = 'meutreino_plate_calc_bar_kg';
const STORAGE_BAR_KEY_LB = 'meutreino_plate_calc_bar_lb';
const STORAGE_ENABLED_PLATES_KG = 'meutreino_gym_plates_kg';
const STORAGE_ENABLED_PLATES_LB = 'meutreino_gym_plates_lb';
const STORAGE_EXERCISE_BARS_KG = 'meutreino_exercise_bars_kg';
const STORAGE_EXERCISE_BARS_LB = 'meutreino_exercise_bars_lb';

export function normalizeExerciseBarKey(name?: string): string {
  if (!name) return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function getEnabledPlateWeights(unit: WeightUnit = 'kg'): number[] {
  const catalog = getStandardPlates(unit);
  const allWeights = catalog.map((p) => p.weightKg);
  const key = unit === 'lb' ? STORAGE_ENABLED_PLATES_LB : STORAGE_ENABLED_PLATES_KG;
  const saved = safeStorage.get<number[] | null>(key, null);
  if (!Array.isArray(saved) || saved.length === 0) return allWeights;
  const validSet = new Set(allWeights);
  const filtered = Array.from(new Set(saved.filter((w) => validSet.has(w))));
  return filtered.length > 0 ? filtered.sort((a, b) => b - a) : allWeights;
}

export function setEnabledPlateWeights(unit: WeightUnit, weights: number[]): number[] {
  const catalog = getStandardPlates(unit);
  const validSet = new Set(catalog.map((p) => p.weightKg));
  const filtered = Array.from(new Set(weights.filter((w) => validSet.has(w)))).sort((a, b) => b - a);
  const safe = filtered.length > 0 ? filtered : [catalog[catalog.length - 1].weightKg];
  const key = unit === 'lb' ? STORAGE_ENABLED_PLATES_LB : STORAGE_ENABLED_PLATES_KG;
  safeStorage.set(key, safe);
  return safe;
}

export function inferDefaultBarWeight(exerciseName: string | undefined, unit: WeightUnit = 'kg'): number {
  const normalized = normalizeExerciseBarKey(exerciseName);
  const presets = getBarbellPresets(unit);
  const fallbackDefault = unit === 'lb' ? 45 : 20;

  if (normalized) {
    // Máquinas, halteres, cabos e polias não somam peso de barra livre
    if (
      /\b(halter|halteres|dumbbell|kettlebell|maquina|machine|leg press|hack|smith|polia|cabo|cable|pulley|extensora|flexora|peck|voador|crucifixo|adutor|abdutor|panturrilha|calf|puxada|pulldown|remada baixa|remada articulada|crossover)\b/.test(
        normalized
      )
    ) {
      return 0;
    }
    // Barra W / EZ
    if (/\b(barra w|barra ez|ez|rosca w|scott|frances w|triceps testa)\b/.test(normalized)) {
      return unit === 'lb' ? 15 : 8;
    }
  }

  const globalKey = unit === 'lb' ? STORAGE_BAR_KEY_LB : STORAGE_BAR_KEY_KG;
  const savedGlobal = safeStorage.get<number>(globalKey, fallbackDefault);
  return presets.some((p) => p.weightKg === savedGlobal) ? savedGlobal : fallbackDefault;
}

export function getExerciseBarWeight(exerciseName: string | undefined, unit: WeightUnit = 'kg'): number {
  const exKey = normalizeExerciseBarKey(exerciseName);
  const presets = getBarbellPresets(unit);
  if (exKey) {
    const mapKey = unit === 'lb' ? STORAGE_EXERCISE_BARS_LB : STORAGE_EXERCISE_BARS_KG;
    const savedMap = safeStorage.get<Record<string, number>>(mapKey, {});
    if (savedMap && typeof savedMap[exKey] === 'number' && presets.some((p) => p.weightKg === savedMap[exKey])) {
      return savedMap[exKey];
    }
  }
  return inferDefaultBarWeight(exerciseName, unit);
}

export function setExerciseBarWeight(
  exerciseName: string | undefined,
  unit: WeightUnit,
  barWeight: number
): void {
  const globalKey = unit === 'lb' ? STORAGE_BAR_KEY_LB : STORAGE_BAR_KEY_KG;
  safeStorage.set(globalKey, barWeight);

  const exKey = normalizeExerciseBarKey(exerciseName);
  if (!exKey) return;
  const mapKey = unit === 'lb' ? STORAGE_EXERCISE_BARS_LB : STORAGE_EXERCISE_BARS_KG;
  const savedMap = safeStorage.get<Record<string, number>>(mapKey, {});
  const nextMap: Record<string, number> = { ...(savedMap && typeof savedMap === 'object' ? savedMap : {}) };
  nextMap[exKey] = barWeight;
  const keys = Object.keys(nextMap);
  while (keys.length > 120) {
    const oldest = keys.shift();
    if (oldest) delete nextMap[oldest];
  }
  safeStorage.set(mapKey, nextMap);
}

export interface WarmupRampStep {
  id: 'light' | 'prep' | 'prime';
  percent: number;
  reps: number;
  restSeconds: number;
  rawWeightDisplay: number;
  weightDisplay: number;
  plateCalc: PlateCalculationResult;
  platesSummary: string;
}

/**
 * Gera a rampa de 3 séries preparatórias (50%×5, 70%×3, 85%×1) já ajustada
 * às anilhas disponíveis da academia e ao peso de barra do exercício.
 */
export function buildWarmupRampWithPlates(
  targetWorkingDisplayWeight: number,
  barWeightDisplay: number,
  unit: WeightUnit = 'kg',
  enabledPlateWeights?: number[]
): WarmupRampStep[] {
  const safeTarget =
    Number.isFinite(targetWorkingDisplayWeight) && targetWorkingDisplayWeight > 0
      ? targetWorkingDisplayWeight
      : 0;
  const safeBar = Number.isFinite(barWeightDisplay) && barWeightDisplay >= 0 ? barWeightDisplay : 0;
  const activePlates = enabledPlateWeights && enabledPlateWeights.length > 0
    ? enabledPlateWeights
    : getEnabledPlateWeights(unit);

  const template: Array<{ id: 'light' | 'prep' | 'prime'; percent: number; reps: number; restSeconds: number }> = [
    { id: 'light', percent: 50, reps: 5, restSeconds: 45 },
    { id: 'prep', percent: 70, reps: 3, restSeconds: 60 },
    { id: 'prime', percent: 85, reps: 1, restSeconds: 90 },
  ];

  return template.map((step) => {
    const rawTarget = Math.round(safeTarget * (step.percent / 100) * 10) / 10;
    const plateCalc = calculatePlatesForWeight(rawTarget, safeBar, activePlates, unit);

    let weightDisplay: number;
    if (safeTarget === 0) {
      weightDisplay = 0;
    } else if (safeBar > 0 && safeTarget <= safeBar) {
      // Carga de trabalho menor ou igual à barra selecionada (ex.: exercício leve)
      weightDisplay = Math.round(rawTarget);
    } else if (safeBar > 0 && rawTarget <= safeBar) {
      weightDisplay = safeBar;
    } else if (plateCalc.achievedWeightKg > 0) {
      weightDisplay = plateCalc.achievedWeightKg;
    } else {
      weightDisplay = Math.round(rawTarget * 2) / 2;
    }

    const platesSummary =
      plateCalc.platesPerSide.length > 0
        ? plateCalc.platesPerSide.map(({ plate, count }) => `${count}×${plate.label}`).join(' + ')
        : safeBar > 0 && weightDisplay >= safeBar
        ? `${formatPlateWeight(safeBar)} ${unit}`
        : '';

    return {
      id: step.id,
      percent: step.percent,
      reps: step.reps,
      restSeconds: step.restSeconds,
      rawWeightDisplay: rawTarget,
      weightDisplay,
      plateCalc,
      platesSummary,
    };
  });
}
