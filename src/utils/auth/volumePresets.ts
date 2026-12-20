/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MuscleGroup, GenderOption, LevelOption, FocusOption } from '../../types/workout';

export const ALL_MUSCLE_GROUPS: MuscleGroup[] = [
  'chest',
  'back',
  'quadriceps',
  'hamstrings',
  'shoulders',
  'rear_delts',
  'biceps',
  'triceps',
  'glutes',
  'calves',
  'abs',
];

/**
 * Calcula as séries semanais totais recomendadas com base no nível e sexo
 */
export function calculateDefaultBudget(level: LevelOption = 'beginner', _gender: GenderOption = 'male'): number {
  const baseByLevel: Record<LevelOption, number> = {
    beginner: 60,
    intermediate: 90,
    advanced: 120,
  };
  return baseByLevel[level] || 90;
}

/**
 * Pesos proporcionais de distribuição conforme o foco escolhido pelo atleta
 */
export function getPresetWeights(focus: FocusOption = 'v_taper'): Record<MuscleGroup, number> {
  if (focus === 'glutes') {
    return {
      glutes: 20,
      hamstrings: 14,
      quadriceps: 15,
      back: 9,
      shoulders: 8,
      chest: 5,
      rear_delts: 6,
      biceps: 5,
      triceps: 5,
      calves: 7,
      abs: 6,
    };
  }
  if (focus === 'strength') {
    return {
      chest: 13,
      back: 14,
      quadriceps: 14,
      hamstrings: 11,
      shoulders: 10,
      triceps: 9,
      biceps: 8,
      glutes: 8,
      rear_delts: 5,
      calves: 4,
      abs: 4,
    };
  }
  if (focus === 'v_taper') {
    return {
      back: 15,
      shoulders: 14,
      chest: 13,
      quadriceps: 10,
      rear_delts: 9,
      biceps: 9,
      triceps: 9,
      hamstrings: 7,
      glutes: 5,
      calves: 5,
      abs: 4,
    };
  }
  return {
    chest: 10,
    back: 11,
    quadriceps: 11,
    hamstrings: 9,
    shoulders: 10,
    rear_delts: 7,
    biceps: 8,
    triceps: 8,
    glutes: 10,
    calves: 8,
    abs: 8,
  };
}

/**
 * Converte pesos proporcionais em número inteiro exato de séries somando totalBudget
 * Preserva estritamente músculos excluídos (com 0 séries)
 */
export function scaleWeightsToBudget(
  weights: Record<MuscleGroup, number>,
  totalBudget: number
): Record<MuscleGroup, number> {
  const result = {} as Record<MuscleGroup, number>;
  const activeMuscles = ALL_MUSCLE_GROUPS.filter((m) => (weights[m] || 0) > 0);

  if (activeMuscles.length === 0) {
    ALL_MUSCLE_GROUPS.forEach((m) => {
      result[m] = 0;
    });
    return result;
  }

  const sumWeights = activeMuscles.reduce((acc, m) => acc + (weights[m] || 0), 0);
  let currentSum = 0;

  ALL_MUSCLE_GROUPS.forEach((m) => {
    const raw = weights[m] || 0;
    if (raw <= 0) {
      result[m] = 0;
    } else {
      const val = Math.max(1, Math.round((raw / (sumWeights || 1)) * totalBudget));
      result[m] = val;
      currentSum += val;
    }
  });

  const diff = totalBudget - currentSum;
  if (diff !== 0 && activeMuscles.length > 0) {
    const topMuscle = activeMuscles.reduce((a, b) => ((weights[a] || 0) >= (weights[b] || 0) ? a : b));
    result[topMuscle] = Math.max(1, result[topMuscle] + diff);
  }

  return result;
}

/**
 * Redistribui as séries sobrando entre os músculos ativos com base no foco estético/biomecânico do atleta.
 * Músculos excluídos (0 séries ou alvo de exclusão) são estritamente preservados em 0.
 */
export function distributeLeftoverSetsByFocus(
  currentBudgets: Record<MuscleGroup, number>,
  totalBudget: number,
  focus: FocusOption = 'balanced',
  muscleToExclude?: MuscleGroup
): Record<MuscleGroup, number> {
  const result: Record<MuscleGroup, number> = { ...currentBudgets };

  if (muscleToExclude) {
    result[muscleToExclude] = 0;
  }

  const activeMuscles = ALL_MUSCLE_GROUPS.filter((m) => m !== muscleToExclude && (result[m] || 0) > 0);

  if (activeMuscles.length === 0) {
    return result;
  }

  const allocatedSum = activeMuscles.reduce((sum, m) => sum + (result[m] || 0), 0);
  const leftover = totalBudget - allocatedSum;

  if (leftover <= 0) {
    return result;
  }

  const weights = getPresetWeights(focus);
  const sumWeights = activeMuscles.reduce((acc, m) => acc + (weights[m] || 8), 0);

  const sortedActive = [...activeMuscles].sort((a, b) => (weights[b] || 8) - (weights[a] || 8));

  let distributed = 0;
  const additions: Record<MuscleGroup, number> = {} as Record<MuscleGroup, number>;
  activeMuscles.forEach((m) => {
    const w = weights[m] || 8;
    const share = Math.floor((w / (sumWeights || 1)) * leftover);
    additions[m] = share;
    distributed += share;
  });

  let residue = leftover - distributed;
  let pIdx = 0;
  while (residue > 0 && sortedActive.length > 0) {
    const target = sortedActive[pIdx % sortedActive.length];
    additions[target] = (additions[target] || 0) + 1;
    residue -= 1;
    pIdx++;
  }

  activeMuscles.forEach((m) => {
    result[m] = (result[m] || 0) + (additions[m] || 0);
  });

  return result;
}

export const BUDGET_PRESETS: Record<
  string,
  { name: string; icon: string; desc: string; weights: Record<MuscleGroup, number> }
> = {
  v_taper: {
    name: 'Shape em V (Estética Clássica)',
    icon: '🔱',
    desc: 'Ênfase em dorsais largos, deltóides laterais e peitoral superior.',
    weights: getPresetWeights('v_taper'),
  },
  glutes: {
    name: 'Foco em Glúteos & Inferiores',
    icon: '🍑',
    desc: 'Prioridade máxima para glúteos, posteriores e quadríceps.',
    weights: getPresetWeights('glutes'),
  },
  strength: {
    name: 'Força & Densidade (Powerbuilding)',
    icon: '🏋️',
    desc: 'Distribuição focada nos grandes levantamentos compostos.',
    weights: getPresetWeights('strength'),
  },
  balanced: {
    name: 'Equilíbrio Total (Simetria)',
    icon: '⚖️',
    desc: 'Volume harmônico entre membros superiores e inferiores.',
    weights: getPresetWeights('balanced'),
  },
};

export function createDefaultBudgets(
  totalBudget = 88,
  focus: FocusOption = 'v_taper'
): Record<MuscleGroup, number> {
  const weights = getPresetWeights(focus);
  return scaleWeightsToBudget(weights, totalBudget);
}
