/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FocusOption, MuscleGroup, SplitOption } from '../../types/workout';

export interface DayPlan {
  letter: string;
  name: string;
  subtitle: string;
  split: SplitOption;
  muscleGroups: MuscleGroup[];
}

export type GymZone = 'legs' | 'back' | 'chest' | 'shoulders' | 'arms' | 'core';

export const MUSCLE_TO_ZONE: Record<MuscleGroup, GymZone> = {
  glutes: 'legs',
  hamstrings: 'legs',
  quadriceps: 'legs',
  calves: 'legs',
  back: 'back',
  rear_delts: 'back',
  chest: 'chest',
  shoulders: 'shoulders',
  biceps: 'arms',
  triceps: 'arms',
  abs: 'core',
};

// Ordem das zonas físicas da academia baseada estritamente no FOCO do atleta
export const ZONE_ORDER_BY_FOCUS: Record<FocusOption, GymZone[]> = {
  glutes: ['legs', 'back', 'chest', 'shoulders', 'arms', 'core'],
  v_taper: ['back', 'shoulders', 'chest', 'arms', 'legs', 'core'],
  strength: ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'],
  balanced: ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'],
};

export function getIntraZoneMuscleOrder(zone: GymZone, focus: FocusOption = 'balanced'): MuscleGroup[] {
  switch (zone) {
    case 'legs':
      return focus === 'glutes'
        ? ['glutes', 'hamstrings', 'quadriceps', 'calves']
        : ['quadriceps', 'hamstrings', 'glutes', 'calves'];
    case 'back':
      return ['back', 'rear_delts'];
    case 'chest':
      return ['chest'];
    case 'shoulders':
      return ['shoulders'];
    case 'arms':
      return focus === 'v_taper' ? ['biceps', 'triceps'] : ['triceps', 'biceps'];
    case 'core':
      return ['abs'];
  }
}

export function getMuscleFocusOrderRank(muscle: MuscleGroup, focus: FocusOption = 'balanced'): number {
  const zone = MUSCLE_TO_ZONE[muscle] || 'core';
  const zoneOrder = ZONE_ORDER_BY_FOCUS[focus] || ZONE_ORDER_BY_FOCUS.balanced;
  const zoneIndex = zoneOrder.indexOf(zone);
  const intraZoneList = getIntraZoneMuscleOrder(zone, focus);
  const intraIndex = intraZoneList.indexOf(muscle);

  return (zoneIndex >= 0 ? zoneIndex : 10) * 100 + (intraIndex >= 0 ? intraIndex : 50);
}

// Ordem de prioridade anatômica baseada no FOCO do atleta (com zonas contíguas)
export const FOCUS_PRIORITIES: Record<FocusOption, MuscleGroup[]> = {
  glutes: [
    'glutes',
    'hamstrings',
    'quadriceps',
    'calves',
    'back',
    'rear_delts',
    'chest',
    'shoulders',
    'triceps',
    'biceps',
    'abs',
  ],
  strength: [
    'quadriceps',
    'hamstrings',
    'glutes',
    'calves',
    'chest',
    'back',
    'shoulders',
    'triceps',
    'biceps',
    'rear_delts',
    'abs',
  ],
  v_taper: [
    'back',
    'rear_delts',
    'shoulders',
    'chest',
    'biceps',
    'triceps',
    'quadriceps',
    'hamstrings',
    'glutes',
    'calves',
    'abs',
  ],
  balanced: [
    'quadriceps',
    'hamstrings',
    'glutes',
    'calves',
    'chest',
    'back',
    'shoulders',
    'rear_delts',
    'triceps',
    'biceps',
    'abs',
  ],
};

export function getSplitDisplayName(split: SplitOption | string): string {
  switch (split) {
    case 'fullbody':
      return 'Fullbody';
    case 'abcde':
      return 'ABCDE';
    case 'upper_lower':
      return 'Upper/Lower';
    case 'upper':
      return 'Upper';
    case 'lower':
      return 'Lower';
    case 'ppl':
      return 'PPL';
    case 'push':
      return 'Push';
    case 'pull':
      return 'Pull';
    case 'legs':
      return 'Legs';
    default:
      return 'Fullbody';
  }
}

export function buildSplitDayPlans(
  requestedSplit: SplitOption,
  frequency: number,
  focus: FocusOption
): DayPlan[] {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  if (requestedSplit === 'fullbody') {
    const fullBodyBaseMuscles: MuscleGroup[] = [...(FOCUS_PRIORITIES[focus] || FOCUS_PRIORITIES.balanced)];
    const daysCount = Math.min(Math.max(1, frequency), 6);
    return Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: 'Full Body · Corpo Inteiro',
      split: 'fullbody',
      muscleGroups: [...fullBodyBaseMuscles],
    }));
  }

  if (requestedSplit === 'abcde') {
    if (frequency <= 4) {
      return [
        { letter: 'A', name: 'Treino A', subtitle: 'Peitoral, Tríceps & Abdômen', split: 'abcde', muscleGroups: ['chest', 'triceps', 'abs'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Costas, Posterior & Bíceps', split: 'abcde', muscleGroups: ['back', 'rear_delts', 'biceps'] },
        { letter: 'C', name: 'Treino C', subtitle: 'Pernas Completas & Panturrilhas', split: 'abcde', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves'] },
        { letter: 'D', name: 'Treino D', subtitle: 'Ombros, Deltoides & Braços', split: 'abcde', muscleGroups: ['shoulders', 'rear_delts', 'biceps', 'triceps', 'abs'] },
      ];
    }
    return [
      { letter: 'A', name: 'Treino A', subtitle: 'Peitoral & Abdômen', split: 'abcde', muscleGroups: ['chest', 'abs'] },
      { letter: 'B', name: 'Treino B', subtitle: 'Costas & Deltoide Posterior', split: 'abcde', muscleGroups: ['back', 'rear_delts'] },
      { letter: 'C', name: 'Treino C', subtitle: 'Pernas & Panturrilhas', split: 'abcde', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves'] },
      { letter: 'D', name: 'Treino D', subtitle: 'Ombros & Trapézio', split: 'abcde', muscleGroups: ['shoulders', 'rear_delts', 'abs'] },
      { letter: 'E', name: 'Treino E', subtitle: 'Braços (Bíceps & Tríceps)', split: 'abcde', muscleGroups: ['biceps', 'triceps'] },
    ];
  }

  if (requestedSplit === 'lower') {
    const daysCount = Math.min(Math.max(2, frequency), 6);
    return Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: idx % 2 === 0 ? 'Lower · Foco Quadríceps & Panturrilhas' : 'Lower · Foco Glúteos, Posterior & Core',
      split: 'lower',
      muscleGroups: idx % 2 === 0 ? ['quadriceps', 'glutes', 'calves'] : ['hamstrings', 'glutes', 'calves', 'abs'],
    }));
  }

  if (requestedSplit === 'upper') {
    const daysCount = Math.min(Math.max(2, frequency), 6);
    return Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: idx % 2 === 0 ? 'Upper · Peitoral, Ombros & Tríceps' : 'Upper · Costas, Posterior & Bíceps',
      split: 'upper',
      muscleGroups: idx % 2 === 0 ? ['chest', 'shoulders', 'triceps'] : ['back', 'rear_delts', 'biceps'],
    }));
  }

  if (requestedSplit === 'push') {
    const daysCount = Math.min(Math.max(1, frequency), 6);
    return Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: 'Push · Peitoral, Ombros & Tríceps',
      split: 'push',
      muscleGroups: ['chest', 'shoulders', 'triceps'],
    }));
  }

  if (requestedSplit === 'pull') {
    const daysCount = Math.min(Math.max(1, frequency), 6);
    return Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: 'Pull · Costas, Posterior & Bíceps',
      split: 'pull',
      muscleGroups: ['back', 'rear_delts', 'biceps'],
    }));
  }

  if (requestedSplit === 'legs') {
    const daysCount = Math.min(Math.max(1, frequency), 6);
    return Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: idx % 2 === 0 ? 'Legs · Quadríceps, Glúteos & Panturrilhas' : 'Legs · Posteriores, Glúteos, Panturrilhas & Core',
      split: 'legs',
      muscleGroups: idx % 2 === 0 ? ['quadriceps', 'glutes', 'calves'] : ['hamstrings', 'glutes', 'calves', 'abs'],
    }));
  }

  if (requestedSplit === 'ppl') {
    if (frequency <= 1) {
      return [
        { letter: 'A', name: 'Treino A', subtitle: 'Full Body · Corpo Inteiro (PPL Condensado)', split: 'fullbody', muscleGroups: ['chest', 'back', 'quadriceps', 'hamstrings', 'glutes', 'shoulders', 'biceps', 'triceps', 'calves', 'abs'] },
      ];
    }
    if (frequency === 2) {
      return [
        { letter: 'A', name: 'Treino A', subtitle: 'Push + Quadríceps · Empurrar & Pernas', split: 'ppl', muscleGroups: ['chest', 'shoulders', 'triceps', 'quadriceps', 'calves'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Pull + Posterior · Puxar, Glúteos & Core', split: 'ppl', muscleGroups: ['back', 'rear_delts', 'biceps', 'hamstrings', 'glutes', 'abs'] },
      ];
    }
    if (frequency === 3) {
      return [
        { letter: 'A', name: 'Treino A', subtitle: 'Push · Peitoral, Ombros & Tríceps', split: 'push', muscleGroups: ['chest', 'shoulders', 'triceps'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Pull · Costas, Posterior & Bíceps', split: 'pull', muscleGroups: ['back', 'rear_delts', 'biceps'] },
        { letter: 'C', name: 'Treino C', subtitle: 'Legs · Pernas Completas & Abdômen', split: 'legs', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] },
      ];
    }
    if (frequency === 4) {
      return [
        { letter: 'A', name: 'Treino A', subtitle: 'Push · Peitoral, Ombros & Tríceps', split: 'push', muscleGroups: ['chest', 'shoulders', 'triceps'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Pull · Costas, Posterior & Bíceps', split: 'pull', muscleGroups: ['back', 'rear_delts', 'biceps'] },
        { letter: 'C', name: 'Treino C', subtitle: 'Legs · Pernas Completas & Panturrilhas', split: 'legs', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves'] },
        { letter: 'D', name: 'Treino D', subtitle: 'Upper · Superiores & Core', split: 'upper', muscleGroups: ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'abs'] },
      ];
    }
    const daysCount = Math.min(frequency, 6);
    return Array.from({ length: daysCount }).map((_, idx) => {
      const mod = idx % 3;
      if (mod === 0) return { letter: letters[idx], name: `Treino ${letters[idx]}`, subtitle: 'Push · Empurrar', split: 'push', muscleGroups: ['chest', 'shoulders', 'triceps'] };
      if (mod === 1) return { letter: letters[idx], name: `Treino ${letters[idx]}`, subtitle: 'Pull · Puxar', split: 'pull', muscleGroups: ['back', 'rear_delts', 'biceps'] };
      return { letter: letters[idx], name: `Treino ${letters[idx]}`, subtitle: 'Legs · Pernas & Core', split: 'legs', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] };
    });
  }

  // Upper / Lower (Padrão)
  if (frequency <= 1) {
    return [
      { letter: 'A', name: 'Treino A', subtitle: 'Full Body · Corpo Inteiro', split: 'fullbody', muscleGroups: ['chest', 'back', 'quadriceps', 'hamstrings', 'shoulders', 'biceps', 'triceps', 'abs'] },
    ];
  }
  if (frequency === 2) {
    return [
      { letter: 'A', name: 'Treino A', subtitle: 'Upper · Superiores', split: 'upper', muscleGroups: ['chest', 'back', 'shoulders', 'biceps', 'triceps'] },
      { letter: 'B', name: 'Treino B', subtitle: 'Lower · Inferiores & Core', split: 'lower', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] },
    ];
  }
  if (frequency === 3) {
    return [
      { letter: 'A', name: 'Treino A', subtitle: 'Upper · Peitoral, Costas & Ombros', split: 'upper', muscleGroups: ['chest', 'back', 'shoulders', 'triceps'] },
      { letter: 'B', name: 'Treino B', subtitle: 'Lower · Pernas Completas & Abdômen', split: 'lower', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] },
      { letter: 'C', name: 'Treino C', subtitle: 'Upper · Costas, Ombros, Peito & Bíceps', split: 'upper', muscleGroups: ['back', 'chest', 'shoulders', 'rear_delts', 'biceps'] },
    ];
  }

  const daysCount = Math.min(Math.max(4, frequency), 6);
  const templates: Omit<DayPlan, 'letter' | 'name'>[] = [
    { subtitle: 'Upper · Peitoral, Costas, Ombros & Tríceps', split: 'upper', muscleGroups: ['chest', 'back', 'shoulders', 'triceps'] },
    { subtitle: 'Lower · Quadríceps, Glúteos & Panturrilhas', split: 'lower', muscleGroups: ['quadriceps', 'glutes', 'calves', 'abs'] },
    { subtitle: 'Upper · Costas, Ombros, Bíceps & Peito', split: 'upper', muscleGroups: ['back', 'shoulders', 'rear_delts', 'biceps', 'chest'] },
    { subtitle: 'Lower · Isquiotibiais, Glúteos & Panturrilhas', split: 'lower', muscleGroups: ['hamstrings', 'glutes', 'quadriceps', 'calves'] },
    { subtitle: 'Upper · Ombros, Braços & Dorsais', split: 'upper', muscleGroups: ['shoulders', 'rear_delts', 'biceps', 'triceps', 'back'] },
    { subtitle: 'Lower · Pernas Completas & Core', split: 'lower', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] },
  ];
  return Array.from({ length: daysCount }).map((_, idx) => ({
    letter: letters[idx],
    name: `Treino ${letters[idx]}`,
    ...templates[idx],
  }));
}
